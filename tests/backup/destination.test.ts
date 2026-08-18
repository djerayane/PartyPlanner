import {
  createDocumentTreeDestination,
  type PartyPlannerDocumentTreeNativeModule,
} from '../../modules/partyplanner-document-tree';

function nativeModule(): jest.Mocked<PartyPlannerDocumentTreeNativeModule> {
  return {
    chooseTree: jest.fn().mockResolvedValue('content://drive/folder'),
    listPersistedTreeUris: jest.fn().mockResolvedValue([
      'content://drive/folder',
      'content://drive/stale-folder',
    ]),
    hasAccess: jest.fn().mockResolvedValue(true),
    writeAtomic: jest.fn().mockResolvedValue(undefined),
    listRecoveryFiles: jest.fn().mockResolvedValue([{
      uri: 'content://drive/recovery',
      name: 'partyplanner-recovery-20260818T100000000Z.json',
      modifiedAt: 12,
    }]),
    listLatestFiles: jest.fn().mockResolvedValue([{
      uri: 'content://drive/latest-generation',
      name: 'partyplanner-latest-00000000000000000001.json',
      modifiedAt: 13,
    }]),
    deleteFile: jest.fn().mockResolvedValue(undefined),
    readFile: jest.fn().mockResolvedValue('{"format":"partyplanner-backup"}'),
    chooseRestoreFile: jest.fn().mockResolvedValue({
      uri: 'content://drive/backup',
      name: 'partyplanner-latest.json',
    }),
    releasePersistableUriPermission: jest.fn().mockResolvedValue(undefined),
  };
}

test('forwards document tree operations without requesting account access', async () => {
  const native = nativeModule();
  const destination = createDocumentTreeDestination(native);

  await expect(destination.chooseTree()).resolves.toBe('content://drive/folder');
  await expect(destination.listPersistedTreeUris()).resolves.toHaveLength(2);
  await expect(destination.hasAccess('content://drive/folder')).resolves.toBe(true);
  await destination.writeAtomic('content://drive/folder', 'partyplanner-latest.json', 'private');
  await expect(destination.listRecoveryFiles('content://drive/folder')).resolves.toHaveLength(1);
  await expect(destination.listLatestFiles('content://drive/folder')).resolves.toHaveLength(1);
  await destination.deleteFile('content://drive/folder', 'content://drive/recovery');
  await expect(destination.readFile('content://drive/backup')).resolves.toContain('partyplanner');
  await expect(destination.chooseRestoreFile()).resolves.toMatchObject({
    uri: 'content://drive/backup',
  });
  await destination.releaseTree('content://drive/folder');

  expect(native.writeAtomic).toHaveBeenCalledWith(
    'content://drive/folder',
    'partyplanner-latest.json',
    'private',
  );
  expect(native.deleteFile).toHaveBeenCalledWith(
    'content://drive/folder',
    'content://drive/recovery',
  );
  expect(native.releasePersistableUriPermission).toHaveBeenCalledWith(
    'content://drive/folder',
  );
});

test('returns a structured provider error when the Android module is unavailable', async () => {
  const destination = createDocumentTreeDestination(null);

  await expect(destination.chooseTree()).rejects.toEqual({
    code: 'PROVIDER_UNAVAILABLE',
    message: 'Le sélecteur de documents Android est indisponible.',
  });
});
