import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { TextInput } from 'react-native';

import CheckInScreen from '../../app/events/[eventId]/scan';
import { makeQrPayload } from '@/domain/checkIn';
import type { SetAttendanceInput } from '@/domain/types';
import { AppServicesProvider } from '@/state/appServices';

import { makeEvent, makeRegistration, TestRepository } from './test-repository';

let mockMode: 'qr' | 'number' = 'qr';
let mockPermission: { canAskAgain: boolean; granted: boolean } = {
  canAskAgain: true,
  granted: true,
};
const mockRequestPermission = jest.fn();

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ eventId: 'event-1', mode: mockMode }),
}));

jest.mock('expo-camera', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    CameraView: (props: object) => React.createElement(View, {
      ...props,
      testID: 'camera-view',
    }),
    useCameraPermissions: () => [mockPermission, mockRequestPermission],
  };
});

class CheckInRepository extends TestRepository {
  setAttendanceCalls = 0;

  override async setAttendance(input: SetAttendanceInput) {
    this.setAttendanceCalls += 1;
    return super.setAttendance(input);
  }
}

beforeEach(() => {
  mockMode = 'qr';
  mockPermission = { canAskAgain: true, granted: true };
  mockRequestPermission.mockReset().mockResolvedValue({
    canAskAgain: true,
    granted: true,
  });
});

function makeRepository() {
  const registration = makeRegistration(7, 2);
  registration.displayName = 'Alice Martin';
  return {
    registration,
    repository: new CheckInRepository({
      events: [makeEvent()],
      registrations: [registration],
    }),
  };
}

function renderCheckIn(repository: CheckInRepository) {
  return render(
    <AppServicesProvider
      initialize={async () => repository}
      now={() => '2026-08-18T18:15:00.000Z'}>
      <CheckInScreen />
    </AppServicesProvider>,
  );
}

function numberField(view: ReturnType<typeof render>) {
  const input = view.UNSAFE_getAllByType(TextInput).find(
    (candidate) => candidate.props.accessibilityLabel === 'Numéro d’entrée',
  );
  if (!input) throw new Error('Missing entry number input');
  return input;
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
}

test('locks the scanner after one accepted QR and shows the successful shared result', async () => {
  const { registration, repository } = makeRepository();
  const view = renderCheckIn(repository);

  const camera = await view.findByTestId('camera-view');
  const event = { data: makeQrPayload(registration.qrToken) };
  fireEvent(camera, 'barcodeScanned', event);
  fireEvent(camera, 'barcodeScanned', event);

  expect(await view.findByText('Arrivée enregistrée')).toBeTruthy();
  expect(view.getByText('✓')).toBeTruthy();
  expect(view.getByText('Alice Martin')).toBeTruthy();
  expect(view.getByText('Entrée n° 7')).toBeTruthy();
  expect(view.getByText('3 personnes autorisées')).toBeTruthy();
  expect(view.getByRole('button', { name: 'Scanner un autre QR' })).toBeTruthy();
  expect(repository.setAttendanceCalls).toBe(1);
});

test('reports the original time on a repeat scan after an explicit reset', async () => {
  const { registration, repository } = makeRepository();
  const view = renderCheckIn(repository);
  const event = { data: makeQrPayload(registration.qrToken) };

  fireEvent(await view.findByTestId('camera-view'), 'barcodeScanned', event);
  expect(await view.findByText('Arrivée enregistrée')).toBeTruthy();
  fireEvent.press(view.getByRole('button', { name: 'Scanner un autre QR' }));
  fireEvent(await view.findByTestId('camera-view'), 'barcodeScanned', event);

  expect(await view.findByText('Déjà arrivé')).toBeTruthy();
  expect(view.getByLabelText(
    'Première arrivée : 2026-08-18T18:15:00.000Z',
  )).toBeTruthy();
  expect(repository.setAttendanceCalls).toBe(1);
});

test('shows unknown QR and keeps numeric entry available', async () => {
  const { repository } = makeRepository();
  const view = renderCheckIn(repository);

  fireEvent(await view.findByTestId('camera-view'), 'barcodeScanned', {
    data: makeQrPayload('unknown-token'),
  });

  expect(await view.findByText('Invitation introuvable')).toBeTruthy();
  expect(view.getByText('✕')).toBeTruthy();
  fireEvent.press(view.getByRole('button', { name: 'Saisir un numéro' }));
  expect(numberField(view)).toBeTruthy();
});

