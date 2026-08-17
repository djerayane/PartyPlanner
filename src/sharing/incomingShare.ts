import type { RawIncomingSharePayload } from '@/sharing/sharePayload';

import PartyPlannerShareIntentModule from '../../modules/partyplanner-share-intent';

export interface Subscription {
  remove(): void;
}

export async function getInitialShare(): Promise<RawIncomingSharePayload | null> {
  return PartyPlannerShareIntentModule?.getInitialShare() ?? null;
}

export async function clearInitialShare(): Promise<void> {
  await PartyPlannerShareIntentModule?.clearInitialShare();
}

export function addIncomingShareListener(
  listener: (payload: RawIncomingSharePayload) => void,
): Subscription {
  return PartyPlannerShareIntentModule?.addListener('onShareReceived', listener) ?? {
    remove() {},
  };
}
