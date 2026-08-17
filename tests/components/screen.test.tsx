import { render } from '@testing-library/react-native';
import { Text } from 'react-native';

import { Screen } from '@/components/Screen';

it('renders a scrolling screen without the deprecated React Native safe-area warning', () => {
  const warning = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

  render(<Screen scroll><Text>Contenu</Text></Screen>);

  expect(warning).not.toHaveBeenCalledWith(
    expect.stringContaining('SafeAreaView has been deprecated'),
  );
  warning.mockRestore();
});
