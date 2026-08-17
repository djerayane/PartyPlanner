import { Share } from 'react-native';

import {
  buildInvitationMessage,
  buildInvitationQrPayload,
} from '@/sharing/invitation';
import { shareInvitation } from '@/sharing/outgoingShare';

import { makeEvent, makeRegistration } from '../components/test-repository';

const mockNativeShareInvitation = jest.fn();

jest.mock('../../modules/partyplanner-share-intent', () => ({
  __esModule: true,
  default: {
    shareInvitation: (...args: unknown[]) => mockNativeShareInvitation(...args),
  },
}));

beforeEach(() => {
  mockNativeShareInvitation.mockReset();
  jest.restoreAllMocks();
});

describe('invitation content', () => {
  test('builds a one-line French invitation for the whole party', () => {
    const event = makeEvent({ name: 'Fête du quartier' });
    const registration = makeRegistration(14, 2);

    expect(buildInvitationMessage(event, registration)).toBe(
      'Invitation pour Fête du quartier. Entrée n° 14. 3 personnes.',
    );
  });

  test('uses the singular for a registration without additional guests', () => {
    expect(buildInvitationMessage(makeEvent(), makeRegistration(4))).toBe(
      'Invitation pour Fête du quartier. Entrée n° 4. 1 personne.',
    );
  });

  test('interpolates a saved template once without treating replacement text as tokens', () => {
    const event = makeEvent({ name: 'Fête $& {entryNumber}' });
    const registration = makeRegistration(14, 2);

    expect(buildInvitationMessage(
      event,
      registration,
      'Bienvenue à {eventName}. Code {entryNumber}. Groupe {partySize}.',
    )).toBe('Bienvenue à Fête $& {entryNumber}. Code 14. Groupe 3.');
  });

  test('puts only the versioned random token in the QR payload', () => {
    const registration = makeRegistration(14, 2);
    registration.id = 'registration-internal-uuid';
    registration.phoneE164 = '+33612345678';
    registration.qrToken = 'random-token-value';

    const payload = buildInvitationQrPayload(registration);

    expect(payload).toBe('partyplanner:v1:random-token-value');
    expect(payload).not.toContain(registration.phoneE164);
    expect(payload).not.toContain(registration.id);
  });
});

describe('outgoing invitation fallback', () => {
  test('shares the one-line message when native image sharing fails', async () => {
    mockNativeShareInvitation.mockRejectedValue(new Error('image share failed'));
    const share = jest.spyOn(Share, 'share').mockResolvedValue({
      action: Share.sharedAction,
    });
    const message = 'Invitation pour Fête du quartier. Entrée n° 14. 3 personnes.';

    await expect(shareInvitation({ imageUri: 'file:///cache/invitation.png', message }))
      .resolves.toBe('shared');
    expect(mockNativeShareInvitation).toHaveBeenCalledWith(
      'file:///cache/invitation.png',
      message,
    );
    expect(share).toHaveBeenCalledWith({ message });
    expect(message).not.toContain('\n');
  });

  test('reports failure only when the one-line text fallback also fails', async () => {
    mockNativeShareInvitation.mockRejectedValue(new Error('image share failed'));
    jest.spyOn(Share, 'share').mockRejectedValue(new Error('text share failed'));

    await expect(shareInvitation({
      imageUri: 'file:///cache/invitation.png',
      message: 'Invitation une ligne.',
    })).rejects.toThrow('text share failed');
  });

  test('does not replace an explicit image-share cancellation with a text chooser', async () => {
    mockNativeShareInvitation.mockResolvedValue('cancelled');
    const share = jest.spyOn(Share, 'share');

    await expect(shareInvitation({
      imageUri: 'file:///cache/invitation.png',
      message: 'Invitation une ligne.',
    })).resolves.toBe('cancelled');
    expect(share).not.toHaveBeenCalled();
  });
});
