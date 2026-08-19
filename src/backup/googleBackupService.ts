import { randomUUID } from 'expo-crypto';

import type { GoogleAccount } from '@/auth/googleAuthorization';
import type { PartyPlannerRepository } from '@/db/repositories';
import { exportBackup } from './format';
import type { CloudBackupDestination } from './cloudDestination';

interface GoogleBackupServiceOptions {
  repository: PartyPlannerRepository;
  destination: CloudBackupDestination;
  installationId?: string;
  now?: () => string;
  debounceMs?: number;
}

export class GoogleBackupService {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight: Promise<void> | null = null;
  private readonly ownerId = randomUUID();
  private readonly repository: PartyPlannerRepository;
  private readonly destination: CloudBackupDestination;
  private readonly installationId: string;
  private readonly now: () => string;
  private readonly debounceMs: number;

  constructor({
    repository,
    destination,
    installationId = randomUUID(),
    now = () => new Date().toISOString(),
    debounceMs = 5_000,
  }: GoogleBackupServiceOptions) {
    this.repository = repository;
    this.destination = destination;
    this.installationId = installationId;
    this.now = now;
    this.debounceMs = debounceMs;
  }

  async connect(account: GoogleAccount): Promise<void> {
    const remote = await this.destination.getCurrent();
    await this.repository.updateSettings({
      backupAccountEmail: account.email,
      backupConnectionState: 'connected',
      backupFolderUri: 'google-drive-appdata',
      backupInstallationId: this.installationId,
      backupRemoteFileId: remote?.fileId ?? null,
      backupRemoteRevision: remote?.revision ?? null,
      backupStatus: 'pending',
    });
    await this.repository.markBackupPending();
  }

  schedule(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush().catch(() => undefined), this.debounceMs);
  }

  async flush(): Promise<void> {
    if (this.inFlight) return this.inFlight;
    const operation = this.performFlush().finally(() => {
      if (this.inFlight === operation) this.inFlight = null;
    });
    this.inFlight = operation;
    return operation;
  }

  async disconnect(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    await this.repository.updateSettings({
      backupAccountEmail: null,
      backupConnectionState: 'disabled',
      backupFolderUri: null,
      backupInstallationId: null,
      backupRemoteFileId: null,
      backupRemoteRevision: null,
      backupStatus: 'disabled',
    });
  }

  async deleteCloudBackup(): Promise<void> {
    await this.destination.deleteAll();
    await this.disconnect();
  }

  private async performFlush(): Promise<void> {
    const settings = await this.repository.getSettings();
    if (settings.backupConnectionState !== 'connected') return;
    const claim = await this.repository.claimBackupWrite(
      this.ownerId,
      this.now(),
      new Date(Date.now() + 10 * 60_000).toISOString(),
    );
    if (!claim) return;
    try {
      const remote = await this.destination.getCurrent();
      if (settings.backupRemoteFileId
        && (remote?.fileId !== settings.backupRemoteFileId
          || remote.revision !== settings.backupRemoteRevision)) {
        await this.repository.updateSettings({
          backupConnectionState: 'conflict',
          backupStatus: 'failed',
        });
        await this.repository.abandonBackupWrite(this.ownerId, claim.generation);
        return;
      }
      const createdAt = this.now();
      const content = await exportBackup(this.repository, createdAt);
      const uploaded = await this.destination.write({
        content,
        generation: claim.generation,
        installationId: this.installationId,
        createdAt,
        expected: remote,
      });
      await this.destination.pruneRecoveries();
      await this.repository.updateSettings({
        backupRemoteFileId: uploaded.fileId,
        backupRemoteRevision: uploaded.revision,
      });
      await this.repository.completeBackupWrite(this.ownerId, claim.generation, createdAt);
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
      await this.repository.updateSettings({
        backupConnectionState: code === 'UNAUTHORIZED'
          ? 'reauthorization_required'
          : code === 'CONFLICT' ? 'conflict' : 'connected',
      });
      await this.repository.failBackupWrite(this.ownerId, claim.generation);
      throw error;
    }
  }
}
