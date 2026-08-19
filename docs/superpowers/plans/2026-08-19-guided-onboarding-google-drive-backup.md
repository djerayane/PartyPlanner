# Guided Onboarding and Google Drive Backup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a four-screen accessible onboarding flow, direct contact permission, native event date/time selection, correct safe-area scrolling, and automatic hidden Google Drive backup and recovery for a sideloaded Android app.

**Architecture:** SQLite remains the local source of truth. Focused adapters isolate native Google authorization and Drive App Data HTTP operations; a revised backup coordinator owns generations, conflict detection, retry, and automatic restore. UI routes consume service-level operations and never handle OAuth tokens or Drive requests.

**Tech Stack:** Expo SDK 57, React Native 0.86, Expo Router, TypeScript 6, Jest, React Native Testing Library, `@expo/ui` native date/time picker, `@react-native-google-signin/google-signin`, Google Drive API v3, SQLite.

**Spec:** `docs/superpowers/specs/2026-08-19-guided-onboarding-google-drive-backup-design.md`

## Global Constraints

- Android package remains exactly `com.imnibis.partyplanner`; Play Store publication is not required.
- Google data uses only `https://www.googleapis.com/auth/drive.appdata` plus identity scopes required by Google sign-in.
- Contact names are read locally and are never uploaded as an address-book dataset.
- Local event and guest workflows remain available when contacts, Google authorization, Drive, or network access fail.
- A fresh empty installation restores a valid remote backup automatically after sign-in.
- Meaningful local data and stale-device conflicts must never be overwritten automatically.
- OAuth tokens must not enter SQLite, logs, React state persisted to disk, or backup JSON.
- Keep the existing backup envelope versioned and strictly validated before transactional restore.
- All new user-facing copy is concise French suitable for nontechnical users.
- Preserve unrelated existing worktree changes; stage only files listed by the current task.

---

## File map

**Create**

- `src/components/EventDateTimeField.tsx` — localized value and native date-then-time dialog sequence.
- `src/onboarding/ProgressDots.tsx` — accessible four-step progress indicator.
- `src/auth/googleAuthorization.ts` — Google account and access-token boundary.
- `src/backup/driveAppData.ts` — Drive App Data REST client and HTTP error mapping.
- `src/backup/cloudDestination.ts` — backup-specific remote manifest and revision operations.
- `src/backup/recovery.ts` — empty-install detection and automatic recovery decision.
- `tests/components/event-date-time-field.test.tsx`
- `tests/domain/google-authorization.test.ts`
- `tests/backup/drive-app-data.test.ts`
- `tests/backup/cloud-destination.test.ts`
- `tests/backup/recovery.test.ts`
- `docs/google-cloud-setup.md`

**Modify**

- `src/components/Screen.tsx`, `tests/components/screen.test.tsx`
- `app/events/new.tsx`, `tests/components/event-create.test.tsx`, `src/copy/fr.ts`
- `app/onboarding.tsx`, `tests/components/onboarding.test.tsx`
- `src/domain/types.ts`, `src/db/migrations.ts`, `src/db/repositories.ts`, `tests/db/repositories.test.ts`, `tests/components/test-repository.ts`
- `src/backup/destination.ts`, `src/backup/backupService.ts`, `src/backup/backgroundTask.ts`, `tests/backup/backup-service.test.ts`
- `src/state/appServices.tsx`, `tests/components/root-layout.test.tsx`
- `app/settings/index.tsx`, `tests/components/settings-backup.test.tsx`
- `app.json`, `package.json`, `package-lock.json`, `.gitignore`, `README.md`, `docs/android-device-checklist.md`

**Retire after migration**

- Runtime imports of `modules/partyplanner-document-tree`; keep the native module for one release only if needed to release old persisted grants, then remove it in a later cleanup.

---

### Task 1: Make shared scrolling safe-area correct

**Files:**
- Modify: `src/components/Screen.tsx`
- Test: `tests/components/screen.test.tsx`

**Interfaces:**
- Consumes: `useSafeAreaInsets(): EdgeInsets` from `react-native-safe-area-context`.
- Produces: unchanged `<Screen scroll?: boolean style?: ViewStyle>` API with explicit safe-edge padding.

