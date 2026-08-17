import { Share } from 'react-native';

import {
  buildInvitationMessage,
  buildInvitationQrPayload,
} from '@/sharing/invitation';
import { shareInvitation } from '@/sharing/outgoingShare';

import { makeEvent, makeRegistration } from '../components/test-repository';

jest.mock('../../modules/partyplanner-share-intent', () => ({
  __esModule: true,
  default: null,
}));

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
  test('shares the one-line message when image sharing is unavailable', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({
      action: Share.sharedAction,
    });
    const message = 'Invitation pour Fête du quartier. Entrée n° 14. 3 personnes.';

    await expect(shareInvitation({ imageUri: 'file:///cache/invitation.png', message }))
      .resolves.toBe('shared');
    expect(share).toHaveBeenCalledWith({ message });
    expect(message).not.toContain('\n');
  });
});
