import { createCloudBackupDestination } from '@/backup/cloudDestination';
import type { DriveAppDataClient, DriveFile } from '@/backup/driveAppData';

class FakeDrive implements DriveAppDataClient {
  files = new Map<string, { file: DriveFile & { revision: string | null }; content: string }>();
  next = 1;
  async list(name?: string) { return [...this.files.values()].map((x) => x.file).filter((x) => !name || x.name === name); }
  async download(id: string) {
    const stored = this.files.get(id)!;
    return { content: stored.content, revision: stored.file.revision };
  }
  async create(name: string, content: string) {
    const id = String(this.next++);
    const file = { id, name, modifiedTime: '2026-08-19T10:00:00Z', version: id, revision: `etag-${id}` };
    this.files.set(id, { file, content });
    return file;
  }
  async update(id: string, content: string, expected: string | null) {
    const stored = this.files.get(id)!;
    if (stored.file.revision !== expected) throw { code: 'CONFLICT' };
    stored.content = content;
    stored.file = { ...stored.file, version: String(Number(stored.file.version) + 1), revision: `${expected}-next` };
    return stored.file;
  }
  async remove(id: string) { this.files.delete(id); }
}

it('creates and reads a current backup with hidden metadata', async () => {
  const drive = new FakeDrive();
  const destination = createCloudBackupDestination(drive);
  const written = await destination.write({
    content: '{"format":"partyplanner-backup"}', generation: 3,
    installationId: 'phone-1', createdAt: '2026-08-19T10:00:00.000Z', expected: null,
  });

  await expect(destination.getCurrent()).resolves.toEqual(written);
  expect(written).toMatchObject({ generation: 3, installationId: 'phone-1' });
});

it('uses the expected revision and keeps only five recovery generations', async () => {
  const drive = new FakeDrive();
  const destination = createCloudBackupDestination(drive);
  let current = null;
  for (let generation = 1; generation <= 7; generation += 1) {
    current = await destination.write({
      content: `{ "generation": ${generation} }`, generation,
      installationId: 'phone-1', createdAt: `2026-08-${10 + generation}T10:00:00.000Z`, expected: current,
    });
  }
  await destination.pruneRecoveries();

  await expect(destination.listRecoveries()).resolves.toHaveLength(5);
  expect((await destination.getCurrent())?.generation).toBe(7);
});
