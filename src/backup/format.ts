import type {
  AppSettings,
  AttendanceRecord,
  BlockedPhoneRecord,
  EventRecord,
  RegistrationRecord,
} from '@/domain/types';

export interface BackupSettingsV1 {
  defaultCountry: string;
  contactLookupEnabled: boolean;
  invitationMessageTemplate: string;
  blockExplanationMessageTemplate: string;
}

export interface BackupDataV1 {
  events: EventRecord[];
  registrations: RegistrationRecord[];
  attendance: AttendanceRecord[];
  blockedPhones: BlockedPhoneRecord[];
  settings: BackupSettingsV1;
}

export interface BackupEnvelopeV1 {
  format: 'partyplanner-backup';
  version: 1;
  createdAt: string;
  data: BackupDataV1;
}

export interface RestoreSummary {
  events: number;
  registrations: number;
  attendance: number;
  blockedPhones: number;
}

export interface BackupDataRepository {
  exportBackupData(): Promise<BackupDataV1>;
  restoreBackupData(data: BackupDataV1): Promise<RestoreSummary>;
}

export class BackupFormatError extends Error {
  constructor(
    readonly code: 'BACKUP_INVALID' | 'BACKUP_INCOMPATIBLE',
    detail: string,
  ) {
    super(`${code}: ${detail}`);
    this.name = 'BackupFormatError';
  }
}

function invalid(detail: string): never {
  throw new BackupFormatError('BACKUP_INVALID', detail);
}

function record(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(path);
  return value as Record<string, unknown>;
}

function string(value: unknown, path: string, allowEmpty = false): string {
  if (typeof value !== 'string' || (!allowEmpty && value.length === 0)) invalid(path);
  return value;
}

function nullableString(value: unknown, path: string): string | null {
  if (value === null) return null;
  return string(value, path, true);
}

function dateString(value: unknown, path: string): string {
  const result = string(value, path);
  const date = new Date(result);
  if (Number.isNaN(date.valueOf())) invalid(path);
  return date.toISOString();
}

function integer(value: unknown, path: string, minimum: number): number {
  if (!Number.isSafeInteger(value) || (value as number) < minimum) invalid(path);
  return value as number;
}

function phone(value: unknown, path: string): string {
  const result = string(value, path);
  if (!/^\+[1-9]\d{6,14}$/.test(result)) invalid(path);
  return result;
}

function nullableTime(value: unknown, path: string): string | null {
  if (value === null || value === undefined) return null;
  const result = string(value, path);
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(result)) invalid(path);
  return result;
}

function array(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) invalid(path);
  return value;
}

