const { AndroidConfig, withAndroidManifest } = require('@expo/config-plugins');

const SHARE_MIME_TYPES = ['text/plain', 'text/x-vcard', 'text/vcard'];
const SHARE_RECEIVER_ACTIVITY = 'expo.modules.partyplannershare.ShareReceiverActivity';

function applyShareIntentFilter(androidManifest) {
  const mainActivity = AndroidConfig.Manifest.getMainActivityOrThrow(androidManifest);
  const existingFilters = mainActivity['intent-filter'] ?? [];
  mainActivity['intent-filter'] = existingFilters.filter(
    (filter) => !isPartyPlannerShareFilter(filter),
  );

  const application = androidManifest.manifest.application[0];
  const activities = application.activity ?? [];
  const existingReceiver = activities.find(
    (activity) => activity.$?.['android:name'] === SHARE_RECEIVER_ACTIVITY,
  );
  const receiver = existingReceiver ?? { $: {} };
  receiver.$ = {
    ...receiver.$,
    'android:name': SHARE_RECEIVER_ACTIVITY,
    'android:excludeFromRecents': 'true',
    'android:exported': 'true',
    'android:noHistory': 'true',
    'android:theme': '@android:style/Theme.Translucent.NoTitleBar',
  };
  receiver['intent-filter'] = [
    ...(receiver['intent-filter'] ?? []).filter(
      (filter) => !isPartyPlannerShareFilter(filter),
    ),
    createShareIntentFilter(),
  ];
  application.activity = existingReceiver ? activities : [...activities, receiver];
  return androidManifest;
}

function createShareIntentFilter() {
  return {
    action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
    category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
    data: SHARE_MIME_TYPES.map((mimeType) => ({
      $: { 'android:mimeType': mimeType },
    })),
  };
}

function isPartyPlannerShareFilter(filter) {
  const actions = filter.action?.map((item) => item.$?.['android:name']) ?? [];
  const categories = filter.category?.map((item) => item.$?.['android:name']) ?? [];
  const mimeTypes = filter.data?.map((item) => item.$?.['android:mimeType']).filter(Boolean) ?? [];
  return actions.length === 1
    && actions[0] === 'android.intent.action.SEND'
    && categories.length === 1
    && categories[0] === 'android.intent.category.DEFAULT'
    && mimeTypes.length === SHARE_MIME_TYPES.length
    && SHARE_MIME_TYPES.every((mimeType) => mimeTypes.includes(mimeType));
}

function withPartyPlannerShareIntent(config) {
  return withAndroidManifest(config, (androidConfig) => {
    applyShareIntentFilter(androidConfig.modResults);
    return androidConfig;
  });
}

module.exports = withPartyPlannerShareIntent;
module.exports.applyShareIntentFilter = applyShareIntentFilter;
