import PartyPlannerShareIntentModule, {
  type NativeSharePayload,
} from '../../modules/partyplanner-share-intent';

export interface Subscription {
  remove(): void;
}

export async function getInitialShare(): Promise<NativeSharePayload | null> {
  return PartyPlannerShareIntentModule?.getInitialShare() ?? null;
}

export async function clearInitialShare(token: string): Promise<boolean> {
  return PartyPlannerShareIntentModule?.clearInitialShare(token) ?? false;
}

export function addIncomingShareListener(
  listener: (payload: NativeSharePayload) => void,
): Subscription {
  return PartyPlannerShareIntentModule?.addListener('onShareReceived', listener) ?? {
    remove() {},
  };
}
