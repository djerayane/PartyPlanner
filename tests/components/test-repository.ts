import type { PartyPlannerRepository, RepositoryError } from '@/db/repositories';
import {
  backupSettings,
  type BackupDataV1,
  type RestoreSummary,
} from '@/backup/format';
import type {
  AppSettings,
  AttendanceRecord,
  BlockedPhoneRecord,
  CreateEventInput,
  CreateRegistrationInput,
  EventRecord,
  RegistrationRecord,
  SetAttendanceInput,
  UpdateRegistrationInput,
  UpdateSettingsInput,
  UpsertBlockInput,
} from '@/domain/types';

export const firstRunSettings: AppSettings = {
  defaultCountry: 'FR',
  contactLookupEnabled: false,
  invitationMessageTemplate: '',
  blockExplanationMessageTemplate: '',
  backupFolderUri: null,
  backupAccountEmail: null,
  backupInstallationId: null,
  backupRemoteFileId: null,
  backupRemoteRevision: null,
  backupConnectionState: 'disabled',
  lastSuccessfulBackupAt: null,
  backupStatus: 'disabled',
};

export const completedSettings: AppSettings = {
  ...firstRunSettings,
  invitationMessageTemplate: 'Invitation {eventName} {entryNumber} {partySize}',
  blockExplanationMessageTemplate: 'Information concernant votre inscription',
};

const notFound: RepositoryError = { code: 'NOT_FOUND' };

export class TestRepository implements PartyPlannerRepository {
  readonly events: EventRecord[];
  readonly registrations: RegistrationRecord[];
  readonly attendance: AttendanceRecord[];
  readonly blocks: BlockedPhoneRecord[] = [];
  settings: AppSettings;
  createEventError: unknown = null;
  listEventsError: unknown = null;
  private backupGeneration = 0;
  private backupClaim: {
    owner: string;
    generation: number;
    expiresAt: string;
  } | null = null;

  constructor(input: {
    attendance?: AttendanceRecord[];
    events?: EventRecord[];
    registrations?: RegistrationRecord[];
    settings?: AppSettings;
  } = {}) {
    this.events = [...(input.events ?? [])];
    this.registrations = [...(input.registrations ?? [])];
    this.attendance = [...(input.attendance ?? [])];
    this.settings = input.settings ?? completedSettings;
  }

  async createEvent(input: CreateEventInput): Promise<EventRecord> {
    if (this.createEventError) throw this.createEventError;
    this.events.push(input);
    this.recordUserMutation();
    return input;
  }

  async listEvents(): Promise<EventRecord[]> {
    if (this.listEventsError) throw this.listEventsError;
    return [...this.events].sort((left, right) => left.startsAt.localeCompare(right.startsAt));
  }

  async getEvent(id: string): Promise<EventRecord | null> {
    return this.events.find((event) => event.id === id) ?? null;
  }

  async createRegistration(input: CreateRegistrationInput): Promise<RegistrationRecord> {
    const registration = { ...input, entryNumber: this.registrations.length + 1 };
    this.registrations.push(registration);
    this.recordUserMutation();
    return registration;
  }

  async updateRegistration(input: UpdateRegistrationInput): Promise<RegistrationRecord> {
    const index = this.registrations.findIndex((registration) => registration.id === input.id);
    if (index < 0) throw notFound;
    const registration = { ...this.registrations[index], ...input };
    this.registrations[index] = registration;
    this.recordUserMutation();
    return registration;
  }

  async deleteRegistration(id: string): Promise<void> {
    const index = this.registrations.findIndex((registration) => registration.id === id);
    if (index < 0) throw notFound;
    this.registrations.splice(index, 1);
    this.recordUserMutation();
  }

  async listRegistrations(eventId: string): Promise<RegistrationRecord[]> {
    return this.registrations.filter((registration) => registration.eventId === eventId);
  }