- [ ] **Step 1: Write failing inset and scrolling tests**

Mock `useSafeAreaInsets` to return `{ top: 11, right: 7, bottom: 29, left: 5 }`. Assert the `ScrollView` uses `contentInsetAdjustmentBehavior="never"`, `keyboardShouldPersistTaps="handled"`, `automaticallyAdjustKeyboardInsets`, and a content style whose top and bottom padding are `31` and `65`. Assert a non-scrolling screen receives the same additive padding.

```tsx
expect(scroll.props.contentInsetAdjustmentBehavior).toBe('never');
expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
expect(scroll.props.automaticallyAdjustKeyboardInsets).toBe(true);
expect(StyleSheet.flatten(scroll.props.contentContainerStyle)).toMatchObject({
  paddingTop: 31,
  paddingBottom: 65,
});
```

- [ ] **Step 2: Run the focused test and confirm the old automatic-inset implementation fails**

Run: `npm test -- --runInBand tests/components/screen.test.tsx`

Expected: FAIL because the old `ScrollView` uses `automatic` and fixed padding.

- [ ] **Step 3: Implement explicit additive insets**

Use a plain root `View`, call `useSafeAreaInsets`, set horizontal padding to `20 + left/right` through an inner content style, and set vertical padding to `20 + top` and `36 + bottom`. Do not apply both `SafeAreaView` and automatic content adjustment.

```tsx
const insets = useSafeAreaInsets();
const contentStyle = [styles.content, {
  paddingTop: 20 + insets.top,
  paddingBottom: 36 + insets.bottom,
  paddingLeft: 20 + insets.left,
  paddingRight: 20 + insets.right,
}, style];
```

- [ ] **Step 4: Run screen and representative form tests**

Run: `npm test -- --runInBand tests/components/screen.test.tsx tests/components/event-create.test.tsx tests/components/onboarding.test.tsx`

Expected: PASS.

- [ ] **Step 5: Commit only the shared-screen change**

```bash
git add src/components/Screen.tsx tests/components/screen.test.tsx
git commit -m "fix: respect safe areas on scrolling screens"
```

---

### Task 2: Replace typed event dates with native dialogs

**Files:**
- Create: `src/components/EventDateTimeField.tsx`
- Create: `tests/components/event-date-time-field.test.tsx`
- Modify: `app/events/new.tsx`
- Modify: `tests/components/event-create.test.tsx`
- Modify: `src/copy/fr.ts`

**Interfaces:**
- Produces: `EventDateTimeField({ value: Date, onChange(date: Date): void, minimumDate?: Date, error?: string })`.
- Consumes: `DateTimePicker` from `@expo/ui/community/datetime-picker` with `mode="date" | "time"`.

- [ ] **Step 1: Write failing component tests for date, time, and cancellation**

Mock the picker module as a host component. Press the labeled control, emit a selected date, verify the time picker opens with the chosen date, emit a time, and assert `onChange` receives one local `Date` containing both selections. Emit `dismissed` at either stage and assert no change.

```tsx
fireEvent.press(view.getByRole('button', { name: 'Choisir la date et l’heure' }));
fireEvent(picker(), 'change', { type: 'set' }, new Date(2026, 8, 12, 9, 0));
fireEvent(picker(), 'change', { type: 'set' }, new Date(2026, 8, 12, 18, 30));
expect(onChange).toHaveBeenCalledWith(new Date(2026, 8, 12, 18, 30));
```

- [ ] **Step 2: Run the new component test and confirm it fails because the component is absent**

Run: `npm test -- --runInBand tests/components/event-date-time-field.test.tsx`

Expected: FAIL with module not found.

- [ ] **Step 3: Implement the native field and localized display**

Use `Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short' })`, a `Pressable` with button role, and one picker at a time. Copy date fields first and time fields second with `new Date(year, month, day, hour, minute)` so the stored instant reflects local wall time.

- [ ] **Step 4: Convert event creation state from string to Date**

Initialize to the next whole hour after `services.now()` using a pure exported helper `defaultEventStart(nowIso: string): Date`. Remove the editable date field and user-facing parser. Submit `startsAt.toISOString()`.

```ts
export function defaultEventStart(nowIso: string): Date {
  const result = new Date(nowIso);
  result.setMinutes(0, 0, 0);
  result.setHours(result.getHours() + 1);
  return result;
}
```

