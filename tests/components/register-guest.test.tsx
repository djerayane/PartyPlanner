import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { act } from 'react';
import { TextInput } from 'react-native';

import RegisterGuestScreen from '../../app/events/[eventId]/register';
import {
  createExpoContactDirectory,
  type ContactDirectory,
} from '@/contacts/contactDirectory';
import type { CreateRegistrationInput, RegistrationRecord } from '@/domain/types';
import { AppServicesProvider } from '@/state/appServices';

import {
  completedSettings,
  makeEvent,
  makeRegistration,
  TestRepository,
} from './test-repository';

const mockReplace = jest.fn();
let mockParams: { eventId: string; sharedPhone?: string; sharedName?: string } = {
  eventId: 'event-1',
};

jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = require('react');
    React.useEffect(effect, [effect]);
  },
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ replace: mockReplace }),
}));

jest.mock('@/contacts/contactDirectory', () => ({
  ...jest.requireActual('@/contacts/contactDirectory'),
  createExpoContactDirectory: jest.fn(),
}));

class RegistrationRepository extends TestRepository {
  createRegistrationCalls = 0;
  createRegistrationError: unknown = null;

  override async createRegistration(input: CreateRegistrationInput): Promise<RegistrationRecord> {
    this.createRegistrationCalls += 1;
    if (this.createRegistrationError) throw this.createRegistrationError;
    return super.createRegistration(input);
  }
}

