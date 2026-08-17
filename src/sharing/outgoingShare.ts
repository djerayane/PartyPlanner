import { Share } from 'react-native';

import PartyPlannerShareIntentModule from '../../modules/partyplanner-share-intent';

export type InvitationShareResult = 'shared' | 'cancelled';

export interface InvitationShareInput {
  imageUri: string;
  message: string;
}

export async function shareInvitationText(
  message: string,
): Promise<InvitationShareResult> {
  const result = await Share.share({ message });
  return result.action === Share.dismissedAction ? 'cancelled' : 'shared';
}

export async function shareInvitation({
  imageUri,
  message,
}: InvitationShareInput): Promise<InvitationShareResult> {
  if (PartyPlannerShareIntentModule?.shareInvitation) {
    try {
      return await PartyPlannerShareIntentModule.shareInvitation(imageUri, message);
    } catch {
      return shareInvitationText(message);
    }
  }

  return shareInvitationText(message);
}