- [ ] **Step 5: Update event-form tests to select native date/time and assert persistence**

Keep validation tests for name and capacity. Replace manual ISO and French-string entry with picker events and assert `repository.events[0].startsAt` resolves to the selected local hour and minute.

- [ ] **Step 6: Run focused tests, lint, and commit**

Run: `npm test -- --runInBand tests/components/event-date-time-field.test.tsx tests/components/event-create.test.tsx`

Run: `npm run lint`

Expected: PASS with no lint errors.

```bash
git add src/components/EventDateTimeField.tsx app/events/new.tsx src/copy/fr.ts tests/components/event-date-time-field.test.tsx tests/components/event-create.test.tsx
git commit -m "feat: choose event dates with native controls"
```

---

### Task 3: Build the four-step onboarding wizard and direct contact permission

**Files:**
- Create: `src/onboarding/ProgressDots.tsx`
- Modify: `app/onboarding.tsx`
- Modify: `tests/components/onboarding.test.tsx`
- Modify: `src/copy/fr.ts`
- Modify: `src/state/appServices.tsx`

**Interfaces:**
- Changes: `completeOnboarding(input: { defaultCountry: string; contactLookupEnabled: boolean }): Promise<void>`.
- Consumes: `createExpoContactDirectory(country).requestAccess()`.
- Produces: step index `0..3`, with backup step temporarily calling the existing deferral path until Task 9 connects Google.

- [ ] **Step 1: Write failing tests for one-decision-per-screen navigation**

Assert only welcome content appears initially, `Commencer` reveals country controls, country `Continuer` reveals contacts, granted permission enables lookup, denied permission shows the phone-only reassurance, and back navigation retains country and permission state.

```tsx
fireEvent.press(await view.findByRole('button', { name: 'Commencer' }));
expect(view.getByRole('radio', { name: 'France, indicatif +33' })).toBeTruthy();
expect(view.queryByText('Sauvegarde automatique')).toBeNull();
```

- [ ] **Step 2: Run onboarding tests and confirm the crowded single-screen implementation fails**

Run: `npm test -- --runInBand tests/components/onboarding.test.tsx`

Expected: FAIL because all sections currently render together and no permission request exists.

- [ ] **Step 3: Implement the progress indicator and focused steps**

Use one route-local state machine and small render functions/components. Each screen has one header, at most one explanatory paragraph, a primary action, and an optional secondary action. Do not nest a second scroll view inside `Screen scroll`.

- [ ] **Step 4: Request contacts and pass the result into completion**

On grant, set `contactLookupEnabled=true`; on denial/cancellation set it false and render `fr.onboarding.contactsDenied`. Change `completeOnboarding` to persist the explicit boolean instead of hard-coding false.

- [ ] **Step 5: Run onboarding and root gating tests**

Run: `npm test -- --runInBand tests/components/onboarding.test.tsx tests/components/root-layout.test.tsx`

Expected: PASS.

- [ ] **Step 6: Commit the wizard independently of Google transport**

```bash
git add app/onboarding.tsx src/onboarding/ProgressDots.tsx src/state/appServices.tsx src/copy/fr.ts tests/components/onboarding.test.tsx tests/components/root-layout.test.tsx
git commit -m "feat: guide users through onboarding"
```

---

### Task 4: Migrate persistence from document folders to cloud backup identity

**Files:**
- Modify: `src/domain/types.ts`
- Modify: `src/db/migrations.ts`
- Modify: `src/db/repositories.ts`
- Modify: `tests/db/repositories.test.ts`
- Modify: `tests/components/test-repository.ts`

**Interfaces:**
- Produces `BackupConnectionState = 'disabled' | 'connected' | 'reauthorization_required' | 'conflict'`.
- Extends `AppSettings` with `backupAccountEmail: string | null`, `backupInstallationId: string | null`, `backupRemoteFileId: string | null`, `backupRemoteRevision: string | null`, and `backupConnectionState: BackupConnectionState`.
- Produces `hasMeaningfulUserData(): Promise<boolean>` on `PartyPlannerRepository`.
- Keeps old `backupFolderUri` readable for one migration release but no longer uses it to enable cloud backup.

