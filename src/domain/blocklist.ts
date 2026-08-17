import type { PartyPlannerRepository } from '@/db/repositories';
import type { CloseEventWithBlocksResult } from '@/domain/types';

export type BlocklistRepository = Pick<
  PartyPlannerRepository,
  'closeEventWithBlocks'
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
): Promise<CloseEventWithBlocksResult> {
  const blockedAt = deps.now();
  return deps.repository.closeEventWithBlocks({
    eventId: sourceEventId,
    selectedRegistrationIds: [...registrationIds],
    expectedCount: registrationIds.length,
    explanation,
    updatedAt: blockedAt,
  });
}
