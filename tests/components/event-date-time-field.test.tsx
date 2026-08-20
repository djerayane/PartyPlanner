import { fireEvent, render } from '@testing-library/react-native';

import { EventDateTimeField } from '@/components/EventDateTimeField';

jest.mock('@expo/ui/community/datetime-picker', () => ({
  DateTimePicker: ({ mode, ...props }: { mode: string }) => jest.requireActual('react').createElement(
    jest.requireActual('react-native').View,
    { testID: `${mode}-picker`, ...props },
  ),
}));

it('edits the calendar date and clock time independently', () => {
  const onChange = jest.fn();
  const view = render(
    <EventDateTimeField value={new Date(2026, 7, 19, 14, 0)} onChange={onChange} />,
  );

  fireEvent.press(view.getByRole('button', { name: 'Choisir la date' }));
  fireEvent(
    view.getByTestId('date-picker'),
    'valueChange',
    { nativeEvent: { timestamp: 0, utcOffset: 0 } },
    new Date(2026, 8, 12, 14, 0),
  );
  expect(onChange).toHaveBeenLastCalledWith(new Date(2026, 8, 12, 14, 0));

  view.rerender(
    <EventDateTimeField value={new Date(2026, 8, 12, 14, 0)} onChange={onChange} />,
  );
  fireEvent.press(view.getByRole('button', { name: 'Choisir l’heure' }));
  fireEvent(
    view.getByTestId('time-picker'),
    'valueChange',
    { nativeEvent: { timestamp: 0, utcOffset: 0 } },
    new Date(2026, 8, 12, 18, 30),
  );

  expect(onChange).toHaveBeenCalledWith(new Date(2026, 8, 12, 18, 30));
  expect(view.queryByTestId('time-picker')).toBeNull();
});

it('keeps the original value when either picker is dismissed', () => {
  const onChange = jest.fn();
  const view = render(
    <EventDateTimeField value={new Date(2026, 7, 19, 14, 0)} onChange={onChange} />,
  );

  fireEvent.press(view.getByRole('button', { name: 'Choisir la date' }));
  fireEvent(view.getByTestId('date-picker'), 'dismiss');
  expect(onChange).not.toHaveBeenCalled();

  fireEvent.press(view.getByRole('button', { name: 'Choisir l’heure' }));
  fireEvent(view.getByTestId('time-picker'), 'dismiss');
  expect(onChange).not.toHaveBeenCalled();
});
