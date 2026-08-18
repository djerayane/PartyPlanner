import { fireEvent, render, waitFor } from '@testing-library/react-native';

import SettingsScreen from '../../app/settings/index';
import { exportBackup } from '@/backup/format';
import type {
  BackupDestination,
  RecoveryFile,
  RestoreFile,
} from '@/backup/destination';
import { AppServicesProvider } from '@/state/appServices';

import {
  completedSettings,
  makeEvent,
  TestRepository,
} from './test-repository';

const mockPush = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
}));

class SettingsDestination implements BackupDestination {
  chosenTree: string | null = 'content://drive/partyplanner';
  restoreFile: RestoreFile | null = null;
  restoreContent = '';
  writes: string[] = [];
  releasedTrees: string[] = [];
  persistedTreeUris: string[] = [];

  async chooseTree() {
    if (this.chosenTree && !this.persistedTreeUris.includes(this.chosenTree)) {
      this.persistedTreeUris.push(this.chosenTree);
    }
    return this.chosenTree;
  }
  async listPersistedTreeUris() { return [...this.persistedTreeUris]; }
  async hasAccess() { return true; }
  async writeAtomic(_treeUri: string, fileName: string) { this.writes.push(fileName); }
  async listRecoveryFiles(): Promise<RecoveryFile[]> { return []; }
  async listLatestFiles(): Promise<RecoveryFile[]> { return []; }
  async deleteFile() {}
  async readFile() { return this.restoreContent; }
  async chooseRestoreFile() { return this.restoreFile; }
  async releaseTree(treeUri: string) {
    this.releasedTrees.push(treeUri);
    this.persistedTreeUris = this.persistedTreeUris.filter((uri) => uri !== treeUri);
  }
}

function renderSettings(repository: TestRepository, destination = new SettingsDestination()) {
  return {
    destination,
    view: render(
      <AppServicesProvider
        backupDestination={destination}
        initialize={async () => repository}
        now={() => '2026-08-18T10:00:00.000Z'}>
        <SettingsScreen />
      </AppServicesProvider>,
    ),
  };
}

beforeEach(() => mockPush.mockClear());

test('explains backup privacy before the organizer opts in with a selected tree', async () => {
  const repository = new TestRepository({ settings: completedSettings });
  const { view } = renderSettings(repository);

  expect(await view.findByText(/contient des numéros de téléphone/)).toBeTruthy();
  expect(view.getByText(/La sauvegarde est non chiffrée/)).toBeTruthy();
  expect(view.getByText(/pas par un mot de passe PartyPlanner/)).toBeTruthy();
  fireEvent.press(view.getByRole('button', { name: 'Choisir un dossier' }));

  await waitFor(() => expect(repository.settings.backupFolderUri).toBe(
    'content://drive/partyplanner',
  ));
  expect(repository.settings.backupStatus).toBe('pending');
  expect(view.getByText('Sauvegarde en attente')).toBeTruthy();
});

test('disables backup and releases the persisted tree grant', async () => {
  const repository = new TestRepository({
    settings: {
      ...completedSettings,
      backupFolderUri: 'content://drive/old-folder',
      backupStatus: 'up_to_date',
    },
  });
  const { destination, view } = renderSettings(repository);
  destination.persistedTreeUris = ['content://drive/old-folder'];

  fireEvent.press(await view.findByRole('button', { name: 'Désactiver la sauvegarde' }));

  await waitFor(() => expect(repository.settings.backupFolderUri).toBeNull());
  expect(repository.settings.backupStatus).toBe('disabled');
  expect(destination.releasedTrees).toEqual(['content://drive/old-folder']);
});

test.each([
  ['up_to_date', 'Sauvegarde à jour'],
  ['pending', 'Sauvegarde en attente'],
  ['failed', 'Échec de la sauvegarde'],
] as const)('shows the French %s status as %s', async (backupStatus, label) => {
  const repository = new TestRepository({
    settings: {
      ...completedSettings,
      backupFolderUri: 'content://drive/partyplanner',
      backupStatus,
      lastSuccessfulBackupAt: '2026-08-18T09:00:00.000Z',
    },
  });
  const { view } = renderSettings(repository);

  expect(await view.findByText(label)).toBeTruthy();
  expect(view.getByText(/18 août 2026/)).toBeTruthy();
  expect(view.getByRole('button', { name: 'Changer de dossier' })).toBeTruthy();
  expect(view.getByRole('button', { name: 'Sauvegarder maintenant' })).toBeTruthy();
  expect(view.getByRole('button', { name: 'Restaurer' })).toBeTruthy();
  if (backupStatus === 'failed') {
    expect(view.getByRole('button', { name: 'Réessayer' })).toBeTruthy();
  }
});

test('restores the selected valid backup and reports record counts', async () => {
  const source = new TestRepository({
    events: [makeEvent({ id: 'event-restored', name: 'Événement restauré' })],
    settings: completedSettings,
  });
  const target = new TestRepository({
    settings: {
      ...completedSettings,
      backupFolderUri: 'content://drive/partyplanner',
      backupStatus: 'up_to_date',
    },
  });
  const destination = new SettingsDestination();
  destination.restoreFile = {
    uri: 'content://drive/selected',
    name: 'partyplanner-latest.json',
  };
  destination.restoreContent = await exportBackup(source, '2026-08-18T09:00:00.000Z');
  const { view } = renderSettings(target, destination);

  fireEvent.press(await view.findByRole('button', { name: 'Restaurer' }));

  expect(await view.findByText('1 événement, 0 inscriptions, 0 arrivées et 0 numéros bloqués restaurés.')).toBeTruthy();
  expect(target.events[0].id).toBe('event-restored');
  expect(view.getByText('Sauvegarde en attente')).toBeTruthy();
});