beforeEach(() => {
  mockParams = { eventId: 'event-1' };
  mockReplace.mockClear();
  jest.mocked(createExpoContactDirectory).mockReset().mockReturnValue({
    getPermission: async () => 'denied',
    refresh: jest.fn(),
    requestAccess: async () => 'denied',
    resolveByPhone: async () => null,
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((promiseResolve) => {
    resolve = promiseResolve;
  });
  return { promise, resolve };
}

function renderForm(repository: RegistrationRepository) {
  let nextId = 0;
  return render(
    <AppServicesProvider
      createId={() => `generated-${++nextId}`}
      initialize={async () => repository}
      now={() => '2026-08-17T12:00:00.000Z'}>
      <RegisterGuestScreen />
    </AppServicesProvider>,
  );
}

function field(view: ReturnType<typeof render>, label: string) {
  const input = view.UNSAFE_getAllByType(TextInput).find(
    (candidate) => candidate.props.accessibilityLabel === label,
  );
  if (!input) throw new Error(`Missing labeled field: ${label}`);
  return input;
}

function makeRepository(input: ConstructorParameters<typeof RegistrationRepository>[0] = {}) {
  return new RegistrationRepository({
    events: [makeEvent()],
    settings: { ...completedSettings, contactLookupEnabled: true },
    ...input,
  });
}

it('keeps shared values editable and registers by phone after contact permission denial', async () => {
  mockParams = {
    eventId: 'event-1',
    sharedPhone: '06 12 34 56 78',
    sharedName: 'Camille partagée',
  };
  const repository = makeRepository();
  const view = renderForm(repository);

  await view.findByText('Téléphone');
  expect(field(view, 'Téléphone').props.value).toBe('06 12 34 56 78');
  expect(field(view, 'Nom facultatif').props.value).toBe('');
  expect(field(view, 'Invités supplémentaires').props.accessibilityLabel).toBe(
    'Invités supplémentaires',
  );

  fireEvent.press(view.getByRole('button', { name: 'Ajouter l’invité' }));

  await waitFor(() => expect(repository.registrations).toHaveLength(1));
  expect(repository.registrations[0]).toMatchObject({
    phoneE164: '+33612345678',
    displayName: null,
    sharedContactName: 'Camille partagée',
    additionalGuests: 0,
  });
  expect(mockReplace).toHaveBeenCalledWith({
    pathname: '/registrations/[registrationId]',
    params: { autoShare: '1', registrationId: 'generated-1' },
  });
});

it('opens the existing registration when the normalized phone is a duplicate', async () => {
  const existing = makeRegistration(7);
  existing.phoneE164 = '+33612345678';
  const repository = makeRepository({ registrations: [existing] });
  const view = renderForm(repository);

  await view.findByText('Téléphone');
  fireEvent.changeText(field(view, 'Téléphone'), '06 12 34 56 78');
  fireEvent.press(view.getByRole('button', { name: 'Ajouter l’invité' }));

  await waitFor(() => {
    expect(mockReplace).toHaveBeenCalledWith('/registrations/registration-7');
  });
  expect(repository.createRegistrationCalls).toBe(0);
});

it('requires separate block and capacity confirmations before creation', async () => {
  const existing = makeRegistration(1);
  const repository = makeRepository({
    events: [makeEvent({ capacity: 1 })],
    registrations: [existing],
  });
  repository.blocks.push({
    phoneE164: '+33612345678',
    explanation: 'Absence non signalée',
    sourceEventId: 'old-event',
    blockedAt: '2026-07-01T12:00:00.000Z',
  });
  const view = renderForm(repository);

  await view.findByText('Téléphone');
  fireEvent.changeText(field(view, 'Téléphone'), '06 12 34 56 78');
  fireEvent.changeText(field(view, 'Nom facultatif'), 'Camille');
  fireEvent.press(view.getByRole('button', { name: 'Ajouter l’invité' }));

  expect(await view.findByText('Absence non signalée')).toBeTruthy();
  expect(repository.createRegistrationCalls).toBe(0);
  fireEvent.press(view.getByRole('button', { name: 'Ajouter quand même' }));

  expect(await view.findByText(
    'Cette inscription porterait le total à 2 personnes pour une limite de 1.',
  )).toBeTruthy();
  expect(repository.createRegistrationCalls).toBe(0);
  fireEvent.press(view.getByRole('button', { name: 'Ajouter quand même' }));

  await waitFor(() => expect(repository.createRegistrationCalls).toBe(1));
  expect(repository.registrations.at(-1)?.displayName).toBe('Camille');
});

it('does not grant a block override when capacity was the only confirmed warning', async () => {
  const repository = makeRepository({
    events: [makeEvent({ capacity: 0 })],
  });
  const view = renderForm(repository);

  await view.findByText('Téléphone');
  fireEvent.changeText(field(view, 'Téléphone'), '06 12 34 56 78');
  fireEvent.press(view.getByRole('button', { name: 'Ajouter l’invité' }));

  expect(await view.findByText(
    'Cette inscription porterait le total à 1 personnes pour une limite de 0.',
  )).toBeTruthy();
  repository.blocks.push({
    phoneE164: '+33612345678',
    explanation: 'Blocage ajouté pendant la confirmation',
    sourceEventId: 'old-event',
    blockedAt: '2026-08-17T12:00:00.000Z',
  });
  fireEvent.press(view.getByRole('button', { name: 'Ajouter quand même' }));

  expect(await view.findByText('Blocage ajouté pendant la confirmation')).toBeTruthy();
  expect(repository.createRegistrationCalls).toBe(0);
  fireEvent.press(view.getByRole('button', { name: 'Ajouter quand même' }));

  await waitFor(() => expect(repository.createRegistrationCalls).toBe(1));
});

it('ignores an older contact lookup that resolves after the current phone lookup', async () => {
  mockParams = { eventId: 'event-1', sharedPhone: '06 12 34 56 78' };
  const firstLookup = deferred<string | null>();
  const secondLookup = deferred<string | null>();
  const directory: ContactDirectory = {
    getPermission: async () => 'granted',
    refresh: jest.fn(),
    requestAccess: async () => 'granted',
    resolveByPhone: jest.fn()
      .mockImplementationOnce(() => firstLookup.promise)
      .mockImplementationOnce(() => secondLookup.promise),
  };
  jest.mocked(createExpoContactDirectory).mockReturnValue(directory);
  const view = renderForm(makeRepository());

  await view.findByText('Téléphone');
  await waitFor(() => expect(directory.resolveByPhone).toHaveBeenCalledTimes(1));
  fireEvent.changeText(field(view, 'Téléphone'), '07 11 22 33 44');
  await waitFor(() => expect(directory.resolveByPhone).toHaveBeenCalledTimes(2));

  await act(async () => {
    secondLookup.resolve('Nom actuel');
  });
  expect(await view.findByText('Nom du contact Android : Nom actuel')).toBeTruthy();

  await act(async () => {
    firstLookup.resolve('Ancien nom');
  });

  await waitFor(() => {
    expect(view.queryByText('Nom du contact Android : Ancien nom')).toBeNull();
    expect(view.getByText('Nom du contact Android : Nom actuel')).toBeTruthy();
  });
});

it('returns from a capacity warning without clearing the form', async () => {
  const repository = makeRepository({
    events: [makeEvent({ capacity: 0 })],
  });
  const view = renderForm(repository);

  await view.findByText('Téléphone');
  fireEvent.changeText(field(view, 'Téléphone'), '06 12 34 56 78');
  fireEvent.changeText(field(view, 'Nom facultatif'), 'Camille');
  fireEvent.changeText(field(view, 'Invités supplémentaires'), '2');
  fireEvent.press(view.getByRole('button', { name: 'Ajouter l’invité' }));

  expect(await view.findByText(
    'Cette inscription porterait le total à 3 personnes pour une limite de 0.',
  )).toBeTruthy();
  fireEvent.press(view.getByRole('button', { name: 'Revenir' }));

  expect(field(view, 'Téléphone').props.value).toBe('06 12 34 56 78');
  expect(field(view, 'Nom facultatif').props.value).toBe('Camille');
  expect(field(view, 'Invités supplémentaires').props.value).toBe('2');
  expect(repository.createRegistrationCalls).toBe(0);
});

it('preserves every field after a registration write error', async () => {
  const repository = makeRepository();
  repository.createRegistrationError = new Error('database unavailable');
  const view = renderForm(repository);

  await view.findByText('Téléphone');
  fireEvent.changeText(field(view, 'Téléphone'), '06 12 34 56 78');
  fireEvent.changeText(field(view, 'Nom facultatif'), 'Camille');
  fireEvent.changeText(field(view, 'Invités supplémentaires'), '2');
  fireEvent.press(view.getByRole('button', { name: 'Ajouter l’invité' }));

  expect(await view.findByText('Impossible d’ajouter cet invité. Réessayez.')).toBeTruthy();
  expect(field(view, 'Téléphone').props.value).toBe('06 12 34 56 78');
  expect(field(view, 'Nom facultatif').props.value).toBe('Camille');
  expect(field(view, 'Invités supplémentaires').props.value).toBe('2');
});
