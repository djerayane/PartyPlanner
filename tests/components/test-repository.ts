import type { PartyPlannerRepository, RepositoryError } from '@/db/repositories';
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
    return registration;
  }

  async updateRegistration(input: UpdateRegistrationInput): Promise<RegistrationRecord> {
    const index = this.registrations.findIndex((registration) => registration.id === input.id);
    if (index < 0) throw notFound;
    const registration = { ...this.registrations[index], ...input };
    this.registrations[index] = registration;
    return registration;
  }

  async deleteRegistration(id: string): Promise<void> {
    const index = this.registrations.findIndex((registration) => registration.id === id);
    if (index < 0) throw notFound;
    this.registrations.splice(index, 1);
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
    return { attendance: input, inserted: true };
  }

  async clearAttendance(registrationId: string): Promise<void> {
    const index = this.attendance.findIndex((entry) => entry.registrationId === registrationId);
    if (index >= 0) this.attendance.splice(index, 1);
  }

  async upsertBlocks(inputs: UpsertBlockInput[]): Promise<BlockedPhoneRecord[]> {
    for (const input of inputs) {
      const index = this.blocks.findIndex((block) => block.phoneE164 === input.phoneE164);
      if (index >= 0) this.blocks[index] = input;
      else this.blocks.push(input);
    }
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
    return updated;
  }

  async removeBlock(phoneE164: string): Promise<void> {
    const index = this.blocks.findIndex((block) => block.phoneE164 === phoneE164);
    if (index < 0) throw notFound;
    this.blocks.splice(index, 1);
  }

  async getSettings(): Promise<AppSettings> {
    return this.settings;
  }

  async updateSettings(input: UpdateSettingsInput): Promise<AppSettings> {
    this.settings = { ...this.settings, ...input };
    return this.settings;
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
    qrToken: `token-${entryNumber}`,
    createdAt: '2026-08-17T12:00:00.000Z',
    updatedAt: '2026-08-17T12:00:00.000Z',
  };
}
