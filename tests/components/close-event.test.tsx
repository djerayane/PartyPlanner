import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { act } from 'react';
import { Alert, TextInput } from 'react-native';

import CloseEventScreen from '../../app/events/[eventId]/close';
import { shareInvitationText } from '@/sharing/outgoingShare';
import { AppServicesProvider } from '@/state/appServices';

import { completedSettings, makeEvent, makeRegistration, TestRepository } from './test-repository';

const mockReplace = jest.fn();

jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = require('react');
    React.useEffect(effect, [effect]);
  },
  useLocalSearchParams: () => ({ eventId: 'event-1' }),
  useRouter: () => ({ replace: mockReplace }),
}));

jest.mock('@/sharing/outgoingShare', () => ({
  shareInvitationText: jest.fn(),
}));

beforeEach(() => {
  mockReplace.mockReset();
  jest.mocked(shareInvitationText).mockReset().mockResolvedValue('shared');
  jest.spyOn(Alert, 'alert').mockReset();
});

function pressAlertAction(label: string) {
  const actions = jest.mocked(Alert.alert).mock.calls.at(-1)?.[2];
  const action = actions?.find((candidate) => candidate.text === label);
  if (!action?.onPress) throw new Error(`Missing alert action: ${label}`);
  action.onPress();
}

function field(view: ReturnType<typeof render>, label: string) {
  const input = view.UNSAFE_getAllByType(TextInput).find(
    (candidate) => candidate.props.accessibilityLabel === label,
  );
  if (!input) throw new Error(`Missing labeled field: ${label}`);
  return input;
}

test('offers a contextual retry when the no-show list cannot load', async () => {
  const registration = makeRegistration(1);
  registration.displayName = 'Camille';
  const repository = new TestRepository({
    events: [makeEvent()],
    registrations: [registration],
  });
  const getEvent = repository.getEvent.bind(repository);
  let unavailable = true;
  repository.getEvent = async (eventId) => {
    if (unavailable) throw new Error('database unavailable');
    return getEvent(eventId);
  };
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <CloseEventScreen />
    </AppServicesProvider>,
  );

  expect(await view.findByRole('alert')).toHaveTextContent(
    /Impossible de charger cet événement\./,
  );
  unavailable = false;
  fireEvent.press(view.getByRole('button', { name: 'Réessayer' }));

  expect(await view.findByRole('checkbox', { name: 'Bloquer Camille' })).toBeTruthy();
});

test('selects only no-shows and counts one phone for an accompanied registration', async () => {
  const accompanied = makeRegistration(1, 3);
  accompanied.displayName = 'Camille';
  const absent = makeRegistration(2);
  absent.displayName = 'Benoît';
  const arrived = makeRegistration(3, 5);
  arrived.displayName = 'Alice';
  const repository = new TestRepository({
    attendance: [{
      registrationId: arrived.id,
      checkedInAt: '2026-09-12T18:45:00.000Z',
      method: 'qr',
    }],
    events: [makeEvent()],
    registrations: [accompanied, absent, arrived],
  });
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <CloseEventScreen />
    </AppServicesProvider>,
  );

  const first = await view.findByRole('checkbox', { name: 'Bloquer Camille' });
  expect(view.queryByRole('checkbox', { name: 'Bloquer Alice' })).toBeNull();
  expect(view.getByText('4 personnes')).toBeTruthy();
  expect(first.props.accessibilityState).toEqual({ checked: false });
  expect(view.queryAllByText('✓')).toHaveLength(0);

  fireEvent.press(first);
  expect(view.getAllByText('✓')).toHaveLength(1);
  expect(view.getByRole('button', {
    name: "Bloquer 1 numéro et clôturer l'événement",
  })).toBeTruthy();

  fireEvent.press(view.getByRole('checkbox', { name: 'Sélectionner tous les absents' }));
  expect(view.getAllByText('✓')).toHaveLength(3);
  expect(view.getByRole('button', {
    name: "Bloquer 2 numéros et clôturer l'événement",
  })).toBeTruthy();
  expect(view.getByRole('checkbox', { name: 'Bloquer Benoît' }).props.accessibilityState)
    .toEqual({ checked: true });
});

