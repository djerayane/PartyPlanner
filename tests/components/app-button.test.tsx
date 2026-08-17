import { fireEvent, render } from '@testing-library/react-native';

import { AppButton } from '@/components/AppButton';

it('exposes its French label and calls onPress once', () => {
  const onPress = jest.fn();
  const view = render(<AppButton label="Créer un événement" onPress={onPress} />);

  fireEvent.press(view.getByRole('button', { name: 'Créer un événement' }));

  expect(onPress).toHaveBeenCalledTimes(1);
});