- [ ] **Step 1: Write failing migration and repository mapping tests**

Assert migration 4 adds all five columns with safe defaults and preserves existing rows. Assert `hasMeaningfulUserData()` is false for settings-only fresh installs and true when any event, registration, attendance, or block exists.

- [ ] **Step 2: Run repository tests and confirm missing columns/method fail**

Run: `npm test -- --runInBand tests/db/repositories.test.ts`

Expected: FAIL on schema version and missing repository method.

- [ ] **Step 3: Add schema migration 4 and mappings**

Increment `SCHEMA_VERSION` to `4`. Add nullable text columns and a checked connection-state column defaulting to `disabled`. Update row types, `toSettings`, and `updateSettings` bindings.

- [ ] **Step 4: Implement meaningful-data query atomically**

Use one SQL expression over the four user-data tables:

```sql
SELECT EXISTS(SELECT 1 FROM events)
    OR EXISTS(SELECT 1 FROM registrations)
    OR EXISTS(SELECT 1 FROM attendance)
    OR EXISTS(SELECT 1 FROM blocked_phones) AS has_data
```

- [ ] **Step 5: Update the in-memory test repository and fixtures**

Mirror the new settings fields and return true when its event, registration, attendance, or blocked collections are nonempty.

- [ ] **Step 6: Run persistence tests and commit**

Run: `npm test -- --runInBand tests/db/repositories.test.ts tests/backup/format.test.ts`

Expected: PASS and backup JSON remains free of cloud identity fields.

```bash
git add src/domain/types.ts src/db/migrations.ts src/db/repositories.ts tests/db/repositories.test.ts tests/components/test-repository.ts
git commit -m "feat: persist cloud backup state"
```

---

### Task 5: Add native Google authorization and deployment configuration

**Files:**
- Create: `src/auth/googleAuthorization.ts`
- Create: `tests/domain/google-authorization.test.ts`
- Create: `docs/google-cloud-setup.md`
- Modify: `app.json`
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `.gitignore`
- Modify: `README.md`

**Interfaces:**
- Produces:

```ts
export interface GoogleAccount { email: string; id: string }
export interface GoogleAuthorization {
  signIn(): Promise<GoogleAccount>;
  getAccessToken(): Promise<string>;
  signOut(): Promise<void>;
  revokeAccess(): Promise<void>;
}
export type GoogleAuthorizationErrorCode = 'CANCELLED' | 'OFFLINE' | 'REAUTH_REQUIRED' | 'CONFIGURATION';
```

- [ ] **Step 1: Install the native sign-in dependency**

Run: `npm install @react-native-google-signin/google-signin`

Expected: package and lockfile use a version compatible with Expo SDK 57 and React Native 0.86.

- [ ] **Step 2: Write failing adapter tests**

Mock `GoogleSignin`. Assert configure receives `scopes: ['https://www.googleapis.com/auth/drive.appdata']`, sign-in maps account identity, `getTokens()` returns only an access token to callers, cancellation maps to `CANCELLED`, and missing client configuration maps to `CONFIGURATION`.

- [ ] **Step 3: Run the adapter test and confirm the module is absent**

Run: `npm test -- --runInBand tests/domain/google-authorization.test.ts`

Expected: FAIL with module not found.

- [ ] **Step 4: Implement the adapter without persisting tokens**

Configure once at module initialization from Expo public configuration, call `hasPlayServices`, `signIn`, and `getTokens`, and map native status codes into the four domain errors. Do not expose the refresh token or log native error objects.

- [ ] **Step 5: Add Expo plugin and nonsecret client configuration**

Add the package's Expo config plugin. Read the web/server client identifier from `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`; fail closed with `CONFIGURATION` when absent. Never commit downloaded OAuth secret JSON.

Also add the reproducible native-build script used by final verification:

```json
"android:build": "cd android && ./gradlew assembleDebug"
```

- [ ] **Step 6: Document the exact one-time Cloud Console steps**

Document: create project; enable Drive API; configure External consent for personal Gmail; move consent out of expiring test mode before daily use; create Android OAuth client for `com.imnibis.partyplanner`; obtain debug/release SHA-1 via Gradle signing report; create the web/server client identifier required by the library; add the Gmail accounts allowed during initial testing; rebuild the APK after config changes. Explicitly state that Play Store publication is unnecessary.

