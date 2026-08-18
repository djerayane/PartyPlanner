import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { Linking, Modal, TextInput } from 'react-native';

import { RootNavigator } from '../../app/_layout';
import CheckInScreen from '../../app/events/[eventId]/scan';
import RegisterGuestScreen from '../../app/events/[eventId]/register';
import RegistrationDetailsScreen from '../../app/registrations/[registrationId]';
import SettingsScreen from '../../app/settings/index';
import type {
  BackupDestination,
  RecoveryFile,
  RestoreFile,
} from '@/backup/destination';
import { createExpoContactDirectory } from '@/contacts/contactDirectory';
import type { CreateRegistrationInput, RegistrationRecord } from '@/domain/types';
import { renderInvitationImage } from '@/sharing/invitation';
import { shareInvitation, shareInvitationText } from '@/sharing/outgoingShare';
import { AppServicesProvider } from '@/state/appServices';

import {
  completedSettings,
  makeEvent,
  makeRegistration,
  TestRepository,
} from './test-repository';

type RouteParams = {
  eventId?: string;
  mode?: string;
  registrationId?: string;
  sharedPhone?: string;
};

let mockPathname = '/';
let mockParams: RouteParams = { eventId: 'event-1' };
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockSetParams = jest.fn();
const mockGetInitialShare = jest.fn();
const mockClearInitialShare = jest.fn();
let incomingShareListener: ((payload: {
  mimeType?: string;
  text?: string;
  token: string;
}) => void) | undefined;
let mockCameraPermission = { canAskAgain: true, granted: true };
const mockRequestCameraPermission = jest.fn();

jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = require('react');
    React.useEffect(effect, [effect]);
  },
  useLocalSearchParams: () => mockParams,
  usePathname: () => mockPathname,
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    setParams: mockSetParams,
  }),
}));

jest.mock('expo-router/stack', () => {
  const React = require('react');
  const { View } = require('react-native');
  const Screen = () => null;
  const Stack = ({ children }: { children: React.ReactNode }) =>
    React.createElement(View, { accessibilityLabel: 'Pile de navigation' }, children);
  Stack.Screen = Screen;
  return { Stack };
});

jest.mock('@/sharing/incomingShare', () => ({
  addIncomingShareListener: (listener: typeof incomingShareListener) => {
    incomingShareListener = listener;
    return { remove: jest.fn() };
  },
  clearInitialShare: (token: string) => mockClearInitialShare(token),
  getInitialShare: () => mockGetInitialShare(),
}));

jest.mock('@/contacts/contactDirectory', () => ({
  ...jest.requireActual('@/contacts/contactDirectory'),
  createExpoContactDirectory: jest.fn(),
}));

jest.mock('expo-camera', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    CameraView: (props: object) => React.createElement(View, {
      ...props,
      testID: 'camera-view',
    }),
    useCameraPermissions: () => [mockCameraPermission, mockRequestCameraPermission],
  };
});

jest.mock('react-native-qrcode-svg', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return function QRCode() {
    return React.createElement(Text, null, 'QR code');
  };
});

jest.mock('@/sharing/invitation', () => ({
  ...jest.requireActual('@/sharing/invitation'),
  renderInvitationImage: jest.fn(),
}));

jest.mock('@/sharing/outgoingShare', () => ({
  shareInvitation: jest.fn(),
  shareInvitationText: jest.fn(),
}));

class RetryRegistrationRepository extends TestRepository {
  attempts = 0;

  override async createRegistration(
    input: CreateRegistrationInput,
  ): Promise<RegistrationRecord> {
    this.attempts += 1;
    if (this.attempts === 1) throw new Error('database unavailable');
    return super.createRegistration(input);
  }
}

class ErrorDestination implements BackupDestination {
  accessGranted = true;
  restoreContent = '';
  restoreFile: RestoreFile | null = null;

  async chooseTree() { return 'content://drive/new-partyplanner'; }
  async listPersistedTreeUris() { return []; }
  async releaseTree() {}
  async hasAccess() { return this.accessGranted; }
  async writeAtomic() {}
  async listRecoveryFiles(): Promise<RecoveryFile[]> { return []; }
  async listLatestFiles(): Promise<RecoveryFile[]> { return []; }
  async deleteFile() {}
  async readFile() { return this.restoreContent; }
  async chooseRestoreFile() { return this.restoreFile; }
}

