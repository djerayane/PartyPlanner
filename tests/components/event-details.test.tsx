import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

import EventDetailsScreen from '../../app/events/[eventId]/index';
import {
  createExpoContactDirectory,
  type ContactDirectory,
} from '@/contacts/contactDirectory';
import { AppServicesProvider } from '@/state/appServices';

import {
  completedSettings,
  makeEvent,
  makeRegistration,
  TestRepository,
} from './test-repository';

const mockPush = jest.fn();
let focusCallback: (() => void | (() => void)) | null = null;

jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = require('react');
    focusCallback = effect;
    React.useEffect(effect, [effect]);
  },
  useLocalSearchParams: () => ({ eventId: 'event-1' }),
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('@/contacts/contactDirectory', () => ({
  ...jest.requireActual('@/contacts/contactDirectory'),
  createExpoContactDirectory: jest.fn(),
}));

beforeEach(() => {
  focusCallback = null;
  mockPush.mockClear();
});

function renderEvent(repository: TestRepository, directory: ContactDirectory) {
  jest.mocked(createExpoContactDirectory).mockReturnValue(directory);
  return render(
    <AppServicesProvider initialize={async () => repository}>
      <EventDetailsScreen />
    </AppServicesProvider>,
  );
}

function makeDirectory(resolveByPhone: ContactDirectory['resolveByPhone']): ContactDirectory {
  return {
    getPermission: async () => 'granted',
    refresh: jest.fn(),
    requestAccess: async () => 'granted',
    resolveByPhone: jest.fn(resolveByPhone),
  };
}

test('shows people totals, labeled actions, filter counts, and contact-aware guest rows', async () => {
  const arrived = makeRegistration(1, 2);
  arrived.phoneE164 = '+33612345678';
  arrived.arrivalTime = '19:45';
  const absent = makeRegistration(2);
  absent.phoneE164 = '+33687654321';
  const repository = new TestRepository({
    attendance: [{
      registrationId: arrived.id,
      checkedInAt: '2026-09-12T18:45:00.000Z',
      method: 'qr',
    }],
    events: [makeEvent()],
    registrations: [arrived, absent],
    settings: { ...completedSettings, contactLookupEnabled: true },
  });
  const directory = makeDirectory(async (phone) => (
    phone === arrived.phoneE164 ? 'Camille Martin' : null
  ));
  const view = renderEvent(repository, directory);

  expect(await view.findByText('4 personnes prévues')).toBeTruthy();
  expect(view.getByText('3 personnes arrivées')).toBeTruthy();
  expect(view.getByRole('button', { name: 'Ajouter un invité' })).toBeTruthy();
  expect(view.getByRole('button', { name: 'Scanner un QR' })).toBeTruthy();
  expect(view.getByRole('button', { name: 'Saisir un numéro' })).toBeTruthy();
  expect(view.getByRole('button', { name: "Clôturer l'événement" })).toBeTruthy();
  expect(view.getByRole('button', { name: 'Tous 2' })).toBeTruthy();
  expect(view.getByRole('button', { name: 'Arrivés 1' })).toBeTruthy();
  expect(view.getByRole('button', { name: 'Absents 1' })).toBeTruthy();
  expect(await view.findByText('Camille Martin')).toBeTruthy();
  expect(view.getByText('06 12 34 56 78')).toBeTruthy();
  expect(view.getAllByText('06 87 65 43 21')).toHaveLength(1);
  expect(view.getByText('Entrée n° 1')).toBeTruthy();
  expect(view.getByText('3 personnes')).toBeTruthy();
  expect(view.getByText('Arrivé')).toBeTruthy();
  expect(view.getByText('Absent')).toBeTruthy();
  expect(view.getByText('19:45')).toBeTruthy();

  const guestRow = view.getByRole('button', { name: 'Voir l’inscription de Camille Martin' });
  expect(guestRow.props.accessibilityHint).toBe(
    'Entrée n° 1. 3 personnes. Arrivée prévue à 19:45. Arrivé. Téléphone : 06 12 34 56 78.',
  );
  fireEvent.press(guestRow);
  expect(mockPush).toHaveBeenCalledWith('/registrations/registration-1');

  fireEvent.press(view.getByRole('button', { name: 'Scanner un QR' }));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/events/[eventId]/scan',
    params: { eventId: 'event-1', mode: 'qr' },
  });

  fireEvent.press(view.getByRole('button', { name: "Clôturer l'événement" }));
  expect(mockPush).toHaveBeenCalledWith('/events/event-1/close');
});