- [ ] **Step 7: Run tests and config validation, then commit**

Run: `npm test -- --runInBand tests/domain/google-authorization.test.ts`

Run: `npx expo config --type public`

Expected: adapter tests pass and Expo config resolves the plugin.

```bash
git add src/auth/googleAuthorization.ts tests/domain/google-authorization.test.ts docs/google-cloud-setup.md app.json package.json package-lock.json .gitignore README.md
git commit -m "feat: authorize Google Drive backup"
```

---

### Task 6: Implement the Drive App Data HTTP client

**Files:**
- Create: `src/backup/driveAppData.ts`
- Create: `tests/backup/drive-app-data.test.ts`

**Interfaces:**
- Consumes: `getAccessToken(): Promise<string>` and injectable `fetch`.
- Produces:

```ts
export interface DriveFile { id: string; name: string; modifiedTime: string; version: string }
export interface UploadedDriveFile extends DriveFile { revision: string | null }
export interface DriveAppDataClient {
  list(name?: string): Promise<DriveFile[]>;
  download(fileId: string): Promise<string>;
  create(name: string, content: string, appProperties: Record<string, string>): Promise<UploadedDriveFile>;
  update(fileId: string, content: string, expectedRevision: string | null, appProperties: Record<string, string>): Promise<UploadedDriveFile>;
  remove(fileId: string): Promise<void>;
}
export type DriveErrorCode = 'OFFLINE' | 'UNAUTHORIZED' | 'QUOTA' | 'CONFLICT' | 'INVALID_RESPONSE' | 'FAILED';
```

- [ ] **Step 1: Write HTTP contract tests with a fake fetch**

Cover `spaces=appDataFolder`, escaped name query, `alt=media`, multipart create/update, authorization header, `If-Match` when a revision exists, 401, 412, 429/403 quota, network rejection, and malformed JSON. Assert response bodies and tokens never appear in thrown messages.

- [ ] **Step 2: Run tests and confirm the client is absent**

Run: `npm test -- --runInBand tests/backup/drive-app-data.test.ts`

Expected: FAIL with module not found.

- [ ] **Step 3: Implement a small authenticated request helper**

Use `https://www.googleapis.com/drive/v3/files` for list/download/delete and `https://www.googleapis.com/upload/drive/v3/files` for multipart upload. Request only `id,name,modifiedTime,version` and capture the response ETag header as `revision` when present.

- [ ] **Step 4: Implement multipart bodies and strict response parsing**

Create metadata with `parents: ['appDataFolder']`, `name`, and `appProperties`. Validate every returned file field before exposing it. Map 412 to `CONFLICT` and 401 to `UNAUTHORIZED`.

- [ ] **Step 5: Run focused tests and commit**

Run: `npm test -- --runInBand tests/backup/drive-app-data.test.ts`

Expected: PASS.

```bash
git add src/backup/driveAppData.ts tests/backup/drive-app-data.test.ts
git commit -m "feat: access hidden Drive app data"
```

---

### Task 7: Add backup-specific cloud manifest and retention

**Files:**
- Create: `src/backup/cloudDestination.ts`
- Create: `tests/backup/cloud-destination.test.ts`
- Modify: `src/backup/destination.ts`

**Interfaces:**
- Replaces folder-oriented `BackupDestination` with:

```ts
export interface RemoteBackup {
  fileId: string;
  revision: string | null;
  generation: number;
  installationId: string;
  createdAt: string;
  content: string;
}
export interface CloudBackupDestination {
  getCurrent(): Promise<RemoteBackup | null>;
  write(input: { content: string; generation: number; installationId: string; createdAt: string; expected: RemoteBackup | null }): Promise<RemoteBackup>;
  listRecoveries(): Promise<RemoteBackup[]>;
  deleteRecovery(fileId: string): Promise<void>;
  deleteAll(): Promise<void>;
}
```

- [ ] **Step 1: Write failing manifest tests**

Test no backup, current backup selection, strict integer generation parsing, malformed metadata rejection, content download, stale expected revision conflict, successful promotion, and retention of the newest five recoveries.

- [ ] **Step 2: Run tests and confirm failure**

