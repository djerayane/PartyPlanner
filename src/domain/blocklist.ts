import type { PartyPlannerRepository } from '@/db/repositories';
import type { BlockedPhoneRecord } from '@/domain/types';

export type BlocklistRepository = Pick<
  PartyPlannerRepository,
  'closeEventWithBlocks' | 'listRegistrations'
>;

export interface BlocklistDeps {
  now(): string;
  repository: BlocklistRepository;
}

export async function blockNoShows(
  registrationIds: readonly string[],
  explanation: string | null,
  sourceEventId: string,
  deps: BlocklistDeps,
): Promise<BlockedPhoneRecord[]> {
  const selectedIds = new Set(registrationIds);
  const registrations = await deps.repository.listRegistrations(sourceEventId);
  const blockedAt = deps.now();
  const inputs = registrations
    .filter((registration) => selectedIds.has(registration.id))
    .map((registration) => ({
      phoneE164: registration.phoneE164,
      explanation,
      sourceEventId,
      blockedAt,
    }));

  await deps.repository.closeEventWithBlocks({
    eventId: sourceEventId,
    blocks: inputs,
    updatedAt: blockedAt,
  });
  return inputs;
}