test('explains how to add the first guest when an event is empty', async () => {
  const view = renderEvent(
    new TestRepository({ events: [makeEvent()] }),
    makeDirectory(async () => null),
  );

  expect(await view.findByText('Aucun invité pour le moment')).toBeTruthy();
  expect(view.getByText(
    'Ajoutez un invité ici ou partagez un message depuis WhatsApp.',
  )).toBeTruthy();
  expect(view.getByRole('button', { name: 'Ajouter un invité' })).toBeTruthy();
});

test('uses the correct singular in the event capacity summary', async () => {
  const view = renderEvent(
    new TestRepository({
      events: [makeEvent({ capacity: 1 })],
      registrations: [makeRegistration(1)],
    }),
    makeDirectory(async () => null),
  );

  expect(await view.findByText('1 personne prévue sur 1')).toBeTruthy();
});

test('filters rows without changing the people-based counts', async () => {
  const arrived = makeRegistration(1, 1);
  arrived.displayName = 'Alice';
  const absent = makeRegistration(2, 3);
  absent.displayName = 'Benoît';
  const repository = new TestRepository({
    attendance: [{
      registrationId: arrived.id,
      checkedInAt: '2026-09-12T18:45:00.000Z',
      method: 'entry_number',
    }],
    events: [makeEvent()],
    registrations: [arrived, absent],
  });
  const view = renderEvent(repository, makeDirectory(async () => null));

  expect(await view.findByText('6 personnes prévues')).toBeTruthy();
  expect(view.getByText('2 personnes arrivées')).toBeTruthy();
  expect(view.getByRole('button', { name: 'Tous 2' }).props.accessibilityState).toMatchObject({
    selected: true,
  });
  expect(view.getByText('✓ Tous 2')).toBeTruthy();
  fireEvent.press(view.getByRole('button', { name: 'Absents 1' }));

  expect(view.getByRole('button', { name: 'Tous 2' }).props.accessibilityState).toMatchObject({
    selected: false,
  });
  expect(view.getByRole('button', { name: 'Absents 1' }).props.accessibilityState).toMatchObject({
    selected: true,
  });
  expect(view.queryByText('✓ Tous 2')).toBeNull();
  expect(view.getByText('✓ Absents 1')).toBeTruthy();
  expect(view.queryByText('Alice')).toBeNull();
  expect(view.getByText('Benoît')).toBeTruthy();
  expect(view.getByText('6 personnes prévues')).toBeTruthy();
  expect(view.getByText('2 personnes arrivées')).toBeTruthy();
});

test('invalidates the contact cache and reloads renamed contacts on focus', async () => {
  const registration = makeRegistration(1);
  registration.phoneE164 = '+33612345678';
  let contactName = 'Ancien nom';
  const directory = makeDirectory(async () => contactName);
  const repository = new TestRepository({
    events: [makeEvent()],
    registrations: [registration],
    settings: { ...completedSettings, contactLookupEnabled: true },
  });
  const view = renderEvent(repository, directory);

  expect(await view.findByText('Ancien nom')).toBeTruthy();
  contactName = 'Nouveau nom';
  await act(async () => {
    focusCallback?.();
  });

  expect(await view.findByText('Nouveau nom')).toBeTruthy();
  expect(view.queryByText('Ancien nom')).toBeNull();
  expect(directory.refresh).toHaveBeenCalledTimes(2);
  await waitFor(() => expect(directory.resolveByPhone).toHaveBeenCalledTimes(2));
});
