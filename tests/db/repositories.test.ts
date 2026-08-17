/// <reference types="node" />

import { DatabaseSync } from 'node:sqlite';

import type { SqlDatabase, SqlParameters, SqlRunResult } from '@/db/client';
import { migrateDatabase } from '@/db/migrations';
import { createPartyPlannerRepository } from '@/db/repositories';
import type { CreateEventInput, CreateRegistrationInput } from '@/domain/types';

class TestDatabase implements SqlDatabase {
  private readonly database = new DatabaseSync(':memory:');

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
      registrationId: baseInput.id,
      checkedInAt: '2026-09-12T18:25:00.000Z',
      method: 'qr',
    });
    await expect(
      repo.setAttendance({
        registrationId: baseInput.id,
        checkedInAt: '2026-09-12T18:30:00.000Z',
        method: 'entry_number',
      }),
    ).resolves.toEqual({
      registrationId: baseInput.id,
      checkedInAt: '2026-09-12T18:25:00.000Z',
      method: 'qr',
    });

    await expect(
      database.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) AS count FROM attendance WHERE registration_id = ?',
        [baseInput.id],
      ),
    ).resolves.toEqual({ count: 1 });
  });
});
