import {
  createContactDirectory,
  resolveGuestLabel,
  type ContactDirectorySource,
} from '@/contacts/contactDirectory';
import type { RegistrationRecord } from '@/domain/types';

const registration: RegistrationRecord = {
  id: 'registration-1',
  eventId: 'event-1',
  entryNumber: 1,
  phoneE164: '+33612345678',
  displayName: null,
  sharedContactName: null,
  additionalGuests: 0,
  qrToken: 'token-1',
  createdAt: '2026-08-17T12:00:00.000Z',
  updatedAt: '2026-08-17T12:00:00.000Z',
};

describe('resolveGuestLabel', () => {
  it.each([
    [
      { displayName: 'Nom PartyPlanner', sharedContactName: 'Nom partagé' },
      'Nom Android',
      { primary: 'Nom PartyPlanner', secondary: '06 12 34 56 78' },
    ],
    [
      { displayName: null, sharedContactName: 'Nom partagé' },
      'Nom Android',
      { primary: 'Nom Android', secondary: '06 12 34 56 78' },
    ],
    [
      { displayName: null, sharedContactName: 'Nom partagé' },
      null,
      { primary: 'Nom partagé', secondary: '06 12 34 56 78' },
    ],
    [
      { displayName: null, sharedContactName: null },
      null,
      { primary: '06 12 34 56 78' },
    ],
  ])('uses the required explicit, live, shared, then phone priority', (names, contactName, expected) => {
    expect(resolveGuestLabel({ ...registration, ...names }, contactName)).toEqual(expected);
  });

  it('ignores whitespace-only names', () => {
    expect(resolveGuestLabel({
      ...registration,
      displayName: '   ',
      sharedContactName: ' Nom partagé ',
    }, '  ')).toEqual({
      primary: 'Nom partagé',
      secondary: '06 12 34 56 78',
    });
  });
});

describe('ContactDirectory', () => {
  it('keeps phone lookup usable when contact permission is denied', async () => {
    let listCount = 0;
    const source: ContactDirectorySource = {
      getPermission: async () => 'denied',
      requestAccess: async () => 'denied',
      listPhoneContacts: async () => {
        listCount += 1;
        return [{ name: 'Ne doit pas être lu', phones: ['06 12 34 56 78'] }];
      },
    };
    const directory = createContactDirectory(source, 'FR');

    await expect(directory.getPermission()).resolves.toBe('denied');
    await expect(directory.requestAccess()).resolves.toBe('denied');
    await expect(directory.resolveByPhone('+33612345678')).resolves.toBeNull();
    expect(listCount).toBe(0);
  });

  it('normalizes contact phone fields and refreshes a renamed contact', async () => {
    let contactName = 'Camille Martin';
    let listCount = 0;
    const source: ContactDirectorySource = {
      getPermission: async () => 'granted',
      requestAccess: async () => 'granted',
      listPhoneContacts: async () => {
        listCount += 1;
        return [{ name: contactName, phones: ['06 12 34 56 78'] }];
      },
    };
    const directory = createContactDirectory(source, 'FR');

    await expect(directory.resolveByPhone('+33 6 12 34 56 78')).resolves.toBe(
      'Camille Martin',
    );
    contactName = 'Camille Durand';
    await expect(directory.resolveByPhone('06 12 34 56 78')).resolves.toBe(
      'Camille Martin',
    );

    directory.refresh();

    await expect(directory.resolveByPhone('06 12 34 56 78')).resolves.toBe(
      'Camille Durand',
    );
    expect(listCount).toBe(2);
  });
});
