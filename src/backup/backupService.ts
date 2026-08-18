import type { UpdateSettingsInput } from '@/domain/types';
import type { PartyPlannerRepository } from '@/db/repositories';

import {
  destinationError,
  destinationErrorCode,
  type BackupDestination,
  type BackupDestinationErrorCode,
} from './destination';
import { exportBackup, restoreBackup, type RestoreSummary } from './format';

const DEFAULT_DEBOUNCE_MS = 5_000;
const RECOVERY_FILE_LIMIT = 5;

export type BackupServiceState = 'disabled' | 'up_to_date' | 'pending' | 'failed';

export interface BackupServiceStatus {
  state: BackupServiceState;
  lastSuccessfulAt: string | null;
  errorCode: BackupDestinationErrorCode | null;
}

interface BackupServiceOptions {
  repository: PartyPlannerRepository;
  destination: BackupDestination;
  now?: () => string;
  debounceMs?: number;
  initialStatus?: BackupServiceStatus;
  onStatusChange?: (status: BackupServiceStatus) => void;
  onSettingsChange?: (settings: Awaited<ReturnType<PartyPlannerRepository['getSettings']>>) => void;
}

function recoveryFileName(createdAt: string): string {
  const timestamp = createdAt.replace(/[-:.]/g, '');
  return `partyplanner-recovery-${timestamp}.json`;
}

function shouldSchedule(method: keyof PartyPlannerRepository, args: unknown[], result: unknown): boolean {
  if (method === 'setAttendance') {
    return Boolean(result && typeof result === 'object' && 'inserted' in result && result.inserted);
  }
  if (method === 'closeEventWithBlocks') {
    return Boolean(result && typeof result === 'object' && 'kind' in result && result.kind === 'closed');
  }
  if (method === 'upsertBlocks') return Array.isArray(args[0]) && args[0].length > 0;
  if (method === 'updateSettings') {
    const input = args[0] as UpdateSettingsInput | undefined;
    return Boolean(input && [
      'defaultCountry',
      'contactLookupEnabled',
      'invitationMessageTemplate',
      'blockExplanationMessageTemplate',
    ].some((key) => key in input));
  }
  return new Set<keyof PartyPlannerRepository>([
    'createEvent',
    'createRegistration',
    'updateRegistration',
    'deleteRegistration',
    'clearAttendance',
    'updateBlockExplanation',
    'removeBlock',
  ]).has(method);
}

export function createBackupAwareRepository(
  repository: PartyPlannerRepository,
  schedule: () => void,
): PartyPlannerRepository {
  return new Proxy(repository, {
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver);
      if (typeof property !== 'string' || typeof value !== 'function') return value;
      return async (...args: unknown[]) => {
        const result = await Reflect.apply(value, target, args);
        if (shouldSchedule(property as keyof PartyPlannerRepository, args, result)) {
          try {
            schedule();
          } catch {
            // A local mutation is complete before backup orchestration begins.
          }
        }
        return result;
      };
    },
  });
}

export class BackupService {
  private readonly repository: PartyPlannerRepository;
  private readonly destination: BackupDestination;
  private readonly now: () => string;
  private readonly debounceMs: number;
  private readonly onStatusChange?: (status: BackupServiceStatus) => void;
  private readonly onSettingsChange?: BackupServiceOptions['onSettingsChange'];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight: Promise<void> | null = null;
  private persistence: Promise<void> = Promise.resolve();
  private revision = 0;
  private disposed = false;
  private status: BackupServiceStatus;

  constructor({
    repository,
    destination,
    now = () => new Date().toISOString(),
    debounceMs = DEFAULT_DEBOUNCE_MS,
    initialStatus = { state: 'disabled', lastSuccessfulAt: null, errorCode: null },
    onStatusChange,
    onSettingsChange,
  }: BackupServiceOptions) {
    this.repository = repository;
    this.destination = destination;
    this.now = now;
    this.debounceMs = debounceMs;
    this.status = { ...initialStatus };
    this.onStatusChange = onStatusChange;
    this.onSettingsChange = onSettingsChange;
  }

