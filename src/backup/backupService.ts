import type { UpdateSettingsInput } from '@/domain/types';
import type { PartyPlannerRepository } from '@/db/repositories';
import { randomUUID } from 'expo-crypto';

import {
  destinationError,
  destinationErrorCode,
  type BackupDestination,
  type BackupDestinationErrorCode,
} from './destination';
import { exportBackup, restoreBackup, type RestoreSummary } from './format';

const DEFAULT_DEBOUNCE_MS = 5_000;
const RECOVERY_FILE_LIMIT = 5;
const DEFAULT_CLAIM_LEASE_MS = 10 * 60 * 1_000;
const DEFAULT_HEARTBEAT_MS = 60 * 1_000;
let grantOperationQueue: Promise<void> = Promise.resolve();

function queueGrantOperation<T>(operation: () => Promise<T>): Promise<T> {
  const result = grantOperationQueue.then(operation);
  grantOperationQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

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
  ownerId?: string;
  leaseMs?: number;
  heartbeatMs?: number;
  initialStatus?: BackupServiceStatus;
  onStatusChange?: (status: BackupServiceStatus) => void;
  onSettingsChange?: (settings: Awaited<ReturnType<PartyPlannerRepository['getSettings']>>) => void;
}

function recoveryFileName(createdAt: string): string {
  const timestamp = createdAt.replace(/[-:.]/g, '');
  return `partyplanner-recovery-${timestamp}.json`;
}

function latestFileName(generation: number): string {
  return `partyplanner-latest-${String(generation).padStart(20, '0')}.json`;
}

function latestGeneration(name: string): number {
  const match = /^partyplanner-latest-(\d+)\.json$/.exec(name);
  return match ? Number(match[1]) : -1;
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
    'restoreBackupData',
  ]).has(method);
}

