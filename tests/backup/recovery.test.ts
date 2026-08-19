import { recoverAfterSignIn } from '@/backup/recovery';
import type { CloudBackupDestination, RemoteBackup } from '@/backup/cloudDestination';
import { exportBackup } from '@/backup/format';
import { completedSettings, makeEvent, TestRepository } from '../components/test-repository';

function destination(current: RemoteBackup | null): CloudBackupDestination {
  return {
    getCurrent: async () => current,
    write: jest.fn(), listRecoveries: jest.fn(async () => []), pruneRecoveries: jest.fn(),
    deleteRecovery: jest.fn(), deleteAll: jest.fn(),
  };
}

it('restores a valid remote backup automatically into an empty installation', async () => {
  const source = new TestRepository({ events: [makeEvent()] });
  const target = new TestRepository({ settings: completedSettings });
  const content = await exportBackup(source, '2026-08-19T10:00:00.000Z');

  await expect(recoverAfterSignIn(target, destination({
    fileId: '1', revision: 'e1', generation: 2, installationId: 'old-phone',
    createdAt: '2026-08-19T10:00:00.000Z', content,
  }))).resolves.toMatchObject({ kind: 'restored', createdAt: '2026-08-19T10:00:00.000Z' });
  expect(target.events).toHaveLength(1);
});

it('never overwrites meaningful local data automatically', async () => {
  const target = new TestRepository({ events: [makeEvent({ id: 'local' })] });

  await expect(recoverAfterSignIn(target, destination({
    fileId: '1', revision: 'e1', generation: 2, installationId: 'old-phone',
    createdAt: '2026-08-19T10:00:00.000Z', content: '{}',
  }))).resolves.toEqual({ kind: 'local_conflict', createdAt: '2026-08-19T10:00:00.000Z' });
  expect(target.events[0].id).toBe('local');
});
