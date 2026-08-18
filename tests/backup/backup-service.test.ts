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
  deletedUris: string[] = [];
  writeError: unknown = null;
  writeGate: Promise<void> | null = null;
  releasedTrees: string[] = [];

  async chooseTree(): Promise<string | null> {
    return this.treeUri;
  }

  async hasAccess(): Promise<boolean> {
    return true;
  }

  async writeAtomic(treeUri: string, fileName: string, content: string): Promise<void> {
    if (this.writeError) throw this.writeError;
    if (this.writeGate) {
      const gate = this.writeGate;
      this.writeGate = null;
      await gate;
    }
    this.writes.push({ treeUri, fileName, content });
  }

  async listRecoveryFiles(): Promise<RecoveryFile[]> {
    return [...this.recoveryFiles];
  }

  async deleteFile(_treeUri: string, fileUri: string): Promise<void> {
    this.deletedUris.push(fileUri);
    this.recoveryFiles = this.recoveryFiles.filter((file) => file.uri !== fileUri);
  }

  async readFile(): Promise<string> {
    return this.restoreContent;
  }

  async chooseRestoreFile(): Promise<RestoreFile | null> {
    return this.restoreFile;
  }

  async releaseTree(treeUri: string): Promise<void> {
    this.releasedTrees.push(treeUri);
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
      'partyplanner-latest.json',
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
    const wrapped = createBackupAwareRepository(repository, () => service.schedule());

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
      write.fileName === 'partyplanner-latest.json'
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
      (write) => write.fileName === 'partyplanner-latest.json',
    );
    expect(latestWrites).toHaveLength(1);
    expect(latestWrites[0].content).toContain('event-new');
    expect(repository.settings.backupStatus).toBe('up_to_date');
  });

  test('direct restore through a backup aware repository schedules exactly once', async () => {
    const repository = enabledRepository();
    const schedule = jest.fn();
    const wrapped = createBackupAwareRepository(repository, schedule);
    const data = await repository.exportBackupData();

    await wrapped.restoreBackupData(data);

    expect(schedule).toHaveBeenCalledTimes(1);
  });
});
