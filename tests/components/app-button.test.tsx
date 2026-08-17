import { fireEvent, render } from '@testing-library/react-native';

import { AppButton } from '@/components/AppButton';

it('exposes its French label and calls onPress once', () => {
  const onPress = jest.fn();
  const view = render(<AppButton label="Créer un événement" onPress={onPress} />);

  fireEvent.press(view.getByRole('button', { name: 'Créer un événement' }));

  expect(onPress).toHaveBeenCalledTimes(1);
});

it('uses a French disabled label without an em dash or en dash', () => {
  const view = render(<AppButton disabled label="Créer un événement" onPress={jest.fn()} />);
  const visibleLabel = view.getByText(/Créer un événement/).props.children as string;

  expect(visibleLabel).toBe('Créer un événement indisponible');
  expect(visibleLabel).not.toMatch(/[—–]/);
});