test('refuses a QR from another event without recording its attendance', async () => {
  const { repository } = makeRepository();
  const otherEventRegistration = makeRegistration(8);
  otherEventRegistration.eventId = 'event-2';
  otherEventRegistration.qrToken = 'other-event-token';
  repository.registrations.push(otherEventRegistration);
  const view = renderCheckIn(repository);

  fireEvent(await view.findByTestId('camera-view'), 'barcodeScanned', {
    data: makeQrPayload(otherEventRegistration.qrToken),
  });

  expect(await view.findByText('Invitation introuvable')).toBeTruthy();
  expect(repository.attendance).toHaveLength(0);
});

test('routes an unreadable QR directly to numeric entry', async () => {
  const { repository } = makeRepository();
  const view = renderCheckIn(repository);

  fireEvent(await view.findByTestId('camera-view'), 'barcodeScanned', {
    data: 'not-a-partyplanner-invitation',
  });

  expect(await view.findByText('QR illisible')).toBeTruthy();
  expect(numberField(view)).toBeTruthy();
  expect(view.getByRole('button', { name: 'Valider le numéro' })).toBeTruthy();
});

test('uses the same result component for numeric entry and allows a blocked override', async () => {
  mockMode = 'number';
  const { registration, repository } = makeRepository();
  repository.blocks.push({
    phoneE164: registration.phoneE164,
    explanation: 'Absence non signalée',
    sourceEventId: 'event-old',
    blockedAt: '2026-08-17T18:15:00.000Z',
  });
  const view = renderCheckIn(repository);

  await view.findByText('Saisir un numéro');
  fireEvent.changeText(numberField(view), '7');
  fireEvent.press(view.getByRole('button', { name: 'Valider le numéro' }));

  expect(await view.findByText('Entrée bloquée')).toBeTruthy();
  expect(view.getByText('!')).toBeTruthy();
  expect(view.getByText('Absence non signalée')).toBeTruthy();
  expect(repository.attendance).toHaveLength(0);
  fireEvent.press(view.getByRole('button', { name: 'Autoriser l’entrée' }));

  expect(await view.findByText('Arrivée enregistrée')).toBeTruthy();
  expect(view.getByText('Alice Martin')).toBeTruthy();
  expect(view.getByText('Entrée n° 7')).toBeTruthy();
  expect(view.getByText('3 personnes autorisées')).toBeTruthy();
  expect(repository.attendance).toHaveLength(1);
});

test('refuses a blocked QR and unlocks the scanner for the next guest', async () => {
  const { registration, repository } = makeRepository();
  const nextRegistration = makeRegistration(8);
  nextRegistration.displayName = 'Benoît Durand';
  repository.registrations.push(nextRegistration);
  repository.blocks.push({
    phoneE164: registration.phoneE164,
    explanation: 'Absence non signalée',
    sourceEventId: 'event-old',
    blockedAt: '2026-08-17T18:15:00.000Z',
  });
  const view = renderCheckIn(repository);

  fireEvent(await view.findByTestId('camera-view'), 'barcodeScanned', {
    data: makeQrPayload(registration.qrToken),
  });
  expect(await view.findByText('Entrée bloquée')).toBeTruthy();
  fireEvent.press(view.getByRole('button', { name: 'Refuser et scanner un autre QR' }));

  expect(repository.attendance).toHaveLength(0);
  fireEvent(await view.findByTestId('camera-view'), 'barcodeScanned', {
    data: makeQrPayload(nextRegistration.qrToken),
  });
  expect(await view.findByText('Arrivée enregistrée')).toBeTruthy();
  expect(view.getByText('Benoît Durand')).toBeTruthy();
  expect(repository.attendance).toEqual([{
    checkedInAt: '2026-08-18T18:15:00.000Z',
    method: 'qr',
    registrationId: nextRegistration.id,
  }]);
});

