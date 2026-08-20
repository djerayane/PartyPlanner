import {
  checkInByNumber,
  checkInByQr,
  makeQrPayload,
  parseQrPayload,
  undoCheckIn,
  type CheckInRepository,
} from '@/domain/checkIn';
import type { AttendanceRecord, BlockedPhoneRecord, RegistrationRecord } from '@/domain/types';

const registration: RegistrationRecord = {
  id: 'registration-1',
  eventId: 'event-1',
  entryNumber: 7,
  phoneE164: '+33612345678',
  displayName: 'Alice',
  sharedContactName: null,
  additionalGuests: 2,
  arrivalTime: null,
  qrToken: 'opaque-token-123',
  createdAt: '2026-08-17T10:00:00.000Z',
  updatedAt: '2026-08-17T10:00:00.000Z',
};

class MemoryCheckInRepository implements CheckInRepository {
  attendance: AttendanceRecord | null = null;
  blocks: BlockedPhoneRecord[] = [];
  hideAttendanceLookup = false;
  registrations: RegistrationRecord[] = [registration];

  async findRegistrationByQrToken(token: string): Promise<RegistrationRecord | null> {
    return this.registrations.find((candidate) => candidate.qrToken === token) ?? null;
  }

  async findRegistrationByNumber(
    eventId: string,
    entryNumber: number,
  ): Promise<RegistrationRecord | null> {
    return this.registrations.find(
      (candidate) => candidate.eventId === eventId && candidate.entryNumber === entryNumber,
    ) ?? null;
  }

  async getAttendance(registrationId: string): Promise<AttendanceRecord | null> {
    if (this.hideAttendanceLookup) return null;
    return this.attendance?.registrationId === registrationId ? this.attendance : null;
  }

  async setAttendance(
    input: AttendanceRecord,
  ): Promise<{ attendance: AttendanceRecord; inserted: boolean }> {
    const inserted = this.attendance === null;
    if (inserted) this.attendance = input;
    return { attendance: this.attendance!, inserted };
  }

  async clearAttendance(registrationId: string): Promise<void> {
    if (this.attendance?.registrationId === registrationId) this.attendance = null;
  }

  async listBlocks(): Promise<BlockedPhoneRecord[]> {
    return this.blocks;
  }
}

const now = '2026-08-17T18:00:00.000Z';

describe('QR payloads', () => {
  test('contains only the version marker and opaque token', () => {
    const payload = makeQrPayload(registration.qrToken);

    expect(payload).toBe('partyplanner:v1:opaque-token-123');
    expect(payload).not.toContain(registration.phoneE164);
    expect(payload).not.toContain(registration.displayName!);
    expect(parseQrPayload(payload)).toEqual({ kind: 'valid', token: registration.qrToken });
  });

  test.each([
    '',
    'opaque-token-123',
    'partyplanner:v2:opaque-token-123',
    'partyplanner:v1:',
    'partyplanner:v1:token:extra',
  ])('rejects malformed or unsupported payload %p', (payload) => {
    expect(parseQrPayload(payload)).toEqual({ kind: 'invalid' });
  });
});

