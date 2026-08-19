import { GoogleBackupService } from '@/backup/googleBackupService';
import type { CloudBackupDestination, RemoteBackup } from '@/backup/cloudDestination';
import { completedSettings, makeEvent, TestRepository } from '../components/test-repository';

class FakeCloud implements CloudBackupDestination {
  current: RemoteBackup | null = null;
  getCurrent = jest.fn(async () => this.current);
  write = jest.fn(async (input: Parameters<CloudBackupDestination['write']>[0]) => {
    this.current = { fileId: 'current', revision: 'etag', ...input };
    return this.current;
  });
  listRecoveries = jest.fn(async () => []);
  pruneRecoveries = jest.fn(async () => undefined);
  deleteRecovery = jest.fn(async () => undefined);
  deleteAll = jest.fn(async () => undefined);
}

it('connects an account and uploads a versioned backup', async () => {
  const repository = new TestRepository({ events: [makeEvent()], settings: completedSettings });
  const cloud = new FakeCloud();
  const service = new GoogleBackupService({
    repository, destination: cloud, installationId: 'phone-1',
    now: () => '2026-08-19T10:00:00.000Z',
  });

  await service.connect({ id: 'google-1', email: 'organisateur@gmail.com' });
  await service.flush();

  expect(cloud.write).toHaveBeenCalledWith(expect.objectContaining({ installationId: 'phone-1' }));
  expect(repository.settings).toMatchObject({
    backupAccountEmail: 'organisateur@gmail.com',
    backupConnectionState: 'connected',
    backupStatus: 'up_to_date',
  });
});
