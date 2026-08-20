import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

import { RootNavigator } from '../../app/_layout';
import { AppServicesProvider } from '@/state/appServices';

import {
  completedSettings,
  firstRunSettings,
  makeEvent,
  TestRepository,
} from './test-repository';

let mockPathname = '/';
const mockReplace = jest.fn();
const mockPush = jest.fn();
const mockGetInitialShare = jest.fn();
const mockClearInitialShare = jest.fn();
const mockAddIncomingShareListener = jest.fn();
let incomingShareListener: ((payload: {
  token: string;
  text?: string;
  mimeType?: string;
}) => void) | undefined;
let mockStackProps: {
  children?: React.ReactNode;
  screenOptions?: Record<string, unknown>;
} | undefined;

jest.mock('expo-router', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
}));

jest.mock('@/sharing/incomingShare', () => ({
  getInitialShare: () => mockGetInitialShare(),
  clearInitialShare: (token: string) => mockClearInitialShare(token),
  addIncomingShareListener: (listener: typeof incomingShareListener) =>
    mockAddIncomingShareListener(listener),
}));

jest.mock('expo-router/stack', () => {
  const React = require('react');
  const { View } = require('react-native');
  const Screen = () => null;
  const Stack = (props: {
    children: React.ReactNode;
    screenOptions?: Record<string, unknown>;
  }) => {
    mockStackProps = props;
    return React.createElement(
      View,
      { accessibilityLabel: 'Pile de navigation' },
      props.children,
    );
  };
  Stack.Screen = Screen;
  return { Stack };
});

beforeEach(() => {
  mockPathname = '/';
  mockReplace.mockClear();
  mockPush.mockClear();
  mockGetInitialShare.mockReset().mockResolvedValue(null);
  mockClearInitialShare.mockReset().mockResolvedValue(undefined);
  incomingShareListener = undefined;
  mockAddIncomingShareListener.mockReset().mockImplementation((listener) => {
    incomingShareListener = listener;
    return { remove: jest.fn() };
  });
  mockStackProps = undefined;
});

it('keeps stack navigation clear of page content without a distinct top bar', async () => {
  const repository = new TestRepository({ settings: completedSettings });
  render(
    <AppServicesProvider initialize={async () => repository}>
      <RootNavigator />
    </AppServicesProvider>,
  );

  await waitFor(() => expect(mockStackProps).toBeDefined());
  expect(mockStackProps?.screenOptions).toMatchObject({
    headerBackButtonDisplayMode: 'minimal',
    headerStyle: { backgroundColor: '#F4F7F5' },
    headerShadowVisible: false,
    headerTransparent: false,
    headerTitle: '',
  });

  const screens = React.Children.toArray(mockStackProps?.children) as React.ReactElement<{
    name: string;
    options?: Record<string, unknown>;
  }>[];
  expect(screens.find((screen) => screen.props.name === 'index')?.props.options)
    .toMatchObject({ headerShown: false });
  expect(screens.find((screen) => screen.props.name === 'onboarding')?.props.options)
    .toMatchObject({ headerShown: false });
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

  expect(view.getByRole('progressbar', { name: 'Chargement des événements' })).toBeTruthy();
  expect(view.queryByText('Chargement en cours')).toBeNull();
});

it('routes a cold-start share to the only upcoming event before clearing it', async () => {
  mockGetInitialShare.mockResolvedValue({
    token: 'share-cold',
    mimeType: 'text/plain',
    text: 'Téléphone : 06 12 34 56 78',
  });
  const repository = new TestRepository({ events: [makeEvent()] });
  render(
    <AppServicesProvider initialize={async () => repository}>
      <RootNavigator />
    </AppServicesProvider>,
  );

  await waitFor(() => expect(mockPush).toHaveBeenCalledWith({
    pathname: '/events/[eventId]/register',
    params: { eventId: 'event-1', sharedPhone: '+33612345678' },
  }));
  await waitFor(() => expect(mockClearInitialShare).toHaveBeenCalledTimes(1));
  expect(mockClearInitialShare).toHaveBeenCalledWith('share-cold');
  expect(mockPush.mock.invocationCallOrder[0]).toBeLessThan(
    mockClearInitialShare.mock.invocationCallOrder[0],
  );
});

