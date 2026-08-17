import { render, waitFor } from '@testing-library/react-native';

import { RootNavigator } from '../../app/_layout';
import { AppServicesProvider } from '@/state/appServices';

import { completedSettings, firstRunSettings, TestRepository } from './test-repository';

let mockPathname = '/';
const mockReplace = jest.fn();

jest.mock('expo-router', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ replace: mockReplace }),
}));

jest.mock('expo-router/stack', () => {
  const React = require('react');
  const { View } = require('react-native');
  const Screen = () => null;
  const Stack = ({ children }: { children: React.ReactNode }) =>
    React.createElement(View, { accessibilityLabel: 'Pile de navigation' }, children);
  Stack.Screen = Screen;
  return { Stack };
});

beforeEach(() => {
  mockPathname = '/';
  mockReplace.mockClear();
});

it.each(['/', '/events/new', '/events/event-7'])(
  'gates the protected cold-start route %s before onboarding is complete',
  async (pathname) => {
    mockPathname = pathname;
    const repository = new TestRepository({ settings: firstRunSettings });
    const view = render(
      <AppServicesProvider initialize={async () => repository}>
        <RootNavigator />
      </AppServicesProvider>,
    );

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/onboarding'));
    expect(view.queryByLabelText('Pile de navigation')).toBeNull();
  },
);

it('allows the onboarding route on first run and protected routes after completion', async () => {
  mockPathname = '/onboarding';
  const firstRunRepository = new TestRepository({ settings: firstRunSettings });
  const firstRunView = render(
    <AppServicesProvider initialize={async () => firstRunRepository}>
      <RootNavigator />
    </AppServicesProvider>,
  );

  expect(await firstRunView.findByLabelText('Pile de navigation')).toBeTruthy();
  expect(mockReplace).not.toHaveBeenCalled();
  firstRunView.unmount();

  mockPathname = '/events/new';
  const completedRepository = new TestRepository({ settings: completedSettings });
  const completedView = render(
    <AppServicesProvider initialize={async () => completedRepository}>
      <RootNavigator />
    </AppServicesProvider>,
  );

  expect(await completedView.findByLabelText('Pile de navigation')).toBeTruthy();
  expect(mockReplace).not.toHaveBeenCalled();
});

it('renders the home-list skeleton while the real root initialization is pending', () => {
  const neverFinishes = new Promise<TestRepository>(() => undefined);
  const view = render(
    <AppServicesProvider initialize={() => neverFinishes}>
      <RootNavigator />
    </AppServicesProvider>,
  );

  expect(view.getByText('Chargement des événements')).toBeTruthy();
  expect(view.getAllByLabelText('Chargement des événements')).toHaveLength(2);
  expect(view.queryByText('Chargement en cours')).toBeNull();
});
