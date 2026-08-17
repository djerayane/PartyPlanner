import { fireEvent, render, waitFor } from '@testing-library/react-native';

import RegistrationDetailsScreen from '../../app/registrations/[registrationId]';
import { renderInvitationImage } from '@/sharing/invitation';
import { shareInvitation, shareInvitationText } from '@/sharing/outgoingShare';
import { AppServicesProvider } from '@/state/appServices';

import { makeEvent, makeRegistration, TestRepository } from './test-repository';

let mockParams: { registrationId: string; autoShare?: string } = {
  registrationId: 'registration-14',
};
const mockSetParams = jest.fn();

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ setParams: mockSetParams }),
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
  mockParams = { registrationId: 'registration-14' };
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

test('claims automatic sharing separately when the mounted route changes registration', async () => {
  mockParams = { registrationId: 'registration-14', autoShare: '1' };
  const repository = new TestRepository({
    events: [makeEvent()],
    registrations: [makeRegistration(14), makeRegistration(15, 1)],
  });
  const view = renderDetails(repository);

  await view.findByText('Entrée n° 14');
  await waitFor(() => expect(shareInvitation).toHaveBeenCalledTimes(1));

  mockParams = { registrationId: 'registration-15', autoShare: '1' };
  view.rerender(detailsElement(repository));

  await view.findByText('Entrée n° 15');
  await waitFor(() => expect(shareInvitation).toHaveBeenCalledTimes(2));
  expect(shareInvitation).toHaveBeenLastCalledWith({
    imageUri: 'file:///cache/invitation.png',
    message: 'Invitation pour Fête du quartier. Entrée n° 15. 2 personnes.',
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
    message: 'Invitation pour Soirée mise à jour. Entrée n° 14. 3 personnes.',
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
    'Invitation pour Fête du quartier. Entrée n° 14. 1 personne.',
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
