import {
  BackupService,
  createBackupAwareRepository,
} from '@/backup/backupService';
import type {
  BackupDestination,
  RecoveryFile,
  RestoreFile,
} from '@/backup/destination';
import { exportBackup } from '@/backup/format';
import type { UpdateSettingsInput } from '@/domain/types';

import {
  completedSettings,
  makeEvent,
  TestRepository,
} from '../components/test-repository';

class FakeDestination implements BackupDestination {
  treeUri: string | null = 'content://drive/folder';
  restoreFile: RestoreFile | null = null;
  restoreContent = '';
  writes: { treeUri: string; fileName: string; content: string }[] = [];
  recoveryFiles: RecoveryFile[] = [];
  latestFiles: (RecoveryFile & { content: string })[] = [];
  deletedUris: string[] = [];
  writeError: unknown = null;
  writeGate: Promise<void> | null = null;
  writeGatePrefix: string | null = null;
  persistedListGate: Promise<void> | null = null;
  releasedTrees: string[] = [];
  persistedTreeUris: string[] = ['content://drive/folder'];
  releaseFailures = new Set<string>();
  chooseTreeCalls = 0;

  async chooseTree(): Promise<string | null> {
    this.chooseTreeCalls += 1;
    if (this.treeUri && !this.persistedTreeUris.includes(this.treeUri)) {
      this.persistedTreeUris.push(this.treeUri);
    }
    return this.treeUri;
  }

  async listPersistedTreeUris(): Promise<string[]> {
    if (this.persistedListGate) {
      const gate = this.persistedListGate;
      this.persistedListGate = null;
      await gate;
    }
    return [...this.persistedTreeUris];
  }

  async hasAccess(): Promise<boolean> {
    return true;
  }

  async writeAtomic(treeUri: string, fileName: string, content: string): Promise<void> {
    if (this.writeError) throw this.writeError;
    if (this.writeGate && (!this.writeGatePrefix || fileName.startsWith(this.writeGatePrefix))) {
      const gate = this.writeGate;
      this.writeGate = null;
      await gate;
    }
    this.writes.push({ treeUri, fileName, content });
    if (fileName.startsWith('partyplanner-latest-')) {
      const uri = `${treeUri}/${fileName}`;
      this.latestFiles = this.latestFiles.filter((file) => file.uri !== uri);
      this.latestFiles.push({ uri, name: fileName, modifiedAt: Date.now(), content });
    }
  }

  async listRecoveryFiles(): Promise<RecoveryFile[]> {
    return [...this.recoveryFiles];
  }

  async listLatestFiles(): Promise<RecoveryFile[]> {
    return this.latestFiles.map(({ content: _content, ...file }) => file);
  }

  async deleteFile(_treeUri: string, fileUri: string): Promise<void> {
    this.deletedUris.push(fileUri);
    this.recoveryFiles = this.recoveryFiles.filter((file) => file.uri !== fileUri);
    this.latestFiles = this.latestFiles.filter((file) => file.uri !== fileUri);
  }

  async readFile(): Promise<string> {
    return this.restoreContent;
  }

  async chooseRestoreFile(): Promise<RestoreFile | null> {
    return this.restoreFile;
  }

  async releaseTree(treeUri: string): Promise<void> {
    if (this.releaseFailures.has(treeUri)) {
      throw { code: 'PROVIDER_UNAVAILABLE', message: 'release unavailable' };
    }
    this.releasedTrees.push(treeUri);
    this.persistedTreeUris = this.persistedTreeUris.filter((uri) => uri !== treeUri);
  }

  logicalLatestContent(): string | null {
    return this.latestFiles
      .slice()
      .sort((left, right) => right.name.localeCompare(left.name))[0]?.content ?? null;
  }
}

function enabledRepository() {
  return new TestRepository({
    events: [makeEvent()],
    settings: {
      ...completedSettings,
      backupFolderUri: 'content://drive/folder',
      backupStatus: 'up_to_date',
    },
  });
}

