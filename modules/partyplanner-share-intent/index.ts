import { requireOptionalNativeModule } from 'expo';

export interface NativeSharePayload {
  text?: string;
  mimeType?: string;
}

export interface NativeSubscription {
  remove(): void;
}

interface PartyPlannerShareIntentNativeModule {
  getInitialShare(): Promise<NativeSharePayload | null>;
  clearInitialShare(): Promise<void>;
  addListener(
    eventName: 'onShareReceived',
    listener: (payload: NativeSharePayload) => void,
  ): NativeSubscription;
}

export default requireOptionalNativeModule<PartyPlannerShareIntentNativeModule>(
  'PartyPlannerShareIntent',
);
