import type { RefObject } from 'react';
import type { View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import type { EventRecord, RegistrationRecord } from '@/domain/types';

export function getInvitationPartySize(registration: RegistrationRecord): number {
  return registration.additionalGuests + 1;
}

export function formatInvitationPartySize(registration: RegistrationRecord): string {
  const partySize = getInvitationPartySize(registration);
  return `${partySize} ${partySize === 1 ? 'personne' : 'personnes'}`;
}

export function buildInvitationQrPayload(registration: RegistrationRecord): string {
  return `partyplanner:v1:${registration.qrToken}`;
}

export function buildInvitationMessage(
  event: EventRecord,
  registration: RegistrationRecord,
): string {
  return `Invitation pour ${event.name}. Entrée n° ${registration.entryNumber}. ${formatInvitationPartySize(registration)}.`;
}

export async function renderInvitationImage(
  ref: RefObject<View | null>,
): Promise<string> {
  return captureRef(ref, {
    format: 'png',
    quality: 1,
    result: 'tmpfile',
  });
}
