import type {
  AppSettings,
  AttendanceRecord,
  BlockedPhoneRecord,
  CloseEventWithBlocksInput,
  CloseEventWithBlocksResult,
  CreateEventInput,
  CreateRegistrationInput,
  EventRecord,
  RegistrationRecord,
  SetAttendanceInput,
  SetAttendanceResult,
  UpdateRegistrationInput,
  UpdateSettingsInput,
  UpsertBlockInput,
} from '@/domain/types';
import {
  backupSettings,
  type BackupDataV1,
  type RestoreSummary,
} from '@/backup/format';

import type { SqlDatabase, SqlParameters } from './client';

export type RepositoryError =
  | { code: 'DUPLICATE_REGISTRATION'; registrationId: string }
  | { code: 'NOT_FOUND' }
  | { code: 'CONSTRAINT'; message: string };

export interface BackupWriteClaim {
  generation: number;
  treeUri: string;
}

export type BackupWriteCompletion = 'up_to_date' | 'pending' | 'failed' | 'lost';

export interface PartyPlannerRepository {
  createEvent(input: CreateEventInput): Promise<EventRecord>;
  listEvents(): Promise<EventRecord[]>;
  getEvent(id: string): Promise<EventRecord | null>;
  createRegistration(input: CreateRegistrationInput): Promise<RegistrationRecord>;
  updateRegistration(input: UpdateRegistrationInput): Promise<RegistrationRecord>;
  deleteRegistration(id: string): Promise<void>;
  listRegistrations(eventId: string): Promise<RegistrationRecord[]>;
  findRegistrationByNumber(
    eventId: string,
    entryNumber: number,
  ): Promise<RegistrationRecord | null>;
  findRegistrationByQrToken(qrToken: string): Promise<RegistrationRecord | null>;
  getAttendance(registrationId: string): Promise<AttendanceRecord | null>;
  setAttendance(input: SetAttendanceInput): Promise<SetAttendanceResult>;
  clearAttendance(registrationId: string): Promise<void>;
  upsertBlocks(inputs: UpsertBlockInput[]): Promise<BlockedPhoneRecord[]>;
  updateBlockExplanation(
    phoneE164: string,
    explanation: string | null,
  ): Promise<BlockedPhoneRecord>;
  closeEventWithBlocks(input: CloseEventWithBlocksInput): Promise<CloseEventWithBlocksResult>;
  listBlocks(): Promise<BlockedPhoneRecord[]>;
  removeBlock(phoneE164: string): Promise<void>;
  exportBackupData(): Promise<BackupDataV1>;
  restoreBackupData(data: BackupDataV1): Promise<RestoreSummary>;
  hasMeaningfulUserData(): Promise<boolean>;
  markBackupPending(): Promise<number>;
  claimBackupWrite(
    owner: string,
    now: string,
    expiresAt: string,
  ): Promise<BackupWriteClaim | null>;
  isBackupWriteCurrent(owner: string, generation: number): Promise<boolean>;
  renewBackupWrite(
    owner: string,
    generation: number,
    now: string,
    expiresAt: string,
  ): Promise<boolean>;
  completeBackupWrite(
    owner: string,
    generation: number,
    completedAt: string,
  ): Promise<BackupWriteCompletion>;
  abandonBackupWrite(owner: string, generation: number): Promise<BackupWriteCompletion>;
  failBackupWrite(owner: string, generation: number): Promise<BackupWriteCompletion>;
  getSettings(): Promise<AppSettings>;
  updateSettings(input: UpdateSettingsInput): Promise<AppSettings>;
}

interface EventRow {
  id: string;
  name: string;
  starts_at: string;
  location: string | null;
  capacity: number | null;
  status: EventRecord['status'];
  created_at: string;
  updated_at: string;
}

interface RegistrationRow {
  id: string;
  event_id: string;
  entry_number: number;
  phone_e164: string;
  display_name: string | null;
  shared_contact_name: string | null;
  additional_guests: number;
  arrival_time: string | null;
  qr_token: string;
  created_at: string;
  updated_at: string;
}

interface AttendanceRow {
  registration_id: string;
  checked_in_at: string;
  method: AttendanceRecord['method'];
}

interface BlockedPhoneRow {
  phone_e164: string;
  explanation: string | null;
  source_event_id: string | null;
  blocked_at: string;
}

interface SettingsRow {
  default_country: string;
  contact_lookup_enabled: number;
  invitation_message_template: string;
  block_explanation_message_template: string;
  backup_folder_uri: string | null;
  backup_account_email: string | null;
  backup_installation_id: string | null;
  backup_remote_file_id: string | null;
  backup_remote_revision: string | null;
  backup_connection_state: AppSettings['backupConnectionState'];
  last_successful_backup_at: string | null;
  backup_status: AppSettings['backupStatus'];
}

