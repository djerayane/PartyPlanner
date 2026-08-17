import { blockNoShows, type BlocklistRepository } from '@/domain/blocklist';
import type {
  BlockedPhoneRecord,
  CloseEventWithBlocksInput,
  EventRecord,
  RegistrationRecord,
} from '@/domain/types';

const registrations: RegistrationRecord[] = [
  {
    id: 'registration-1',
    eventId: 'event-1',
    entryNumber: 1,
    phoneE164: '+33611111111',
    displayName: null,
    sharedContactName: null,
    additionalGuests: 3,
    qrToken: 'token-1',
    createdAt: '2026-08-17T10:00:00.000Z',
    updatedAt: '2026-08-17T10:00:00.000Z',
  },
  {
    id: 'registration-2',
    eventId: 'event-1',
    entryNumber: 2,
    phoneE164: '+33622222222',
    displayName: null,
    sharedContactName: null,
    additionalGuests: 0,
    qrToken: 'token-2',
    createdAt: '2026-08-17T10:00:00.000Z',
    updatedAt: '2026-08-17T10:00:00.000Z',
  },
];

class MemoryBlocklistRepository implements BlocklistRepository {
  blocks: BlockedPhoneRecord[] = [];
  closedEvent: EventRecord | null = null;

  async listRegistrations(eventId: string): Promise<RegistrationRecord[]> {
    return registrations.filter((registration) => registration.eventId === eventId);
  }

  async upsertBlocks(inputs: BlockedPhoneRecord[]): Promise<BlockedPhoneRecord[]> {
    this.blocks = inputs;
    return inputs;
  }

  async closeEventWithBlocks(input: CloseEventWithBlocksInput): Promise<EventRecord> {
    this.blocks = input.blocks;
    this.closedEvent = {
      id: input.eventId,
      name: 'Fête',
      startsAt: '2026-09-12T18:30:00.000Z',
      location: null,
      capacity: null,
      status: 'closed',
      createdAt: '2026-08-17T10:00:00.000Z',
      updatedAt: input.updatedAt,
    };
    return this.closedEvent;
  }
}

describe('blockNoShows', () => {
  test('blocks one phone per selected registration with injected time and optional explanation', async () => {
    const repository = new MemoryBlocklistRepository();

    await expect(
      blockNoShows(
        ['registration-1', 'registration-2'],
        'Absence non signalée',
        'event-1',
        { repository, now: () => '2026-08-17T22:00:00.000Z' },
      ),
    ).resolves.toEqual([
      {
        phoneE164: '+33611111111',
        explanation: 'Absence non signalée',
        sourceEventId: 'event-1',
        blockedAt: '2026-08-17T22:00:00.000Z',
      },
      {
        phoneE164: '+33622222222',
        explanation: 'Absence non signalée',
        sourceEventId: 'event-1',
        blockedAt: '2026-08-17T22:00:00.000Z',
      },
    ]);
    expect(repository.closedEvent).toMatchObject({
      id: 'event-1',
      status: 'closed',
      updatedAt: '2026-08-17T22:00:00.000Z',
    });
  });

  test('ignores duplicate IDs and unknown registrations', async () => {
    const repository = new MemoryBlocklistRepository();

    await expect(
      blockNoShows(
        ['registration-1', 'registration-1', 'missing'],
        null,
        'event-1',
        { repository, now: () => '2026-08-17T22:00:00.000Z' },
      ),
    ).resolves.toEqual([
      {
        phoneE164: '+33611111111',
        explanation: null,
        sourceEventId: 'event-1',
        blockedAt: '2026-08-17T22:00:00.000Z',
      },
    ]);
  });
});
