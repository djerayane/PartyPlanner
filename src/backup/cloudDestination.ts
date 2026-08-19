import type { DriveAppDataClient } from './driveAppData';

const CURRENT_NAME = 'partyplanner-current.json';
const RECOVERY_PREFIX = 'partyplanner-recovery-';

export interface RemoteBackup {
  fileId: string;
  revision: string | null;
  generation: number;
  installationId: string;
  createdAt: string;
  content: string;
}

export interface CloudBackupDestination {
  getCurrent(): Promise<RemoteBackup | null>;
  write(input: {
    content: string;
    generation: number;
    installationId: string;
    createdAt: string;
    expected: RemoteBackup | null;
  }): Promise<RemoteBackup>;
  listRecoveries(): Promise<RemoteBackup[]>;
  pruneRecoveries(): Promise<void>;
  deleteRecovery(fileId: string): Promise<void>;
  deleteAll(): Promise<void>;
}

interface StoredBackup {
  format: 'partyplanner-cloud-backup';
  generation: number;
  installationId: string;
  createdAt: string;
  content: string;
}

function encode(input: Omit<StoredBackup, 'format'>): string {
  return JSON.stringify({ format: 'partyplanner-cloud-backup', ...input });
}

function decode(value: string): Omit<RemoteBackup, 'fileId' | 'revision'> {
  let parsed: unknown;
  try { parsed = JSON.parse(value); } catch { throw { code: 'INVALID_RESPONSE', message: 'Invalid cloud backup' }; }
  if (!parsed || typeof parsed !== 'object') throw { code: 'INVALID_RESPONSE', message: 'Invalid cloud backup' };
  const input = parsed as Record<string, unknown>;
  if (input.format !== 'partyplanner-cloud-backup'
    || !Number.isSafeInteger(input.generation) || Number(input.generation) < 0
    || typeof input.installationId !== 'string'
    || typeof input.createdAt !== 'string'
    || typeof input.content !== 'string') {
    throw { code: 'INVALID_RESPONSE', message: 'Invalid cloud backup' };
  }
  return {
    generation: Number(input.generation),
    installationId: input.installationId,
    createdAt: input.createdAt,
    content: input.content,
  };
}

export function createCloudBackupDestination(drive: DriveAppDataClient): CloudBackupDestination {
  const destination: CloudBackupDestination = {
    async getCurrent() {
      const files = await drive.list(CURRENT_NAME);
      if (files.length === 0) return null;
      const selected = files.slice().sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime))[0];
      const downloaded = await drive.download(selected.id);
      return {
        ...decode(downloaded.content),
        fileId: selected.id,
        revision: downloaded.revision,
      };
    },

    async write(input) {
      const stored = encode(input);
      const recoveryName = `${RECOVERY_PREFIX}${String(input.generation).padStart(20, '0')}.json`;
      await drive.create(recoveryName, stored, { generation: String(input.generation) });
      let uploaded;
      if (input.expected) {
        uploaded = await drive.update(
          input.expected.fileId,
          stored,
          input.expected.revision,
          { generation: String(input.generation) },
        );
      } else {
        const existing = await drive.list(CURRENT_NAME);
        if (existing.length > 0) throw { code: 'CONFLICT', message: 'Remote backup changed' };
        uploaded = await drive.create(CURRENT_NAME, stored, { generation: String(input.generation) });
      }
      return {
        fileId: uploaded.id,
        revision: uploaded.revision,
        generation: input.generation,
        installationId: input.installationId,
        createdAt: input.createdAt,
        content: input.content,
      };
    },

    async listRecoveries() {
      const files = (await drive.list()).filter((file) => file.name.startsWith(RECOVERY_PREFIX));
      return Promise.all(files.map(async (file) => {
        const downloaded = await drive.download(file.id);
        return {
          ...decode(downloaded.content),
          fileId: file.id,
          revision: downloaded.revision,
        };
      }));
    },

    async pruneRecoveries() {
      const recoveries = await destination.listRecoveries();
      const obsolete = recoveries.sort((a, b) => b.generation - a.generation).slice(5);
      await Promise.all(obsolete.map((backup) => drive.remove(backup.fileId)));
    },

    async deleteRecovery(fileId) { await drive.remove(fileId); },

    async deleteAll() {
      const files = (await drive.list()).filter((file) => (
        file.name === CURRENT_NAME || file.name.startsWith(RECOVERY_PREFIX)
      ));
      await Promise.all(files.map((file) => drive.remove(file.id)));
    },
  };
  return destination;
}
