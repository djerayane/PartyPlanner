import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

import HomeScreen from '../../app/index';
import {
  AppServicesProvider,
  refreshAppData,
} from '@/state/appServices';
import type { EventRecord } from '@/domain/types';

import {
  makeEvent,
  makeRegistration,
  TestRepository,
} from './test-repository';

const mockPush = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
}));

beforeEach(() => {
  mockPush.mockClear();
});

it('gives an empty home one focused action and explains the first step', async () => {
  const view = render(
    <AppServicesProvider initialize={async () => new TestRepository()}>
      <HomeScreen />
    </AppServicesProvider>,
  );

  expect(await view.findByText('Aucun événement pour le moment')).toBeTruthy();
  expect(view.getByText(
    'Créez votre premier événement pour commencer à inscrire des invités.',
  )).toBeTruthy();
  expect(view.getAllByRole('button', { name: 'Créer un événement' })).toHaveLength(1);
});

it('uses the correct singular for an event capacity of one person', async () => {
  const view = render(
    <AppServicesProvider initialize={async () => new TestRepository({
      events: [makeEvent({ capacity: 1 })],
    })}>
      <HomeScreen />
    </AppServicesProvider>,
  );

  expect(await view.findByText('Capacité maximale : 1 personne')).toBeTruthy();
});

it('renders database-backed registration and expected-person summaries', async () => {
  const registrations = Array.from({ length: 18 }, (_, index) =>
    makeRegistration(index + 1, index < 5 ? 1 : 0),
  );
  const repository = new TestRepository({
    attendance: registrations.slice(0, 4).map((registration) => ({
      registrationId: registration.id,
      checkedInAt: '2026-09-12T18:45:00.000Z',
      method: 'entry_number',
    })),
    events: [makeEvent()],
    registrations,
  });
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <HomeScreen />
    </AppServicesProvider>,
  );

  expect(await view.findByText('18 inscrits, 23 personnes prévues')).toBeTruthy();
  expect(view.getByText('8 personnes arrivées')).toBeTruthy();
  expect(view.getByRole('button', { name: 'Fête du quartier' }).props.accessibilityHint)
    .toContain('18 inscrits, 23 personnes prévues. 8 personnes arrivées.');
  fireEvent.press(view.getByRole('button', { name: 'Créer un événement' }));
  expect(mockPush).toHaveBeenCalledWith('/events/new');
});

it('keeps the newest refresh result when an older query resolves later', async () => {
  let resolveOld: ((events: EventRecord[]) => void) | undefined;
  let resolveNew: ((events: EventRecord[]) => void) | undefined;
  const repository = new TestRepository();
  let call = 0;
  repository.listEvents = () => new Promise<EventRecord[]>((resolve) => {
    call += 1;
    if (call === 1) resolveOld = resolve;
    else resolveNew = resolve;
  });
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <HomeScreen />
    </AppServicesProvider>,
  );
  await waitFor(() => expect(call).toBe(1));

  act(() => refreshAppData());
  await waitFor(() => expect(call).toBe(2));
  await act(async () => resolveNew?.([makeEvent({ id: 'new', name: 'Nouvel événement' })]));
  expect(await view.findByText('Nouvel événement')).toBeTruthy();

  await act(async () => resolveOld?.([makeEvent({ id: 'old', name: 'Ancien résultat' })]));
  expect(view.queryByText('Ancien résultat')).toBeNull();
  expect(view.getByText('Nouvel événement')).toBeTruthy();
});

it('offers an inline retry when event loading fails', async () => {
  const repository = new TestRepository();
  repository.listEventsError = new Error('read failure');
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <HomeScreen />
    </AppServicesProvider>,
  );

  expect(await view.findByText('Impossible de charger les événements.')).toBeTruthy();
  repository.listEventsError = null;
  repository.events.push(makeEvent({ name: 'Après nouvelle tentative' }));
  fireEvent.press(view.getByRole('button', { name: 'Réessayer' }));

  expect(await view.findByText('Après nouvelle tentative')).toBeTruthy();
});