describe('BackupService', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('coalesces successful mutations within five seconds into one backup', async () => {
    const repository = enabledRepository();
    const destination = new FakeDestination();
    const service = new BackupService({
      repository,
      destination,
      now: () => '2026-08-18T10:00:00.000Z',
      initialStatus: { state: 'up_to_date', lastSuccessfulAt: null, errorCode: null },
    });

    service.schedule();
    await jest.advanceTimersByTimeAsync(2_000);
    service.schedule();
    await jest.advanceTimersByTimeAsync(4_999);
    expect(destination.writes).toHaveLength(0);

    await jest.advanceTimersByTimeAsync(1);
    expect(destination.writes).toHaveLength(2);
    expect(destination.writes.map((write) => write.fileName)).toEqual([
      'partyplanner-recovery-20260818T100000000Z.json',
      'partyplanner-latest-00000000000000000002.json',
    ]);
  });

  test('cloud failure never rejects the completed local mutation and becomes retryable', async () => {
    const repository = enabledRepository();
    const destination = new FakeDestination();
    destination.writeError = { code: 'WRITE_FAILED', message: 'hors ligne' };
    const service = new BackupService({
      repository,
      destination,
      initialStatus: { state: 'up_to_date', lastSuccessfulAt: null, errorCode: null },
    });
    const wrapped = createBackupAwareRepository(repository, () => service.schedule(true));

    await expect(wrapped.createEvent(makeEvent({ id: 'event-2' }))).resolves.toMatchObject({
      id: 'event-2',
    });
    await jest.advanceTimersByTimeAsync(5_000);
    expect(service.getStatus().state).toBe('failed');
    expect(repository.events.map((event) => event.id)).toContain('event-2');

    destination.writeError = null;
    await service.retry();
    expect(service.getStatus().state).toBe('up_to_date');
    expect(destination.writes).toHaveLength(2);
  });

  test('retains only the five newest timestamped recovery files', async () => {
    const repository = enabledRepository();
    const destination = new FakeDestination();
    destination.recoveryFiles = Array.from({ length: 7 }, (_, index) => ({
      uri: `content://drive/recovery-${index + 1}`,
      name: `partyplanner-recovery-202608${String(index + 1).padStart(2, '0')}T100000000Z.json`,
      modifiedAt: index + 1,
    }));
    const service = new BackupService({ repository, destination });

    await service.flush();

    expect(destination.deletedUris.sort()).toEqual([
      'content://drive/recovery-1',
      'content://drive/recovery-2',
    ]);
  });

  test('releases the old persisted grant after changing the backup folder', async () => {
    const repository = enabledRepository();
    const destination = new FakeDestination();
    destination.treeUri = 'content://drive/new-folder';
    const service = new BackupService({
      repository,
      destination,
      initialStatus: { state: 'up_to_date', lastSuccessfulAt: null, errorCode: null },
    });

    await expect(service.chooseFolder()).resolves.toBe(true);

    expect(repository.settings.backupFolderUri).toBe('content://drive/new-folder');
    expect(destination.releasedTrees).toEqual(['content://drive/folder']);
  });

  test('releases a newly granted tree when persisting it fails', async () => {
    class FailingFolderRepository extends TestRepository {
      override async updateSettings(input: UpdateSettingsInput) {
        if (input.backupFolderUri === 'content://drive/new-folder') {
          throw new Error('database unavailable');
        }
        return super.updateSettings(input);
      }
    }
    const repository = new FailingFolderRepository({
      events: [makeEvent()],
      settings: {
        ...completedSettings,
        backupFolderUri: 'content://drive/folder',
        backupStatus: 'up_to_date',
      },
    });
    const destination = new FakeDestination();
    destination.treeUri = 'content://drive/new-folder';
    const service = new BackupService({
      repository,
      destination,
      initialStatus: { state: 'up_to_date', lastSuccessfulAt: null, errorCode: null },
    });

    await expect(service.chooseFolder()).rejects.toThrow('database unavailable');

    expect(repository.settings.backupFolderUri).toBe('content://drive/folder');
    expect(destination.releasedTrees).toEqual(['content://drive/new-folder']);
  });

  test('retains a committed folder grant when the settings read after persistence fails', async () => {
    class CommitThenReadFailureRepository extends TestRepository {
      failSettingsReads = false;

      override async getSettings() {
        if (this.failSettingsReads) throw new Error('settings read unavailable');
        return super.getSettings();
      }

      override async updateSettings(input: UpdateSettingsInput) {
        const settings = await super.updateSettings(input);
        if (input.backupFolderUri === 'content://drive/new-folder') {
          this.failSettingsReads = true;
          return this.getSettings();
        }
        return settings;
      }
    }
    const repository = new CommitThenReadFailureRepository({
      events: [makeEvent()],
      settings: {
        ...completedSettings,
        backupFolderUri: 'content://drive/folder',
        backupStatus: 'up_to_date',
      },
    });
    const destination = new FakeDestination();
    destination.treeUri = 'content://drive/new-folder';
    const service = new BackupService({
      repository,
      destination,
      initialStatus: { state: 'up_to_date', lastSuccessfulAt: null, errorCode: null },
    });

    await expect(service.chooseFolder()).rejects.toThrow('settings read unavailable');

    expect(repository.settings.backupFolderUri).toBe('content://drive/new-folder');
    expect(destination.persistedTreeUris).toEqual([
      'content://drive/folder',
      'content://drive/new-folder',
    ]);
    expect(destination.releasedTrees).toEqual([]);

    repository.failSettingsReads = false;
    await service.reconcilePersistedGrants();

    expect(destination.persistedTreeUris).toEqual(['content://drive/new-folder']);
    expect(destination.releasedTrees).toEqual(['content://drive/folder']);
  });

  test('reconciles stale persisted grants after a crash and retries release failures', async () => {
    const repository = enabledRepository();
    const destination = new FakeDestination();
    destination.persistedTreeUris = [
      'content://drive/folder',
      'content://drive/abandoned-folder',
    ];
    destination.releaseFailures.add('content://drive/abandoned-folder');
    const service = new BackupService({
      repository,
      destination,
      initialStatus: { state: 'up_to_date', lastSuccessfulAt: null, errorCode: null },
    });

    await service.reconcilePersistedGrants();
    expect(destination.persistedTreeUris).toContain('content://drive/abandoned-folder');

    destination.releaseFailures.clear();
    await service.reconcilePersistedGrants();
    expect(destination.persistedTreeUris).toEqual(['content://drive/folder']);
    expect(destination.releasedTrees).toEqual(['content://drive/abandoned-folder']);
  });

  test('serializes deferred startup reconciliation with a folder change across services', async () => {
    const repository = enabledRepository();
    const destination = new FakeDestination();
    destination.treeUri = 'content://drive/folder-b';
    let releaseStartupList: (() => void) | undefined;
    destination.persistedListGate = new Promise<void>((resolve) => {
      releaseStartupList = resolve;
    });
    const startupService = new BackupService({ repository, destination });
    const settingsService = new BackupService({
      repository,
      destination,
      initialStatus: { state: 'up_to_date', lastSuccessfulAt: null, errorCode: null },
    });

    const startupReconciliation = startupService.reconcilePersistedGrants();
    for (let index = 0; index < 20 && destination.persistedListGate !== null; index += 1) {
      await Promise.resolve();
    }
    expect(destination.persistedListGate).toBeNull();

    const folderChange = settingsService.chooseFolder();
    for (let index = 0; index < 20; index += 1) await Promise.resolve();
    const changeWaitedForReconciliation = destination.chooseTreeCalls === 0;
    releaseStartupList?.();
    await Promise.all([startupReconciliation, folderChange]);

    expect(changeWaitedForReconciliation).toBe(true);
    expect(repository.settings.backupFolderUri).toBe('content://drive/folder-b');
    expect(destination.persistedTreeUris).toEqual(['content://drive/folder-b']);
    expect(destination.releasedTrees).toEqual(['content://drive/folder']);
  });

  test('preserves provider unavailable as the structured failure classification', async () => {
    const repository = enabledRepository();
    const destination = new FakeDestination();
    destination.writeError = {
      code: 'PROVIDER_UNAVAILABLE',
      message: 'Fournisseur hors ligne',
    };
    const service = new BackupService({
      repository,
      destination,
      initialStatus: { state: 'pending', lastSuccessfulAt: null, errorCode: null },
    });

    await service.flush();

    expect(service.getStatus()).toMatchObject({
      state: 'failed',
      errorCode: 'PROVIDER_UNAVAILABLE',
    });
  });

  test('successful restore is atomic at the repository boundary and schedules a fresh backup', async () => {
    const source = enabledRepository();
    source.events.push(makeEvent({ id: 'restored-event', name: 'Données restaurées' }));
    const destination = new FakeDestination();
    destination.restoreFile = {
      uri: 'content://drive/selected-backup',
      name: 'partyplanner-latest.json',
    };
    destination.restoreContent = await exportBackup(source, '2026-08-18T10:00:00.000Z');
    const target = enabledRepository();
    const service = new BackupService({
      repository: target,
      destination,
      initialStatus: { state: 'up_to_date', lastSuccessfulAt: null, errorCode: null },
    });

    await expect(service.restore()).resolves.toMatchObject({ events: 2 });
    expect(target.events.map((event) => event.id)).toContain('restored-event');
    expect(service.getStatus().state).toBe('pending');
    expect(destination.writes).toHaveLength(0);

    await jest.advanceTimersByTimeAsync(5_000);
    expect(destination.writes).toHaveLength(2);
  });

  test('keeps a mutation scheduled when its debounce expires during an in flight write', async () => {
    const repository = enabledRepository();
    const destination = new FakeDestination();
    let releaseWrite: (() => void) | undefined;
    destination.writeGate = new Promise<void>((resolve) => {
      releaseWrite = resolve;
    });
    const service = new BackupService({
      repository,
      destination,
      initialStatus: { state: 'up_to_date', lastSuccessfulAt: null, errorCode: null },
    });

    const firstFlush = service.flush();
    for (let index = 0; index < 20 && destination.writeGate !== null; index += 1) {
      await Promise.resolve();
    }
    expect(destination.writeGate).toBeNull();
    service.schedule();
    await jest.advanceTimersByTimeAsync(5_000);
    releaseWrite?.();
    await firstFlush;
    expect(service.getStatus().state).toBe('pending');

    await jest.advanceTimersByTimeAsync(5_000);
    expect(destination.writes).toHaveLength(3);
    expect(destination.writes.filter((write) => (
      write.fileName.startsWith('partyplanner-latest-')
    ))).toHaveLength(1);
    expect(service.getStatus().state).toBe('up_to_date');
  });

  test('serializes pending and successful status persistence in operation order', async () => {
    let releasePending: (() => void) | undefined;
    let successfulStatusStarted = false;
    const pendingGate = new Promise<void>((resolve) => {
      releasePending = resolve;
    });
    class DelayedStatusRepository extends TestRepository {
      override async updateSettings(input: UpdateSettingsInput) {
        if (input.backupStatus === 'pending') await pendingGate;
        if (input.backupStatus === 'up_to_date') successfulStatusStarted = true;
        return super.updateSettings(input);
      }
    }
    const repository = new DelayedStatusRepository({
      events: [makeEvent()],
      settings: {
        ...completedSettings,
        backupFolderUri: 'content://drive/folder',
        backupStatus: 'up_to_date',
      },
    });
    const destination = new FakeDestination();
    const service = new BackupService({
      repository,
      destination,
      initialStatus: { state: 'up_to_date', lastSuccessfulAt: null, errorCode: null },
    });

    service.schedule();
    jest.advanceTimersByTime(5_000);
    for (let index = 0; index < 20 && destination.writes.length < 2; index += 1) {
      await Promise.resolve();
    }
    expect(destination.writes).toHaveLength(2);
    for (let index = 0; index < 20 && service.getStatus().state !== 'up_to_date'; index += 1) {
      await Promise.resolve();
    }
    expect(successfulStatusStarted).toBe(false);
    releasePending?.();
    await service.flush();

    expect(repository.settings.backupStatus).toBe('up_to_date');
    expect(service.getStatus().state).toBe('up_to_date');
  });

  test('serializes two services so an older export cannot overwrite newer data or clear pending', async () => {
    const repository = enabledRepository();
    const destination = new FakeDestination();
    let releaseOldWrite: (() => void) | undefined;
    destination.writeGate = new Promise<void>((resolve) => {
      releaseOldWrite = resolve;
    });
    const oldService = new BackupService({
      repository,
      destination,
      ownerId: 'old-service',
      initialStatus: { state: 'pending', lastSuccessfulAt: null, errorCode: null },
    });
    const newService = new BackupService({
      repository,
      destination,
      ownerId: 'new-service',
      initialStatus: { state: 'pending', lastSuccessfulAt: null, errorCode: null },
    });
    const wrapped = createBackupAwareRepository(
      repository,
      (pendingAlreadyRecorded) => newService.schedule(pendingAlreadyRecorded),
    );

    const oldFlush = oldService.flush();
    for (let index = 0; index < 20 && destination.writeGate !== null; index += 1) {
      await Promise.resolve();
    }
    expect(destination.writeGate).toBeNull();

    await wrapped.createEvent(makeEvent({ id: 'event-new', name: 'Donnée récente' }));
    await newService.flush();
    releaseOldWrite?.();
    await oldFlush;
    await newService.flush();

    const latestWrites = destination.writes.filter(
      (write) => write.fileName.startsWith('partyplanner-latest-'),
    );
    expect(latestWrites).toHaveLength(1);
    expect(latestWrites[0].content).toContain('event-new');
    expect(repository.settings.backupStatus).toBe('up_to_date');
  });

  test('keeps logical latest fresh and marks pending after lease takeover during canonical write', async () => {
    jest.setSystemTime(new Date('2026-08-18T10:00:00.000Z'));
    const repository = enabledRepository();
    const destination = new FakeDestination();
    let releaseOldLatest: (() => void) | undefined;
    destination.writeGatePrefix = 'partyplanner-latest-';
    destination.writeGate = new Promise<void>((resolve) => {
      releaseOldLatest = resolve;
    });
    const clock = () => new Date(Date.now()).toISOString();
    const oldService = new BackupService({
      repository,
      destination,
      now: clock,
      ownerId: 'expired-owner',
      leaseMs: 100,
      heartbeatMs: 1_000,
      initialStatus: { state: 'pending', lastSuccessfulAt: null, errorCode: null },
    });
    const newService = new BackupService({
      repository,
      destination,
      now: clock,
      ownerId: 'takeover-owner',
      leaseMs: 100,
      heartbeatMs: 20,
      initialStatus: { state: 'pending', lastSuccessfulAt: null, errorCode: null },
    });
    const wrapped = createBackupAwareRepository(repository, () => newService.schedule(true));

    const oldFlush = oldService.flush();
    for (let index = 0; index < 30 && destination.writeGate !== null; index += 1) {
      await Promise.resolve();
    }
    expect(destination.writeGate).toBeNull();

    await wrapped.createEvent(makeEvent({ id: 'event-after-takeover', name: 'Version récente' }));
    await jest.advanceTimersByTimeAsync(101);
    await newService.flush();
    releaseOldLatest?.();
    await oldFlush;

    expect(destination.logicalLatestContent()).toContain('event-after-takeover');
    expect(repository.settings.backupStatus).toBe('pending');

    await newService.flush();
    expect(destination.logicalLatestContent()).toContain('event-after-takeover');
    expect(destination.latestFiles).toHaveLength(1);
    expect(repository.settings.backupStatus).toBe('up_to_date');
  });

  test('renews the write claim while a native canonical write is pending', async () => {
    jest.setSystemTime(new Date('2026-08-18T10:00:00.000Z'));
    const repository = enabledRepository();
    const destination = new FakeDestination();
    let releaseLatest: (() => void) | undefined;
    destination.writeGatePrefix = 'partyplanner-latest-';
    destination.writeGate = new Promise<void>((resolve) => {
      releaseLatest = resolve;
    });
    const clock = () => new Date(Date.now()).toISOString();
    const writer = new BackupService({
      repository,
      destination,
      now: clock,
      ownerId: 'heartbeat-owner',
      leaseMs: 100,
      heartbeatMs: 20,
      initialStatus: { state: 'pending', lastSuccessfulAt: null, errorCode: null },
    });
    const contender = new BackupService({
      repository,
      destination,
      now: clock,
      ownerId: 'contender-owner',
      leaseMs: 100,
      heartbeatMs: 20,
      initialStatus: { state: 'pending', lastSuccessfulAt: null, errorCode: null },
    });

    const writerFlush = writer.flush();
    for (let index = 0; index < 30 && destination.writeGate !== null; index += 1) {
      await Promise.resolve();
    }
    await jest.advanceTimersByTimeAsync(150);
    await contender.flush();

    expect(destination.writes.filter((write) => (
      write.fileName.startsWith('partyplanner-latest-')
    ))).toHaveLength(0);

    releaseLatest?.();
    await writerFlush;
    expect(repository.settings.backupStatus).toBe('up_to_date');
  });

  test('leaves an expired uncontested claim pending when renewal fails before latest', async () => {
    jest.setSystemTime(new Date('2026-08-18T10:00:00.000Z'));
    const repository = enabledRepository();
    const destination = new FakeDestination();
    let releaseRecovery: (() => void) | undefined;
    destination.writeGatePrefix = 'partyplanner-recovery-';
    destination.writeGate = new Promise<void>((resolve) => {
      releaseRecovery = resolve;
    });
    const service = new BackupService({
      repository,
      destination,
      now: () => new Date(Date.now()).toISOString(),
      ownerId: 'expired-without-contender',
      leaseMs: 100,
      heartbeatMs: 1_000,
      initialStatus: { state: 'pending', lastSuccessfulAt: null, errorCode: null },
    });

    const flush = service.flush();
    for (let index = 0; index < 30 && destination.writeGate !== null; index += 1) {
      await Promise.resolve();
    }
    await jest.advanceTimersByTimeAsync(101);
    releaseRecovery?.();
    await flush;

    expect(destination.latestFiles).toHaveLength(0);
    expect(repository.settings.backupStatus).toBe('pending');
  });

  test('leaves a claim pending after a transient heartbeat error before latest', async () => {
    class TransientRenewalRepository extends TestRepository {
      renewalAttempts = 0;

      override async renewBackupWrite(
        owner: string,
        generation: number,
        now: string,
        expiresAt: string,
      ): Promise<boolean> {
        this.renewalAttempts += 1;
        if (this.renewalAttempts === 1) throw new Error('transient database error');
        return super.renewBackupWrite(owner, generation, now, expiresAt);
      }
    }
    jest.setSystemTime(new Date('2026-08-18T10:00:00.000Z'));
    const repository = new TransientRenewalRepository({
      events: [makeEvent()],
      settings: {
        ...completedSettings,
        backupFolderUri: 'content://drive/folder',
        backupStatus: 'pending',
      },
    });
    const destination = new FakeDestination();
    let releaseRecovery: (() => void) | undefined;
    destination.writeGatePrefix = 'partyplanner-recovery-';
    destination.writeGate = new Promise<void>((resolve) => {
      releaseRecovery = resolve;
    });
    const service = new BackupService({
      repository,
      destination,
      now: () => new Date(Date.now()).toISOString(),
      ownerId: 'transient-heartbeat',
      leaseMs: 1_000,
      heartbeatMs: 20,
      initialStatus: { state: 'pending', lastSuccessfulAt: null, errorCode: null },
    });

    const flush = service.flush();
    for (let index = 0; index < 30 && destination.writeGate !== null; index += 1) {
      await Promise.resolve();
    }
    await jest.advanceTimersByTimeAsync(20);
    releaseRecovery?.();
    await flush;

    expect(repository.renewalAttempts).toBe(1);
    expect(destination.latestFiles).toHaveLength(0);
    expect(repository.settings.backupStatus).toBe('pending');
  });

  test('direct restore through a backup aware repository schedules exactly once', async () => {
    const repository = enabledRepository();
    const schedule = jest.fn();
    const wrapped = createBackupAwareRepository(repository, schedule);
    const data = await repository.exportBackupData();

    await wrapped.restoreBackupData(data);

    expect(schedule).toHaveBeenCalledTimes(1);
  });

  test('backup aware repository only arms debounce after the repository commits its marker', async () => {
    const repository = enabledRepository();
    const marker = jest.spyOn(repository, 'markBackupPending');
    const schedule = jest.fn();
    const wrapped = createBackupAwareRepository(repository, schedule);

    await wrapped.createEvent(makeEvent({ id: 'event-atomic-marker' }));

    expect(schedule).toHaveBeenCalledTimes(1);
    expect(marker).not.toHaveBeenCalled();
  });
});
