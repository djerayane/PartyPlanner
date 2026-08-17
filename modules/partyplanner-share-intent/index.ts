import { requireOptionalNativeModule } from 'expo';

export interface NativeSharePayload {
  token: string;
  text?: string;
  mimeType?: string;
}

export interface NativeSubscription {
  remove(): void;
}

interface PartyPlannerShareIntentNativeModule {
  getInitialShare(): Promise<NativeSharePayload | null>;
  clearInitialShare(token: string): Promise<boolean>;
  addListener(
    eventName: 'onShareReceived',
    listener: (payload: NativeSharePayload) => void,
  ): NativeSubscription;
}

export default requireOptionalNativeModule<PartyPlannerShareIntentNativeModule>(
  'PartyPlannerShareIntent',
);
