import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { act } from 'react';
import { Alert, TextInput } from 'react-native';

import RegistrationDetailsScreen from '../../app/registrations/[registrationId]';
import {
  createExpoContactDirectory,
  resolveGuestLabel,
  type ContactDirectory,
} from '@/contacts/contactDirectory';
import { renderInvitationImage } from '@/sharing/invitation';
import { shareInvitation, shareInvitationText } from '@/sharing/outgoingShare';
import { AppServicesProvider } from '@/state/appServices';

import { makeEvent, makeRegistration, TestRepository } from './test-repository';

let mockParams: { registrationId: string; autoShare?: string } = {
  registrationId: 'registration-14',
};
const mockSetParams = jest.fn();
const mockReplace = jest.fn();
let focusCallback: (() => void | (() => void)) | null = null;

jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = require('react');
    focusCallback = effect;
    React.useEffect(effect, [effect]);
  },
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ replace: mockReplace, setParams: mockSetParams }),
}));

jest.mock('@/contacts/contactDirectory', () => ({
  ...jest.requireActual('@/contacts/contactDirectory'),
  createExpoContactDirectory: jest.fn(),
}));

jest.mock('react-native-qrcode-svg', () => {
  const React = require('react');
  const { Text: NativeText } = require('react-native');
  return function QRCode() {
    return React.createElement(NativeText, null, 'QR code');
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

beforeEach(() => {
  focusCallback = null;
  mockParams = { registrationId: 'registration-14' };
  mockReplace.mockReset();
  mockSetParams.mockReset().mockImplementation(
    (next: { autoShare?: string }) => {
      mockParams = { ...mockParams, ...next };
      if (next.autoShare === undefined) delete mockParams.autoShare;
    },
  );
  jest.mocked(renderInvitationImage).mockReset()
    .mockResolvedValue('file:///cache/invitation.png');
  jest.mocked(shareInvitation).mockReset().mockResolvedValue('shared');
  jest.mocked(shareInvitationText).mockReset().mockResolvedValue('shared');
  jest.mocked(createExpoContactDirectory).mockReset().mockReturnValue({
    getPermission: async () => 'denied',
    refresh: jest.fn(),
    requestAccess: async () => 'denied',
    resolveByPhone: async () => null,
  });
  jest.spyOn(Alert, 'alert').mockReset();
});

function renderDetails(repository: TestRepository) {
  return render(detailsElement(repository));
}

function detailsElement(repository: TestRepository) {
  return (
    <AppServicesProvider initialize={async () => repository}>
      <RegistrationDetailsScreen />
    </AppServicesProvider>
  );
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((promiseResolve) => {
    resolve = promiseResolve;
  });
  return { promise, resolve };
}

function field(view: ReturnType<typeof render>, label: string) {
  const input = view.UNSAFE_getAllByType(TextInput).find(
    (candidate) => candidate.props.accessibilityLabel === label,
  );
  if (!input) throw new Error(`Missing labeled field: ${label}`);
  return input;
}

function pressAlertAction(label: string) {
  const call = jest.mocked(Alert.alert).mock.calls.at(-1);
  const actions = call?.[2];
  const action = actions?.find((candidate) => candidate.text === label);
  if (!action?.onPress) throw new Error(`Missing alert action: ${label}`);
  action.onPress();
}

test('keeps the saved registration when the initial invitation share is cancelled', async () => {
  mockParams = { registrationId: 'registration-14', autoShare: '1' };
  jest.mocked(shareInvitation).mockResolvedValue('cancelled');
  const registration = makeRegistration(14, 2);
  const repository = new TestRepository({
    events: [makeEvent()],
    registrations: [registration],
  });
  const view = renderDetails(repository);

  expect(await view.findByText('Fête du quartier')).toBeTruthy();
  await waitFor(() => expect(shareInvitation).toHaveBeenCalledTimes(1));

  expect(repository.registrations).toContain(registration);
  expect(await view.findByText(
    'Invitation non envoyée. L’inscription est bien enregistrée.',
  )).toBeTruthy();
});

test('uses the persisted invitation template for the actual automatic share', async () => {
  mockParams = { registrationId: 'registration-14', autoShare: '1' };
  const repository = new TestRepository({
    events: [makeEvent()],
    registrations: [makeRegistration(14, 2)],
  });
  await repository.updateSettings({
    invitationMessageTemplate:
      'Bienvenue à {eventName}. Code {entryNumber}. Groupe {partySize}.',
  });

  const view = renderDetails(repository);

  await view.findByText('Fête du quartier');
  await waitFor(() => expect(shareInvitation).toHaveBeenCalledWith({
    imageUri: 'file:///cache/invitation.png',
    message: 'Bienvenue à Fête du quartier. Code 14. Groupe 3.',
  }));
});

test('consumes automatic sharing so remounting the route does not replay it', async () => {
  mockParams = { registrationId: 'registration-14', autoShare: '1' };
  const repository = new TestRepository({
    events: [makeEvent()],
    registrations: [makeRegistration(14)],
  });
  const firstView = renderDetails(repository);

  await firstView.findByText('Fête du quartier');
  await waitFor(() => expect(shareInvitation).toHaveBeenCalledTimes(1));
  expect(mockSetParams).toHaveBeenCalledWith({ autoShare: undefined });
  firstView.unmount();

  const secondView = renderDetails(repository);
  await secondView.findByText('Fête du quartier');
  await waitFor(() => expect(shareInvitation).toHaveBeenCalledTimes(1));
});

test('waits to claim a changed registration until the active share finishes', async () => {
  mockParams = { registrationId: 'registration-14', autoShare: '1' };
  const firstShare = deferred<'shared' | 'cancelled'>();
  jest.mocked(shareInvitation)
    .mockImplementationOnce(() => firstShare.promise)
    .mockResolvedValueOnce('shared');
  const repository = new TestRepository({
    events: [makeEvent()],
    registrations: [makeRegistration(14), makeRegistration(15, 1)],
  });
  const view = renderDetails(repository);

  await view.findByText('Entrée n° 14');
  await waitFor(() => expect(shareInvitation).toHaveBeenCalledTimes(1));
  expect(mockSetParams).toHaveBeenCalledTimes(1);

  mockParams = { registrationId: 'registration-15', autoShare: '1' };
  await act(async () => {
    view.rerender(detailsElement(repository));
    await Promise.resolve();
  });

  expect(shareInvitation).toHaveBeenCalledTimes(1);
  expect(mockSetParams).toHaveBeenCalledTimes(1);
  expect(mockParams).toEqual({ registrationId: 'registration-15', autoShare: '1' });

  await act(async () => {
    firstShare.resolve('shared');
  });

  await waitFor(() => expect(shareInvitation).toHaveBeenCalledTimes(2));
  expect(mockSetParams).toHaveBeenCalledTimes(2);
  expect(mockParams).toEqual({ registrationId: 'registration-15' });
  expect(shareInvitation).toHaveBeenLastCalledWith({
    imageUri: 'file:///cache/invitation.png',
    message: 'Invitation Fête du quartier 15 2',
  });
});

test('reloads current event and party data before resending', async () => {
  const registration = makeRegistration(14);
  const event = makeEvent();
  const repository = new TestRepository({
    events: [event],
    registrations: [registration],
  });
  const view = renderDetails(repository);

  expect(await view.findByText('1 personne')).toBeTruthy();
  event.name = 'Soirée mise à jour';
  registration.additionalGuests = 2;
  fireEvent.press(view.getByRole('button', { name: 'Renvoyer l’invitation' }));

  await waitFor(() => expect(shareInvitation).toHaveBeenCalledWith({
    imageUri: 'file:///cache/invitation.png',
    message: 'Invitation Soirée mise à jour 14 3',
  }));
  expect(await view.findByText('Soirée mise à jour')).toBeTruthy();
  expect(view.getByText('3 personnes')).toBeTruthy();
});

test('opens the one-line text fallback when invitation capture fails', async () => {
  jest.mocked(renderInvitationImage).mockRejectedValue(new Error('capture failed'));
  const registration = makeRegistration(14);
  const repository = new TestRepository({
    events: [makeEvent()],
    registrations: [registration],
  });
  const view = renderDetails(repository);

  expect(await view.findByText('Fête du quartier')).toBeTruthy();
  fireEvent.press(view.getByRole('button', { name: 'Renvoyer l’invitation' }));

  await waitFor(() => expect(shareInvitationText).toHaveBeenCalledWith(
    'Invitation Fête du quartier 14 1',
  ));
  expect(await view.findByText('Partage ouvert.')).toBeTruthy();
  expect(view.queryByText(
    'Impossible de partager l’invitation. L’inscription est bien enregistrée. Réessayez.',
  )).toBeNull();
  expect(repository.registrations).toContain(registration);
});

test('reports an inline error only when capture and text fallback both fail', async () => {
  jest.mocked(renderInvitationImage).mockRejectedValue(new Error('capture failed'));
  jest.mocked(shareInvitationText).mockRejectedValue(new Error('text share failed'));
  const registration = makeRegistration(14);
  const repository = new TestRepository({
    events: [makeEvent()],
    registrations: [registration],
  });
  const view = renderDetails(repository);

  expect(await view.findByText('Fête du quartier')).toBeTruthy();
  fireEvent.press(view.getByRole('button', { name: 'Renvoyer l’invitation' }));

  expect(await view.findByText(
    'Impossible de partager l’invitation. L’inscription est bien enregistrée. Réessayez.',
  )).toBeTruthy();
  expect(repository.registrations).toContain(registration);
});

test('revalidates invalid and duplicate phones before an edit', async () => {
  const registration = makeRegistration(14);
  const duplicate = makeRegistration(15);
  duplicate.phoneE164 = '+33612345678';
  const repository = new TestRepository({
    events: [makeEvent()],
    registrations: [registration, duplicate],
  });
  const view = renderDetails(repository);

  await view.findByText('Fête du quartier');
  fireEvent.changeText(field(view, 'Téléphone'), 'numéro incorrect');
  fireEvent.press(view.getByRole('button', { name: 'Enregistrer les modifications' }));
  expect(await view.findByText('Saisissez un numéro de téléphone valide.')).toBeTruthy();
  expect(registration.phoneE164).not.toBe('numéro incorrect');

  fireEvent.changeText(field(view, 'Téléphone'), '06 12 34 56 78');
  fireEvent.press(view.getByRole('button', { name: 'Enregistrer les modifications' }));
  expect(await view.findByText('Ce numéro est déjà inscrit à cet événement.')).toBeTruthy();
  expect(registration.phoneE164).not.toBe(duplicate.phoneE164);
});

test('rechecks blocklist and capacity while preserving entry and QR identity', async () => {
  const registration = makeRegistration(14);
  const originalEntryNumber = registration.entryNumber;
  const originalQrToken = registration.qrToken;
  const repository = new TestRepository({
    events: [makeEvent({ capacity: 1 })],
    registrations: [registration],
  });
  repository.blocks.push({
    phoneE164: registration.phoneE164,
    explanation: 'Absence non signalée',
    sourceEventId: 'event-old',
    blockedAt: '2026-07-01T12:00:00.000Z',
  });
  const view = renderDetails(repository);

  await view.findByText('Fête du quartier');
  fireEvent.changeText(field(view, 'Nom facultatif'), 'Camille corrigée');
  fireEvent.changeText(field(view, 'Invités supplémentaires'), '2');
  fireEvent.press(view.getByRole('button', { name: 'Enregistrer les modifications' }));

  expect(await view.findByText('Numéro bloqué')).toBeTruthy();
  expect(view.getByText('Absence non signalée')).toBeTruthy();
  fireEvent.press(view.getByRole('button', { name: 'Enregistrer quand même' }));
  expect(await view.findByText('Capacité dépassée')).toBeTruthy();
  fireEvent.press(view.getByRole('button', { name: 'Enregistrer quand même' }));

  expect(await view.findByText('Modifications enregistrées.')).toBeTruthy();
  expect(repository.registrations[0]).toMatchObject({
    displayName: 'Camille corrigée',
    additionalGuests: 2,
    entryNumber: originalEntryNumber,
    qrToken: originalQrToken,
  });
  expect(view.getByText(`Entrée n° ${originalEntryNumber}`)).toBeTruthy();
});

test('refreshes the current Android contact name when details regain focus', async () => {
  const registration = makeRegistration(14);
  let name = 'Ancien nom';
  const directory: ContactDirectory = {
    getPermission: async () => 'granted',
    refresh: jest.fn(),
    requestAccess: async () => 'granted',
    resolveByPhone: jest.fn(async () => name),
  };
  jest.mocked(createExpoContactDirectory).mockReturnValue(directory);
  const repository = new TestRepository({
    events: [makeEvent()],
    registrations: [registration],
    settings: {
      ...new TestRepository().settings,
      contactLookupEnabled: true,
    },
  });
  const view = renderDetails(repository);

  expect(await view.findByText('Nom du contact Android : Ancien nom')).toBeTruthy();
  name = 'Nouveau nom';
  await act(async () => {
    focusCallback?.();
  });

  expect(await view.findByText('Nom du contact Android : Nouveau nom')).toBeTruthy();
  expect(view.queryByText('Nom du contact Android : Ancien nom')).toBeNull();
  expect(jest.mocked(directory.refresh).mock.calls.length).toBeGreaterThanOrEqual(2);
});

test('does not let a slow focus refresh overwrite a completed edit', async () => {
  const registration = makeRegistration(14);
  const staleLookup = deferred<string | null>();
  let delayLookup = false;
  const directory: ContactDirectory = {
    getPermission: async () => 'granted',
    refresh: jest.fn(),
    requestAccess: async () => 'granted',
    resolveByPhone: jest.fn(async () => (
      delayLookup ? staleLookup.promise : 'Contact actuel'
    )),
  };
  jest.mocked(createExpoContactDirectory).mockReturnValue(directory);
  const repository = new TestRepository({
    events: [makeEvent()],
    registrations: [registration],
    settings: {
      ...new TestRepository().settings,
      contactLookupEnabled: true,
    },
  });
  const view = renderDetails(repository);

  await view.findByText('Nom du contact Android : Contact actuel');
  const callsBeforeRefresh = jest.mocked(directory.resolveByPhone).mock.calls.length;
  delayLookup = true;
  act(() => {
    focusCallback?.();
  });
  await waitFor(() => expect(directory.resolveByPhone).toHaveBeenCalledTimes(
    callsBeforeRefresh + 1,
  ));

  fireEvent.changeText(field(view, 'Nom facultatif'), 'Nom enregistré');
  fireEvent.changeText(field(view, 'Invités supplémentaires'), '2');
  fireEvent.press(view.getByRole('button', { name: 'Enregistrer les modifications' }));
  expect(await view.findByText('Modifications enregistrées.')).toBeTruthy();

  await act(async () => {
    staleLookup.resolve('Contact obsolète');
  });

  expect(field(view, 'Nom facultatif').props.value).toBe('Nom enregistré');
  expect(field(view, 'Invités supplémentaires').props.value).toBe('2');
  expect(view.getByText('3 personnes')).toBeTruthy();
  expect(view.queryByText('Nom du contact Android : Contact obsolète')).toBeNull();
});

test('clears old shared and Android names when the phone identity changes', async () => {
  const registration = makeRegistration(14);
  registration.sharedContactName = 'Ancien contact partagé';
  let contactsAvailable = true;
  const directory: ContactDirectory = {
    getPermission: async () => contactsAvailable ? 'granted' : 'denied',
    refresh: jest.fn(),
    requestAccess: async () => contactsAvailable ? 'granted' : 'denied',
    resolveByPhone: jest.fn(async () => (
      contactsAvailable ? 'Ancien contact Android' : null
    )),
  };
  jest.mocked(createExpoContactDirectory).mockReturnValue(directory);
  const repository = new TestRepository({
    events: [makeEvent()],
    registrations: [registration],
    settings: {
      ...new TestRepository().settings,
      contactLookupEnabled: true,
    },
  });
  const view = renderDetails(repository);

  expect(await view.findByText('Nom du contact Android : Ancien contact Android')).toBeTruthy();
  contactsAvailable = false;
  fireEvent.changeText(field(view, 'Téléphone'), '07 11 22 33 44');

  await waitFor(() => {
    expect(view.queryByText('Nom du contact Android : Ancien contact Android')).toBeNull();
  });
  fireEvent.press(view.getByRole('button', { name: 'Enregistrer les modifications' }));
  expect(await view.findByText('Modifications enregistrées.')).toBeTruthy();

  const saved = repository.registrations[0];
  expect(saved.sharedContactName).toBeNull();
  expect(resolveGuestLabel(saved, null)).toEqual({ primary: '07 11 22 33 44' });
});

test('confirms and undoes an accidental check-in', async () => {
  const registration = makeRegistration(14);
  const repository = new TestRepository({
    attendance: [{
      registrationId: registration.id,
      checkedInAt: '2026-08-18T18:15:00.000Z',
      method: 'qr',
    }],
    events: [makeEvent()],
    registrations: [registration],
  });
  const view = renderDetails(repository);

  expect(await view.findByText('Arrivé')).toBeTruthy();
  fireEvent.press(view.getByRole('button', { name: 'Annuler l’arrivée' }));
  expect(Alert.alert).toHaveBeenCalledWith(
    'Annuler l’arrivée ?',
    expect.any(String),
    expect.any(Array),
  );
  expect(repository.attendance).toHaveLength(1);
  pressAlertAction('Annuler l’arrivée');

  await waitFor(() => expect(repository.attendance).toHaveLength(0));
  expect(await view.findByText('Absent')).toBeTruthy();
});

test('confirms registration removal before deleting it', async () => {
  const registration = makeRegistration(14);
  const repository = new TestRepository({
    events: [makeEvent()],
    registrations: [registration],
  });
  const view = renderDetails(repository);

  await view.findByText('Fête du quartier');
  fireEvent.press(view.getByRole('button', { name: 'Supprimer l’inscription' }));
  expect(Alert.alert).toHaveBeenCalledWith(
    'Supprimer l’inscription ?',
    expect.any(String),
    expect.any(Array),
  );
  expect(repository.registrations).toHaveLength(1);
  pressAlertAction('Supprimer');

  await waitFor(() => expect(repository.registrations).toHaveLength(0));
  expect(mockReplace).toHaveBeenCalledWith('/events/event-1');
});
