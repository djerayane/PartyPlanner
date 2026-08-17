import { requireOptionalNativeModule } from 'expo';

export interface NativeSharePayload {
  token: string;
  text?: string;
  mimeType?: string;
}

export interface NativeSubscription {
  remove(): void;
}

export interface PartyPlannerShareIntentNativeModule {
  getInitialShare(): Promise<NativeSharePayload | null>;
  clearInitialShare(token: string): Promise<boolean>;
  shareInvitation?(
    imageUri: string,
    message: string,
  ): Promise<'shared' | 'cancelled'>;
  addListener(
    eventName: 'onShareReceived',
    listener: (payload: NativeSharePayload) => void,
  ): NativeSubscription;
}

export default requireOptionalNativeModule<PartyPlannerShareIntentNativeModule>(
  'PartyPlannerShareIntent',
);