interface BackupCoordinationRow {
  backup_folder_uri: string | null;
  backup_status: AppSettings['backupStatus'];
  backup_generation: number;
  backup_claim_owner: string | null;
  backup_claim_generation: number | null;
  backup_claim_expires_at: string | null;
}

interface EntryNumberRow {
  next_entry_number: number;
}

interface RegistrationIdRow {
  id: string;
}

interface CountRow {
  count: number;
}

function mapEvent(row: EventRow): EventRecord {
  return {
    id: row.id,
    name: row.name,
    startsAt: row.starts_at,
    location: row.location,
    capacity: row.capacity,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRegistration(row: RegistrationRow): RegistrationRecord {
  return {
    id: row.id,
    eventId: row.event_id,
    entryNumber: row.entry_number,
    phoneE164: row.phone_e164,
    displayName: row.display_name,
    sharedContactName: row.shared_contact_name,
    additionalGuests: row.additional_guests,
    arrivalTime: row.arrival_time,
    qrToken: row.qr_token,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAttendance(row: AttendanceRow): AttendanceRecord {
  return {
    registrationId: row.registration_id,
    checkedInAt: row.checked_in_at,
    method: row.method,
  };
}

function mapBlockedPhone(row: BlockedPhoneRow): BlockedPhoneRecord {
  return {
    phoneE164: row.phone_e164,
    explanation: row.explanation,
    sourceEventId: row.source_event_id,
    blockedAt: row.blocked_at,
  };
}

function mapSettings(row: SettingsRow): AppSettings {
  return {
    defaultCountry: row.default_country,
    contactLookupEnabled: row.contact_lookup_enabled === 1,
    invitationMessageTemplate: row.invitation_message_template,
    blockExplanationMessageTemplate: row.block_explanation_message_template,
    backupFolderUri: row.backup_folder_uri,
    backupAccountEmail: row.backup_account_email,
    backupInstallationId: row.backup_installation_id,
    backupRemoteFileId: row.backup_remote_file_id,
    backupRemoteRevision: row.backup_remote_revision,
    backupConnectionState: row.backup_connection_state,
    lastSuccessfulBackupAt: row.last_successful_backup_at,
    backupStatus: row.backup_status,
  };
}

function notFound(): RepositoryError {
  return { code: 'NOT_FOUND' };
}

function constraint(operation: string): RepositoryError {
  return { code: 'CONSTRAINT', message: operation };
}

function isRepositoryError(error: unknown): error is RepositoryError {
  if (!error || typeof error !== 'object' || !('code' in error)) {
    return false;
  }
  return ['DUPLICATE_REGISTRATION', 'NOT_FOUND', 'CONSTRAINT'].includes(
    String(error.code),
  );
}

const EVENT_COLUMNS = `
  id, name, starts_at, location, capacity, status, created_at, updated_at
`;

const REGISTRATION_COLUMNS = `
  id, event_id, entry_number, phone_e164, display_name, shared_contact_name,
  additional_guests, arrival_time, qr_token, created_at, updated_at
`;

const ATTENDANCE_COLUMNS = 'registration_id, checked_in_at, method';
const BLOCK_COLUMNS = 'phone_e164, explanation, source_event_id, blocked_at';
const SETTINGS_COLUMNS = `
  default_country, contact_lookup_enabled, invitation_message_template,
  block_explanation_message_template, backup_folder_uri,
  backup_account_email, backup_installation_id, backup_remote_file_id,
  backup_remote_revision, backup_connection_state,
  last_successful_backup_at, backup_status
`;

export function createPartyPlannerRepository(database: SqlDatabase): PartyPlannerRepository {
  async function getRegistrationById(id: string): Promise<RegistrationRecord | null> {
    const row = await database.getFirstAsync<RegistrationRow>(
      `SELECT ${REGISTRATION_COLUMNS} FROM registrations WHERE id = ?`,
      [id],
    );
    return row ? mapRegistration(row) : null;
  }

  return {
    async createEvent(input) {
      try {
        await database.runAsync(
          `INSERT INTO events (
            id, name, starts_at, location, capacity, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            input.id,
            input.name,
            input.startsAt,
            input.location,
            input.capacity,
            input.status,
            input.createdAt,
            input.updatedAt,
          ],
        );
      } catch {
        throw constraint('Unable to create event');
      }
      const event = await this.getEvent(input.id);
      if (!event) throw notFound();
      return event;
    },

    async listEvents() {
      const rows = await database.getAllAsync<EventRow>(
        `SELECT ${EVENT_COLUMNS} FROM events ORDER BY starts_at, id`,
      );
      return rows.map(mapEvent);
    },

    async getEvent(id) {
      const row = await database.getFirstAsync<EventRow>(
        `SELECT ${EVENT_COLUMNS} FROM events WHERE id = ?`,
        [id],
      );
      return row ? mapEvent(row) : null;
    },

    async createRegistration(input) {
      let registration: RegistrationRecord | null = null;
      try {
        await database.withExclusiveTransactionAsync(async (transaction) => {
          const duplicate = await transaction.getFirstAsync<RegistrationIdRow>(
            'SELECT id FROM registrations WHERE event_id = ? AND phone_e164 = ?',
            [input.eventId, input.phoneE164],
          );
          if (duplicate) {
            throw {
              code: 'DUPLICATE_REGISTRATION',
              registrationId: duplicate.id,
            } satisfies RepositoryError;
          }

          const event = await transaction.getFirstAsync<EntryNumberRow>(
            'SELECT next_entry_number FROM events WHERE id = ?',
            [input.eventId],
          );
          if (!event) throw notFound();

          await transaction.runAsync(
            'UPDATE events SET next_entry_number = next_entry_number + 1 WHERE id = ?',
            [input.eventId],
          );
          await transaction.runAsync(
            `INSERT INTO registrations (
              id, event_id, entry_number, phone_e164, display_name,
              shared_contact_name, additional_guests, arrival_time, qr_token, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              input.id,
              input.eventId,
              event.next_entry_number,
              input.phoneE164,
              input.displayName,
              input.sharedContactName,
              input.additionalGuests,
              input.arrivalTime,
              input.qrToken,
              input.createdAt,
              input.updatedAt,
            ],
          );
          const row = await transaction.getFirstAsync<RegistrationRow>(
            `SELECT ${REGISTRATION_COLUMNS} FROM registrations WHERE id = ?`,
            [input.id],
          );
          if (!row) throw notFound();
          registration = mapRegistration(row);
        });
      } catch (error) {
        if (isRepositoryError(error)) throw error;
        throw constraint('Unable to create registration');
      }
      if (!registration) throw notFound();
      return registration;
    },

    async updateRegistration(input) {
      let registration: RegistrationRecord | null = null;
      try {
        await database.withExclusiveTransactionAsync(async (transaction) => {
          const current = await transaction.getFirstAsync<RegistrationRow>(
            `SELECT ${REGISTRATION_COLUMNS} FROM registrations WHERE id = ?`,
            [input.id],
          );
          if (!current) throw notFound();

          const duplicate = await transaction.getFirstAsync<RegistrationIdRow>(
            'SELECT id FROM registrations WHERE event_id = ? AND phone_e164 = ? AND id <> ?',
            [current.event_id, input.phoneE164, input.id],
          );
          if (duplicate) {
            throw {
              code: 'DUPLICATE_REGISTRATION',
              registrationId: duplicate.id,
            } satisfies RepositoryError;
          }

          try {
            await transaction.runAsync(
              `UPDATE registrations SET
                phone_e164 = ?, display_name = ?, shared_contact_name = ?,
                additional_guests = ?, arrival_time = ?, qr_token = ?, updated_at = ?
              WHERE id = ?`,
              [
                input.phoneE164,
                input.displayName,
                input.sharedContactName,
                input.additionalGuests,
                input.arrivalTime,
                input.qrToken,
                input.updatedAt,
                input.id,
              ],
            );
          } catch {
            const winner = await transaction.getFirstAsync<RegistrationIdRow>(
              'SELECT id FROM registrations WHERE event_id = ? AND phone_e164 = ? AND id <> ?',
              [current.event_id, input.phoneE164, input.id],
            );
            if (winner) {
              throw {
                code: 'DUPLICATE_REGISTRATION',
                registrationId: winner.id,
              } satisfies RepositoryError;
            }
            throw constraint('Unable to update registration');
          }

          const row = await transaction.getFirstAsync<RegistrationRow>(
            `SELECT ${REGISTRATION_COLUMNS} FROM registrations WHERE id = ?`,
            [input.id],
          );
          if (!row) throw notFound();
          registration = mapRegistration(row);
        });
      } catch (error) {
        if (isRepositoryError(error)) throw error;
        throw constraint('Unable to update registration');
      }
      if (!registration) throw notFound();
      return registration;
    },

    async deleteRegistration(id) {
      const result = await database.runAsync('DELETE FROM registrations WHERE id = ?', [id]);
      if (result.changes === 0) throw notFound();
    },

    async listRegistrations(eventId) {
      const rows = await database.getAllAsync<RegistrationRow>(
        `SELECT ${REGISTRATION_COLUMNS}
         FROM registrations WHERE event_id = ? ORDER BY entry_number`,
        [eventId],
      );
      return rows.map(mapRegistration);
    },

    async findRegistrationByNumber(eventId, entryNumber) {
      const row = await database.getFirstAsync<RegistrationRow>(
        `SELECT ${REGISTRATION_COLUMNS}
         FROM registrations WHERE event_id = ? AND entry_number = ?`,
        [eventId, entryNumber],
      );
      return row ? mapRegistration(row) : null;
    },

    async findRegistrationByQrToken(qrToken) {
      const row = await database.getFirstAsync<RegistrationRow>(
        `SELECT ${REGISTRATION_COLUMNS} FROM registrations WHERE qr_token = ?`,
        [qrToken],
      );
      return row ? mapRegistration(row) : null;
    },

    async getAttendance(registrationId) {
      const row = await database.getFirstAsync<AttendanceRow>(
        `SELECT ${ATTENDANCE_COLUMNS} FROM attendance WHERE registration_id = ?`,
        [registrationId],
      );
      return row ? mapAttendance(row) : null;
    },

    async setAttendance(input) {
      let inserted = false;
      try {
        const result = await database.runAsync(
          `INSERT OR IGNORE INTO attendance (registration_id, checked_in_at, method)
           VALUES (?, ?, ?)`,
          [input.registrationId, input.checkedInAt, input.method],
        );
        inserted = result.changes === 1;
      } catch {
        if (!(await getRegistrationById(input.registrationId))) throw notFound();
        throw constraint('Unable to set attendance');
      }
      const attendance = await this.getAttendance(input.registrationId);
      if (!attendance) throw notFound();
      return { attendance, inserted };
    },

    async clearAttendance(registrationId) {
      await database.runAsync('DELETE FROM attendance WHERE registration_id = ?', [registrationId]);
    },

    async upsertBlocks(inputs) {
      try {
        await database.withExclusiveTransactionAsync(async (transaction) => {
          for (const input of inputs) {
            await transaction.runAsync(
              `INSERT INTO blocked_phones (
                phone_e164, explanation, source_event_id, blocked_at
              ) VALUES (?, ?, ?, ?)
              ON CONFLICT(phone_e164) DO UPDATE SET
                explanation = excluded.explanation,
                source_event_id = excluded.source_event_id,
                blocked_at = excluded.blocked_at`,
              [input.phoneE164, input.explanation, input.sourceEventId, input.blockedAt],
            );
          }
        });
      } catch {
        throw constraint('Unable to update blocked phones');
      }

      if (inputs.length === 0) return [];
      const records: BlockedPhoneRecord[] = [];
      for (const input of inputs) {
        const row = await database.getFirstAsync<BlockedPhoneRow>(
          `SELECT ${BLOCK_COLUMNS} FROM blocked_phones WHERE phone_e164 = ?`,
          [input.phoneE164],
        );
        if (row) records.push(mapBlockedPhone(row));
      }
      return records;
    },

    async closeEventWithBlocks(input) {
      let result: CloseEventWithBlocksResult | null = null;
      try {
        await database.withExclusiveTransactionAsync(async (transaction) => {
          const current = await transaction.getFirstAsync<EventRow>(
            `SELECT ${EVENT_COLUMNS} FROM events WHERE id = ?`,
            [input.eventId],
          );
          if (!current) throw notFound();

          const selectedIds = [...new Set(input.selectedRegistrationIds)];
          if (selectedIds.length !== input.expectedCount) {
            result = { kind: 'stale-selection' };
            return;
          }

          const selectedRegistrations: RegistrationRecord[] = [];
          for (const registrationId of selectedIds) {
            const registration = await transaction.getFirstAsync<RegistrationRow>(
              `SELECT ${REGISTRATION_COLUMNS}
               FROM registrations
               WHERE id = ? AND event_id = ?
                 AND NOT EXISTS (
                   SELECT 1 FROM attendance WHERE registration_id = registrations.id
                 )`,
              [registrationId, input.eventId],
            );
            if (!registration) {
              result = { kind: 'stale-selection' };
              return;
            }
            selectedRegistrations.push(mapRegistration(registration));
          }

          const blocks = selectedRegistrations.map((registration) => ({
            phoneE164: registration.phoneE164,
            explanation: input.explanation,
            sourceEventId: input.eventId,
            blockedAt: input.updatedAt,
          }));
          if (blocks.length !== input.expectedCount) {
            result = { kind: 'stale-selection' };
            return;
          }

          for (const block of blocks) {
            await transaction.runAsync(
              `INSERT INTO blocked_phones (
                phone_e164, explanation, source_event_id, blocked_at
              ) VALUES (?, ?, ?, ?)
              ON CONFLICT(phone_e164) DO UPDATE SET
                explanation = excluded.explanation,
                source_event_id = excluded.source_event_id,
                blocked_at = excluded.blocked_at`,
              [block.phoneE164, block.explanation, block.sourceEventId, block.blockedAt],
            );
          }

          await transaction.runAsync(
            "UPDATE events SET status = 'closed', updated_at = ? WHERE id = ?",
            [input.updatedAt, input.eventId],
          );
          const row = await transaction.getFirstAsync<EventRow>(
            `SELECT ${EVENT_COLUMNS} FROM events WHERE id = ?`,
            [input.eventId],
          );
          if (!row) throw notFound();
          result = { kind: 'closed', event: mapEvent(row), blocks };
        });
      } catch (error) {
        if (isRepositoryError(error)) throw error;
        throw constraint('Unable to close event');
      }
      if (!result) throw notFound();
      return result;
    },

    async listBlocks() {
      const rows = await database.getAllAsync<BlockedPhoneRow>(
        `SELECT ${BLOCK_COLUMNS} FROM blocked_phones ORDER BY blocked_at DESC, phone_e164`,
      );
      return rows.map(mapBlockedPhone);
    },

    async updateBlockExplanation(phoneE164, explanation) {
      try {
        const update = await database.runAsync(
          'UPDATE blocked_phones SET explanation = ? WHERE phone_e164 = ?',
          [explanation, phoneE164],
        );
        if (update.changes === 0) throw notFound();
        const row = await database.getFirstAsync<BlockedPhoneRow>(
          `SELECT ${BLOCK_COLUMNS} FROM blocked_phones WHERE phone_e164 = ?`,
          [phoneE164],
        );
        if (!row) throw notFound();
        return mapBlockedPhone(row);
      } catch (error) {
        if (isRepositoryError(error)) throw error;
        throw constraint('Unable to update block explanation');
      }
    },

    async removeBlock(phoneE164) {
      const result = await database.runAsync(
        'DELETE FROM blocked_phones WHERE phone_e164 = ?',
        [phoneE164],
      );
      if (result.changes === 0) throw notFound();
    },

    async exportBackupData() {
      const [events, registrations, attendance, blockedPhones, appSettings] = await Promise.all([
        database.getAllAsync<EventRow>(
          `SELECT ${EVENT_COLUMNS} FROM events ORDER BY id`,
        ).then((rows) => rows.map(mapEvent)),
        database.getAllAsync<RegistrationRow>(
          `SELECT ${REGISTRATION_COLUMNS} FROM registrations ORDER BY id`,
        ).then((rows) => rows.map(mapRegistration)),
        database.getAllAsync<AttendanceRow>(
          `SELECT ${ATTENDANCE_COLUMNS} FROM attendance ORDER BY registration_id`,
        ).then((rows) => rows.map(mapAttendance)),
        database.getAllAsync<BlockedPhoneRow>(
          `SELECT ${BLOCK_COLUMNS} FROM blocked_phones ORDER BY phone_e164`,
        ).then((rows) => rows.map(mapBlockedPhone)),
        this.getSettings(),
      ]);
      return {
        events,
        registrations,
        attendance,
        blockedPhones,
        settings: backupSettings(appSettings),
      };
    },

    async restoreBackupData(data) {
      const summary: RestoreSummary = {
        events: data.events.length,
        registrations: data.registrations.length,
        attendance: data.attendance.length,
        blockedPhones: data.blockedPhones.length,
      };
      try {
        await database.withExclusiveTransactionAsync(async (transaction) => {
          await transaction.execAsync(`
            DROP TABLE IF EXISTS temp.partyplanner_restore_attendance;
            DROP TABLE IF EXISTS temp.partyplanner_restore_registrations;
            DROP TABLE IF EXISTS temp.partyplanner_restore_blocked_phones;
            DROP TABLE IF EXISTS temp.partyplanner_restore_events;

            CREATE TEMP TABLE partyplanner_restore_events (
              id TEXT PRIMARY KEY NOT NULL,
              name TEXT NOT NULL,
              starts_at TEXT NOT NULL,
              location TEXT,
              capacity INTEGER CHECK (capacity IS NULL OR capacity > 0),
              status TEXT NOT NULL CHECK (status IN ('upcoming', 'active', 'closed')),
              created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL
            );
            CREATE TEMP TABLE partyplanner_restore_registrations (
              id TEXT PRIMARY KEY NOT NULL,
              event_id TEXT NOT NULL,
              entry_number INTEGER NOT NULL CHECK (entry_number >= 1),
              phone_e164 TEXT NOT NULL,
              display_name TEXT,
              shared_contact_name TEXT,
              additional_guests INTEGER NOT NULL CHECK (additional_guests >= 0),
              arrival_time TEXT CHECK (
                arrival_time IS NULL OR (
                  arrival_time GLOB '[0-2][0-9]:[0-5][0-9]'
                  AND substr(arrival_time, 1, 2) BETWEEN '00' AND '23'
                )
              ),
              qr_token TEXT NOT NULL UNIQUE,
              created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL,
              UNIQUE(event_id, entry_number),
              UNIQUE(event_id, phone_e164)
            );
            CREATE TEMP TABLE partyplanner_restore_attendance (
              registration_id TEXT PRIMARY KEY NOT NULL,
              checked_in_at TEXT NOT NULL,
              method TEXT NOT NULL CHECK (method IN ('qr', 'entry_number'))
            );
            CREATE TEMP TABLE partyplanner_restore_blocked_phones (
              phone_e164 TEXT PRIMARY KEY NOT NULL,
              explanation TEXT,
              source_event_id TEXT,
              blocked_at TEXT NOT NULL
            );
          `);

          for (const item of data.events) {
            await transaction.runAsync(
              `INSERT INTO partyplanner_restore_events (
                id, name, starts_at, location, capacity, status, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                item.id,
                item.name,
                item.startsAt,
                item.location,
                item.capacity,
                item.status,
                item.createdAt,
                item.updatedAt,
              ],
            );
          }
          for (const item of data.registrations) {
            await transaction.runAsync(
              `INSERT INTO partyplanner_restore_registrations (
                id, event_id, entry_number, phone_e164, display_name,
                shared_contact_name, additional_guests, arrival_time, qr_token, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                item.id,
                item.eventId,
                item.entryNumber,
                item.phoneE164,
                item.displayName,
                item.sharedContactName,
                item.additionalGuests,
                item.arrivalTime,
                item.qrToken,
                item.createdAt,
                item.updatedAt,
              ],
            );
          }
          for (const item of data.attendance) {
            await transaction.runAsync(
              `INSERT INTO partyplanner_restore_attendance (
                registration_id, checked_in_at, method
              ) VALUES (?, ?, ?)`,
              [item.registrationId, item.checkedInAt, item.method],
            );
          }
          for (const item of data.blockedPhones) {
            await transaction.runAsync(
              `INSERT INTO partyplanner_restore_blocked_phones (
                phone_e164, explanation, source_event_id, blocked_at
              ) VALUES (?, ?, ?, ?)`,
              [item.phoneE164, item.explanation, item.sourceEventId, item.blockedAt],
            );
          }

          const invalidReferences = await transaction.getFirstAsync<CountRow>(`
            SELECT (
              (SELECT COUNT(*) FROM partyplanner_restore_registrations r
                LEFT JOIN partyplanner_restore_events e ON e.id = r.event_id
                WHERE e.id IS NULL)
              + (SELECT COUNT(*) FROM partyplanner_restore_attendance a
                LEFT JOIN partyplanner_restore_registrations r ON r.id = a.registration_id
                WHERE r.id IS NULL)
              + (SELECT COUNT(*) FROM partyplanner_restore_blocked_phones b
                LEFT JOIN partyplanner_restore_events e ON e.id = b.source_event_id
                WHERE b.source_event_id IS NOT NULL AND e.id IS NULL)
            ) AS count
          `);
          if (!invalidReferences || invalidReferences.count !== 0) {
            throw constraint('Unable to restore backup');
          }

          await transaction.execAsync(`
            DELETE FROM attendance;
            DELETE FROM blocked_phones;
            DELETE FROM registrations;
            DELETE FROM events;
          `);
          await transaction.execAsync(`
            INSERT INTO events (
              id, name, starts_at, location, capacity, status, created_at, updated_at,
              next_entry_number
            )
            SELECT
              e.id, e.name, e.starts_at, e.location, e.capacity, e.status, e.created_at,
              e.updated_at,
              COALESCE((
                SELECT MAX(r.entry_number) + 1
                FROM partyplanner_restore_registrations r
                WHERE r.event_id = e.id
              ), 1)
            FROM partyplanner_restore_events e;

            INSERT INTO registrations (
              id, event_id, entry_number, phone_e164, display_name,
              shared_contact_name, additional_guests, arrival_time, qr_token, created_at, updated_at
            )
            SELECT
              id, event_id, entry_number, phone_e164, display_name,
              shared_contact_name, additional_guests, arrival_time, qr_token, created_at, updated_at
            FROM partyplanner_restore_registrations;

            INSERT INTO attendance (registration_id, checked_in_at, method)
            SELECT registration_id, checked_in_at, method
            FROM partyplanner_restore_attendance;

            INSERT INTO blocked_phones (phone_e164, explanation, source_event_id, blocked_at)
            SELECT phone_e164, explanation, source_event_id, blocked_at
            FROM partyplanner_restore_blocked_phones;
          `);
          await transaction.runAsync(
            `UPDATE settings SET
              default_country = ?,
              contact_lookup_enabled = ?,
              invitation_message_template = ?,
              block_explanation_message_template = ?
            WHERE id = ?`,
            [
              data.settings.defaultCountry,
              data.settings.contactLookupEnabled ? 1 : 0,
              data.settings.invitationMessageTemplate,
              data.settings.blockExplanationMessageTemplate,
              1,
            ],
          );
          await transaction.execAsync(`
            DROP TABLE partyplanner_restore_attendance;
            DROP TABLE partyplanner_restore_registrations;
            DROP TABLE partyplanner_restore_blocked_phones;
            DROP TABLE partyplanner_restore_events;
          `);
        });
      } catch (error) {
        if (isRepositoryError(error)) throw error;
        throw constraint('Unable to restore backup');
      }
      return summary;
    },

    async markBackupPending() {
      let generation = 0;
      await database.withExclusiveTransactionAsync(async (transaction) => {
        await transaction.runAsync(
          `UPDATE settings SET
            backup_generation = backup_generation + 1,
            backup_status = CASE
              WHEN backup_folder_uri IS NULL THEN 'disabled'
              ELSE 'pending'
            END
          WHERE id = ?`,
          [1],
        );
        const row = await transaction.getFirstAsync<{ backup_generation: number }>(
          'SELECT backup_generation FROM settings WHERE id = ?',
          [1],
        );
        if (!row) throw notFound();
        generation = row.backup_generation;
      });
      return generation;
    },

    async hasMeaningfulUserData() {
      const row = await database.getFirstAsync<{ has_data: number }>(`
        SELECT (
          EXISTS(SELECT 1 FROM events)
          OR EXISTS(SELECT 1 FROM registrations)
          OR EXISTS(SELECT 1 FROM attendance)
          OR EXISTS(SELECT 1 FROM blocked_phones)
        ) AS has_data
      `);
      return row?.has_data === 1;
    },

    async claimBackupWrite(owner, now, expiresAt) {
      let claim: BackupWriteClaim | null = null;
      await database.withExclusiveTransactionAsync(async (transaction) => {
        const row = await transaction.getFirstAsync<BackupCoordinationRow>(
          `SELECT backup_folder_uri, backup_status, backup_generation,
            backup_claim_owner, backup_claim_generation, backup_claim_expires_at
          FROM settings WHERE id = ?`,
          [1],
        );
        if (!row) throw notFound();
        if (!row.backup_folder_uri) return;
        const heldByAnother = row.backup_claim_owner !== null
          && row.backup_claim_owner !== owner
          && row.backup_claim_expires_at !== null
          && row.backup_claim_expires_at > now;
        if (heldByAnother) return;
        await transaction.runAsync(
          `UPDATE settings SET
            backup_claim_owner = ?,
            backup_claim_generation = ?,
            backup_claim_expires_at = ?
          WHERE id = ?`,
          [owner, row.backup_generation, expiresAt, 1],
        );
        claim = {
          generation: row.backup_generation,
          treeUri: row.backup_folder_uri,
        };
      });
      return claim;
    },

    async isBackupWriteCurrent(owner, generation) {
      const row = await database.getFirstAsync<BackupCoordinationRow>(
        `SELECT backup_folder_uri, backup_status, backup_generation,
          backup_claim_owner, backup_claim_generation, backup_claim_expires_at
        FROM settings WHERE id = ?`,
        [1],
      );
      return Boolean(
        row
        && row.backup_folder_uri
        && row.backup_generation === generation
        && row.backup_claim_owner === owner
        && row.backup_claim_generation === generation,
      );
    },

    async renewBackupWrite(owner, generation, now, expiresAt) {
      let renewed = false;
      await database.withExclusiveTransactionAsync(async (transaction) => {
        const row = await transaction.getFirstAsync<BackupCoordinationRow>(
          `SELECT backup_folder_uri, backup_status, backup_generation,
            backup_claim_owner, backup_claim_generation, backup_claim_expires_at
          FROM settings WHERE id = ?`,
          [1],
        );
        if (!row || !row.backup_folder_uri) return;
        if (row.backup_generation !== generation
          || row.backup_claim_owner !== owner
          || row.backup_claim_generation !== generation
        ) return;
        if (row.backup_claim_expires_at !== null && row.backup_claim_expires_at <= now) return;
        await transaction.runAsync(
          'UPDATE settings SET backup_claim_expires_at = ? WHERE id = ?',
          [expiresAt, 1],
        );
        renewed = true;
      });
      return renewed;
    },

    async completeBackupWrite(owner, generation, completedAt) {
      let result: BackupWriteCompletion = 'lost';
      await database.withExclusiveTransactionAsync(async (transaction) => {
        const row = await transaction.getFirstAsync<BackupCoordinationRow>(
          `SELECT backup_folder_uri, backup_status, backup_generation,
            backup_claim_owner, backup_claim_generation, backup_claim_expires_at
          FROM settings WHERE id = ?`,
          [1],
        );
        if (!row) throw notFound();
        if (row.backup_claim_owner !== owner || row.backup_claim_generation !== generation) return;
        if (row.backup_generation === generation && row.backup_folder_uri) {
          await transaction.runAsync(
            `UPDATE settings SET
              backup_status = 'up_to_date',
              last_successful_backup_at = ?,
              backup_claim_owner = NULL,
              backup_claim_generation = NULL,
              backup_claim_expires_at = NULL
            WHERE id = ?`,
            [completedAt, 1],
          );
          result = 'up_to_date';
          return;
        }
        await transaction.runAsync(
          `UPDATE settings SET
            backup_status = CASE
              WHEN backup_folder_uri IS NULL THEN 'disabled'
              ELSE 'pending'
            END,
            backup_claim_owner = NULL,
            backup_claim_generation = NULL,
            backup_claim_expires_at = NULL
          WHERE id = ?`,
          [1],
        );
        result = row.backup_folder_uri ? 'pending' : 'lost';
      });
      return result;
    },

    async abandonBackupWrite(owner, generation) {
      let result: BackupWriteCompletion = 'lost';
      await database.withExclusiveTransactionAsync(async (transaction) => {
        const row = await transaction.getFirstAsync<BackupCoordinationRow>(
          `SELECT backup_folder_uri, backup_status, backup_generation,
            backup_claim_owner, backup_claim_generation, backup_claim_expires_at
          FROM settings WHERE id = ?`,
          [1],
        );
        if (!row) throw notFound();
        if (row.backup_claim_owner !== owner || row.backup_claim_generation !== generation) return;
        await transaction.runAsync(
          `UPDATE settings SET
            backup_status = CASE
              WHEN backup_folder_uri IS NULL THEN 'disabled'
              ELSE 'pending'
            END,
            backup_claim_owner = NULL,
            backup_claim_generation = NULL,
            backup_claim_expires_at = NULL
          WHERE id = ?`,
          [1],
        );
        result = row.backup_folder_uri ? 'pending' : 'lost';
      });
      return result;
    },

    async failBackupWrite(owner, generation) {
      let result: BackupWriteCompletion = 'lost';
      await database.withExclusiveTransactionAsync(async (transaction) => {
        const row = await transaction.getFirstAsync<BackupCoordinationRow>(
          `SELECT backup_folder_uri, backup_status, backup_generation,
            backup_claim_owner, backup_claim_generation, backup_claim_expires_at
          FROM settings WHERE id = ?`,
          [1],
        );
        if (!row) throw notFound();
        if (row.backup_claim_owner !== owner || row.backup_claim_generation !== generation) return;
        const nextStatus = row.backup_folder_uri === null
          ? 'disabled'
          : row.backup_generation === generation ? 'failed' : 'pending';
        await transaction.runAsync(
          `UPDATE settings SET
            backup_status = ?,
            backup_claim_owner = NULL,
            backup_claim_generation = NULL,
            backup_claim_expires_at = NULL
          WHERE id = ?`,
          [nextStatus, 1],
        );
        result = nextStatus === 'disabled' ? 'lost' : nextStatus;
      });
      return result;
    },

    async getSettings() {
      const row = await database.getFirstAsync<SettingsRow>(
        `SELECT ${SETTINGS_COLUMNS} FROM settings WHERE id = ?`,
        [1],
      );
      if (!row) throw notFound();
      return mapSettings(row);
    },

    async updateSettings(input) {
      const assignments: string[] = [];
      const parameters: SqlParameters = [];
      const add = (column: string, value: SqlParameters[number]) => {
        assignments.push(`${column} = ?`);
        parameters.push(value);
      };

      if ('defaultCountry' in input) add('default_country', input.defaultCountry ?? 'FR');
      if ('contactLookupEnabled' in input) {
        add('contact_lookup_enabled', input.contactLookupEnabled ? 1 : 0);
      }
      if ('invitationMessageTemplate' in input) {
        add('invitation_message_template', input.invitationMessageTemplate ?? '');
      }
      if ('blockExplanationMessageTemplate' in input) {
        add('block_explanation_message_template', input.blockExplanationMessageTemplate ?? '');
      }
      if ('backupFolderUri' in input) add('backup_folder_uri', input.backupFolderUri ?? null);
      if ('backupAccountEmail' in input) add('backup_account_email', input.backupAccountEmail ?? null);
      if ('backupInstallationId' in input) {
        add('backup_installation_id', input.backupInstallationId ?? null);
      }
      if ('backupRemoteFileId' in input) add('backup_remote_file_id', input.backupRemoteFileId ?? null);
      if ('backupRemoteRevision' in input) {
        add('backup_remote_revision', input.backupRemoteRevision ?? null);
      }
      if ('backupConnectionState' in input) {
        add('backup_connection_state', input.backupConnectionState ?? 'disabled');
      }
      if ('lastSuccessfulBackupAt' in input) {
        add('last_successful_backup_at', input.lastSuccessfulBackupAt ?? null);
      }
      if ('backupStatus' in input) add('backup_status', input.backupStatus ?? 'disabled');

      if (assignments.length > 0) {
        parameters.push(1);
        try {
          await database.runAsync(
            `UPDATE settings SET ${assignments.join(', ')} WHERE id = ?`,
            parameters,
          );
        } catch {
          throw constraint('Unable to update settings');
        }
      }
      return this.getSettings();
    },
  };
}
