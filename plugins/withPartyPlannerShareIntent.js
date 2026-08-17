const { AndroidConfig, withAndroidManifest } = require('@expo/config-plugins');

const SHARE_MIME_TYPES = ['text/plain', 'text/x-vcard', 'text/vcard'];

function applyShareIntentFilter(androidManifest) {
  const mainActivity = AndroidConfig.Manifest.getMainActivityOrThrow(androidManifest);
  const existingFilters = mainActivity['intent-filter'] ?? [];
  mainActivity.$['android:exported'] = 'true';
  mainActivity['intent-filter'] = [
    ...existingFilters.filter((filter) => !isPartyPlannerShareFilter(filter)),
    createShareIntentFilter(),
  ];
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
