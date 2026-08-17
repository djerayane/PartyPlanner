import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

export type { CountryCode } from 'libphonenumber-js';

export type PhoneResult =
  | { kind: 'valid'; e164: string; display: string }
  | { kind: 'invalid' };

export function normalizePhone(input: string, country: CountryCode): PhoneResult {
  const phone = parsePhoneNumberFromString(input.trim(), country);
  if (!phone?.isValid()) return { kind: 'invalid' };

  return {
    kind: 'valid',
    e164: phone.number,
    display: phone.formatNational(),
  };
}
