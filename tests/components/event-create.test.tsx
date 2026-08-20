import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { TextInput } from 'react-native';

import EventCreateScreen from '../../app/events/new';
import { AppServicesProvider } from '@/state/appServices';

import { TestRepository } from './test-repository';

const mockReplace = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace }),
}));

jest.mock('@expo/ui/community/datetime-picker', () => ({
  DateTimePicker: ({ mode, ...props }: { mode: string }) => jest.requireActual('react').createElement(
    jest.requireActual('react-native').View,
    { testID: `${mode}-picker`, ...props },
  ),
}));

beforeEach(() => mockReplace.mockClear());

function renderForm(repository = new TestRepository()) {
  return render(
    <AppServicesProvider
      createId={() => 'event-42'}
      initialize={async () => repository}
      now={() => '2026-08-17T12:00:00.000Z'}>
      <EventCreateScreen />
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

function selectDateTime(view: ReturnType<typeof render>, value = new Date(2026, 8, 12, 18, 30)) {
  fireEvent.press(view.getByRole('button', { name: 'Choisir la date' }));
  fireEvent(
    view.getByTestId('date-picker'),
    'valueChange',
    { nativeEvent: { timestamp: 0, utcOffset: 0 } },
    value,
  );
  fireEvent.press(view.getByRole('button', { name: 'Choisir l’heure' }));
  fireEvent(
    view.getByTestId('time-picker'),
    'valueChange',
    { nativeEvent: { timestamp: 0, utcOffset: 0 } },
    value,
  );
}

it('groups event details and defaults to an unlimited capacity', async () => {
  const repository = new TestRepository();
  const view = renderForm(repository);

  await view.findByText("Nom de l'événement");
  expect(field(view, "Nom de l'événement").props.placeholder).toBe('Party');
  expect(view.queryByLabelText('Lieu facultatif')).toBeNull();
  fireEvent.changeText(field(view, "Nom de l'événement"), 'Bal populaire');
  selectDateTime(view);
  expect(view.getByText('Les essentiels')).toBeTruthy();
  expect(view.getByText('Date et heure')).toBeTruthy();
  expect(view.getByText('Nombre de participants')).toBeTruthy();
  expect(view.getByRole('button', { name: 'Sans limite' })).toBeTruthy();
  expect(view.queryByLabelText('Capacité maximale')).toBeNull();
  fireEvent.press(view.getByRole('button', { name: "Créer l'événement" }));

  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/events/event-42'));
  expect(repository.events[0]).toMatchObject({
    name: 'Bal populaire',
    location: null,
    capacity: null,
  });
});

it('selects a native local date and stores the corresponding instant', async () => {
  const repository = new TestRepository();
  const view = renderForm(repository);

  await view.findByText("Nom de l'événement");
  fireEvent.changeText(field(view, "Nom de l'événement"), 'Bal populaire');
  selectDateTime(view);
  fireEvent.press(view.getByRole('button', { name: "Créer l'événement" }));

  await waitFor(() => expect(repository.events).toHaveLength(1));
  expect(new Date(repository.events[0].startsAt).getHours()).toBe(18);
  expect(new Date(repository.events[0].startsAt).getMinutes()).toBe(30);
});

it.each(['0', '-2', '2,5', '9007199254740992'])(
  'rejects unsafe, nonpositive, or noninteger capacity %s inline',
  async (capacity) => {
  const view = renderForm();

  await view.findByText("Nom de l'événement");
  fireEvent.changeText(field(view, "Nom de l'événement"), 'Bal populaire');
  selectDateTime(view);
  fireEvent.press(view.getByRole('button', { name: 'Capacité limitée' }));
  fireEvent.changeText(field(view, 'Capacité maximale'), capacity);
  fireEvent.press(view.getByRole('button', { name: "Créer l'événement" }));

  expect(view.getByText('Saisissez un nombre entier supérieur à zéro.')).toBeTruthy();
  expect(field(view, 'Capacité maximale').props.value).toBe(capacity);
  expect(mockReplace).not.toHaveBeenCalled();
  },
);

it.each([
  ['00024', 24],
  ['9007199254740991', Number.MAX_SAFE_INTEGER],
])('normalizes the positive safe-integer capacity %s to %s', async (capacity, expected) => {
  const repository = new TestRepository();
  const view = renderForm(repository);

  await view.findByText("Nom de l'événement");
  fireEvent.changeText(field(view, "Nom de l'événement"), 'Bal populaire');
  selectDateTime(view);
  fireEvent.press(view.getByRole('button', { name: 'Capacité limitée' }));
  fireEvent.changeText(field(view, 'Capacité maximale'), capacity);
  fireEvent.press(view.getByRole('button', { name: "Créer l'événement" }));

  await waitFor(() => expect(repository.events).toHaveLength(1));
  expect(repository.events[0].capacity).toBe(expected);
});

it('keeps all input values when persistence fails', async () => {
  const repository = new TestRepository();
  repository.createEventError = new Error('database unavailable');
  const view = renderForm(repository);

  await view.findByText("Nom de l'événement");
  fireEvent.changeText(field(view, "Nom de l'événement"), 'Soirée des voisins');
  selectDateTime(view, new Date(2026, 9, 1, 19, 0));
  fireEvent.press(view.getByRole('button', { name: 'Capacité limitée' }));
  fireEvent.changeText(field(view, 'Capacité maximale'), '24');
  fireEvent.press(view.getByRole('button', { name: "Créer l'événement" }));

  expect(await view.findByText("Impossible de créer l'événement. Réessayez." )).toBeTruthy();
  expect(field(view, "Nom de l'événement").props.value).toBe('Soirée des voisins');
  expect(field(view, 'Capacité maximale').props.value).toBe('24');
  expect(mockReplace).not.toHaveBeenCalled();

  repository.createEventError = null;
  fireEvent.press(view.getByRole('button', { name: 'Réessayer la création' }));
  await waitFor(() => expect(repository.events).toHaveLength(1));
  expect(repository.events[0]).toMatchObject({
    capacity: 24,
    location: null,
    name: 'Soirée des voisins',
  });
});

it('offers capacity presets and ignores a retained limit when switched back to unlimited', async () => {
  const repository = new TestRepository();
  const view = renderForm(repository);

  await view.findByText("Nom de l'événement");
  fireEvent.changeText(field(view, "Nom de l'événement"), 'Bal populaire');
  fireEvent.press(view.getByRole('button', { name: 'Capacité limitée' }));
  fireEvent.press(view.getByRole('button', { name: '50 personnes' }));
  expect(field(view, 'Capacité maximale').props.value).toBe('50');

  fireEvent.press(view.getByRole('button', { name: 'Sans limite' }));
  expect(view.queryByLabelText('Capacité maximale')).toBeNull();
  fireEvent.press(view.getByRole('button', { name: "Créer l'événement" }));

  await waitFor(() => expect(repository.events).toHaveLength(1));
  expect(repository.events[0].capacity).toBeNull();
});
