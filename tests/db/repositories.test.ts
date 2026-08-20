/// <reference types="node" />

import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));

import {
  openPartyPlannerDatabase,
  type SqlDatabase,
  type SqlParameters,
  type SqlRunResult,
} from '@/db/client';
import { migrateDatabase } from '@/db/migrations';
import { createPartyPlannerRepository } from '@/db/repositories';
import type { CreateEventInput, CreateRegistrationInput } from '@/domain/types';

class TestDatabase implements SqlDatabase {
  private readonly database: DatabaseSync;

  constructor(path = ':memory:') {
    this.database = new DatabaseSync(path);
  }

  async execAsync(source: string): Promise<void> {
    this.database.exec(source);
  }

  async runAsync(source: string, parameters: SqlParameters = []): Promise<SqlRunResult> {
    const result = this.database.prepare(source).run(...parameters);
    return { changes: Number(result.changes), lastInsertRowId: Number(result.lastInsertRowid) };
  }

  async getFirstAsync<T>(source: string, parameters: SqlParameters = []): Promise<T | null> {
    return (this.database.prepare(source).get(...parameters) as T | undefined) ?? null;
  }

  async getAllAsync<T>(source: string, parameters: SqlParameters = []): Promise<T[]> {
    return this.database.prepare(source).all(...parameters) as T[];
  }