Run: `npm test -- --runInBand tests/backup/cloud-destination.test.ts`

Expected: FAIL with missing cloud destination.

- [ ] **Step 3: Implement deterministic names and metadata**

Use `partyplanner-current.json` and `partyplanner-recovery-<20-digit generation>.json`. Store `format=partyplanner-backup`, `generation`, `installationId`, and `createdAt` in `appProperties`; validate them before trusting content.

- [ ] **Step 4: Implement write ordering and retention**

Create the immutable recovery first, then conditionally create/update current. If promotion conflicts, retain the recovery for diagnosis but report `CONFLICT`. Sort generations descending and delete entries after index five.

- [ ] **Step 5: Run tests and commit**

Run: `npm test -- --runInBand tests/backup/cloud-destination.test.ts tests/backup/drive-app-data.test.ts`

Expected: PASS.

```bash
git add src/backup/destination.ts src/backup/cloudDestination.ts tests/backup/cloud-destination.test.ts
git commit -m "feat: version cloud backups safely"
```

---

### Task 8: Refactor backup coordination for cloud generations and conflicts

**Files:**
- Modify: `src/backup/backupService.ts`
- Modify: `tests/backup/backup-service.test.ts`
- Modify: `src/db/repositories.ts`
- Modify: `tests/components/test-repository.ts`

**Interfaces:**
- Consumes: `CloudBackupDestination` from Task 7.
- Produces: `connect(account: GoogleAccount): Promise<void>`, `disable(): Promise<void>`, `deleteCloudBackup(): Promise<void>` and existing `schedule`, `flush`, `retry`.
- Extends destination error codes with `UNAUTHORIZED`, `OFFLINE`, `QUOTA`, and `CONFLICT`.

- [ ] **Step 1: Replace folder fake with a cloud fake and write failing coordination tests**

Cover debounced mutation, initial current backup, recovery retention delegation, offline retry, unauthorized state, conditional-write conflict, account mismatch, disable without remote deletion, and separately confirmed cloud deletion.

- [ ] **Step 2: Run focused tests and confirm folder assumptions fail**

Run: `npm test -- --runInBand tests/backup/backup-service.test.ts`

Expected: FAIL because `BackupService` still calls `chooseTree`, `hasAccess`, and `writeAtomic`.

- [ ] **Step 3: Replace folder identity with installation and remote identity**

On connect, persist account email, installation UUID, connected state, and pending status. During flush, export content, read current remote, reject a different active installation at an unexpected generation, then call conditional `destination.write`.

- [ ] **Step 4: Map failures into stable local states**

`UNAUTHORIZED` sets `reauthorization_required`; `CONFLICT` sets `conflict`; transient failures retain `connected` and set backup status `failed`; disabling clears connected local fields but leaves Drive content intact.

- [ ] **Step 5: Preserve local-mutation isolation and lease behavior**

Keep the proxy rule that repository writes resolve even when cloud scheduling throws. Retain the database claim/heartbeat mechanism so background and foreground processes cannot upload the same local generation concurrently.

- [ ] **Step 6: Run backup and repository suites, then commit**

Run: `npm test -- --runInBand tests/backup/backup-service.test.ts tests/db/repositories.test.ts tests/backup/format.test.ts`

Expected: PASS.

```bash
git add src/backup/backupService.ts tests/backup/backup-service.test.ts src/db/repositories.ts tests/components/test-repository.ts
git commit -m "feat: coordinate conflict-safe cloud backups"
```

---

### Task 9: Implement safe automatic recovery and application-service wiring

**Files:**
- Create: `src/backup/recovery.ts`
- Create: `tests/backup/recovery.test.ts`
- Modify: `src/state/appServices.tsx`
- Modify: `src/backup/backgroundTask.ts`
- Modify: `tests/components/root-layout.test.tsx`

**Interfaces:**
- Produces:

```ts
export type RecoveryResult =
  | { kind: 'no_remote' }
  | { kind: 'restored'; summary: RestoreSummary; createdAt: string }
  | { kind: 'local_conflict'; createdAt: string };
export async function recoverAfterSignIn(repository: PartyPlannerRepository, destination: CloudBackupDestination): Promise<RecoveryResult>;
```

