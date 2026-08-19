import { fireEvent, render, waitFor } from '@testing-library/react-native';

import OnboardingScreen from '../../app/onboarding';
import { createExpoContactDirectory } from '@/contacts/contactDirectory';
import { AppServicesProvider } from '@/state/appServices';

import { firstRunSettings, TestRepository } from './test-repository';

const mockReplace = jest.fn();
const mockRequestAccess = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace }),
}));

jest.mock('@/contacts/contactDirectory', () => ({
  createExpoContactDirectory: jest.fn(),
}));

beforeEach(() => {
  mockReplace.mockClear();
  mockRequestAccess.mockReset().mockResolvedValue('granted');
  jest.mocked(createExpoContactDirectory).mockReturnValue({
    getPermission: jest.fn(async () => 'undetermined'),
    requestAccess: mockRequestAccess,
    refresh: jest.fn(async () => undefined),
    resolveByPhone: jest.fn(async () => null),
  });
});

function renderOnboarding(repository = new TestRepository({ settings: firstRunSettings })) {
  return {
    repository,
    view: render(
      <AppServicesProvider initialize={async () => repository}>
        <OnboardingScreen />
      </AppServicesProvider>,
    ),
  };
}

async function reachCountry(view: ReturnType<typeof render>) {
  fireEvent.press(await view.findByRole('button', { name: 'Commencer' }));
  await view.findByRole('radio', { name: 'France, indicatif +33' });
}

async function reachContacts(view: ReturnType<typeof render>) {
  await reachCountry(view);
  fireEvent.press(view.getByRole('button', { name: 'Continuer' }));
  await view.findByText('Retrouvez les noms de vos invités');
}

it('starts with one clear welcome decision', async () => {
  const { view } = renderOnboarding();

  expect(await view.findByText('Organisez vos invités simplement')).toBeTruthy();
  expect(view.getByRole('button', { name: 'Commencer' })).toBeTruthy();
  expect(view.queryByRole('radio', { name: 'France, indicatif +33' })).toBeNull();
  expect(view.queryByText('Sauvegarde automatique')).toBeNull();
});

it('shows one country step with France selected by default', async () => {
  const { view } = renderOnboarding();

  await reachCountry(view);
  const france = view.getByRole('radio', { name: 'France, indicatif +33' });

  expect(france.props.accessibilityState).toEqual({ checked: true });
  expect(view.queryByText('Retrouvez les noms de vos invités')).toBeNull();
});

it('requests contacts directly and enables names by default when granted', async () => {
  const { repository, view } = renderOnboarding();

  await reachContacts(view);
  fireEvent.press(view.getByRole('button', { name: 'Autoriser les contacts' }));

  await waitFor(() => expect(mockRequestAccess).toHaveBeenCalledTimes(1));
  expect(await view.findByText('Les noms de vos contacts sont activés.')).toBeTruthy();
  fireEvent.press(view.getByRole('button', { name: 'Continuer' }));
  expect(await view.findByText('Gardez vos données en sécurité')).toBeTruthy();
  fireEvent.press(view.getByRole('button', { name: 'Configurer plus tard' }));

  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
  expect(repository.settings.contactLookupEnabled).toBe(true);
});

it('keeps phone registration usable when contact permission is denied', async () => {
  mockRequestAccess.mockResolvedValue('denied');
  const { repository, view } = renderOnboarding();

  await reachContacts(view);
  fireEvent.press(view.getByRole('button', { name: 'Autoriser les contacts' }));

  expect(await view.findByText(/Vous pourrez toujours inscrire vos invités avec leur numéro/)).toBeTruthy();
  fireEvent.press(view.getByRole('button', { name: 'Continuer' }));
  fireEvent.press(await view.findByRole('button', { name: 'Configurer plus tard' }));

  await waitFor(() => expect(repository.settings.contactLookupEnabled).toBe(false));
});

it('lets the organizer choose the phone-number country', async () => {
  const { repository, view } = renderOnboarding();

  await reachCountry(view);
  fireEvent.press(view.getByRole('radio', { name: 'Belgique, indicatif +32' }));
  fireEvent.press(view.getByRole('button', { name: 'Continuer' }));
  fireEvent.press(await view.findByRole('button', { name: 'Continuer sans les contacts' }));
  fireEvent.press(await view.findByRole('button', { name: 'Configurer plus tard' }));

  await waitFor(() => expect(repository.settings.defaultCountry).toBe('BE'));
});