function compareText(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function event(value: unknown, index: number): EventRecord {
  const path = `data.events[${index}]`;
  const input = record(value, path);
  const status = string(input.status, `${path}.status`);
  if (!['upcoming', 'active', 'closed'].includes(status)) invalid(`${path}.status`);
  const capacity = input.capacity === null
    ? null
    : integer(input.capacity, `${path}.capacity`, 1);
  return {
    id: string(input.id, `${path}.id`),
    name: string(input.name, `${path}.name`),
    startsAt: dateString(input.startsAt, `${path}.startsAt`),
    location: nullableString(input.location, `${path}.location`),
    capacity,
    status: status as EventRecord['status'],
    createdAt: dateString(input.createdAt, `${path}.createdAt`),
    updatedAt: dateString(input.updatedAt, `${path}.updatedAt`),
  };
}

function registration(value: unknown, index: number): RegistrationRecord {
  const path = `data.registrations[${index}]`;
  const input = record(value, path);
  return {
    id: string(input.id, `${path}.id`),
    eventId: string(input.eventId, `${path}.eventId`),
    entryNumber: integer(input.entryNumber, `${path}.entryNumber`, 1),
    phoneE164: phone(input.phoneE164, `${path}.phoneE164`),
    displayName: nullableString(input.displayName, `${path}.displayName`),
    sharedContactName: nullableString(input.sharedContactName, `${path}.sharedContactName`),
    additionalGuests: integer(input.additionalGuests, `${path}.additionalGuests`, 0),
    arrivalTime: nullableTime(input.arrivalTime, `${path}.arrivalTime`),
    qrToken: string(input.qrToken, `${path}.qrToken`),
    createdAt: dateString(input.createdAt, `${path}.createdAt`),
    updatedAt: dateString(input.updatedAt, `${path}.updatedAt`),
  };
}

function attendance(value: unknown, index: number): AttendanceRecord {
  const path = `data.attendance[${index}]`;
  const input = record(value, path);
  const method = string(input.method, `${path}.method`);
  if (!['qr', 'entry_number'].includes(method)) invalid(`${path}.method`);
  return {
    registrationId: string(input.registrationId, `${path}.registrationId`),
    checkedInAt: dateString(input.checkedInAt, `${path}.checkedInAt`),
    method: method as AttendanceRecord['method'],
  };
}

function blockedPhone(value: unknown, index: number): BlockedPhoneRecord {
  const path = `data.blockedPhones[${index}]`;
  const input = record(value, path);
  return {
    phoneE164: phone(input.phoneE164, `${path}.phoneE164`),
    explanation: nullableString(input.explanation, `${path}.explanation`),
    sourceEventId: nullableString(input.sourceEventId, `${path}.sourceEventId`),
    blockedAt: dateString(input.blockedAt, `${path}.blockedAt`),
  };
}

function settings(value: unknown): BackupSettingsV1 {
  const input = record(value, 'data.settings');
  if (typeof input.contactLookupEnabled !== 'boolean') {
    invalid('data.settings.contactLookupEnabled');
  }
  return {
    defaultCountry: string(input.defaultCountry, 'data.settings.defaultCountry'),
    contactLookupEnabled: input.contactLookupEnabled,
    invitationMessageTemplate: string(
      input.invitationMessageTemplate,
      'data.settings.invitationMessageTemplate',
      true,
    ),
    blockExplanationMessageTemplate: string(
      input.blockExplanationMessageTemplate,
      'data.settings.blockExplanationMessageTemplate',
      true,
    ),
  };
}

export function normalizeBackupData(value: unknown): BackupDataV1 {
  const input = record(value, 'data');
  return {
    events: array(input.events, 'data.events')
      .map(event)
      .sort((left, right) => compareText(left.id, right.id)),
    registrations: array(input.registrations, 'data.registrations')
      .map(registration)
      .sort((left, right) => compareText(left.id, right.id)),
    attendance: array(input.attendance, 'data.attendance')
      .map(attendance)
      .sort((left, right) => compareText(left.registrationId, right.registrationId)),
    blockedPhones: array(input.blockedPhones, 'data.blockedPhones')
      .map(blockedPhone)
      .sort((left, right) => compareText(left.phoneE164, right.phoneE164)),
    settings: settings(input.settings),
  };
}

export function createBackupEnvelope(
  data: BackupDataV1,
  createdAt: string,
): BackupEnvelopeV1 {
  return {
    format: 'partyplanner-backup',
    version: 1,
    createdAt: dateString(createdAt, 'createdAt'),
    data: normalizeBackupData(data),
  };
}

export async function exportBackup(
  repository: BackupDataRepository,
  createdAt: string,
): Promise<string> {
  const data = await repository.exportBackupData();
  return JSON.stringify(createBackupEnvelope(data, createdAt));
}

export function parseBackup(content: string): BackupEnvelopeV1 {
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    invalid('JSON');
  }
  const input = record(value, 'backup');
  if (input.format !== 'partyplanner-backup' || input.version !== 1) {
    throw new BackupFormatError('BACKUP_INCOMPATIBLE', 'format');
  }
  return {
    format: 'partyplanner-backup',
    version: 1,
    createdAt: dateString(input.createdAt, 'createdAt'),
    data: normalizeBackupData(input.data),
  };
}

export async function restoreBackup(
  repository: BackupDataRepository,
  content: string,
): Promise<RestoreSummary> {
  const envelope = parseBackup(content);
  return repository.restoreBackupData(envelope.data);
}

export function backupSettings(settingsValue: AppSettings): BackupSettingsV1 {
  return {
    defaultCountry: settingsValue.defaultCountry,
    contactLookupEnabled: settingsValue.contactLookupEnabled,
    invitationMessageTemplate: settingsValue.invitationMessageTemplate,
    blockExplanationMessageTemplate: settingsValue.blockExplanationMessageTemplate,
  };
}