describe('check-in rules', () => {
  test('records a first QR check-in at the injected time', async () => {
    const repository = new MemoryCheckInRepository();

    await expect(
      checkInByQr(
        makeQrPayload(registration.qrToken),
        { repository, now: () => now },
        { expectedEventId: registration.eventId },
      ),
    ).resolves.toEqual({
      kind: 'checked-in',
      registration,
      attendance: { registrationId: registration.id, checkedInAt: now, method: 'qr' },
    });
  });

  test('reports a repeat check-in with the original time', async () => {
    const repository = new MemoryCheckInRepository();
    repository.attendance = {
      registrationId: registration.id,
      checkedInAt: '2026-08-17T17:45:00.000Z',
      method: 'entry_number',
    };

    await expect(
      checkInByQr(
        makeQrPayload(registration.qrToken),
        { repository, now: () => now },
        { expectedEventId: registration.eventId },
      ),
    ).resolves.toEqual({
      kind: 'already-checked-in',
      registration,
      checkedInAt: '2026-08-17T17:45:00.000Z',
    });
  });

  test('reports a same-time same-method repeat using the atomic insertion result', async () => {
    const repository = new MemoryCheckInRepository();
    const deps = { repository, now: () => now };

    await expect(checkInByQr(
      makeQrPayload(registration.qrToken),
      deps,
      { expectedEventId: registration.eventId },
    )).resolves.toMatchObject({
      kind: 'checked-in',
    });
    repository.hideAttendanceLookup = true;
    await expect(checkInByQr(
      makeQrPayload(registration.qrToken),
      deps,
      { expectedEventId: registration.eventId },
    )).resolves.toEqual({
      kind: 'already-checked-in',
      registration,
      checkedInAt: now,
    });
  });

  test('returns unknown for an entry number that does not exist', async () => {
    const repository = new MemoryCheckInRepository();

    await expect(
      checkInByNumber('event-1', 404, { repository, now: () => now }),
    ).resolves.toEqual({ kind: 'unknown' });
  });

  test('returns invalid QR without looking up a token', async () => {
    const repository = new MemoryCheckInRepository();

    await expect(
      checkInByQr(
        'not-a-partyplanner-code',
        { repository, now: () => now },
        { expectedEventId: registration.eventId },
      ),
    ).resolves.toEqual({ kind: 'invalid-qr' });
  });

  test('refuses a QR belonging to another event without recording attendance', async () => {
    const repository = new MemoryCheckInRepository();
    const otherEventRegistration: RegistrationRecord = {
      ...registration,
      eventId: 'event-2',
      id: 'registration-2',
      qrToken: 'other-event-token',
    };
    repository.registrations.push(otherEventRegistration);

    await expect(
      checkInByQr(
        makeQrPayload(otherEventRegistration.qrToken),
        { repository, now: () => now },
        { expectedEventId: registration.eventId },
      ),
    ).resolves.toEqual({ kind: 'unknown' });
    expect(repository.attendance).toBeNull();
  });

  test('requires an explicit override to check in a blocked registration', async () => {
    const repository = new MemoryCheckInRepository();
    repository.blocks = [
      {
        phoneE164: registration.phoneE164,
        explanation: 'Absence non signalée',
        sourceEventId: 'event-previous',
        blockedAt: '2026-07-01T10:00:00.000Z',
      },
    ];

    await expect(
      checkInByNumber(registration.eventId, registration.entryNumber, {
        repository,
        now: () => now,
      }),
    ).resolves.toEqual({
      kind: 'blocked',
      registration,
      explanation: 'Absence non signalée',
    });
    expect(repository.attendance).toBeNull();

    await expect(
      checkInByNumber(
        registration.eventId,
        registration.entryNumber,
        { repository, now: () => now },
        { blockOverride: true },
      ),
    ).resolves.toMatchObject({ kind: 'checked-in' });
  });

  test('reports existing attendance before enforcing a newly added block', async () => {
    const repository = new MemoryCheckInRepository();
    repository.attendance = {
      registrationId: registration.id,
      checkedInAt: '2026-08-17T17:45:00.000Z',
      method: 'qr',
    };
    repository.blocks = [
      {
        phoneE164: registration.phoneE164,
        explanation: 'Blocage ajouté après l’arrivée',
        sourceEventId: 'event-previous',
        blockedAt: '2026-08-17T17:50:00.000Z',
      },
    ];

    await expect(
      checkInByNumber(registration.eventId, registration.entryNumber, {
        repository,
        now: () => now,
      }),
    ).resolves.toEqual({
      kind: 'already-checked-in',
      registration,
      checkedInAt: '2026-08-17T17:45:00.000Z',
    });
  });

  test('undo removes the attendance record', async () => {
    const repository = new MemoryCheckInRepository();
    repository.attendance = {
      registrationId: registration.id,
      checkedInAt: now,
      method: 'qr',
    };

    await expect(undoCheckIn(registration.id, { repository, now: () => now })).resolves.toEqual({
      kind: 'check-in-undone',
      registrationId: registration.id,
    });
    expect(repository.attendance).toBeNull();
  });
});
