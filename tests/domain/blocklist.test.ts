import { blockNoShows, type BlocklistRepository } from '@/domain/blocklist';
import type {
  BlockedPhoneRecord,
  CloseEventWithBlocksInput,
  CloseEventWithBlocksResult,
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
    arrivalTime: null,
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
    arrivalTime: null,
    qrToken: 'token-2',
    createdAt: '2026-08-17T10:00:00.000Z',
    updatedAt: '2026-08-17T10:00:00.000Z',
  },
];

class MemoryBlocklistRepository implements BlocklistRepository {
  blocks: BlockedPhoneRecord[] = [];
  closedEvent: EventRecord | null = null;

  async closeEventWithBlocks(
    input: CloseEventWithBlocksInput,
  ): Promise<CloseEventWithBlocksResult> {
    const selectedIds = [...new Set(input.selectedRegistrationIds)];
    const selected = selectedIds.map((registrationId) => registrations.find(
      (registration) => registration.eventId === input.eventId && registration.id === registrationId,
    ));
    if (
      selectedIds.length !== input.expectedCount
      || selected.some((registration) => !registration)
    ) {
      return { kind: 'stale-selection' };
    }
    this.blocks = selected.map((registration) => ({
      phoneE164: registration!.phoneE164,
      explanation: input.explanation,
      sourceEventId: input.eventId,
      blockedAt: input.updatedAt,
    }));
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
    return { kind: 'closed', event: this.closedEvent, blocks: this.blocks };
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
    ).resolves.toEqual({
      kind: 'closed',
      event: expect.objectContaining({ id: 'event-1', status: 'closed' }),
      blocks: [{
        phoneE164: '+33611111111',
        explanation: 'Absence non signalée',
        sourceEventId: 'event-1',
        blockedAt: '2026-08-17T22:00:00.000Z',
      }, {
        phoneE164: '+33622222222',
        explanation: 'Absence non signalée',
        sourceEventId: 'event-1',
        blockedAt: '2026-08-17T22:00:00.000Z',
      }],
    });
    expect(repository.closedEvent).toMatchObject({
      id: 'event-1',
      status: 'closed',
      updatedAt: '2026-08-17T22:00:00.000Z',
    });
  });

  test('returns a stale selection for duplicate or unknown registration IDs', async () => {
    const repository = new MemoryBlocklistRepository();

    await expect(
      blockNoShows(
        ['registration-1', 'registration-1', 'missing'],
        null,
        'event-1',
        { repository, now: () => '2026-08-17T22:00:00.000Z' },
      ),
    ).resolves.toEqual({ kind: 'stale-selection' });
    expect(repository.blocks).toEqual([]);
    expect(repository.closedEvent).toBeNull();
  });
});