  async findRegistrationByNumber(
    eventId: string,
    entryNumber: number,
  ): Promise<RegistrationRecord | null> {
    return this.registrations.find(
      (registration) =>
        registration.eventId === eventId && registration.entryNumber === entryNumber,
    ) ?? null;
  }

  async findRegistrationByQrToken(qrToken: string): Promise<RegistrationRecord | null> {
    return this.registrations.find((registration) => registration.qrToken === qrToken) ?? null;
  }

  async getAttendance(registrationId: string): Promise<AttendanceRecord | null> {
    return this.attendance.find((entry) => entry.registrationId === registrationId) ?? null;
  }

  async setAttendance(input: SetAttendanceInput) {
    const existing = await this.getAttendance(input.registrationId);
    if (existing) return { attendance: existing, inserted: false };
    this.attendance.push(input);
    this.recordUserMutation();
    return { attendance: input, inserted: true };
  }

  async clearAttendance(registrationId: string): Promise<void> {
    const index = this.attendance.findIndex((entry) => entry.registrationId === registrationId);
    if (index >= 0) {
      this.attendance.splice(index, 1);
      this.recordUserMutation();
    }
  }

  async upsertBlocks(inputs: UpsertBlockInput[]): Promise<BlockedPhoneRecord[]> {
    for (const input of inputs) {
      const index = this.blocks.findIndex((block) => block.phoneE164 === input.phoneE164);
      if (index >= 0) this.blocks[index] = input;
      else this.blocks.push(input);
    }
    if (inputs.length > 0) this.recordUserMutation();
    return inputs;
  }

  async closeEventWithBlocks(input: import('@/domain/types').CloseEventWithBlocksInput) {
    const eventIndex = this.events.findIndex((event) => event.id === input.eventId);
    if (eventIndex < 0) throw notFound;
    const selectedIds = [...new Set(input.selectedRegistrationIds)];
    const selectedRegistrations = selectedIds.map((registrationId) => (
      this.registrations.find((registration) => (
        registration.id === registrationId
        && registration.eventId === input.eventId
        && !this.attendance.some((attendance) => attendance.registrationId === registrationId)
      ))
    ));
    if (
      selectedIds.length !== input.expectedCount
      || selectedRegistrations.length !== input.expectedCount
      || selectedRegistrations.some((registration) => !registration)
    ) {
      return { kind: 'stale-selection' as const };
    }
    const incomingBlocks = selectedRegistrations.map((registration) => ({
      phoneE164: registration!.phoneE164,
      explanation: input.explanation,
      sourceEventId: input.eventId,
      blockedAt: input.updatedAt,
    }));
    const nextBlocks = this.blocks.map((block) => ({ ...block }));
    for (const block of incomingBlocks) {
      const index = nextBlocks.findIndex((entry) => entry.phoneE164 === block.phoneE164);
      if (index >= 0) nextBlocks[index] = block;
      else nextBlocks.push(block);
    }
    const event = {
      ...this.events[eventIndex],
      status: 'closed' as const,
      updatedAt: input.updatedAt,
    };
    this.blocks.splice(0, this.blocks.length, ...nextBlocks);
    this.events[eventIndex] = event;
    this.recordUserMutation();
    return { kind: 'closed' as const, event, blocks: incomingBlocks };
  }

  async listBlocks(): Promise<BlockedPhoneRecord[]> {
    return [...this.blocks];
  }

  async updateBlockExplanation(
    phoneE164: string,
    explanation: string | null,
  ): Promise<BlockedPhoneRecord> {
    const index = this.blocks.findIndex((block) => block.phoneE164 === phoneE164);
    if (index < 0) throw notFound;
    const updated = { ...this.blocks[index], explanation };
    this.blocks[index] = updated;
    this.recordUserMutation();
    return updated;
  }