beforeEach(() => {
  mockPathname = '/';
  mockParams = { eventId: 'event-1' };
  mockPush.mockReset();
  mockReplace.mockReset();
  mockSetParams.mockReset();
  mockGetInitialShare.mockReset().mockResolvedValue(null);
  mockClearInitialShare.mockReset().mockResolvedValue(undefined);
  incomingShareListener = undefined;
  mockCameraPermission = { canAskAgain: true, granted: true };
  mockRequestCameraPermission.mockReset().mockResolvedValue({
    canAskAgain: true,
    granted: true,
  });
  jest.mocked(createExpoContactDirectory).mockReset().mockReturnValue({
    getPermission: async () => 'denied',
    refresh: jest.fn(),
    requestAccess: async () => 'denied',
    resolveByPhone: async () => null,
  });
  jest.mocked(renderInvitationImage).mockReset()
    .mockResolvedValue('file:///cache/invitation.png');
  jest.mocked(shareInvitation).mockReset().mockResolvedValue('shared');
  jest.mocked(shareInvitationText).mockReset().mockResolvedValue('shared');
  jest.spyOn(Linking, 'openSettings').mockReset().mockResolvedValue(undefined);
});

function field(view: ReturnType<typeof render>, label: string) {
  const input = view.UNSAFE_getAllByType(TextInput).find(
    (candidate) => candidate.props.accessibilityLabel === label,
  );
  if (!input) throw new Error(`Missing labeled field: ${label}`);
  return input;
}

test('retries a database write without clearing any registration field', async () => {
  const repository = new RetryRegistrationRepository({
    events: [makeEvent()],
    settings: { ...completedSettings, contactLookupEnabled: false },
  });
  const view = render(
    <AppServicesProvider
      createId={() => 'registration-retried'}
      initialize={async () => repository}
      now={() => '2026-08-18T12:00:00.000Z'}>
      <RegisterGuestScreen />
    </AppServicesProvider>,
  );

  await view.findByText('Téléphone');
  fireEvent.changeText(field(view, 'Téléphone'), '06 12 34 56 78');
  fireEvent.changeText(field(view, 'Nom facultatif'), 'Camille');
  fireEvent.changeText(field(view, 'Invités supplémentaires'), '2');
  fireEvent.press(view.getByRole('button', { name: 'Ajouter l’invité' }));

  expect(await view.findByRole('alert')).toHaveTextContent(
    /Impossible d’ajouter cet invité\./,
  );
  expect(field(view, 'Téléphone').props.value).toBe('06 12 34 56 78');
  expect(field(view, 'Nom facultatif').props.value).toBe('Camille');
  expect(field(view, 'Invités supplémentaires').props.value).toBe('2');

  fireEvent.press(view.getByRole('button', { name: 'Réessayer l’ajout' }));
  await waitFor(() => expect(repository.registrations).toHaveLength(1));
  expect(repository.registrations[0]).toMatchObject({
    additionalGuests: 2,
    displayName: 'Camille',
    phoneE164: '+33612345678',
  });
});

test('marks a no-number share so the phone field opens ready for input', async () => {
  mockGetInitialShare.mockResolvedValue({
    mimeType: 'text/plain',
    text: 'Je vous envoie le numéro plus tard.',
    token: 'share-no-number',
  });
  const repository = new TestRepository({ events: [makeEvent()] });
  render(
    <AppServicesProvider initialize={async () => repository}>
      <RootNavigator />
    </AppServicesProvider>,
  );

  await waitFor(() => expect(mockPush).toHaveBeenCalledWith({
    pathname: '/events/[eventId]/register',
    params: { eventId: 'event-1', focusPhone: '1' },
  }));
  expect(mockClearInitialShare).toHaveBeenCalledWith('share-no-number');
});

test('confines accessibility focus while choosing among several shared numbers', async () => {
  const repository = new TestRepository({ events: [makeEvent()] });
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <RootNavigator />
    </AppServicesProvider>,
  );
  await waitFor(() => expect(incomingShareListener).toBeDefined());

  act(() => incomingShareListener?.({
    mimeType: 'text/plain',
    text: '06 12 34 56 78 ou 07 11 22 33 44',
    token: 'share-two-numbers',
  }));

  expect(await view.findByText('Choisissez un numéro')).toBeTruthy();
  expect(view.UNSAFE_getByType(Modal).props.accessibilityViewIsModal).toBe(true);
  expect(view.getByRole('button', { name: '+33612345678' })).toBeTruthy();
  expect(view.getByRole('button', { name: '+33711223344' })).toBeTruthy();

  act(() => view.UNSAFE_getByType(Modal).props.onRequestClose());
  await waitFor(() => expect(view.queryByText('Choisissez un numéro')).toBeNull());
  expect(mockClearInitialShare).toHaveBeenCalledWith('share-two-numbers');
});

