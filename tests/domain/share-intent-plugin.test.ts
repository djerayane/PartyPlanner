const {
  applyShareIntentFilter,
} = require('../../plugins/withPartyPlannerShareIntent');

function manifest() {
  return {
    manifest: {
      $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' },
      queries: [],
      application: [{
        $: { 'android:name': '.MainApplication' },
        activity: [{
          $: {
            'android:name': '.MainActivity',
            'android:exported': 'false',
          },
          'intent-filter': [{
            action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
            category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }],
          }],
        }],
      }],
    },
  };
}

function shareFilters(androidManifest: ReturnType<typeof manifest>) {
  const filters = androidManifest.manifest.application[0].activity[0]['intent-filter'];
  return filters.filter((filter) => filter.action?.some(
    (action) => action.$['android:name'] === 'android.intent.action.SEND',
  ));
}

describe('withPartyPlannerShareIntent', () => {
  test('adds one exported SEND filter for plain text and both vCard MIME types', () => {
    const androidManifest = manifest();

    applyShareIntentFilter(androidManifest);

    const mainActivity = androidManifest.manifest.application[0].activity[0];
    expect(mainActivity.$['android:exported']).toBe('true');
    expect(shareFilters(androidManifest)).toEqual([{
      action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
      category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
      data: [
        { $: { 'android:mimeType': 'text/plain' } },
        { $: { 'android:mimeType': 'text/x-vcard' } },
        { $: { 'android:mimeType': 'text/vcard' } },
      ],
    }]);
  });

  test('is idempotent and preserves unrelated filters', () => {
    const androidManifest = manifest();

    applyShareIntentFilter(androidManifest);
    applyShareIntentFilter(androidManifest);

    expect(shareFilters(androidManifest)).toHaveLength(1);
    expect(androidManifest.manifest.application[0].activity[0]['intent-filter']).toHaveLength(2);
  });
});