export function createBackupAwareRepository(
  repository: PartyPlannerRepository,
  schedule: (pendingAlreadyRecorded?: boolean) => void,
): PartyPlannerRepository {
  return new Proxy(repository, {
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver);
      if (typeof property !== 'string' || typeof value !== 'function') return value;
      return async (...args: unknown[]) => {
        const result = await Reflect.apply(value, target, args);
        if (shouldSchedule(property as keyof PartyPlannerRepository, args, result)) {
          try {
            schedule(true);
          } catch {
            // The committed repository mutation already persisted its pending generation.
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
  private readonly ownerId: string;
  private readonly leaseMs: number;
  private readonly heartbeatMs: number;
  private readonly onStatusChange?: (status: BackupServiceStatus) => void;
  private readonly onSettingsChange?: BackupServiceOptions['onSettingsChange'];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight: Promise<void> | null = null;
  private persistence: Promise<void> = Promise.resolve();
  private disposed = false;
  private status: BackupServiceStatus;

  constructor({
    repository,
    destination,
    now = () => new Date().toISOString(),
    debounceMs = DEFAULT_DEBOUNCE_MS,
    ownerId = randomUUID(),
    leaseMs = DEFAULT_CLAIM_LEASE_MS,
    heartbeatMs = DEFAULT_HEARTBEAT_MS,
    initialStatus = { state: 'disabled', lastSuccessfulAt: null, errorCode: null },
    onStatusChange,
    onSettingsChange,
  }: BackupServiceOptions) {
    this.repository = repository;
    this.destination = destination;
    this.now = now;
    this.debounceMs = debounceMs;
    this.ownerId = ownerId;
    this.leaseMs = leaseMs;
    this.heartbeatMs = heartbeatMs;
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

  schedule(pendingAlreadyRecorded = false): void {
    if (this.disposed || this.status.state === 'disabled') return;
    this.publish({ ...this.status, state: 'pending', errorCode: null });
    if (!pendingAlreadyRecorded) {
      void this.queuePersistence(async () => {
        await this.repository.markBackupPending();
        this.onSettingsChange?.(await this.repository.getSettings());
      });
    }
    if (this.timer) clearTimeout(this.timer);
    this.armTimer();
  }

  async flush(): Promise<void> {
    if (this.inFlight) return this.inFlight;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const operation = this.performFlush().finally(() => {
      if (this.inFlight === operation) {
        this.inFlight = null;
      }
    });
    this.inFlight = operation;
    return operation;
  }

  async retry(): Promise<void> {
    this.publish({ ...this.status, state: 'pending', errorCode: null });
    await this.queuePersistence(async () => {
      await this.repository.markBackupPending();
      this.onSettingsChange?.(await this.repository.getSettings());
    });
    await this.flush();
  }

  async chooseFolder(): Promise<boolean> {
    return queueGrantOperation(async () => {
      const treeUri = await this.destination.chooseTree();
      if (!treeUri) return false;
      let settings: Awaited<ReturnType<PartyPlannerRepository['getSettings']>>;
      try {
        settings = await this.repository.updateSettings({
          backupFolderUri: treeUri,
          backupStatus: 'pending',
        });
      } catch (error) {
        let currentTreeUri: string | null;
        try {
          currentTreeUri = (await this.repository.getSettings()).backupFolderUri;
        } catch {
          // Keep the grant when durable state cannot be confirmed. Inventory reconciliation
          // can safely release it after settings reads recover.
          throw error;
        }
        if (treeUri !== currentTreeUri) {
          try {
            await this.destination.releaseTree(treeUri);
          } catch {
            // Persisted grant inventory lets the next reconciliation retry cleanup.
          }
        }
        throw error;
      }
      this.onSettingsChange?.(settings);
      await this.reconcilePersistedGrantsUnlocked();
      this.publish({ ...this.status, state: 'pending', errorCode: null });
      this.schedule();
      return true;
    });
  }

  async disableFolder(): Promise<void> {
    await queueGrantOperation(async () => {
      const settings = await this.repository.updateSettings({
        backupFolderUri: null,
        backupStatus: 'disabled',
      });
      this.onSettingsChange?.(settings);
      this.publish({ state: 'disabled', lastSuccessfulAt: null, errorCode: null });
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
      await this.reconcilePersistedGrantsUnlocked();
    });
  }

  async reconcilePersistedGrants(): Promise<void> {
    await queueGrantOperation(() => this.reconcilePersistedGrantsUnlocked());
  }

  private async reconcilePersistedGrantsUnlocked(): Promise<void> {
    let persistedTreeUris: string[];
    try {
      persistedTreeUris = await this.destination.listPersistedTreeUris();
    } catch {
      return;
    }
    for (const treeUri of persistedTreeUris) {
      const currentTreeUri = (await this.repository.getSettings()).backupFolderUri;
      if (treeUri === currentTreeUri) continue;
      try {
        await this.destination.releaseTree(treeUri);
      } catch {
        // The native persisted grant list remains the durable retry inventory.
      }
    }
  }

  async restore(): Promise<RestoreSummary | null> {
    const file = await this.destination.chooseRestoreFile();
    if (!file) return null;
    const content = await this.destination.readFile(file.uri);
    const summary = await restoreBackup(this.repository, content);
    this.schedule(true);
    return summary;
  }

  private async performFlush(): Promise<void> {
    await this.persistence;
    const settings = await this.repository.getSettings();
    const treeUri = settings.backupFolderUri;
    if (!treeUri) {
      this.publish({ state: 'disabled', lastSuccessfulAt: null, errorCode: null });
      return;
    }

    this.publish({ ...this.status, state: 'pending', errorCode: null });
    const claimedAt = this.now();
    const claim = await this.repository.claimBackupWrite(
      this.ownerId,
      claimedAt,
      this.leaseExpiresAt(claimedAt),
    );
    if (!claim) {
      const current = await this.repository.getSettings();
      if (current.backupFolderUri && current.backupStatus === 'pending') this.armTimerIfNeeded();
      return;
    }
    const heartbeat = this.startLeaseHeartbeat(claim.generation);
    let latestWriteStarted = false;
    try {
      if (!await this.destination.hasAccess(claim.treeUri)) {
        throw destinationError('PERMISSION_REVOKED', 'Accès au dossier retiré.');
      }
      const createdAt = this.now();
      const content = await exportBackup(this.repository, createdAt);
      if (!await this.claimIsCurrent(claim.generation, heartbeat)) {
        await this.finishStaleClaim(claim.generation, false);
        return;
      }
      await this.destination.writeAtomic(
        claim.treeUri,
        recoveryFileName(createdAt),
        content,
      );
      if (!await this.claimIsCurrent(claim.generation, heartbeat)) {
        await this.finishStaleClaim(claim.generation, false);
        return;
      }
      latestWriteStarted = true;
      await this.destination.writeAtomic(
        claim.treeUri,
        latestFileName(claim.generation),
        content,
      );
      if (!await this.claimIsCurrent(claim.generation, heartbeat)) {
        await this.finishStaleClaim(claim.generation, true);
        return;
      }
      const latestFiles = await this.destination.listLatestFiles(claim.treeUri);
      const obsoleteLatest = latestFiles
        .slice()
        .sort((left, right) => (
          latestGeneration(right.name) - latestGeneration(left.name)
          || right.modifiedAt - left.modifiedAt
          || right.name.localeCompare(left.name)
        ))
        .slice(1);
      for (const file of obsoleteLatest) {
        await this.destination.deleteFile(claim.treeUri, file.uri);
      }
      const recoveryFiles = await this.destination.listRecoveryFiles(claim.treeUri);
      const oldest = recoveryFiles
        .slice()
        .sort((left, right) => (
          right.modifiedAt - left.modifiedAt || right.name.localeCompare(left.name)
        ))
        .slice(RECOVERY_FILE_LIMIT);
      for (const file of oldest) {
        await this.destination.deleteFile(claim.treeUri, file.uri);
      }

      const completion = await this.repository.completeBackupWrite(
        this.ownerId,
        claim.generation,
        createdAt,
      );
      this.onSettingsChange?.(await this.repository.getSettings());
      if (completion === 'up_to_date') {
        this.publish({ state: 'up_to_date', lastSuccessfulAt: createdAt, errorCode: null });
      } else {
        if (completion === 'lost' && latestWriteStarted) {
          await this.persistPendingAfterLostOwnership(claim.generation);
        }
        this.publish({ ...this.status, state: 'pending', errorCode: null });
        this.armTimerIfNeeded();
      }
    } catch (error) {
      const errorCode = destinationErrorCode(error);
      const failure = await this.repository.failBackupWrite(this.ownerId, claim.generation);
      if (failure === 'lost' && latestWriteStarted) {
        await this.persistPendingAfterLostOwnership(claim.generation);
      }
      this.onSettingsChange?.(await this.repository.getSettings());
      if (failure === 'pending' || failure === 'lost') {
        this.publish({ ...this.status, state: 'pending', errorCode: null });
        this.armTimerIfNeeded();
      } else {
        this.publish({ ...this.status, state: 'failed', errorCode });
      }
    } finally {
      await heartbeat.stop();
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

  private armTimerIfNeeded(): void {
    if (!this.timer && !this.disposed) this.armTimer();
  }

  private leaseExpiresAt(now: string): string {
    return new Date(new Date(now).getTime() + this.leaseMs).toISOString();
  }

  private async renewClaim(generation: number): Promise<boolean> {
    const now = this.now();
    return this.repository.renewBackupWrite(
      this.ownerId,
      generation,
      now,
      this.leaseExpiresAt(now),
    );
  }

  private async claimIsCurrent(
    generation: number,
    heartbeat: { hasLostOwnership(): boolean },
  ): Promise<boolean> {
    if (heartbeat.hasLostOwnership()) return false;
    try {
      return await this.renewClaim(generation);
    } catch {
      return false;
    }
  }

  private async finishStaleClaim(
    generation: number,
    latestWriteStarted: boolean,
  ): Promise<void> {
    if (latestWriteStarted) {
      await this.persistPendingAfterLostOwnership(generation);
    } else {
      await this.repository.abandonBackupWrite(this.ownerId, generation);
    }
    this.onSettingsChange?.(await this.repository.getSettings());
    this.publish({ ...this.status, state: 'pending', errorCode: null });
    this.armTimerIfNeeded();
  }

  private async persistPendingAfterLostOwnership(generation: number): Promise<void> {
    await this.repository.markBackupPending();
    await this.repository.failBackupWrite(this.ownerId, generation);
  }

  private startLeaseHeartbeat(generation: number): {
    hasLostOwnership(): boolean;
    stop(): Promise<void>;
  } {
    let lostOwnership = false;
    let stopped = false;
    let renewal = Promise.resolve();
    const timer = setInterval(() => {
      renewal = renewal.then(async () => {
        if (stopped || lostOwnership) return;
        try {
          if (!await this.renewClaim(generation)) lostOwnership = true;
        } catch {
          lostOwnership = true;
        }
      });
    }, this.heartbeatMs);
    return {
      hasLostOwnership: () => lostOwnership,
      stop: async () => {
        stopped = true;
        clearInterval(timer);
        await renewal;
      },
    };
  }

  private queuePersistence(task: () => Promise<void>): Promise<void> {
    const operation = this.persistence
      .then(task)
      .catch(() => {
        // Backup status persistence cannot alter a completed local mutation.
      });
    this.persistence = operation;
    return operation;
  }
}