test('atomically updates existing blocks and closes only after destructive confirmation', async () => {
  const accompanied = makeRegistration(1, 3);
  accompanied.displayName = 'Camille';
  const absent = makeRegistration(2);
  absent.displayName = 'Benoît';
  const repository = new TestRepository({
    events: [makeEvent()],
    registrations: [accompanied, absent],
    settings: {
      ...completedSettings,
      blockExplanationMessageTemplate: 'Message enregistré',
    },
  });
  repository.blocks.push({
    phoneE164: accompanied.phoneE164,
    explanation: 'Ancienne explication',
    sourceEventId: 'older-event',
    blockedAt: '2026-01-02T12:00:00.000Z',
  });
  const view = render(
    <AppServicesProvider
      initialize={async () => repository}
      now={() => '2026-09-12T23:00:00.000Z'}>
      <CloseEventScreen />
    </AppServicesProvider>,
  );

  await view.findByRole('checkbox', { name: 'Bloquer Camille' });
  fireEvent.press(view.getByRole('checkbox', { name: 'Sélectionner tous les absents' }));
  fireEvent.changeText(field(view, 'Explication facultative'), 'Absence non signalée');
  fireEvent.press(view.getByRole('button', {
    name: "Bloquer 2 numéros et clôturer l'événement",
  }));

  expect(Alert.alert).toHaveBeenCalledWith(
    "Bloquer 2 numéros et clôturer l'événement ?",
    expect.any(String),
    expect.any(Array),
  );
  expect(repository.events[0].status).toBe('upcoming');
  expect(repository.blocks).toHaveLength(1);
  expect(shareInvitationText).not.toHaveBeenCalled();

  await act(async () => {
    pressAlertAction('Confirmer');
    await Promise.resolve();
  });

  await waitFor(() => expect(repository.events[0].status).toBe('closed'));
  expect(repository.blocks).toEqual(expect.arrayContaining([
    {
      phoneE164: accompanied.phoneE164,
      explanation: 'Absence non signalée',
      sourceEventId: 'event-1',
      blockedAt: '2026-09-12T23:00:00.000Z',
    },
    {
      phoneE164: absent.phoneE164,
      explanation: 'Absence non signalée',
      sourceEventId: 'event-1',
      blockedAt: '2026-09-12T23:00:00.000Z',
    },
  ]));
  expect(shareInvitationText).not.toHaveBeenCalled();

  fireEvent.press(view.getByRole('button', { name: "Partager l'explication" }));
  await waitFor(() => expect(shareInvitationText).toHaveBeenCalledWith('Absence non signalée'));
});

test('shares the saved block explanation template only after its explicit action', async () => {
  const registration = makeRegistration(1);
  registration.displayName = 'Camille';
  const repository = new TestRepository({
    events: [makeEvent()],
    registrations: [registration],
    settings: {
      ...completedSettings,
      blockExplanationMessageTemplate: 'Explication française enregistrée',
    },
  });
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <CloseEventScreen />
    </AppServicesProvider>,
  );

  await view.findByRole('checkbox', { name: 'Bloquer Camille' });
  expect(field(view, 'Explication facultative').props.value)
    .toBe('Explication française enregistrée');
  fireEvent.press(view.getByRole('checkbox', { name: 'Bloquer Camille' }));
  fireEvent.press(view.getByRole('button', {
    name: "Bloquer 1 numéro et clôturer l'événement",
  }));
  await act(async () => {
    pressAlertAction('Confirmer');
    await Promise.resolve();
  });

  await view.findByText('Événement clôturé');
  expect(shareInvitationText).not.toHaveBeenCalled();
  fireEvent.press(view.getByRole('button', { name: "Partager l'explication" }));
  await waitFor(() => expect(shareInvitationText)
    .toHaveBeenCalledWith('Explication française enregistrée'));
});

test('aborts and refreshes the exact count when a selected guest checks in before confirmation', async () => {
  const first = makeRegistration(1);
  first.displayName = 'Camille';
  const second = makeRegistration(2);
  second.displayName = 'Benoît';
  const repository = new TestRepository({
    events: [makeEvent()],
    registrations: [first, second],
  });
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <CloseEventScreen />
    </AppServicesProvider>,
  );

  await view.findByRole('checkbox', { name: 'Bloquer Camille' });
  fireEvent.press(view.getByRole('checkbox', { name: 'Sélectionner tous les absents' }));
  fireEvent.press(view.getByRole('button', {
    name: "Bloquer 2 numéros et clôturer l'événement",
  }));
  repository.attendance.push({
    registrationId: first.id,
    checkedInAt: '2026-09-12T22:59:00.000Z',
    method: 'entry_number',
  });

  await act(async () => {
    pressAlertAction('Confirmer');
    await Promise.resolve();
  });

  expect(await view.findByText(
    'La sélection a changé. Vérifiez les absents avant de confirmer.',
  )).toBeTruthy();
  expect(repository.events[0].status).toBe('upcoming');
  expect(repository.blocks).toHaveLength(0);
  expect(view.queryByRole('checkbox', { name: 'Bloquer Camille' })).toBeNull();
  expect(view.getByRole('button', {
    name: "Bloquer 1 numéro et clôturer l'événement",
  })).toBeTruthy();
});

test('aborts without partial writes when a selected registration is deleted before confirmation', async () => {
  const first = makeRegistration(1);
  first.displayName = 'Camille';
  const second = makeRegistration(2);
  second.displayName = 'Benoît';
  const repository = new TestRepository({
    events: [makeEvent()],
    registrations: [first, second],
  });
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <CloseEventScreen />
    </AppServicesProvider>,
  );

  await view.findByRole('checkbox', { name: 'Bloquer Camille' });
  fireEvent.press(view.getByRole('checkbox', { name: 'Sélectionner tous les absents' }));
  fireEvent.press(view.getByRole('button', {
    name: "Bloquer 2 numéros et clôturer l'événement",
  }));
  await repository.deleteRegistration(second.id);

  await act(async () => {
    pressAlertAction('Confirmer');
    await Promise.resolve();
  });

  expect(await view.findByText(
    'La sélection a changé. Vérifiez les absents avant de confirmer.',
  )).toBeTruthy();
  expect(repository.events[0].status).toBe('upcoming');
  expect(repository.blocks).toHaveLength(0);
  expect(view.queryByRole('checkbox', { name: 'Bloquer Benoît' })).toBeNull();
  expect(view.getByRole('button', {
    name: "Bloquer 1 numéro et clôturer l'événement",
  })).toBeTruthy();
});