- Changes `AppServices` to expose `connectGoogleBackup`, `disconnectGoogleBackup`, `deleteGoogleBackup`, and `recoveryState`.

- [ ] **Step 1: Write failing recovery tests**

Test no remote, valid remote plus empty local automatic restore, meaningful local data conflict without mutation, malformed remote rollback, and incompatible envelope rollback.

- [ ] **Step 2: Run recovery tests and confirm the module is absent**

Run: `npm test -- --runInBand tests/backup/recovery.test.ts`

Expected: FAIL with module not found.

- [ ] **Step 3: Implement check-before-enable recovery**

Call `getCurrent`, then `hasMeaningfulUserData`. Only call existing transactional `restoreBackup` when remote exists and local is empty. Return a discriminated result; do not schedule upload until the caller has handled it.

- [ ] **Step 4: Wire authorization, Drive client, cloud destination, and backup service in the provider**

After `connectGoogleBackup`, sign in, construct the authenticated client, run recovery first, then connect/schedule only for `no_remote` or `restored`. Publish `local_conflict` without enabling writes. Keep dependencies injectable through optional provider props for component tests.

- [ ] **Step 5: Update the background task**

Construct authorization and Drive adapters only when cloud connection state is connected and backup status is pending/failed. Return success without work for disabled, reauthorization, and conflict states. Map unavailable credentials to failed so Android retries later without opening UI.

- [ ] **Step 6: Run recovery, layout, and background tests; commit**

Run: `npm test -- --runInBand tests/backup/recovery.test.ts tests/components/root-layout.test.ts tests/backup/backup-service.test.ts`

Expected: PASS.

```bash
git add src/backup/recovery.ts tests/backup/recovery.test.ts src/state/appServices.tsx src/backup/backgroundTask.ts tests/components/root-layout.test.tsx
git commit -m "feat: restore Drive backup on replacement phones"
```

---

### Task 10: Connect Google recovery to onboarding

**Files:**
- Modify: `app/onboarding.tsx`
- Modify: `tests/components/onboarding.test.tsx`
- Modify: `src/copy/fr.ts`

**Interfaces:**
- Consumes: `connectGoogleBackup(): Promise<RecoveryResult>` and `completeOnboarding({ defaultCountry, contactLookupEnabled })`.
- Produces: final-step states `idle | connecting | restored | deferred | error | local_conflict`.

- [ ] **Step 1: Write failing final-step tests**

Assert `Continuer avec Google` invokes connection; no remote completes onboarding; restored result displays the localized recovery summary before completing; cancellation offers retry and deferral; local conflict does not finish or upload; `Configurer plus tard` completes with backup disabled.

- [ ] **Step 2: Run onboarding tests and confirm the temporary backup step fails**

Run: `npm test -- --runInBand tests/components/onboarding.test.tsx`

Expected: FAIL because Task 3's final screen is not connected to Google.

- [ ] **Step 3: Implement plain-language final-step states**

Disable duplicate taps while connecting. Never show filenames, OAuth, revisions, or generations. On restored, use `fr.backup.restored(...)`; on cancellation say data remains on the phone and offer retry or later setup.

- [ ] **Step 4: Run onboarding and root-route tests, then commit**

Run: `npm test -- --runInBand tests/components/onboarding.test.tsx tests/components/root-layout.test.tsx`

Expected: PASS.

```bash
git add app/onboarding.tsx tests/components/onboarding.test.tsx src/copy/fr.ts
git commit -m "feat: enable automatic backup during onboarding"
```

---

### Task 11: Replace folder-based Settings with Google backup controls

**Files:**
- Modify: `app/settings/index.tsx`
- Modify: `tests/components/settings-backup.test.tsx`
- Modify: `src/copy/fr.ts`
- Modify: `src/state/appServices.tsx`

**Interfaces:**
- Consumes: connected account, backup status, `connectGoogleBackup`, `backupNow`, `retryBackup`, `disconnectGoogleBackup`, and `deleteGoogleBackup`.
- Removes normal UI calls to `chooseBackupFolder` and `restoreBackup`.

- [ ] **Step 1: Write failing settings tests**

Cover disconnected sign-in, connected account email and last success, manual backup, reauthorization, conflict explanation, disconnect preserving remote backup, and a two-step confirmation before permanent cloud deletion. Assert no folder or restore-file button remains.

