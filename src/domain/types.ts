export type EventStatus = 'upcoming' | 'active' | 'closed';

export interface EventRecord {
  id: string;
  name: string;
  startsAt: string;
  location: string | null;
  capacity: number | null;
  status: EventStatus;
  createdAt: string;
  updatedAt: string;
}

export type CreateEventInput = EventRecord;

export interface RegistrationRecord {
  id: string;
  eventId: string;
  entryNumber: number;
  phoneE164: string;
  displayName: string | null;
  sharedContactName: string | null;
  additionalGuests: number;
  arrivalTime: string | null;
  qrToken: string;
  createdAt: string;
  updatedAt: string;
}

export type CreateRegistrationInput = Omit<RegistrationRecord, 'entryNumber'>;

export type UpdateRegistrationInput = Pick<
  RegistrationRecord,
  | 'id'
  | 'phoneE164'
  | 'displayName'
  | 'sharedContactName'
  | 'additionalGuests'
  | 'arrivalTime'
  | 'qrToken'
  | 'updatedAt'
>;

export type AttendanceMethod = 'qr' | 'entry_number';

export interface AttendanceRecord {
  registrationId: string;
  checkedInAt: string;
  method: AttendanceMethod;
}

export type SetAttendanceInput = AttendanceRecord;

export interface SetAttendanceResult {
  attendance: AttendanceRecord;
  inserted: boolean;
}

export interface BlockedPhoneRecord {
  phoneE164: string;
  explanation: string | null;
  sourceEventId: string | null;
  blockedAt: string;
}

export type UpsertBlockInput = BlockedPhoneRecord;

export interface CloseEventWithBlocksInput {
  eventId: string;
  selectedRegistrationIds: string[];
  expectedCount: number;
  explanation: string | null;
  updatedAt: string;
}

export type CloseEventWithBlocksResult =
  | {
    kind: 'closed';
    event: EventRecord;
    blocks: BlockedPhoneRecord[];
  }
  | { kind: 'stale-selection' };

export type BackupStatus = 'disabled' | 'up_to_date' | 'pending' | 'failed';
export type BackupConnectionState =
  | 'disabled'
  | 'connected'
  | 'reauthorization_required'
  | 'conflict';

export interface AppSettings {
  defaultCountry: string;
  contactLookupEnabled: boolean;
  invitationMessageTemplate: string;
  blockExplanationMessageTemplate: string;
  backupFolderUri: string | null;
  backupAccountEmail: string | null;
  backupInstallationId: string | null;
  backupRemoteFileId: string | null;
  backupRemoteRevision: string | null;
  backupConnectionState: BackupConnectionState;
  lastSuccessfulBackupAt: string | null;
  backupStatus: BackupStatus;
}

export type UpdateSettingsInput = Partial<AppSettings>;
