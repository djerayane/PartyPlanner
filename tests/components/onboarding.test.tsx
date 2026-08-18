import { fireEvent, render, waitFor } from '@testing-library/react-native';

import OnboardingScreen from '../../app/onboarding';
import { AppServicesProvider } from '@/state/appServices';

import { firstRunSettings, TestRepository } from './test-repository';

const mockReplace = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace }),
}));

beforeEach(() => mockReplace.mockClear());

it('shows France as the visible default country and explains optional access first', async () => {
  const repository = new TestRepository({ settings: firstRunSettings });
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <OnboardingScreen />
    </AppServicesProvider>,
  );

  const france = await view.findByRole('radio', { name: 'France, indicatif +33' });

  expect(france.props.accessibilityState).toEqual({ checked: true });
  expect(view.getByText(/PartyPlanner peut rechercher le nom/)).toBeTruthy();
  expect(view.getByText(/La sauvegarde automatique est facultative/)).toBeTruthy();
  expect(view.getByText(/La sauvegarde est non chiffrée/)).toBeTruthy();
});

it('finishes onboarding after contacts and backup are explicitly deferred', async () => {
  const repository = new TestRepository({ settings: firstRunSettings });
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <OnboardingScreen />
    </AppServicesProvider>,
  );

  await view.findByRole('radio', { name: 'France, indicatif +33' });
  fireEvent.press(view.getByRole('button', { name: 'Plus tard pour les contacts' }));
  fireEvent.press(view.getByRole('button', { name: 'Plus tard pour la sauvegarde' }));
  fireEvent.press(view.getByRole('button', { name: 'Terminer la configuration' }));

  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
  expect(repository.settings.defaultCountry).toBe('FR');
  expect(repository.settings.contactLookupEnabled).toBe(false);
  expect(repository.settings.backupStatus).toBe('disabled');
  expect(repository.settings.invitationMessageTemplate).not.toBe('');
});

it('lets the organizer choose the phone-number country', async () => {
  const repository = new TestRepository({ settings: firstRunSettings });
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <OnboardingScreen />
    </AppServicesProvider>,
  );

  fireEvent.press(await view.findByRole('radio', { name: 'Belgique, indicatif +32' }));
  fireEvent.press(view.getByRole('button', { name: 'Plus tard pour les contacts' }));
  fireEvent.press(view.getByRole('button', { name: 'Plus tard pour la sauvegarde' }));
  fireEvent.press(view.getByRole('button', { name: 'Terminer la configuration' }));

  await waitFor(() => expect(repository.settings.defaultCountry).toBe('BE'));
});
