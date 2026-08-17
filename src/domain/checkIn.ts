import type { PartyPlannerRepository } from '@/db/repositories';
import type { AttendanceMethod, AttendanceRecord, RegistrationRecord } from '@/domain/types';

const QR_PREFIX = 'partyplanner:v1:';
const OPAQUE_TOKEN = /^[A-Za-z0-9_-]+$/;

export type QrParseResult =
  | { kind: 'valid'; token: string }
  | { kind: 'invalid' };

export type CheckInRepository = Pick<
  PartyPlannerRepository,
  | 'findRegistrationByQrToken'
  | 'findRegistrationByNumber'
  | 'getAttendance'
  | 'setAttendance'
  | 'clearAttendance'
  | 'listBlocks'
>;

export interface CheckInDeps {
  now(): string;
  repository: CheckInRepository;
}

export interface CheckInOptions {
  blockOverride?: boolean;
}

export interface QrCheckInOptions extends CheckInOptions {
  expectedEventId: string;
}

export type CheckInResult =
  | {
      kind: 'checked-in';
      registration: RegistrationRecord;
      attendance: AttendanceRecord;
    }
  | {
      kind: 'already-checked-in';
      registration: RegistrationRecord;
      checkedInAt: string;
    }
  | {
      kind: 'blocked';
      registration: RegistrationRecord;
      explanation: string | null;
    }
  | { kind: 'unknown' }
  | { kind: 'invalid-qr' }
  | { kind: 'check-in-undone'; registrationId: string };

export function makeQrPayload(token: string): string {
  if (!OPAQUE_TOKEN.test(token)) throw new Error('Invalid QR token');
  return `${QR_PREFIX}${token}`;
}

export function parseQrPayload(payload: string): QrParseResult {
  if (!payload.startsWith(QR_PREFIX)) return { kind: 'invalid' };

  const token = payload.slice(QR_PREFIX.length);
  return OPAQUE_TOKEN.test(token)
    ? { kind: 'valid', token }
    : { kind: 'invalid' };
}

async function checkIn(
  registration: RegistrationRecord | null,
  method: AttendanceMethod,
  deps: CheckInDeps,
  options: CheckInOptions,
): Promise<CheckInResult> {
  if (!registration) return { kind: 'unknown' };

  const existingAttendance = await deps.repository.getAttendance(registration.id);
  if (existingAttendance) {
    return {
      kind: 'already-checked-in',
      registration,
      checkedInAt: existingAttendance.checkedInAt,
    };
  }

  const blockedPhone = (await deps.repository.listBlocks()).find(
    (block) => block.phoneE164 === registration.phoneE164,
  );
  if (blockedPhone && !options.blockOverride) {
    return {
      kind: 'blocked',
      registration,
      explanation: blockedPhone.explanation,
    };
  }

  const requestedAttendance: AttendanceRecord = {
    registrationId: registration.id,
    checkedInAt: deps.now(),
    method,
  };
  const { attendance, inserted } = await deps.repository.setAttendance(requestedAttendance);
  if (!inserted) {
    return {
      kind: 'already-checked-in',
      registration,
      checkedInAt: attendance.checkedInAt,
    };
  }

  return { kind: 'checked-in', registration, attendance };
}

export async function checkInByQr(
  payload: string,
  deps: CheckInDeps,
  options: QrCheckInOptions,
): Promise<CheckInResult> {
  const parsed = parseQrPayload(payload);
  if (parsed.kind === 'invalid') return { kind: 'invalid-qr' };

  const registration = await deps.repository.findRegistrationByQrToken(parsed.token);
  if (registration && registration.eventId !== options.expectedEventId) {
    return { kind: 'unknown' };
  }
  return checkIn(registration, 'qr', deps, options);
}

export async function checkInByNumber(
  eventId: string,
  entryNumber: number,
  deps: CheckInDeps,
  options: CheckInOptions = {},
): Promise<CheckInResult> {
  const registration = await deps.repository.findRegistrationByNumber(eventId, entryNumber);
  return checkIn(registration, 'entry_number', deps, options);
}

export async function undoCheckIn(
  registrationId: string,
  deps: CheckInDeps,
): Promise<CheckInResult> {
  await deps.repository.clearAttendance(registrationId);
  return { kind: 'check-in-undone', registrationId };
}