test('accepts only one blocked QR action while an override is pending', async () => {
  const { registration, repository } = makeRepository();
  const nextRegistration = makeRegistration(8);
  nextRegistration.displayName = 'Benoît Durand';
  repository.registrations.push(nextRegistration);
  repository.blocks.push({
    phoneE164: registration.phoneE164,
    explanation: 'Absence non signalée',
    sourceEventId: 'event-old',
    blockedAt: '2026-08-17T18:15:00.000Z',
  });
  const attendanceWrite = deferred<void>();
  const setAttendance = repository.setAttendance.bind(repository);
  repository.setAttendance = async (input) => {
    await attendanceWrite.promise;
    return setAttendance(input);
  };
  const view = renderCheckIn(repository);

  const camera = await view.findByTestId('camera-view');
  const scan = camera.props.onBarcodeScanned as (event: { data: string }) => void;
  fireEvent(camera, 'barcodeScanned', { data: makeQrPayload(registration.qrToken) });
  expect(await view.findByText('Entrée bloquée')).toBeTruthy();

  const authorize = view.getByRole('button', { name: 'Autoriser l’entrée' });
  const refuse = view.getByRole('button', { name: 'Refuser et scanner un autre QR' });
  const manual = view.getByRole('button', { name: 'Saisir un numéro' });
  act(() => {
    fireEvent.press(authorize);
    fireEvent.press(refuse);
    fireEvent.press(manual);
    scan({ data: makeQrPayload(nextRegistration.qrToken) });
  });

  expect(view.getByText('Entrée bloquée')).toBeTruthy();
  expect(view.queryByText('Benoît Durand')).toBeNull();
  expect(repository.attendance).toHaveLength(0);
  expect(view.getByRole('button', { name: 'Autoriser l’entrée indisponible' })
    .props.accessibilityState.disabled).toBe(true);
  expect(view.getByRole('button', { name: 'Refuser et scanner un autre QR indisponible' })
    .props.accessibilityState.disabled).toBe(true);
  expect(view.getByRole('button', { name: 'Saisir un numéro indisponible' })
    .props.accessibilityState.disabled).toBe(true);

  await act(async () => attendanceWrite.resolve());

  expect(await view.findByText('Arrivée enregistrée')).toBeTruthy();
  expect(view.getByText('Alice Martin')).toBeTruthy();
  expect(view.queryByText('Benoît Durand')).toBeNull();
  expect(repository.attendance).toEqual([{
    checkedInAt: '2026-08-18T18:15:00.000Z',
    method: 'qr',
    registrationId: registration.id,
  }]);
  expect(repository.setAttendanceCalls).toBe(1);

  fireEvent.press(view.getByRole('button', { name: 'Scanner un autre QR' }));
  fireEvent(await view.findByTestId('camera-view'), 'barcodeScanned', {
    data: makeQrPayload(nextRegistration.qrToken),
  });
  expect(await view.findByText('Benoît Durand')).toBeTruthy();
  expect(view.getByText('Arrivée enregistrée')).toBeTruthy();
  expect(repository.setAttendanceCalls).toBe(2);
});

test('reports attendance before a block added after check-in', async () => {
  mockMode = 'number';
  const { registration, repository } = makeRepository();
  repository.attendance.push({
    registrationId: registration.id,
    checkedInAt: '2026-08-18T17:45:00.000Z',
    method: 'qr',
  });
  repository.blocks.push({
    phoneE164: registration.phoneE164,
    explanation: 'Blocage ajouté après l’arrivée',
    sourceEventId: 'event-old',
    blockedAt: '2026-08-18T18:00:00.000Z',
  });
  const view = renderCheckIn(repository);

  await view.findByText('Saisir un numéro');
  fireEvent.changeText(numberField(view), '7');
  fireEvent.press(view.getByRole('button', { name: 'Valider le numéro' }));

  expect(await view.findByText('Déjà arrivé')).toBeTruthy();
  expect(view.queryByText('Entrée bloquée')).toBeNull();
  expect(view.queryByRole('button', { name: 'Autoriser l’entrée' })).toBeNull();
  expect(view.getByLabelText(
    'Première arrivée : 2026-08-18T17:45:00.000Z',
  )).toBeTruthy();
});

test('routes camera denial directly to numeric entry', async () => {
  mockPermission = { canAskAgain: true, granted: false };
  mockRequestPermission.mockResolvedValue({ canAskAgain: false, granted: false });
  const { repository } = makeRepository();
  const view = renderCheckIn(repository);

  fireEvent.press(await view.findByRole('button', { name: 'Autoriser la caméra' }));

  expect(await view.findByText('Caméra non disponible')).toBeTruthy();
  expect(view.getByText('▣')).toBeTruthy();
  expect(numberField(view)).toBeTruthy();
  expect(view.getByRole('button', { name: 'Valider le numéro' })).toBeTruthy();
  expect(mockRequestPermission).toHaveBeenCalledTimes(1);
});

test('shows a plain-language error for an unknown entry number', async () => {
  mockMode = 'number';
  const { repository } = makeRepository();
  const view = renderCheckIn(repository);

  await view.findByText('Saisir un numéro');
  fireEvent.changeText(numberField(view), '404');
  fireEvent.press(view.getByRole('button', { name: 'Valider le numéro' }));

  expect(await view.findByText('Invitation introuvable')).toBeTruthy();
  expect(view.getByText('Aucune inscription ne correspond à ce numéro.')).toBeTruthy();
  expect(numberField(view)).toBeTruthy();
  await waitFor(() => expect(repository.attendance).toHaveLength(0));
});
