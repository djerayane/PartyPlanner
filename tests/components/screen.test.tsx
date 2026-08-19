import { render } from '@testing-library/react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/Screen';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: jest.requireActual('react-native').View,
  SafeAreaInsetsContext: jest.requireActual('react').createContext({
    top: 11,
    right: 7,
    bottom: 29,
    left: 5,
  }),
}));

it('renders a scrolling screen without the deprecated React Native safe-area warning', () => {
  const warning = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

  render(<Screen scroll><Text>Contenu</Text></Screen>);

  expect(warning).not.toHaveBeenCalledWith(
    expect.stringContaining('SafeAreaView has been deprecated'),
  );
  warning.mockRestore();
});

it('adds safe-area insets to scrolling content without automatic double adjustment', () => {
  const view = render(<Screen scroll><Text>Contenu</Text></Screen>);
  const scroll = view.UNSAFE_getByType(ScrollView);
  const contentStyle = StyleSheet.flatten(scroll.props.contentContainerStyle);

  expect(scroll.props.contentInsetAdjustmentBehavior).toBe('never');
  expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
  expect(scroll.props.automaticallyAdjustKeyboardInsets).toBe(true);
  expect(contentStyle).toMatchObject({
    paddingTop: 31,
    paddingBottom: 65,
    paddingLeft: 25,
    paddingRight: 27,
  });
});

it('adds the same safe-area spacing to non-scrolling content', () => {
  const view = render(<Screen><Text>Contenu</Text></Screen>);
  const content = view.UNSAFE_getAllByType(View).find(
    (candidate) => StyleSheet.flatten(candidate.props.style)?.maxWidth === 720,
  );

  expect(StyleSheet.flatten(content?.props.style)).toMatchObject({
    paddingTop: 31,
    paddingBottom: 65,
    paddingLeft: 25,
    paddingRight: 27,
  });
});