  getStatus(): BackupServiceStatus {
    return { ...this.status };
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  schedule(): void {
    if (this.disposed || this.status.state === 'disabled') return;
    this.revision += 1;
    this.publish({ ...this.status, state: 'pending', errorCode: null });
    void this.persist({ backupStatus: 'pending' });
    if (this.timer) clearTimeout(this.timer);
    this.armTimer();
  }

  async flush(): Promise<void> {
    if (this.inFlight) return this.inFlight;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const startedRevision = this.revision;
    const operation = this.performFlush(startedRevision).finally(() => {
      if (this.inFlight === operation) {
        this.inFlight = null;
        if (this.revision !== startedRevision && !this.timer && !this.disposed) {
          this.armTimer();
        }
      }
    });
    this.inFlight = operation;
    return operation;
  }

  async retry(): Promise<void> {
    this.revision += 1;
    this.publish({ ...this.status, state: 'pending', errorCode: null });
    await this.persist({ backupStatus: 'pending' });
    await this.flush();
  }

  async chooseFolder(): Promise<boolean> {
    const treeUri = await this.destination.chooseTree();
    if (!treeUri) return false;
    const settings = await this.repository.updateSettings({
      backupFolderUri: treeUri,
      backupStatus: 'pending',
    });
    this.onSettingsChange?.(settings);
    this.publish({ ...this.status, state: 'pending', errorCode: null });
    this.schedule();
    return true;
  }

  async restore(): Promise<RestoreSummary | null> {
    const file = await this.destination.chooseRestoreFile();
    if (!file) return null;
    const content = await this.destination.readFile(file.uri);
    const summary = await restoreBackup(this.repository, content);
    this.schedule();
    return summary;
  }

  private async performFlush(startedRevision: number): Promise<void> {
    const settings = await this.repository.getSettings();
    const treeUri = settings.backupFolderUri;
    if (!treeUri) {
      this.publish({ state: 'disabled', lastSuccessfulAt: null, errorCode: null });
      await this.persist({ backupStatus: 'disabled' });
      return;
    }

    this.publish({ ...this.status, state: 'pending', errorCode: null });
    try {
      if (!await this.destination.hasAccess(treeUri)) {
        throw destinationError('PERMISSION_REVOKED', 'Accès au dossier retiré.');
      }
      const createdAt = this.now();
      const content = await exportBackup(this.repository, createdAt);
      await this.destination.writeAtomic(treeUri, recoveryFileName(createdAt), content);
      await this.destination.writeAtomic(treeUri, 'partyplanner-latest.json', content);
      const recoveryFiles = await this.destination.listRecoveryFiles(treeUri);
      const oldest = recoveryFiles
        .slice()
        .sort((left, right) => (
          right.modifiedAt - left.modifiedAt || right.name.localeCompare(left.name)
        ))
        .slice(RECOVERY_FILE_LIMIT);
      for (const file of oldest) {
        await this.destination.deleteFile(treeUri, file.uri);
      }

      if (startedRevision === this.revision) {
        this.publish({ state: 'up_to_date', lastSuccessfulAt: createdAt, errorCode: null });
        await this.persist({
          backupStatus: 'up_to_date',
          lastSuccessfulBackupAt: createdAt,
        });
      } else {
        this.publish({ ...this.status, state: 'pending', errorCode: null });
        await this.persist({ backupStatus: 'pending' });
      }
    } catch (error) {
      const errorCode = destinationErrorCode(error);
      this.publish({ ...this.status, state: 'failed', errorCode });
      await this.persist({ backupStatus: 'failed' });
    }
  }

  private publish(status: BackupServiceStatus): void {
    this.status = status;
    this.onStatusChange?.(this.getStatus());
  }

  private armTimer(): void {
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, this.debounceMs);
  }

  private persist(input: UpdateSettingsInput): Promise<void> {
    const operation = this.persistence
      .then(async () => {
        const settings = await this.repository.updateSettings(input);
        this.onSettingsChange?.(settings);
      })
      .catch(() => {
        // Backup status persistence cannot alter a completed local mutation.
      });
    this.persistence = operation;
    return operation;
  }
}
