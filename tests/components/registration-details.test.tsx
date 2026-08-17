import { fireEvent, render, waitFor } from '@testing-library/react-native';

import RegistrationDetailsScreen from '../../app/registrations/[registrationId]';
import { renderInvitationImage } from '@/sharing/invitation';
import { shareInvitation } from '@/sharing/outgoingShare';
import { AppServicesProvider } from '@/state/appServices';

import { makeEvent, makeRegistration, TestRepository } from './test-repository';

let mockParams: { registrationId: string; autoShare?: string } = {
  registrationId: 'registration-14',
};

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockParams,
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
}));

beforeEach(() => {
  mockParams = { registrationId: 'registration-14' };
  jest.mocked(renderInvitationImage).mockReset()
    .mockResolvedValue('file:///cache/invitation.png');
  jest.mocked(shareInvitation).mockReset().mockResolvedValue('shared');
});

function renderDetails(repository: TestRepository) {
  return render(
    <AppServicesProvider initialize={async () => repository}>
      <RegistrationDetailsScreen />
    </AppServicesProvider>,
  );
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
    message: 'Invitation pour Soirée mise à jour. Entrée n° 14. 3 personnes.',
  }));
  expect(await view.findByText('Soirée mise à jour')).toBeTruthy();
  expect(view.getByText('3 personnes')).toBeTruthy();
});

test('reports rendering or sharing errors inline without removing the registration', async () => {
  jest.mocked(renderInvitationImage).mockRejectedValue(new Error('capture failed'));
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
