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
  template?: string,
): string {
  if (template !== undefined) {
    const values: Record<string, string> = {
      '{entryNumber}': String(registration.entryNumber),
      '{eventName}': event.name,
      '{partySize}': String(getInvitationPartySize(registration)),
    };
    const tokens = Object.keys(values);
    let message = '';
    let cursor = 0;
    while (cursor < template.length) {
      let nextToken: string | null = null;
      let nextIndex = template.length;
      for (const token of tokens) {
        const index = template.indexOf(token, cursor);
        if (index >= 0 && index < nextIndex) {
          nextIndex = index;
          nextToken = token;
        }
      }
      if (!nextToken) {
        message += template.slice(cursor);
        break;
      }
      message += template.slice(cursor, nextIndex) + values[nextToken];
      cursor = nextIndex + nextToken.length;
    }
    return message;
  }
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
