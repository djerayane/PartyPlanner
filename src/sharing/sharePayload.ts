import { findPhoneNumbersInText } from 'libphonenumber-js';

import { normalizePhone, type CountryCode } from '@/domain/phone';

export interface RawIncomingSharePayload {
  token?: string;
  text?: string;
  mimeType?: string;
}

export interface IncomingSharePayload extends RawIncomingSharePayload {
  contactName?: string;
  phones: string[];
}

export function parseSharePayload(
  payload: RawIncomingSharePayload,
  defaultCountry: CountryCode,
): IncomingSharePayload {
  const text = typeof payload.text === 'string' ? payload.text : undefined;
  const mimeType = typeof payload.mimeType === 'string' ? payload.mimeType : undefined;
  const token = typeof payload.token === 'string' ? payload.token : undefined;
  const basePayload: RawIncomingSharePayload = {
    ...(token === undefined ? {} : { token }),
    ...(text === undefined ? {} : { text }),
    ...(mimeType === undefined ? {} : { mimeType }),
  };

  if (!text) return { ...basePayload, phones: [] };

  if (isVCardMimeType(mimeType)) {
    const cards = parseVCards(text);
    const phones: string[] = [];
    const namesByPhone = new Map<string, Set<string | null>>();
    for (const card of cards) {
      for (const phone of normalizeCandidates(card.telephones, defaultCountry)) {
        if (!phones.includes(phone)) phones.push(phone);
        const names = namesByPhone.get(phone) ?? new Set<string | null>();
        names.add(card.name ?? null);
        namesByPhone.set(phone, names);
      }
    }
    const pairedNames = phones.map((phone) => {
      const names = [...(namesByPhone.get(phone) ?? [])];
      return names.length === 1 ? names[0] : null;
    });
    const contactName = pairedNames.length > 0
      && pairedNames[0]
      && pairedNames.every((name) => name === pairedNames[0])
      ? pairedNames[0]
      : undefined;
    return {
      ...basePayload,
      ...(contactName ? { contactName } : {}),
      phones,
    };
  }

  const candidates = findPhoneNumbersInText(text, defaultCountry).map(
    ({ startsAt, endsAt }) => text.slice(startsAt, endsAt),
  );
  return { ...basePayload, phones: normalizeCandidates(candidates, defaultCountry) };
}

function isVCardMimeType(mimeType: string | undefined): boolean {
  const normalized = mimeType?.split(';', 1)[0].trim().toLowerCase();
  return normalized === 'text/x-vcard' || normalized === 'text/vcard';
}

function normalizeCandidates(candidates: string[], country: CountryCode): string[] {
  const unique = new Set<string>();
  for (const candidate of candidates) {
    const normalized = normalizePhone(candidate.replace(/^tel:/i, ''), country);
    if (normalized.kind === 'valid') unique.add(normalized.e164);
  }
  return [...unique];
}

function parseVCards(text: string): { name?: string; telephones: string[] }[] {
  const unfolded = text.replace(/\r?\n[ \t]/g, '');
  const cards: { name?: string; telephones: string[] }[] = [];
  let current: { name?: string; telephones: string[] } = { telephones: [] };
  const finishCard = () => {
    if (current.name || current.telephones.length > 0) cards.push(current);
    current = { telephones: [] };
  };

  for (const line of unfolded.split(/\r?\n/)) {
    if (/^BEGIN:VCARD\s*$/i.test(line)) {
      finishCard();
      continue;
    }
    if (/^END:VCARD\s*$/i.test(line)) {
      finishCard();
      continue;
    }
    const separator = line.indexOf(':');
    if (separator < 0) continue;
    const property = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    const propertyName = property.split(';', 1)[0].replace(/^item\d+\./i, '');
    if (/^FN$/i.test(propertyName) && !current.name) {
      const decoded = decodeVCardText(value).trim();
      if (decoded) current.name = decoded;
    } else if (/^TEL$/i.test(propertyName) && value) {
      current.telephones.push(value);
    }
  }

  finishCard();
  return cards;
}

function decodeVCardText(value: string): string {
  return value
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}