- [ ] **Step 2: Run tests and confirm folder-based UI fails**

Run: `npm test -- --runInBand tests/components/settings-backup.test.tsx`

Expected: FAIL because current settings render folder selection and manual restore.

- [ ] **Step 3: Implement the Google backup panel**

Keep contact settings independent. Render a single status panel and only actions relevant to the current connection state. Require an explicit confirmation alert/modal whose destructive button includes `Supprimer définitivement la sauvegarde`.

- [ ] **Step 4: Remove document-tree operations from `AppServices` public API**

Delete `chooseBackupFolder` and file-picker restore after every caller has migrated. Keep any one-release grant cleanup internal to initialization.

- [ ] **Step 5: Run settings and error-state tests, then commit**

Run: `npm test -- --runInBand tests/components/settings-backup.test.tsx tests/components/error-states.test.tsx`

Expected: PASS.

```bash
git add app/settings/index.tsx tests/components/settings-backup.test.tsx src/copy/fr.ts src/state/appServices.tsx
git commit -m "feat: manage Google backup in settings"
```

---

### Task 12: Migration cleanup, documentation, and full verification

**Files:**
- Modify: `src/state/appServices.tsx`
- Modify: `src/backup/backgroundTask.ts`
- Modify: `README.md`
- Modify: `docs/android-device-checklist.md`
- Modify or delete only when unreferenced: `modules/partyplanner-document-tree/**`
- Test: all existing suites

**Interfaces:**
- Consumes all previous tasks.
- Produces a release-ready documented setup and physical-device checklist.

- [ ] **Step 1: Add a migration regression test for old document-tree settings**

Seed schema 3 data with `backupFolderUri`, migrate, and assert local data remains intact, cloud connection is disabled, no document-tree write is scheduled, and the old URI is retained only long enough for safe grant cleanup.

- [ ] **Step 2: Remove runtime folder-picker references after the regression test passes**

Run: `rg -n "chooseTree|chooseBackupFolder|chooseRestoreFile|documentTreeDestination|Choisir un dossier" app src tests README.md docs`

Expected: only the intentional legacy migration/cleanup test or documentation history remains.

- [ ] **Step 3: Update user and device documentation**

README links to `docs/google-cloud-setup.md`, explains internal APK signing requirements, and states that Google Drive backup is hidden. Device checklist adds Google sign-in, no-backup first use, reinstall automatic restore, offline retry, revoked access, second-phone conflict, contacts grant/denial, native date/time, gesture navigation, cutout, TalkBack, dark mode, and 200 percent text.

- [ ] **Step 4: Run static validation**

Run: `npm run lint`

Run: `npx tsc --noEmit`

Run: `npx expo config --type public`

Expected: all exit 0; public config contains no client secret or token.

- [ ] **Step 5: Run the complete test suite serially**

Run: `npm test -- --runInBand`

Expected: all suites pass with no open handles.

- [ ] **Step 6: Build the Android debug APK**

Run: `npm run android:build`

Expected: Gradle completes successfully and produces an installable debug APK with the Google sign-in native module included.

- [ ] **Step 7: Perform the physical Android checklist**

Record device model, Android version, APK signing fingerprint, Gmail account type, result, and evidence for every new checklist row. Do not mark automatic recovery complete without uninstall/reinstall evidence.

- [ ] **Step 8: Commit final cleanup and documentation**

```bash
git add src/state/appServices.tsx src/backup/backgroundTask.ts README.md docs/android-device-checklist.md tests package.json package-lock.json app.json
git commit -m "docs: verify automatic Google backup flow"
```

---

## Execution notes

- Tasks 1 and 2 are independent but must still be reviewed separately because the worktree already contains user changes in their target files.
- Tasks 4 through 9 are sequential: persistence types, authorization, Drive transport, cloud destination, coordinator, then recovery wiring.
- The Google Cloud Console configuration in Task 5 is an external prerequisite for physical sign-in testing, not for unit tests. Stop before the physical verification step if the OAuth client identifiers and signing fingerprints have not been configured.
- Before every commit, inspect `git diff --cached` to ensure unrelated pre-existing edits were not staged.
