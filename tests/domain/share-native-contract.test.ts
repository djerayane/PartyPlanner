import fs from 'node:fs';
import path from 'node:path';

const lifecycleSource = fs.readFileSync(path.join(
  process.cwd(),
  'modules/partyplanner-share-intent/android/src/main/java/expo/modules/partyplannershare/ShareIntentLifecycleListener.kt',
), 'utf8');
const moduleSource = fs.readFileSync(path.join(
  process.cwd(),
  'modules/partyplanner-share-intent/android/src/main/java/expo/modules/partyplannershare/PartyPlannerShareModule.kt',
), 'utf8');

describe('native share lifecycle contract', () => {
  test('resolves bounded vCard streams on a worker and publishes on main', () => {
    expect(lifecycleSource).toContain('Executors.newSingleThreadExecutor()');
    expect(lifecycleSource).toMatch(/override fun onCreate[\s\S]*?applicationContext = activity\.applicationContext[\s\S]*?receiveAsync\(activity, activity\.intent\)/);
    expect(lifecycleSource).toMatch(/override fun onNewIntent[\s\S]*?applicationContext\?\.let \{ context -> receiveAsync\(context, intent\) \}/);
    expect(lifecycleSource).toMatch(/worker\.execute\s*\{[\s\S]*?parseShareIntent/);
    expect(lifecycleSource).toMatch(/mainHandler\.post\s*\{[\s\S]*?PartyPlannerShareStore\.publish/);
    expect(lifecycleSource).toContain('MAX_SHARED_TEXT_LENGTH = 1_000_000');
  });

  test('tokens cold intents and consumes only the acknowledged launch intent', () => {
    expect(lifecycleSource).toContain('SHARE_TOKEN_EXTRA');
    expect(moduleSource).toMatch(/AsyncFunction\("clearInitialShare"\)[\s\S]*?token: String/);
    expect(moduleSource).toContain('PartyPlannerShareStore.acknowledge(token)');
    expect(moduleSource).toContain('consumeAcknowledgedLaunchIntent(token)');
  });

  test('sends invitation PNG and text through one Android ACTION_SEND chooser', () => {
    expect(moduleSource).toMatch(/AsyncFunction\("shareInvitation"\)/);
    expect(moduleSource).toContain('Intent.ACTION_SEND');
    expect(moduleSource).toContain('"image/png"');
    expect(moduleSource).toContain('Intent.EXTRA_STREAM');
    expect(moduleSource).toContain('Intent.EXTRA_TEXT');
    expect(moduleSource).toContain('FileProvider.getUriForFile');
    expect(moduleSource).toContain('Intent.createChooser');
    expect(moduleSource).toContain('Intent.FLAG_GRANT_READ_URI_PERMISSION');
    expect(moduleSource).toContain('ClipData.newRawUri');
    expect(moduleSource).not.toContain('grantUriPermission');
  });
});