  async removeBlock(phoneE164: string): Promise<void> {
    const index = this.blocks.findIndex((block) => block.phoneE164 === phoneE164);
    if (index < 0) throw notFound;
    this.blocks.splice(index, 1);
    this.recordUserMutation();
  }

  async exportBackupData(): Promise<BackupDataV1> {
    return {
      events: this.events.map((event) => ({ ...event })),
      registrations: this.registrations.map((registration) => ({ ...registration })),
      attendance: this.attendance.map((entry) => ({ ...entry })),
      blockedPhones: this.blocks.map((block) => ({ ...block })),
      settings: backupSettings(this.settings),
    };
  }

  async restoreBackupData(data: BackupDataV1): Promise<RestoreSummary> {
    const eventIds = new Set<string>();
    const registrationIds = new Set<string>();
    const eventEntryNumbers = new Set<string>();
    const eventPhones = new Set<string>();
    const qrTokens = new Set<string>();
    for (const event of data.events) {
      if (eventIds.has(event.id)) throw new Error('invalid backup');
      eventIds.add(event.id);
    }
    for (const registration of data.registrations) {
      const entryKey = `${registration.eventId}\u0000${registration.entryNumber}`;
      const phoneKey = `${registration.eventId}\u0000${registration.phoneE164}`;
      if (
        registrationIds.has(registration.id)
        || !eventIds.has(registration.eventId)
        || eventEntryNumbers.has(entryKey)
        || eventPhones.has(phoneKey)
        || qrTokens.has(registration.qrToken)
      ) throw new Error('invalid backup');
      registrationIds.add(registration.id);
      eventEntryNumbers.add(entryKey);
      eventPhones.add(phoneKey);
      qrTokens.add(registration.qrToken);
    }
    if (data.attendance.some((entry) => !registrationIds.has(entry.registrationId))) {
      throw new Error('invalid backup');
    }
    if (data.blockedPhones.some((block) => (
      block.sourceEventId !== null && !eventIds.has(block.sourceEventId)
    ))) throw new Error('invalid backup');

    this.events.splice(0, this.events.length, ...data.events.map((event) => ({ ...event })));
    this.registrations.splice(
      0,
      this.registrations.length,
      ...data.registrations.map((registration) => ({ ...registration })),
    );
    this.attendance.splice(
      0,
      this.attendance.length,
      ...data.attendance.map((entry) => ({ ...entry })),
    );
    this.blocks.splice(
      0,
      this.blocks.length,
      ...data.blockedPhones.map((block) => ({ ...block })),
    );
    this.settings = { ...this.settings, ...data.settings };
    this.recordUserMutation();
    return {
      events: data.events.length,
      registrations: data.registrations.length,
      attendance: data.attendance.length,
      blockedPhones: data.blockedPhones.length,
    };
  }

  async markBackupPending(): Promise<number> {
    this.backupGeneration += 1;
    if (this.settings.backupFolderUri) {
      this.settings = { ...this.settings, backupStatus: 'pending' };
    }
    return this.backupGeneration;
  }

  async hasMeaningfulUserData(): Promise<boolean> {
    return this.events.length > 0
      || this.registrations.length > 0
      || this.attendance.length > 0
      || this.blocks.length > 0;
  }

  async claimBackupWrite(
    owner: string,
    now: string,
    expiresAt: string,
  ): Promise<import('@/db/repositories').BackupWriteClaim | null> {
    if (!this.settings.backupFolderUri) return null;
    if (this.backupClaim
      && this.backupClaim.owner !== owner
      && this.backupClaim.expiresAt > now
    ) return null;
    this.backupClaim = { owner, generation: this.backupGeneration, expiresAt };
    return {
      generation: this.backupGeneration,
      treeUri: this.settings.backupFolderUri,
    };
  }

  async isBackupWriteCurrent(owner: string, generation: number): Promise<boolean> {
    return Boolean(
      this.settings.backupFolderUri
      && this.backupGeneration === generation
      && this.backupClaim?.owner === owner
      && this.backupClaim.generation === generation,
    );
  }

