import { fireEvent, render } from '@testing-library/react-native';

import { EventDateTimeField } from '@/components/EventDateTimeField';

jest.mock('@expo/ui/community/datetime-picker', () => ({
  DateTimePicker: ({ mode, ...props }: { mode: string }) => jest.requireActual('react').createElement(
    jest.requireActual('react-native').View,
    { testID: `${mode}-picker`, ...props },
  ),
}));

it('combines the selected calendar date with the selected time', () => {
  const onChange = jest.fn();
  const view = render(
    <EventDateTimeField value={new Date(2026, 7, 19, 14, 0)} onChange={onChange} />,
  );

  fireEvent.press(view.getByRole('button', { name: 'Choisir la date et l’heure' }));
  fireEvent(
    view.getByTestId('date-picker'),
    'valueChange',
    { nativeEvent: { timestamp: 0, utcOffset: 0 } },
    new Date(2026, 8, 12, 14, 0),
  );
  fireEvent(
    view.getByTestId('time-picker'),
    'valueChange',
    { nativeEvent: { timestamp: 0, utcOffset: 0 } },
    new Date(2026, 8, 12, 18, 30),
  );

  expect(onChange).toHaveBeenCalledWith(new Date(2026, 8, 12, 18, 30));
  expect(view.queryByTestId('time-picker')).toBeNull();
});

it('keeps the original value when either dialog is dismissed', () => {
  const onChange = jest.fn();
  const view = render(
    <EventDateTimeField value={new Date(2026, 7, 19, 14, 0)} onChange={onChange} />,
  );

  fireEvent.press(view.getByRole('button', { name: 'Choisir la date et l’heure' }));
  fireEvent(view.getByTestId('date-picker'), 'dismiss');
  expect(onChange).not.toHaveBeenCalled();

  fireEvent.press(view.getByRole('button', { name: 'Choisir la date et l’heure' }));
  fireEvent(
    view.getByTestId('date-picker'),
    'valueChange',
    { nativeEvent: { timestamp: 0, utcOffset: 0 } },
    new Date(2026, 8, 12, 14, 0),
  );
  fireEvent(view.getByTestId('time-picker'), 'dismiss');
  expect(onChange).not.toHaveBeenCalled();
});
