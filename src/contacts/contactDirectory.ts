import { normalizePhone, type CountryCode } from '@/domain/phone';
import type { RegistrationRecord } from '@/domain/types';

export type ContactPermission = 'granted' | 'denied' | 'undetermined';

export interface PhoneContact {
  name: string | null;
  phones: string[];
}

export interface ContactDirectorySource {
  getPermission(): Promise<ContactPermission>;
  requestAccess(): Promise<ContactPermission>;
  listPhoneContacts(): Promise<PhoneContact[]>;
}

export interface ContactDirectory {
  requestAccess(): Promise<ContactPermission>;
  getPermission(): Promise<ContactPermission>;
  resolveByPhone(phone: string): Promise<string | null>;
  refresh(): void;
}

function trimmed(value: string | null | undefined): string | null {
  const result = value?.trim();
  return result || null;
}

export function resolveGuestLabel(
  registration: Pick<
    RegistrationRecord,
    'displayName' | 'sharedContactName' | 'phoneE164'
  >,
  contactName: string | null,
  defaultCountry: CountryCode = 'FR',
): { primary: string; secondary?: string } {
  const primary = trimmed(registration.displayName)
    ?? trimmed(contactName)
    ?? trimmed(registration.sharedContactName);
  const phone = normalizePhone(registration.phoneE164, defaultCountry);
  const readablePhone = phone.kind === 'valid' ? phone.display : registration.phoneE164;

  return primary
    ? { primary, secondary: readablePhone }
    : { primary: readablePhone };
}

export function createContactDirectory(
  source: ContactDirectorySource,
  defaultCountry: CountryCode,
): ContactDirectory {
  let loaded = false;
  let loadGeneration = 0;
  let loadPromise: Promise<void> | null = null;
  let namesByPhone = new Map<string, string>();

  const refresh = () => {
    loadGeneration += 1;
    loaded = false;
    loadPromise = null;
    namesByPhone = new Map();
  };

  const loadContacts = async () => {
    if (loaded) return;
    if (!loadPromise) {
      const generation = loadGeneration;
      const pending = (async () => {
        const nextNames = new Map<string, string>();
        const contacts = await source.listPhoneContacts();
        for (const contact of contacts) {
          const name = trimmed(contact.name);
          if (!name) continue;
          for (const contactPhone of contact.phones) {
            const normalized = normalizePhone(contactPhone, defaultCountry);
            if (normalized.kind === 'valid' && !nextNames.has(normalized.e164)) {
              nextNames.set(normalized.e164, name);
            }
          }
        }
        if (generation === loadGeneration) {
          namesByPhone = nextNames;
          loaded = true;
        }
      })();
      loadPromise = pending;
    }
    const pending = loadPromise;
    try {
      await pending;
    } finally {
      if (loadPromise === pending) loadPromise = null;
    }
  };

  return {
    async getPermission() {
      try {
        return await source.getPermission();
      } catch {
        return 'denied';
      }
    },

    async requestAccess() {
      try {
        const permission = await source.requestAccess();
        refresh();
        return permission;
      } catch {
        refresh();
        return 'denied';
      }
    },

    async resolveByPhone(phone) {
      const target = normalizePhone(phone, defaultCountry);
      if (target.kind === 'invalid') return null;

      let permission: ContactPermission;
      try {
        permission = await source.getPermission();
      } catch {
        permission = 'denied';
      }
      if (permission !== 'granted') {
        refresh();
        return null;
      }

      if (!loaded) {
        try {
          await loadContacts();
        } catch {
          return null;
        }
      }

      return namesByPhone.get(target.e164) ?? null;
    },

    refresh,
  };
}

function toPermission(status: string): ContactPermission {
  if (status === 'granted') return 'granted';
  if (status === 'undetermined') return 'undetermined';
  return 'denied';
}

const expoContactSource: ContactDirectorySource = {
  async getPermission() {
    const Contacts = await import('expo-contacts');
    const response = await Contacts.getPermissionsAsync();
    return toPermission(response.status);
  },

  async requestAccess() {
    const Contacts = await import('expo-contacts');
    const response = await Contacts.requestPermissionsAsync();
    return toPermission(response.status);
  },

  async listPhoneContacts() {
    const Contacts = await import('expo-contacts');
    const contacts = await Contacts.Contact.getAllDetails(
      [Contacts.ContactField.FULL_NAME, Contacts.ContactField.PHONES] as const,
    );
    return contacts.map((contact) => ({
      name: contact.fullName,
      phones: contact.phones
        .map((phone) => phone.number?.trim())
        .filter((phone): phone is string => Boolean(phone)),
    }));
  },
};

export function createExpoContactDirectory(
  defaultCountry: CountryCode,
): ContactDirectory {
  return createContactDirectory(expoContactSource, defaultCountry);
}