  async withExclusiveTransactionAsync(task: (database: SqlDatabase) => Promise<void>): Promise<void> {
    this.database.exec('BEGIN EXCLUSIVE');
    try {
      await task(this);
      this.database.exec('COMMIT');
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  close(): void {
    this.database.close();
  }
}

class FakeExpoDatabase {
  private readonly database: DatabaseSync;
  private closed = false;

  constructor(private readonly path: string) {
    this.database = new DatabaseSync(path);
    this.database.exec('PRAGMA foreign_keys = OFF');
  }

  async execAsync(source: string): Promise<void> {
    this.database.exec(source);
  }

  async runAsync(source: string, parameters: SqlParameters = []): Promise<SqlRunResult> {
    const result = this.database.prepare(source).run(...parameters);
    return { changes: Number(result.changes), lastInsertRowId: Number(result.lastInsertRowid) };
  }

  async getFirstAsync<T>(source: string, parameters: SqlParameters = []): Promise<T | null> {
    return (this.database.prepare(source).get(...parameters) as T | undefined) ?? null;
  }

  async getAllAsync<T>(source: string, parameters: SqlParameters = []): Promise<T[]> {
    return this.database.prepare(source).all(...parameters) as T[];
  }

  async withExclusiveTransactionAsync(
    task: (database: FakeExpoDatabase) => Promise<void>,
  ): Promise<void> {
    const transaction = new FakeExpoDatabase(this.path);
    transaction.database.exec('BEGIN');
    try {
      await task(transaction);
      transaction.database.exec('COMMIT');
    } catch (error) {
      transaction.database.exec('ROLLBACK');
      throw error;
    } finally {
      await transaction.closeAsync();
    }
  }

  async closeAsync(): Promise<void> {
    if (!this.closed) {
      this.database.close();
      this.closed = true;
    }
  }
}

class DuplicateOnUpdateDatabase implements SqlDatabase {
  constructor(
    private readonly delegate: SqlDatabase,
    private readonly state = { injected: false },
  ) {}

  execAsync(source: string): Promise<void> {
    return this.delegate.execAsync(source);
  }

  async runAsync(source: string, parameters: SqlParameters = []): Promise<SqlRunResult> {
    if (!this.state.injected && source.includes('UPDATE registrations SET')) {
      this.state.injected = true;
      await this.delegate.runAsync(
        `INSERT INTO registrations (
          id, event_id, entry_number, phone_e164, display_name,
          shared_contact_name, additional_guests, qr_token, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          'race-winner',
          firstEvent.id,
          99,
          '+33644444444',
          null,
          null,
          0,
          'race-winner-token',
          '2026-08-18T09:00:00.000Z',
          '2026-08-18T09:00:00.000Z',
        ],
      );
    }
    return this.delegate.runAsync(source, parameters);
  }

  getFirstAsync<T>(source: string, parameters: SqlParameters = []): Promise<T | null> {
    return this.delegate.getFirstAsync<T>(source, parameters);
  }

  getAllAsync<T>(source: string, parameters: SqlParameters = []): Promise<T[]> {
    return this.delegate.getAllAsync<T>(source, parameters);
  }

  withExclusiveTransactionAsync(task: (database: SqlDatabase) => Promise<void>): Promise<void> {
    return this.delegate.withExclusiveTransactionAsync((transaction) =>
      task(new DuplicateOnUpdateDatabase(transaction, this.state)),
    );
  }
}

class FailEventClosureDatabase implements SqlDatabase {
  constructor(private readonly delegate: SqlDatabase) {}

  execAsync(source: string): Promise<void> {
    return this.delegate.execAsync(source);
  }

  runAsync(source: string, parameters: SqlParameters = []): Promise<SqlRunResult> {
    if (source.includes("SET status = 'closed'")) {
      throw new Error('simulated event update failure');
    }
    return this.delegate.runAsync(source, parameters);
  }

  getFirstAsync<T>(source: string, parameters: SqlParameters = []): Promise<T | null> {
    return this.delegate.getFirstAsync<T>(source, parameters);
  }

  getAllAsync<T>(source: string, parameters: SqlParameters = []): Promise<T[]> {
    return this.delegate.getAllAsync<T>(source, parameters);
  }

  withExclusiveTransactionAsync(task: (database: SqlDatabase) => Promise<void>): Promise<void> {
    return this.delegate.withExclusiveTransactionAsync((transaction) =>
      task(new FailEventClosureDatabase(transaction)),
    );
  }
}

const firstEvent: CreateEventInput = {
  id: 'event-1',
  name: 'Anniversaire de Léa',
  startsAt: '2026-09-12T18:30:00.000Z',
  location: 'Paris',
  capacity: 50,
  status: 'upcoming',
  createdAt: '2026-08-17T10:00:00.000Z',
  updatedAt: '2026-08-17T10:00:00.000Z',
};

const secondEvent: CreateEventInput = {
  ...firstEvent,
  id: 'event-2',
  name: 'Fête de quartier',
};

const baseInput: CreateRegistrationInput = {
  id: 'r1',
  eventId: firstEvent.id,
  phoneE164: '+33611111111',
  displayName: 'Alice',
  sharedContactName: null,
  additionalGuests: 0,
  arrivalTime: null,
  qrToken: 'qr-token-1',
  createdAt: '2026-08-17T10:05:00.000Z',
  updatedAt: '2026-08-17T10:05:00.000Z',
};

describe('PartyPlannerRepository transactions', () => {
  let database: TestDatabase;
  let repo: ReturnType<typeof createPartyPlannerRepository>;

  beforeEach(async () => {
    database = new TestDatabase();
    await migrateDatabase(database);
    repo = createPartyPlannerRepository(database);
    await repo.createEvent(firstEvent);
    await repo.createEvent(secondEvent);
    await database.runAsync(
      `UPDATE settings SET
        backup_generation = 0,
        backup_status = 'disabled',
        backup_claim_owner = NULL,
        backup_claim_generation = NULL,
        backup_claim_expires_at = NULL
      WHERE id = ?`,
      [1],
    );
  });

  afterEach(() => {
    database.close();
  });

  test('allocates sequential entry numbers independently for each event', async () => {
    await expect(repo.createRegistration(baseInput)).resolves.toMatchObject({ entryNumber: 1 });
    await expect(
      repo.createRegistration({
        ...baseInput,
        id: 'r2',
        phoneE164: '+33622222222',
        qrToken: 'qr-token-2',
      }),
    ).resolves.toMatchObject({ entryNumber: 2 });
    await expect(
      repo.createRegistration({
        ...baseInput,
        id: 'r3',
        eventId: secondEvent.id,
        qrToken: 'qr-token-3',
      }),
    ).resolves.toMatchObject({ entryNumber: 1 });
  });

  test('rejects a duplicate normalized phone with the existing registration id', async () => {
    await repo.createRegistration(baseInput);

    await expect(
      repo.createRegistration({
        ...baseInput,
        id: 'r2',
        displayName: 'Autre Alice',
        qrToken: 'qr-token-2',
      }),
    ).rejects.toEqual({ code: 'DUPLICATE_REGISTRATION', registrationId: 'r1' });
  });

  test('upserts selected phone blocks and closes the event in one transaction', async () => {
    await repo.createRegistration(baseInput);
    await repo.upsertBlocks([{
      phoneE164: '+33611111111',
      explanation: 'Ancienne explication',
      sourceEventId: secondEvent.id,
      blockedAt: '2026-07-01T10:00:00.000Z',
    }]);

    await expect(repo.closeEventWithBlocks({
      eventId: firstEvent.id,
      selectedRegistrationIds: [baseInput.id],
      expectedCount: 1,
      explanation: 'Absence non signalée',
      updatedAt: '2026-09-12T23:00:00.000Z',
    })).resolves.toMatchObject({
      kind: 'closed',
      event: {
        id: firstEvent.id,
        status: 'closed',
        updatedAt: '2026-09-12T23:00:00.000Z',
      },
      blocks: [{
        phoneE164: '+33611111111',
        explanation: 'Absence non signalée',
        sourceEventId: firstEvent.id,
        blockedAt: '2026-09-12T23:00:00.000Z',
      }],
    });
    await expect(repo.listBlocks()).resolves.toEqual([{
      phoneE164: '+33611111111',
      explanation: 'Absence non signalée',
      sourceEventId: firstEvent.id,
      blockedAt: '2026-09-12T23:00:00.000Z',
    }]);
  });

  test('rolls back phone blocks when event closure fails', async () => {
    await repo.createRegistration(baseInput);
    const failingRepository = createPartyPlannerRepository(
      new FailEventClosureDatabase(database),
    );

    await expect(failingRepository.closeEventWithBlocks({
      eventId: firstEvent.id,
      selectedRegistrationIds: [baseInput.id],
      expectedCount: 1,
      explanation: null,
      updatedAt: '2026-09-12T23:00:00.000Z',
    })).rejects.toEqual({
      code: 'CONSTRAINT',
      message: 'Unable to close event',
    });
    await expect(repo.listBlocks()).resolves.toEqual([]);
    await expect(repo.getEvent(firstEvent.id)).resolves.toMatchObject({ status: 'upcoming' });
  });

  test('returns a typed stale selection without writes when a selected guest has checked in', async () => {
    await repo.createRegistration(baseInput);
    await repo.setAttendance({
      registrationId: baseInput.id,
      checkedInAt: '2026-09-12T22:59:00.000Z',
      method: 'entry_number',
    });

    await expect(repo.closeEventWithBlocks({
      eventId: firstEvent.id,
      selectedRegistrationIds: [baseInput.id],
      expectedCount: 1,
      explanation: 'Absence non signalée',
      updatedAt: '2026-09-12T23:00:00.000Z',
    })).resolves.toEqual({ kind: 'stale-selection' });
    await expect(repo.listBlocks()).resolves.toEqual([]);
    await expect(repo.getEvent(firstEvent.id)).resolves.toMatchObject({ status: 'upcoming' });
  });

  test('returns a typed stale selection without writes when a selected registration was deleted', async () => {
    await repo.createRegistration(baseInput);
    await repo.deleteRegistration(baseInput.id);

    await expect(repo.closeEventWithBlocks({
      eventId: firstEvent.id,
      selectedRegistrationIds: [baseInput.id],
      expectedCount: 1,
      explanation: null,
      updatedAt: '2026-09-12T23:00:00.000Z',
    })).resolves.toEqual({ kind: 'stale-selection' });
    await expect(repo.listBlocks()).resolves.toEqual([]);
    await expect(repo.getEvent(firstEvent.id)).resolves.toMatchObject({ status: 'upcoming' });
  });

  test('does not reuse an entry number after its registration is deleted', async () => {
    const registration = await repo.createRegistration(baseInput);
    await repo.deleteRegistration(registration.id);

    await expect(
      repo.createRegistration({
        ...baseInput,
        id: 'r2',
        phoneE164: '+33622222222',
        qrToken: 'qr-token-2',
      }),
    ).resolves.toMatchObject({ entryNumber: 2 });
  });

  test('keeps one attendance record and preserves the original check-in', async () => {
    await repo.createRegistration(baseInput);

    await expect(
      repo.setAttendance({
        registrationId: baseInput.id,
        checkedInAt: '2026-09-12T18:25:00.000Z',
        method: 'qr',
      }),
    ).resolves.toEqual({
      attendance: {
        registrationId: baseInput.id,
        checkedInAt: '2026-09-12T18:25:00.000Z',
        method: 'qr',
      },
      inserted: true,
    });
    await expect(
      repo.setAttendance({
        registrationId: baseInput.id,
        checkedInAt: '2026-09-12T18:30:00.000Z',
        method: 'entry_number',
      }),
    ).resolves.toEqual({
      attendance: {
        registrationId: baseInput.id,
        checkedInAt: '2026-09-12T18:25:00.000Z',
        method: 'qr',
      },
      inserted: false,
    });
    await expect(repo.getAttendance(baseInput.id)).resolves.toEqual({
      registrationId: baseInput.id,
      checkedInAt: '2026-09-12T18:25:00.000Z',
      method: 'qr',
    });
    await expect(repo.getAttendance('missing-registration')).resolves.toBeNull();

    await expect(
      database.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) AS count FROM attendance WHERE registration_id = ?',
        [baseInput.id],
      ),
    ).resolves.toEqual({ count: 1 });
  });

  test('atomically restores every backup table and resumes entry numbering', async () => {
    const sourceRegistration = await repo.createRegistration(baseInput);
    await repo.setAttendance({
      registrationId: sourceRegistration.id,
      checkedInAt: '2026-09-12T18:25:00.000Z',
      method: 'qr',
    });
    await repo.upsertBlocks([{
      phoneE164: '+33699999999',
      explanation: 'Absence',
      sourceEventId: firstEvent.id,
      blockedAt: '2026-09-13T08:00:00.000Z',
    }]);
    const data = await repo.exportBackupData();
    data.events = data.events.filter((event) => event.id === firstEvent.id);

    await expect(repo.restoreBackupData(data)).resolves.toEqual({
      events: 1,
      registrations: 1,
      attendance: 1,
      blockedPhones: 1,
    });
    await expect(repo.getEvent(secondEvent.id)).resolves.toBeNull();
    await expect(repo.getAttendance(baseInput.id)).resolves.toMatchObject({ method: 'qr' });
    await expect(repo.listBlocks()).resolves.toHaveLength(1);
    await expect(repo.createRegistration({
      ...baseInput,
      id: 'r-after-restore',
      phoneE164: '+33622222222',
      qrToken: 'qr-after-restore',
    })).resolves.toMatchObject({ entryNumber: 2 });
  });

  test('rolls back an invalid restore before replacing live tables', async () => {
    await repo.createRegistration(baseInput);
    const before = await repo.exportBackupData();
    const invalid = {
      ...before,
      registrations: before.registrations.map((registration) => ({
        ...registration,
        eventId: 'missing-event',
      })),
    };

    await expect(repo.restoreBackupData(invalid)).rejects.toEqual({
      code: 'CONSTRAINT',
      message: 'Unable to restore backup',
    });
    await expect(repo.exportBackupData()).resolves.toEqual(before);
  });

  test('creates, gets, and lists event records in start-date order', async () => {
    await expect(repo.getEvent(firstEvent.id)).resolves.toEqual(firstEvent);
    await expect(repo.getEvent('missing-event')).resolves.toBeNull();
    await expect(repo.listEvents()).resolves.toEqual([firstEvent, secondEvent]);
  });

  test('updates a registration and supports event, number, and QR lookups', async () => {
    const first = await repo.createRegistration(baseInput);
    const second = await repo.createRegistration({
      ...baseInput,
      id: 'r2',
      phoneE164: '+33622222222',
      qrToken: 'qr-token-2',
    });

    await expect(
      repo.updateRegistration({
        id: first.id,
        phoneE164: '+33633333333',
        displayName: 'Alice Martin',
        sharedContactName: 'Alice M.',
        additionalGuests: 2,
        arrivalTime: '19:45',
        qrToken: 'qr-token-updated',
        updatedAt: '2026-08-18T09:00:00.000Z',
      }),
    ).resolves.toEqual({
      ...first,
      phoneE164: '+33633333333',
      displayName: 'Alice Martin',
      sharedContactName: 'Alice M.',
      additionalGuests: 2,
      arrivalTime: '19:45',
      qrToken: 'qr-token-updated',
      updatedAt: '2026-08-18T09:00:00.000Z',
    });
    await expect(repo.listRegistrations(firstEvent.id)).resolves.toEqual([
      {
        ...first,
        phoneE164: '+33633333333',
        displayName: 'Alice Martin',
        sharedContactName: 'Alice M.',
        additionalGuests: 2,
        arrivalTime: '19:45',
        qrToken: 'qr-token-updated',
        updatedAt: '2026-08-18T09:00:00.000Z',
      },
      second,
    ]);
    await expect(repo.findRegistrationByNumber(firstEvent.id, 2)).resolves.toEqual(second);
    await expect(repo.findRegistrationByNumber(firstEvent.id, 99)).resolves.toBeNull();
    await expect(repo.findRegistrationByQrToken('qr-token-updated')).resolves.toEqual({
      ...first,
      phoneE164: '+33633333333',
      displayName: 'Alice Martin',
      sharedContactName: 'Alice M.',
      additionalGuests: 2,
      arrivalTime: '19:45',
      qrToken: 'qr-token-updated',
      updatedAt: '2026-08-18T09:00:00.000Z',
    });
    await expect(repo.findRegistrationByQrToken('missing-token')).resolves.toBeNull();
  });

  test('maps an update unique-conflict loser to the existing registration id atomically', async () => {
    await repo.createRegistration(baseInput);
    const raceRepository = createPartyPlannerRepository(new DuplicateOnUpdateDatabase(database));

    await expect(
      raceRepository.updateRegistration({
        id: baseInput.id,
        phoneE164: '+33644444444',
        displayName: 'Alice',
        sharedContactName: null,
        additionalGuests: 0,
        arrivalTime: null,
        qrToken: baseInput.qrToken,
        updatedAt: '2026-08-18T09:00:00.000Z',
      }),
    ).rejects.toEqual({
      code: 'DUPLICATE_REGISTRATION',
      registrationId: 'race-winner',
    });
  });

  test('returns typed not-found errors for missing mutable records', async () => {
    await expect(
      repo.updateRegistration({
        id: 'missing-registration',
        phoneE164: '+33699999999',
        displayName: null,
        sharedContactName: null,
        additionalGuests: 0,
        arrivalTime: null,
        qrToken: 'missing-qr',
        updatedAt: '2026-08-18T09:00:00.000Z',
      }),
    ).rejects.toEqual({ code: 'NOT_FOUND' });
    await expect(repo.deleteRegistration('missing-registration')).rejects.toEqual({
      code: 'NOT_FOUND',
    });
    await expect(
      repo.setAttendance({
        registrationId: 'missing-registration',
        checkedInAt: '2026-09-12T18:30:00.000Z',
        method: 'qr',
      }),
    ).rejects.toEqual({ code: 'NOT_FOUND' });
    await expect(repo.removeBlock('+33699999999')).rejects.toEqual({ code: 'NOT_FOUND' });
  });

  test('clears attendance so a later check-in becomes the active record', async () => {
    await repo.createRegistration(baseInput);
    await repo.setAttendance({
      registrationId: baseInput.id,
      checkedInAt: '2026-09-12T18:25:00.000Z',
      method: 'qr',
    });

    await repo.clearAttendance(baseInput.id);

    await expect(
      repo.setAttendance({
        registrationId: baseInput.id,
        checkedInAt: '2026-09-12T18:30:00.000Z',
        method: 'entry_number',
      }),
    ).resolves.toEqual({
      attendance: {
        registrationId: baseInput.id,
        checkedInAt: '2026-09-12T18:30:00.000Z',
        method: 'entry_number',
      },
      inserted: true,
    });
  });

  test('upserts, lists, and removes blocked phones', async () => {
    await expect(
      repo.upsertBlocks([
        {
          phoneE164: '+33611111111',
          explanation: 'Absent sans prévenir',
          sourceEventId: firstEvent.id,
          blockedAt: '2026-09-13T08:00:00.000Z',
        },
        {
          phoneE164: '+33622222222',
          explanation: null,
          sourceEventId: null,
          blockedAt: '2026-09-13T09:00:00.000Z',
        },
      ]),
    ).resolves.toHaveLength(2);
    await expect(
      repo.upsertBlocks([
        {
          phoneE164: '+33611111111',
          explanation: 'Explication corrigée',
          sourceEventId: secondEvent.id,
          blockedAt: '2026-09-13T10:00:00.000Z',
        },
      ]),
    ).resolves.toEqual([
      {
        phoneE164: '+33611111111',
        explanation: 'Explication corrigée',
        sourceEventId: secondEvent.id,
        blockedAt: '2026-09-13T10:00:00.000Z',
      },
    ]);
    await expect(repo.listBlocks()).resolves.toEqual([
      {
        phoneE164: '+33611111111',
        explanation: 'Explication corrigée',
        sourceEventId: secondEvent.id,
        blockedAt: '2026-09-13T10:00:00.000Z',
      },
      {
        phoneE164: '+33622222222',
        explanation: null,
        sourceEventId: null,
        blockedAt: '2026-09-13T09:00:00.000Z',
      },
    ]);

    await repo.removeBlock('+33611111111');

    await expect(repo.listBlocks()).resolves.toEqual([
      {
        phoneE164: '+33622222222',
        explanation: null,
        sourceEventId: null,
        blockedAt: '2026-09-13T09:00:00.000Z',
      },
    ]);
  });

  test('updates only a block explanation and preserves current provenance', async () => {
    await repo.upsertBlocks([{
      phoneE164: '+33611111111',
      explanation: 'Ancienne explication',
      sourceEventId: secondEvent.id,
      blockedAt: '2026-10-01T10:00:00.000Z',
    }]);

    await expect(repo.updateBlockExplanation(
      '+33611111111',
      'Nouvelle explication',
    )).resolves.toEqual({
      phoneE164: '+33611111111',
      explanation: 'Nouvelle explication',
      sourceEventId: secondEvent.id,
      blockedAt: '2026-10-01T10:00:00.000Z',
    });
  });

  test('reads defaults and persists partial settings updates including nullable values', async () => {
    await expect(repo.getSettings()).resolves.toEqual({
      defaultCountry: 'FR',
      contactLookupEnabled: false,
      invitationMessageTemplate: '',
      blockExplanationMessageTemplate: '',
      backupFolderUri: null,
      backupAccountEmail: null,
      backupInstallationId: null,
      backupRemoteFileId: null,
      backupRemoteRevision: null,
      backupConnectionState: 'disabled',
      lastSuccessfulBackupAt: null,
      backupStatus: 'disabled',
    });

    await expect(
      repo.updateSettings({
        defaultCountry: 'BE',
        contactLookupEnabled: true,
        invitationMessageTemplate: 'Invitation {eventName}',
        blockExplanationMessageTemplate: 'Message de blocage',
        backupFolderUri: 'content://drive/folder',
        backupAccountEmail: 'organisateur@gmail.com',
        backupInstallationId: 'installation-1',
        backupRemoteFileId: 'drive-file-1',
        backupRemoteRevision: 'revision-1',
        backupConnectionState: 'connected',
        lastSuccessfulBackupAt: '2026-08-18T11:00:00.000Z',
        backupStatus: 'up_to_date',
      }),
    ).resolves.toEqual({
      defaultCountry: 'BE',
      contactLookupEnabled: true,
      invitationMessageTemplate: 'Invitation {eventName}',
      blockExplanationMessageTemplate: 'Message de blocage',
      backupFolderUri: 'content://drive/folder',
      backupAccountEmail: 'organisateur@gmail.com',
      backupInstallationId: 'installation-1',
      backupRemoteFileId: 'drive-file-1',
      backupRemoteRevision: 'revision-1',
      backupConnectionState: 'connected',
      lastSuccessfulBackupAt: '2026-08-18T11:00:00.000Z',
      backupStatus: 'pending',
    });
    await expect(
      repo.updateSettings({ backupFolderUri: null, lastSuccessfulBackupAt: null }),
    ).resolves.toMatchObject({ backupFolderUri: null, lastSuccessfulBackupAt: null });
  });

  test('detects meaningful user data without treating settings as user data', async () => {
    await database.runAsync('DELETE FROM events');
    await expect(repo.hasMeaningfulUserData()).resolves.toBe(false);

    await repo.createEvent(firstEvent);

    await expect(repo.hasMeaningfulUserData()).resolves.toBe(true);
  });

  test('coordinates backup generations and claims with compare and swap semantics', async () => {
    await repo.updateSettings({
      backupFolderUri: 'content://drive/folder',
      backupStatus: 'up_to_date',
    });

    await expect(repo.markBackupPending()).resolves.toBe(1);
    await expect(repo.claimBackupWrite(
      'foreground',
      '2026-08-18T10:00:00.000Z',
      '2026-08-18T10:10:00.000Z',
    )).resolves.toEqual({
      generation: 1,
      treeUri: 'content://drive/folder',
    });

    await expect(repo.markBackupPending()).resolves.toBe(2);
    await expect(repo.claimBackupWrite(
      'background',
      '2026-08-18T10:01:00.000Z',
      '2026-08-18T10:11:00.000Z',
    )).resolves.toBeNull();
    await expect(repo.isBackupWriteCurrent('foreground', 1)).resolves.toBe(false);
    await expect(repo.completeBackupWrite(
      'foreground',
      1,
      '2026-08-18T10:02:00.000Z',
    )).resolves.toBe('pending');
    await expect(repo.getSettings()).resolves.toMatchObject({ backupStatus: 'pending' });

    await expect(repo.claimBackupWrite(
      'background',
      '2026-08-18T10:03:00.000Z',
      '2026-08-18T10:13:00.000Z',
    )).resolves.toEqual({
      generation: 2,
      treeUri: 'content://drive/folder',
    });
    await expect(repo.completeBackupWrite(
      'background',
      2,
      '2026-08-18T10:04:00.000Z',
    )).resolves.toBe('up_to_date');
    await expect(repo.getSettings()).resolves.toMatchObject({
      backupStatus: 'up_to_date',
      lastSuccessfulBackupAt: '2026-08-18T10:04:00.000Z',
    });
  });

  test('commits user data and its pending generation in the same SQLite statement', async () => {
    await repo.updateSettings({
      backupFolderUri: 'content://drive/folder',
      backupStatus: 'up_to_date',
    });

    await repo.createEvent({ ...firstEvent, id: 'event-atomic' });

    await expect(database.getFirstAsync<{
      backup_generation: number;
      backup_status: string;
    }>(
      'SELECT backup_generation, backup_status FROM settings WHERE id = ?',
      [1],
    )).resolves.toEqual({ backup_generation: 1, backup_status: 'pending' });
  });

  test('rolls back user data when the in transaction backup marker fails', async () => {
    await repo.updateSettings({
      backupFolderUri: 'content://drive/folder',
      backupStatus: 'up_to_date',
    });
    await database.execAsync(`
      CREATE TEMP TRIGGER fail_backup_marker
      BEFORE UPDATE OF backup_generation ON settings
      BEGIN
        SELECT RAISE(ABORT, 'simulated marker crash');
      END;
    `);

    await expect(repo.createEvent({ ...firstEvent, id: 'event-crash' })).rejects.toEqual({
      code: 'CONSTRAINT',
      message: 'Unable to create event',
    });

    await expect(repo.getEvent('event-crash')).resolves.toBeNull();
    await expect(database.getFirstAsync<{
      backup_generation: number;
      backup_status: string;
    }>(
      'SELECT backup_generation, backup_status FROM settings WHERE id = ?',
      [1],
    )).resolves.toEqual({ backup_generation: 0, backup_status: 'up_to_date' });
  });

  test('rolls back restore when its in transaction backup marker fails', async () => {
    const data = await repo.exportBackupData();
    await repo.updateSettings({
      backupFolderUri: 'content://drive/folder',
      backupStatus: 'up_to_date',
    });
    await database.execAsync(`
      CREATE TEMP TRIGGER fail_restore_backup_marker
      BEFORE UPDATE OF backup_generation ON settings
      BEGIN
        SELECT RAISE(ABORT, 'simulated restore marker crash');
      END;
    `);

    await expect(repo.restoreBackupData(data)).rejects.toEqual({
      code: 'CONSTRAINT',
      message: 'Unable to restore backup',
    });

    await expect(repo.listEvents()).resolves.toHaveLength(2);
    await expect(database.getFirstAsync<{
      backup_generation: number;
      backup_status: string;
    }>(
      'SELECT backup_generation, backup_status FROM settings WHERE id = ?',
      [1],
    )).resolves.toEqual({ backup_generation: 0, backup_status: 'up_to_date' });
  });

  test('allows an expired backup claim to be recovered without releasing another owner', async () => {
    await repo.updateSettings({ backupFolderUri: 'content://drive/folder' });
    await repo.markBackupPending();
    await repo.claimBackupWrite(
      'stopped-worker',
      '2026-08-18T10:00:00.000Z',
      '2026-08-18T10:01:00.000Z',
    );

    await expect(repo.claimBackupWrite(
      'replacement-worker',
      '2026-08-18T10:01:01.000Z',
      '2026-08-18T10:11:01.000Z',
    )).resolves.toEqual({
      generation: 1,
      treeUri: 'content://drive/folder',
    });
    await expect(repo.failBackupWrite('stopped-worker', 1)).resolves.toBe('lost');
    await expect(repo.isBackupWriteCurrent('replacement-worker', 1)).resolves.toBe(true);
  });

  test('abandons a pre-write claim as pending without clobbering a replacement owner', async () => {
    await repo.updateSettings({
      backupFolderUri: 'content://drive/folder',
      backupStatus: 'pending',
    });
    await repo.markBackupPending();
    await repo.claimBackupWrite(
      'expired-worker',
      '2026-08-18T10:00:00.000Z',
      '2026-08-18T10:01:00.000Z',
    );

    await expect(repo.abandonBackupWrite('expired-worker', 1)).resolves.toBe('pending');
    await expect(repo.getSettings()).resolves.toMatchObject({ backupStatus: 'pending' });

    await repo.claimBackupWrite(
      'replacement-worker',
      '2026-08-18T10:01:01.000Z',
      '2026-08-18T10:11:01.000Z',
    );
    await expect(repo.abandonBackupWrite('expired-worker', 1)).resolves.toBe('lost');
    await expect(repo.isBackupWriteCurrent('replacement-worker', 1)).resolves.toBe(true);
    await expect(repo.completeBackupWrite(
      'replacement-worker',
      1,
      '2026-08-18T10:02:00.000Z',
    )).resolves.toBe('up_to_date');
    await expect(repo.abandonBackupWrite('expired-worker', 1)).resolves.toBe('lost');
    await expect(repo.getSettings()).resolves.toMatchObject({
      backupStatus: 'up_to_date',
      lastSuccessfulBackupAt: '2026-08-18T10:02:00.000Z',
    });
  });

  test('can run migration repeatedly without changing existing records', async () => {
    await repo.createRegistration(baseInput);

    await migrateDatabase(database);

    await expect(repo.getEvent(firstEvent.id)).resolves.toEqual(firstEvent);
    await expect(repo.listRegistrations(firstEvent.id)).resolves.toHaveLength(1);
  });

  test('upgrades a version one settings table with durable backup coordination', async () => {
    await database.execAsync(`
      DROP TRIGGER backup_events_insert;
      DROP TRIGGER backup_events_update;
      DROP TRIGGER backup_events_delete;
      DROP TRIGGER backup_registrations_insert;
      DROP TRIGGER backup_registrations_update;
      DROP TRIGGER backup_registrations_delete;
      DROP TRIGGER backup_attendance_insert;
      DROP TRIGGER backup_attendance_update;
      DROP TRIGGER backup_attendance_delete;
      DROP TRIGGER backup_blocked_phones_insert;
      DROP TRIGGER backup_blocked_phones_update;
      DROP TRIGGER backup_blocked_phones_delete;
      DROP TRIGGER backup_user_settings_update;
      ALTER TABLE registrations DROP COLUMN arrival_time;
      ALTER TABLE settings DROP COLUMN backup_connection_state;
      ALTER TABLE settings DROP COLUMN backup_remote_revision;
      ALTER TABLE settings DROP COLUMN backup_remote_file_id;
      ALTER TABLE settings DROP COLUMN backup_installation_id;
      ALTER TABLE settings DROP COLUMN backup_account_email;
      ALTER TABLE settings DROP COLUMN backup_claim_expires_at;
      ALTER TABLE settings DROP COLUMN backup_claim_generation;
      ALTER TABLE settings DROP COLUMN backup_claim_owner;
      ALTER TABLE settings DROP COLUMN backup_generation;
      UPDATE metadata SET value = '1' WHERE key = 'schema_version';
    `);

    await migrateDatabase(database);
    const upgraded = createPartyPlannerRepository(database);
    await upgraded.updateSettings({ backupFolderUri: 'content://drive/folder' });

    await expect(upgraded.markBackupPending()).resolves.toBe(1);
    await expect(upgraded.claimBackupWrite(
      'upgraded-worker',
      '2026-08-18T10:00:00.000Z',
      '2026-08-18T10:10:00.000Z',
    )).resolves.toMatchObject({ generation: 1 });
  });
});

describe('PartyPlannerRepository persistence', () => {
  test('keeps the app database usable after an exclusive transaction', async () => {
    let nativeConnectionClosed = false;
    const nativeDatabase = {
      execAsync: async () => {
        if (nativeConnectionClosed) throw new Error('native database is closed');
      },
      runAsync: async () => {
        if (nativeConnectionClosed) throw new Error('native database is closed');
        return { changes: 1, lastInsertRowId: 0 };
      },
      getFirstAsync: async () => {
        if (nativeConnectionClosed) throw new Error('native database is closed');
        return { value: 1 };
      },
      getAllAsync: async () => [],
      closeAsync: async () => {
        nativeConnectionClosed = true;
      },
    };
    const { openDatabaseAsync } = jest.requireMock('expo-sqlite') as {
      openDatabaseAsync: jest.Mock;
    };
    openDatabaseAsync.mockResolvedValue(nativeDatabase);

    try {
      const database = await openPartyPlannerDatabase('transaction-lifecycle.sqlite');
      await database.withExclusiveTransactionAsync(async (transaction) => {
        await transaction.runAsync('UPDATE settings SET contact_lookup_enabled = 1');
      });

      await expect(database.getFirstAsync('SELECT 1')).resolves.toEqual({ value: 1 });
    } finally {
      openDatabaseAsync.mockReset();
    }
  });

  test('serializes overlapping statements issued against the same database', async () => {
    let activeStatements = 0;
    let maximumActiveStatements = 0;
    const nativeDatabase = {
      execAsync: async () => undefined,
      runAsync: async () => ({ changes: 0, lastInsertRowId: 0 }),
      getFirstAsync: async () => {
        activeStatements += 1;
        maximumActiveStatements = Math.max(maximumActiveStatements, activeStatements);
        await new Promise((resolve) => setTimeout(resolve, 5));
        activeStatements -= 1;
        return null;
      },
      getAllAsync: async () => [],
      closeAsync: async () => undefined,
    };
    const { openDatabaseAsync } = jest.requireMock('expo-sqlite') as {
      openDatabaseAsync: jest.Mock;
    };
    openDatabaseAsync.mockResolvedValue(nativeDatabase);

    try {
      const database = await openPartyPlannerDatabase('serialized.sqlite');
      await Promise.all([
        database.getFirstAsync('SELECT 1'),
        database.getFirstAsync('SELECT 2'),
      ]);

      expect(maximumActiveStatements).toBe(1);
    } finally {
      openDatabaseAsync.mockReset();
    }
  });

  test('preserves records after a file-backed database is closed and reopened', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'partyplanner-db-'));
    const path = join(directory, 'partyplanner.sqlite');
    try {
      const firstDatabase = new TestDatabase(path);
      await migrateDatabase(firstDatabase);
      const firstRepository = createPartyPlannerRepository(firstDatabase);
      await firstRepository.createEvent(firstEvent);
      await firstRepository.createRegistration(baseInput);
      firstDatabase.close();

      const reopenedDatabase = new TestDatabase(path);
      await migrateDatabase(reopenedDatabase);
      const reopenedRepository = createPartyPlannerRepository(reopenedDatabase);
      await expect(reopenedRepository.getEvent(firstEvent.id)).resolves.toEqual(firstEvent);
      await expect(reopenedRepository.listRegistrations(firstEvent.id)).resolves.toEqual([
        { ...baseInput, entryNumber: 1 },
      ]);
      reopenedDatabase.close();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  test('enforces foreign keys during exclusive transactions', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'partyplanner-fk-'));
    const path = join(directory, 'partyplanner.sqlite');
    const connections: FakeExpoDatabase[] = [];
    const { openDatabaseAsync } = jest.requireMock('expo-sqlite') as {
      openDatabaseAsync: jest.Mock;
    };
    openDatabaseAsync.mockImplementation(async () => {
      const connection = new FakeExpoDatabase(path);
      connections.push(connection);
      return connection;
    });

    try {
      const expoDatabase = await openPartyPlannerDatabase('partyplanner.sqlite');
      await migrateDatabase(expoDatabase);
      const expoRepository = createPartyPlannerRepository(expoDatabase);
      await expoRepository.createEvent(firstEvent);

      await expect(
        expoRepository.upsertBlocks([
          {
            phoneE164: '+33655555555',
            explanation: null,
            sourceEventId: 'missing-event',
            blockedAt: '2026-09-13T10:00:00.000Z',
          },
        ]),
      ).rejects.toEqual({
        code: 'CONSTRAINT',
        message: 'Unable to update blocked phones',
      });
      await expect(expoRepository.listBlocks()).resolves.toEqual([]);
    } finally {
      await Promise.all(connections.map((connection) => connection.closeAsync()));
      openDatabaseAsync.mockReset();
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
