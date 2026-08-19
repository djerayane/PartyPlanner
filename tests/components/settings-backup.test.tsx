import { fireEvent, render, waitFor } from '@testing-library/react-native';

import SettingsScreen from '../../app/settings/index';
import { createExpoContactDirectory } from '@/contacts/contactDirectory';
import { AppServicesProvider } from '@/state/appServices';
import { completedSettings, makeEvent, TestRepository } from './test-repository';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/contacts/contactDirectory', () => ({
  ...jest.requireActual('@/contacts/contactDirectory'),
  createExpoContactDirectory: jest.fn(),
}));

function renderSettings(repository: TestRepository) {
  return render(
    <AppServicesProvider initialize={async () => repository}>
      <SettingsScreen />
    </AppServicesProvider>,
  );
}

beforeEach(() => {
  jest.mocked(createExpoContactDirectory).mockReturnValue({
    getPermission: async () => 'granted', refresh: jest.fn(),
    requestAccess: async () => 'granted', resolveByPhone: async () => null,
  });
});

test('offers automatic Google backup without folder or file controls', async () => {
  const view = renderSettings(new TestRepository({ settings: completedSettings }));

  expect(await view.findByText(/espace privé et invisible de votre Google Drive/)).toBeTruthy();
  expect(view.getByRole('button', { name: 'Continuer avec Google' })).toBeTruthy();
  expect(view.queryByText(/Choisir un dossier/)).toBeNull();
  expect(view.queryByRole('button', { name: 'Restaurer' })).toBeNull();
});

test('shows the connected account and cloud actions', async () => {
  const view = renderSettings(new TestRepository({
    settings: {
      ...completedSettings,
      backupAccountEmail: 'organisateur@gmail.com',
      backupConnectionState: 'connected',
      backupFolderUri: 'google-drive-appdata',
      backupInstallationId: 'phone-1',
      backupStatus: 'up_to_date',
    },
  }));

  expect(await view.findByText('organisateur@gmail.com')).toBeTruthy();
  expect(view.getByRole('button', { name: 'Sauvegarder maintenant' })).toBeTruthy();
  expect(view.getByRole('button', { name: 'Désactiver la sauvegarde' })).toBeTruthy();
  expect(view.getByRole('button', { name: 'Supprimer la sauvegarde Google' })).toBeTruthy();
});

test('allows contact-name lookup later without changing event data', async () => {
  const event = makeEvent();
  const repository = new TestRepository({
    events: [event], settings: { ...completedSettings, contactLookupEnabled: false },
  });
  const view = renderSettings(repository);

  fireEvent.press(await view.findByRole('button', { name: 'Activer les noms des contacts' }));

  await waitFor(() => expect(repository.settings.contactLookupEnabled).toBe(true));
  expect(repository.events).toEqual([event]);
});