  async renewBackupWrite(
    owner: string,
    generation: number,
    now: string,
    expiresAt: string,
  ): Promise<boolean> {
    if (!await this.isBackupWriteCurrent(owner, generation)) return false;
    if (!this.backupClaim || this.backupClaim.expiresAt <= now) return false;
    this.backupClaim.expiresAt = expiresAt;
    return true;
  }

  async completeBackupWrite(
    owner: string,
    generation: number,
    completedAt: string,
  ): Promise<import('@/db/repositories').BackupWriteCompletion> {
    if (this.backupClaim?.owner !== owner || this.backupClaim?.generation !== generation) {
      return 'lost';
    }
    this.backupClaim = null;
    if (!this.settings.backupFolderUri) return 'lost';
    if (this.backupGeneration !== generation) {
      this.settings = { ...this.settings, backupStatus: 'pending' };
      return 'pending';
    }
    this.settings = {
      ...this.settings,
      backupStatus: 'up_to_date',
      lastSuccessfulBackupAt: completedAt,
    };
    return 'up_to_date';
  }

  async abandonBackupWrite(
    owner: string,
    generation: number,
  ): Promise<import('@/db/repositories').BackupWriteCompletion> {
    if (this.backupClaim?.owner !== owner || this.backupClaim?.generation !== generation) {
      return 'lost';
    }
    this.backupClaim = null;
    if (!this.settings.backupFolderUri) {
      this.settings = { ...this.settings, backupStatus: 'disabled' };
      return 'lost';
    }
    this.settings = { ...this.settings, backupStatus: 'pending' };
    return 'pending';
  }

  async failBackupWrite(
    owner: string,
    generation: number,
  ): Promise<import('@/db/repositories').BackupWriteCompletion> {
    if (this.backupClaim?.owner !== owner || this.backupClaim?.generation !== generation) {
      return 'lost';
    }
    this.backupClaim = null;
    if (!this.settings.backupFolderUri) return 'lost';
    const backupStatus = this.backupGeneration === generation ? 'failed' : 'pending';
    this.settings = { ...this.settings, backupStatus };
    return backupStatus;
  }

  async getSettings(): Promise<AppSettings> {
    return this.settings;
  }

  async updateSettings(input: UpdateSettingsInput): Promise<AppSettings> {
    this.settings = { ...this.settings, ...input };
    if ([
      'defaultCountry',
      'contactLookupEnabled',
      'invitationMessageTemplate',
      'blockExplanationMessageTemplate',
    ].some((key) => key in input)) this.recordUserMutation();
    return this.settings;
  }

  private recordUserMutation(): void {
    this.backupGeneration += 1;
    if (this.settings.backupFolderUri) {
      this.settings = { ...this.settings, backupStatus: 'pending' };
    }
  }
}

export function makeEvent(input: Partial<EventRecord> = {}): EventRecord {
  return {
    id: 'event-1',
    name: 'Fête du quartier',
    startsAt: '2026-09-12T18:30:00.000Z',
    location: 'Salle des fêtes',
    capacity: 30,
    status: 'upcoming',
    createdAt: '2026-08-17T12:00:00.000Z',
    updatedAt: '2026-08-17T12:00:00.000Z',
    ...input,
  };
}

export function makeRegistration(
  entryNumber: number,
  additionalGuests = 0,
): RegistrationRecord {
  return {
    id: `registration-${entryNumber}`,
    eventId: 'event-1',
    entryNumber,
    phoneE164: `+3360000${String(entryNumber).padStart(4, '0')}`,
    displayName: null,
    sharedContactName: null,
    additionalGuests,
    arrivalTime: null,
    qrToken: `token-${entryNumber}`,
    createdAt: '2026-08-17T12:00:00.000Z',
    updatedAt: '2026-08-17T12:00:00.000Z',
  };
}
