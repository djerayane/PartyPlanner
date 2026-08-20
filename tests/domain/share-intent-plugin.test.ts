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
  return androidManifest.manifest.application[0].activity.flatMap(
    (activity) => (activity['intent-filter'] ?? []).filter((filter) => filter.action?.some(
      (action) => action.$['android:name'] === 'android.intent.action.SEND',
    )),
  );
}

describe('withPartyPlannerShareIntent', () => {
  test('adds the SEND filter to a dedicated receiver instead of the React host activity', () => {
    const androidManifest = manifest();

    applyShareIntentFilter(androidManifest);

    const activities = androidManifest.manifest.application[0].activity;
    const mainActivity = activities[0];
    expect(mainActivity['intent-filter']).toHaveLength(1);
    expect(mainActivity.$['android:exported']).toBe('false');
    expect(activities[1].$).toMatchObject({
      'android:name': 'expo.modules.partyplannershare.ShareReceiverActivity',
      'android:excludeFromRecents': 'true',
      'android:exported': 'true',
      'android:noHistory': 'true',
      'android:theme': '@android:style/Theme.Translucent.NoTitleBar',
    });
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
    expect(androidManifest.manifest.application[0].activity).toHaveLength(2);
    expect(androidManifest.manifest.application[0].activity[0]['intent-filter']).toHaveLength(1);
  });
});