it('asks for an event and then a phone when a warm share has several choices', async () => {
  const repository = new TestRepository({
    events: [
      makeEvent({ id: 'event-1', name: 'Fête du quartier' }),
      makeEvent({ id: 'event-2', name: 'Anniversaire' }),
    ],
  });
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <RootNavigator />
    </AppServicesProvider>,
  );
  await waitFor(() => expect(incomingShareListener).toBeDefined());

  act(() => incomingShareListener?.({
    token: 'share-several',
    mimeType: 'text/x-vcard',
    text: [
      'BEGIN:VCARD',
      'FN:Camille Dupont',
      'TEL:06 12 34 56 78',
      'TEL:07 11 22 33 44',
      'END:VCARD',
    ].join('\n'),
  }));

  expect(await view.findByText('Choisissez un événement')).toBeTruthy();
  fireEvent.press(view.getByRole('button', { name: 'Anniversaire' }));
  expect(await view.findByText('Choisissez un numéro')).toBeTruthy();
  fireEvent.press(view.getByRole('button', { name: '+33711223344' }));

  await waitFor(() => expect(mockPush).toHaveBeenCalledWith({
    pathname: '/events/[eventId]/register',
    params: {
      eventId: 'event-2',
      sharedName: 'Camille Dupont',
      sharedPhone: '+33711223344',
    },
  }));
  await waitFor(() => expect(mockClearInitialShare).toHaveBeenCalledTimes(1));
  expect(mockClearInitialShare).toHaveBeenCalledWith('share-several');
});

it('opens the paste-ready registration form when a warm share has no phone', async () => {
  const repository = new TestRepository({ events: [makeEvent()] });
  render(
    <AppServicesProvider initialize={async () => repository}>
      <RootNavigator />
    </AppServicesProvider>,
  );
  await waitFor(() => expect(incomingShareListener).toBeDefined());

  act(() => incomingShareListener?.({
    token: 'share-no-phone',
    mimeType: 'text/plain',
    text: 'Je vous envoie le contact dans un prochain message.',
  }));

  await waitFor(() => expect(mockPush).toHaveBeenCalledWith({
    pathname: '/events/[eventId]/register',
    params: { eventId: 'event-1', focusPhone: '1' },
  }));
  await waitFor(() => expect(mockClearInitialShare).toHaveBeenCalledTimes(1));
  expect(mockClearInitialShare).toHaveBeenCalledWith('share-no-phone');
});

it('keeps a newer share when the older token acknowledgment resolves later', async () => {
  let resolveOlderClear: (() => void) | undefined;
  mockGetInitialShare.mockResolvedValue({
    token: 'share-a',
    mimeType: 'text/plain',
    text: 'Téléphone : 06 12 34 56 78',
  });
  mockClearInitialShare.mockImplementation((token: string) => {
    if (token !== 'share-a') return Promise.resolve();
    return new Promise<void>((resolve) => {
      resolveOlderClear = resolve;
    });
  });
  const repository = new TestRepository({ events: [makeEvent()] });
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <RootNavigator />
    </AppServicesProvider>,
  );

  await waitFor(() => expect(mockClearInitialShare).toHaveBeenCalledWith('share-a'));
  act(() => incomingShareListener?.({
    token: 'share-b',
    mimeType: 'text/plain',
    text: '06 12 34 56 78 ou 07 11 22 33 44',
  }));
  expect(await view.findByText('Choisissez un numéro')).toBeTruthy();

  await act(async () => resolveOlderClear?.());
  expect(view.getByText('Choisissez un numéro')).toBeTruthy();

  fireEvent.press(view.getByRole('button', { name: '+33711223344' }));
  await waitFor(() => expect(mockPush).toHaveBeenLastCalledWith({
    pathname: '/events/[eventId]/register',
    params: { eventId: 'event-1', sharedPhone: '+33711223344' },
  }));
  await waitFor(() => expect(mockClearInitialShare).toHaveBeenCalledWith('share-b'));
});
