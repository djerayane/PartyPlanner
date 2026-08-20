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
const receiverSource = fs.readFileSync(path.join(
  process.cwd(),
  'modules/partyplanner-share-intent/android/src/main/java/expo/modules/partyplannershare/ShareReceiverActivity.kt',
), 'utf8');
const dispatcherSource = fs.readFileSync(path.join(
  process.cwd(),
  'modules/partyplanner-share-intent/android/src/main/java/expo/modules/partyplannershare/ShareIntentDispatcher.kt',
), 'utf8');
const appConfig = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'app.json'), 'utf8'));

describe('native share lifecycle contract', () => {
  test('resolves bounded vCard streams on a worker and publishes on main', () => {
    expect(dispatcherSource).toContain('Executors.newSingleThreadExecutor()');
    expect(lifecycleSource).toMatch(/override fun onCreate[\s\S]*?ShareIntentDispatcher\.receiveAsync\(activity, activity\.intent\)/);
    expect(lifecycleSource).toMatch(/override fun onNewIntent[\s\S]*?ShareIntentDispatcher\.receiveAsync\(context, intent\)/);
    expect(dispatcherSource).toMatch(/worker\.execute\s*\{[\s\S]*?parseShareIntent/);
    expect(dispatcherSource).toMatch(/mainHandler\.post\s*\{[\s\S]*?PartyPlannerShareStore\.publish/);
    expect(dispatcherSource).toContain('MAX_SHARED_TEXT_LENGTH = 1_000_000');
  });

  test('tokens cold intents and consumes only the acknowledged launch intent', () => {
    expect(dispatcherSource).toContain('SHARE_TOKEN_EXTRA');
    expect(moduleSource).toMatch(/AsyncFunction\("clearInitialShare"\)[\s\S]*?token: String/);
    expect(moduleSource).toContain('PartyPlannerShareStore.acknowledge(token)');
    expect(moduleSource).toContain('consumeAcknowledgedLaunchIntent(token)');
  });

  test('consumes shares natively before launching the React host with its launcher intent', () => {
    expect(receiverSource).toContain('ShareIntentDispatcher.receiveAsync(applicationContext, intent)');
    expect(receiverSource).toContain('startActivity(launchIntent.apply');
    expect(receiverSource).not.toContain('Intent(intent)');
  });

  test('declares an explicit Expo linking scheme', () => {
    expect(appConfig.expo.scheme).toBe('partyplanner');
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