test('keeps a failed invitation share recoverable through resend', async () => {
  mockParams = { registrationId: 'registration-14' };
  jest.mocked(shareInvitation).mockRejectedValueOnce(new Error('share unavailable'));
  const registration = makeRegistration(14);
  const repository = new TestRepository({
    events: [makeEvent()],
    registrations: [registration],
  });
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <RegistrationDetailsScreen />
    </AppServicesProvider>,
  );

  await view.findByText('Fête du quartier');
  fireEvent.press(view.getByRole('button', { name: 'Renvoyer l’invitation' }));
  expect(await view.findByRole('alert')).toHaveTextContent(
    /Impossible de partager l’invitation\./,
  );
  expect(repository.registrations).toContain(registration);

  fireEvent.press(view.getByRole('button', { name: 'Renvoyer l’invitation' }));
  expect(await view.findByText('Partage ouvert.')).toBeTruthy();
  expect(shareInvitation).toHaveBeenCalledTimes(2);
});

test('focuses numeric entry after camera permission denial', async () => {
  mockParams = { eventId: 'event-1', mode: 'qr' };
  mockCameraPermission = { canAskAgain: true, granted: false };
  mockRequestCameraPermission.mockResolvedValue({
    canAskAgain: false,
    granted: false,
  });
  const repository = new TestRepository({
    events: [makeEvent()],
    registrations: [makeRegistration(7)],
  });
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <CheckInScreen />
    </AppServicesProvider>,
  );

  fireEvent.press(await view.findByRole('button', { name: 'Autoriser la caméra' }));
  expect(await view.findByText('Caméra non disponible')).toBeTruthy();
  expect(field(view, 'Numéro d’entrée').props.autoFocus).toBe(true);
});

test('keeps registration usable after contact denial and opens Android settings', async () => {
  mockParams = { eventId: 'event-1', sharedPhone: '06 12 34 56 78' };
  const repository = new TestRepository({
    events: [makeEvent()],
    settings: { ...completedSettings, contactLookupEnabled: true },
  });
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <RegisterGuestScreen />
    </AppServicesProvider>,
  );

  expect(await view.findByRole('alert')).toHaveTextContent(
    /Accès aux contacts non accordé\./,
  );
  expect(field(view, 'Téléphone').props.value).toBe('06 12 34 56 78');
  fireEvent.press(view.getByRole('button', { name: 'Ouvrir les réglages Android' }));
  expect(Linking.openSettings).toHaveBeenCalledTimes(1);
});

test('explains revoked backup permission and offers folder re-selection', async () => {
  const repository = new TestRepository({
    settings: {
      ...completedSettings,
      backupFolderUri: 'content://drive/partyplanner',
      backupStatus: 'pending',
    },
  });
  const destination = new ErrorDestination();
  destination.accessGranted = false;
  const view = render(
    <AppServicesProvider
      backupDestination={destination}
      initialize={async () => repository}>
      <SettingsScreen />
    </AppServicesProvider>,
  );

  fireEvent.press(await view.findByRole('button', { name: 'Sauvegarder maintenant' }));

  expect(await view.findByRole('alert')).toHaveTextContent(
    /L’accès au dossier de sauvegarde a été retiré\./,
  );
  expect(view.getByRole('button', { name: 'Choisir à nouveau le dossier' })).toBeTruthy();
  expect(repository.events).toEqual([]);
});

test('reports an invalid restore while preserving all local data', async () => {
  const localEvent = makeEvent({ id: 'local-event', name: 'Événement local' });
  const repository = new TestRepository({
    events: [localEvent],
    settings: {
      ...completedSettings,
      backupFolderUri: 'content://drive/partyplanner',
      backupStatus: 'up_to_date',
    },
  });
  const destination = new ErrorDestination();
  destination.restoreFile = {
    name: 'sauvegarde-invalide.json',
    uri: 'content://drive/sauvegarde-invalide',
  };
  destination.restoreContent = '{ contenu invalide';
  const view = render(
    <AppServicesProvider
      backupDestination={destination}
      initialize={async () => repository}>
      <SettingsScreen />
    </AppServicesProvider>,
  );

  fireEvent.press(await view.findByRole('button', { name: 'Restaurer' }));

  expect(await view.findByRole('alert')).toHaveTextContent(
    'Ce fichier de sauvegarde est invalide. Les données locales sont inchangées.',
  );
  expect(repository.events).toEqual([localEvent]);
});
