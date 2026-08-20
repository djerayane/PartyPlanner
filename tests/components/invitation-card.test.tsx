import { render } from '@testing-library/react-native';
import { createRef } from 'react';
import { View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { InvitationCard } from '@/components/InvitationCard';
import { renderInvitationImage } from '@/sharing/invitation';

import { makeEvent, makeRegistration } from './test-repository';

jest.mock('react-native-qrcode-svg', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return function QRCode({ value }: { value: string }) {
    return React.createElement(
      Text,
      { accessibilityLabel: 'Contenu du QR code' },
      value,
    );
  };
});

jest.mock('react-native-view-shot', () => ({
  captureRef: jest.fn(),
}));

beforeEach(() => {
  jest.mocked(captureRef).mockReset();
});

test('renders only the anonymous invitation data and versioned QR payload', () => {
  const event = makeEvent({ name: 'Fête du quartier' });
  const registration = makeRegistration(14, 2);
  registration.id = 'registration-internal-uuid';
  registration.phoneE164 = '+33612345678';
  registration.qrToken = 'random-token-value';

  const view = render(
    <InvitationCard event={event} registration={registration} />,
  );

  expect(view.queryByText('PARTYPLANNER')).toBeNull();
  expect(view.queryByText('Fête du quartier')).toBeNull();
  expect(view.getByText('Entrée n° 14')).toBeTruthy();
  expect(view.getByText('3 personnes')).toBeTruthy();
  expect(view.getByRole('image', {
    name: 'Entrée n° 14. 3 personnes. Code QR.',
  })).toBeTruthy();
  expect(view.getByLabelText('Contenu du QR code').props.children).toBe(
    'partyplanner:v1:random-token-value',
  );
  const rendered = JSON.stringify(view.toJSON());
  expect(rendered).not.toContain('PARTYPLANNER');
  expect(rendered).not.toContain(event.name);
  expect(rendered).not.toContain(registration.phoneE164);
  expect(rendered).not.toContain(registration.id);
});

test('captures the invitation view as a temporary PNG file', async () => {
  const ref = createRef<View>();
  jest.mocked(captureRef).mockResolvedValue('file:///cache/invitation.png');

  await expect(renderInvitationImage(ref)).resolves.toBe(
    'file:///cache/invitation.png',
  );
  expect(captureRef).toHaveBeenCalledWith(ref, {
    format: 'png',
    quality: 1,
    result: 'tmpfile',
  });
});
