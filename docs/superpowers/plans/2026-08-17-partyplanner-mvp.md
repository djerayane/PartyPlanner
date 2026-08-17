# PartyPlanner MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an Android-first, offline Expo app that registers WhatsApp contacts for events, shares numbered QR invitations, checks guests in, tracks no-shows, warns on capacity and blocklist conflicts, and automatically backs up to a user-selected Google Drive folder.

**Architecture:** Expo Router screens consume focused domain services backed by transactional SQLite repositories. Platform capabilities are isolated behind adapters: Expo Contacts and Camera for supported APIs, plus local Android Expo modules for incoming share intents and persistent document-tree backup access. All business rules remain in testable TypeScript and every platform adapter has a fake for tests.

**Tech Stack:** Expo SDK current stable, React Native, TypeScript strict mode, Expo Router, `expo-sqlite`, `expo-contacts`, `expo-camera`, `expo-sharing`, `expo-file-system`, `expo-background-task`, `expo-task-manager`, `expo-crypto`, `expo-localization`, `react-native-qrcode-svg`, `react-native-view-shot`, Phosphor icons, Jest, React Native Testing Library, and local Kotlin Expo modules.

**Spec:** `docs/superpowers/specs/2026-08-17-partyplanner-mvp-design.md`

## Global Constraints

- Android is the only required production platform for the MVP; iOS and iCloud remain future work.
- All guest-management workflows work offline and persist across app restarts.
- All visible product copy is French and contains no em dash or en dash characters.
- Optional contact access may enhance labels but may never block registration or check-in.
- QR payloads contain only a version marker and random token, never personal data.
- Capacity is advisory; exceeding it requires an explicit, highly visible confirmation.
- Cloud backup is opt-in, unencrypted by PartyPlanner, non-blocking, and restricted to the Android document tree selected by the organizer.
- Important touch targets are at least 48 dp, support Android font scaling, and pair semantic color with icons and text.
- Use Phosphor as the only icon family and a consistent soft-radius token system.
- Never log phone numbers, contact names, QR tokens, or backup content in production.

## File Structure

```text
app/
  _layout.tsx                         database/theme bootstrap and root stack
  index.tsx                           upcoming events home
  onboarding.tsx                     country, contacts and backup setup
  events/new.tsx                     event creation
  events/[eventId]/index.tsx         event summary and guest list
  events/[eventId]/register.tsx      manual/shared registration flow
  events/[eventId]/scan.tsx          camera and numeric check-in
  events/[eventId]/close.tsx         no-show selection and blocking
  registrations/[registrationId].tsx registration details
  settings/index.tsx                 settings and backup status
  settings/blocked.tsx               blocklist management
src/
  components/                        reusable accessible UI primitives
  theme/tokens.ts                    semantic light/dark tokens and radii
  db/client.ts                       SQLite initialization and transactions
  db/migrations.ts                   versioned schema migrations
  db/repositories.ts                 typed persistence boundary
  domain/types.ts                    domain entities and result unions
  domain/phone.ts                    normalize and display phone numbers
  domain/registration.ts             registration/capacity policy
  domain/checkIn.ts                  QR/number check-in policy
  domain/blocklist.ts                block/no-show policy
  contacts/contactDirectory.ts       optional dynamic Android name lookup
  sharing/sharePayload.ts            incoming payload parsing
  sharing/invitation.ts              French message and QR image model
  sharing/incomingShare.ts           native share adapter
  sharing/outgoingShare.ts           invitation share adapter
  backup/format.ts                   versioned export validation
  backup/backupService.ts            debounce, retention and retry state
  backup/destination.ts              Android document-tree adapter contract
  state/appServices.tsx              dependency container and reactive queries
  copy/fr.ts                         centralized visible French strings
modules/
  partyplanner-share-intent/         Kotlin Expo module for ACTION_SEND
  partyplanner-document-tree/        Kotlin Expo module for SAF tree access
plugins/
  withPartyPlannerShareIntent.js     AndroidManifest intent filters
tests/
  domain/                            pure unit tests
  db/                                SQLite integration tests
  components/                        screen/component behavior tests
  backup/                            backup service and format tests
```

---

### Task 1: Scaffold the Expo application and design foundation

**Files:**
- Create: `package.json`, `app.json`, `tsconfig.json`, `eslint.config.js`, `jest.config.js`
- Create: `app/_layout.tsx`, `app/index.tsx`
- Create: `src/theme/tokens.ts`, `src/copy/fr.ts`
- Create: `src/components/AppButton.tsx`, `src/components/AppTextField.tsx`, `src/components/Screen.tsx`, `src/components/StatePanel.tsx`
- Create: `tests/components/app-button.test.tsx`
- Modify: `.gitignore`, `README.md`

**Interfaces:**
- Produces: `useAppTheme(): AppTheme`, `AppButton`, `AppTextField`, `Screen`, and `StatePanel` for every later screen.
- Produces: `fr` object as the only source for visible French product copy.

- [ ] **Step 1: Scaffold and install verified dependencies**

Run:

```bash
npx create-expo-app@latest /private/tmp/partyplanner-expo-scaffold --template default
rsync -a --exclude README.md --exclude .gitignore /private/tmp/partyplanner-expo-scaffold/ ./
npx expo install expo-router expo-sqlite expo-contacts expo-camera expo-sharing expo-file-system expo-background-task expo-task-manager expo-crypto expo-localization react-native-svg react-native-view-shot
npm install react-native-qrcode-svg @phosphor-icons/react-native libphonenumber-js
npm install -D jest-expo @testing-library/react-native @testing-library/jest-native
```

First confirm `/private/tmp/partyplanner-expo-scaffold` does not exist; if it does, create a new explicit temporary directory with `mktemp -d` and pass that path instead. The scaffold occurs outside the repository so the approved spec and plan are never overwritten. Use the current stable TypeScript Router template and record its generated Expo SDK in `README.md`. Do not install packages before checking the generated `package.json`.

- [ ] **Step 2: Write the failing accessible-button test**

```tsx
import { fireEvent, render } from '@testing-library/react-native';
import { AppButton } from '@/components/AppButton';

it('exposes its French label and calls onPress once', () => {
  const onPress = jest.fn();
  const view = render(<AppButton label="Créer un événement" onPress={onPress} />);
  fireEvent.press(view.getByRole('button', { name: 'Créer un événement' }));
  expect(onPress).toHaveBeenCalledTimes(1);
});
```

- [ ] **Step 3: Run the test and verify failure**

Run: `npm test -- --runInBand tests/components/app-button.test.tsx`

Expected: FAIL because `AppButton` does not exist.

- [ ] **Step 4: Implement tokens and accessible primitives**

Define `AppTheme` with semantic tokens `background`, `surface`, `surfaceMuted`, `text`, `textMuted`, `accent`, `onAccent`, `success`, `warning`, `danger`, `border`, radii `control: 12`, `panel: 16`, and minimum control height `48`. Use `useColorScheme()` once in `useAppTheme`. `AppButton` must expose `accessibilityRole="button"`, preserve one-line labels, show disabled state in text and styling, and use `Pressable` opacity/scale feedback only.

- [ ] **Step 5: Build root layout and empty home state**

Initialize an Expo Router `Stack`, set French screen titles, and render a home empty state with `Aucun événement pour le moment` and one `Créer un événement` action. Do not add product data yet.

- [ ] **Step 6: Verify foundation**

Run:

```bash
npm test -- --runInBand
npx tsc --noEmit
npx expo lint
npx expo-doctor
```

Expected: all commands succeed.

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json app.json tsconfig.json eslint.config.js jest.config.js app src tests .gitignore README.md
git commit -m "feat: scaffold PartyPlanner Expo app"
```

### Task 2: Define the domain and transactional SQLite persistence

**Files:**
- Create: `src/domain/types.ts`
- Create: `src/db/client.ts`, `src/db/migrations.ts`, `src/db/repositories.ts`
- Create: `tests/db/repositories.test.ts`

**Interfaces:**
- Produces: `EventRecord`, `RegistrationRecord`, `AttendanceRecord`, `BlockedPhoneRecord`, `AppSettings`.
- Produces: `PartyPlannerRepository` with `createEvent`, `listEvents`, `getEvent`, `createRegistration`, `updateRegistration`, `deleteRegistration`, `listRegistrations`, `findRegistrationByNumber`, `findRegistrationByQrToken`, `setAttendance`, `clearAttendance`, `upsertBlocks`, `listBlocks`, `removeBlock`, `getSettings`, and `updateSettings`.
- `createRegistration(input)` atomically allocates and returns `entryNumber`.

- [ ] **Step 1: Write failing repository transaction tests**

Test that two registrations in one event receive 1 and 2, a separate event starts at 1, duplicate normalized phones fail with `{ code: 'DUPLICATE_REGISTRATION', registrationId }`, deleted numbers are not reused, and attendance is unique per registration.

```ts
await expect(repo.createRegistration(baseInput)).resolves.toMatchObject({ entryNumber: 1 });
await expect(repo.createRegistration({ ...baseInput, id: 'r2', phoneE164: '+33622222222' }))
  .resolves.toMatchObject({ entryNumber: 2 });
```

- [ ] **Step 2: Run tests and verify failure**

Run: `npm test -- --runInBand tests/db/repositories.test.ts`

Expected: FAIL because repository modules do not exist.

- [ ] **Step 3: Add schema migration 1**

Create tables `events`, `registrations`, `attendance`, `blocked_phones`, `settings`, and `metadata`. Add unique indexes on `(event_id, entry_number)`, `(event_id, phone_e164)`, and `qr_token`. Store event `next_entry_number` and increment it inside the same SQLite exclusive transaction as registration insertion.

- [ ] **Step 4: Implement typed repository results**

Use discriminated errors instead of parsing SQLite messages:

```ts
export type RepositoryError =
  | { code: 'DUPLICATE_REGISTRATION'; registrationId: string }
  | { code: 'NOT_FOUND' }
  | { code: 'CONSTRAINT'; message: string };
```

Never interpolate user input into SQL. Keep mapping functions private to `repositories.ts`.

- [ ] **Step 5: Verify persistence**

Run: `npm test -- --runInBand tests/db/repositories.test.ts && npx tsc --noEmit`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/domain src/db tests/db
git commit -m "feat: add transactional local data store"
```

### Task 3: Implement phone, registration, capacity, QR, check-in, and blocklist rules

**Files:**
- Create: `src/domain/phone.ts`, `src/domain/registration.ts`, `src/domain/checkIn.ts`, `src/domain/blocklist.ts`
- Create: `tests/domain/phone.test.ts`, `tests/domain/registration.test.ts`, `tests/domain/checkIn.test.ts`, `tests/domain/blocklist.test.ts`

**Interfaces:**
- Produces: `normalizePhone(input: string, country: CountryCode): PhoneResult`.
- Produces: `evaluateRegistration(input: RegistrationDraft, context: RegistrationContext): RegistrationDecision`.
- Produces: `makeQrPayload(token: string): string` and `parseQrPayload(payload: string): QrParseResult` using `partyplanner:v1:<token>`.
- Produces: `checkInByQr`, `checkInByNumber`, and `undoCheckIn` returning `CheckInResult` unions.
- Produces: `blockNoShows(registrationIds, explanation, sourceEventId)`.

- [ ] **Step 1: Write failing pure-domain tests**

Cover French and international formatting equivalence, malformed phones, plus-one totals, exact and exceeded capacity, block override, QR rejection, first check-in, repeat check-in with original time, unknown number, and undo.

```ts
expect(evaluateRegistration({ additionalGuests: 2 }, { currentPeople: 49, capacity: 50 }))
  .toEqual({ kind: 'capacity-warning', proposedPeople: 52, capacity: 50 });
```

- [ ] **Step 2: Run tests and verify failure**

Run: `npm test -- --runInBand tests/domain`

- [ ] **Step 3: Implement minimal pure rules**

Keep time and token generation injectable:

```ts
export interface RegistrationDeps {
  now(): string;
  randomToken(): Promise<string>;
  repository: PartyPlannerRepository;
}
```

Use `expo-crypto` only in the production dependency container. Tests use fixed tokens.

- [ ] **Step 4: Verify domain rules and type safety**

Run: `npm test -- --runInBand tests/domain && npx tsc --noEmit`

- [ ] **Step 5: Commit**

```bash
git add src/domain tests/domain
git commit -m "feat: add registration and check-in rules"
```

### Task 4: Build service container, onboarding, event creation, and home

**Files:**
- Create: `src/state/appServices.tsx`
- Create: `app/onboarding.tsx`, `app/events/new.tsx`
- Modify: `app/_layout.tsx`, `app/index.tsx`
- Create: `tests/components/onboarding.test.tsx`, `tests/components/event-create.test.tsx`, `tests/components/home.test.tsx`

**Interfaces:**
- Consumes: `PartyPlannerRepository` and domain services from Tasks 2 and 3.
- Produces: `useAppServices()`, `useUpcomingEvents()`, and `refreshAppData()`.
- Produces route `/events/[eventId]` for later tasks.

- [ ] **Step 1: Write failing screen tests**

Test first-run redirect to onboarding, default country selection, optional contacts prompt deferral, optional backup deferral, labeled event fields, capacity validation, and home summaries such as `18 inscrits, 23 personnes prévues`.

- [ ] **Step 2: Run tests and verify failure**

Run: `npm test -- --runInBand tests/components/onboarding.test.tsx tests/components/event-create.test.tsx tests/components/home.test.tsx`

- [ ] **Step 3: Implement dependency provider and reactive refresh**

Create repository once after migration. Expose explicit query hooks that cancel stale loads on unmount. Render matching skeletons while initializing and inline retry actions on failures.

- [ ] **Step 4: Implement onboarding and event flows**

Default the country selector to France without hiding it. Explain contacts and backup before any system prompt. Event capacity accepts blank or a positive integer. On success, route to `/events/${event.id}`.

- [ ] **Step 5: Verify screens**

Run: `npm test -- --runInBand tests/components && npx tsc --noEmit && npx expo lint`

- [ ] **Step 6: Commit**

```bash
git add app src/state tests/components
git commit -m "feat: add onboarding and event creation"
```

### Task 5: Add optional dynamic Android contact names and guest registration UI

**Files:**
- Create: `src/contacts/contactDirectory.ts`
- Create: `app/events/[eventId]/register.tsx`
- Create: `src/components/CapacityWarning.tsx`, `src/components/BlockedPhoneWarning.tsx`
- Create: `tests/components/register-guest.test.tsx`, `tests/domain/contact-directory.test.ts`

**Interfaces:**
- Produces: `ContactDirectory` with `requestAccess`, `getPermission`, `resolveByPhone`, and `refresh`.
- Produces: `resolveGuestLabel(registration, contactName): { primary: string; secondary?: string }`.
- Registration route accepts optional search params `sharedPhone` and `sharedName`.

- [ ] **Step 1: Write failing name-priority and registration tests**

Verify explicit PartyPlanner name, current contact name, captured shared name, then phone fallback. Verify contact permission denial stays usable. Verify duplicate, block, and capacity warnings require their own confirmation before `createRegistration` runs.

- [ ] **Step 2: Run tests and verify failure**

Run: `npm test -- --runInBand tests/domain/contact-directory.test.ts tests/components/register-guest.test.tsx`

- [ ] **Step 3: Implement contact adapter**

Use `expo-contacts` only after permission is granted. Query normalized phone fields, resolve again on screen focus, and keep only a screen-lifetime cache. Never persist the full address book.

- [ ] **Step 4: Implement registration form and warning states**

Use labeled fields for phone, optional name, and additional guests. Present block details and `Ajouter quand même`. Present capacity warning with resulting count, `Revenir`, and `Ajouter quand même`. Preserve form state after errors.

- [ ] **Step 5: Verify behavior**

Run: `npm test -- --runInBand tests/domain/contact-directory.test.ts tests/components/register-guest.test.tsx && npx tsc --noEmit`

- [ ] **Step 6: Commit**

```bash
git add app/events src/contacts src/components tests
git commit -m "feat: add contact-aware guest registration"
```

### Task 6: Implement incoming Android WhatsApp share handling

**Files:**
- Create: `src/sharing/sharePayload.ts`, `src/sharing/incomingShare.ts`
- Create: `modules/partyplanner-share-intent/index.ts`, `modules/partyplanner-share-intent/expo-module.config.json`
- Create: `modules/partyplanner-share-intent/android/src/main/java/expo/modules/partyplannershare/PartyPlannerShareModule.kt`
- Create: `modules/partyplanner-share-intent/android/src/main/java/expo/modules/partyplannershare/ShareIntentLifecycleListener.kt`
- Create: `plugins/withPartyPlannerShareIntent.js`
- Modify: `app.json`, `app/_layout.tsx`
- Create: `tests/domain/share-payload.test.ts`

**Interfaces:**
- Produces: `IncomingSharePayload { text?: string; mimeType?: string; contactName?: string; phones: string[] }`.
- Produces: `getInitialShare(): Promise<IncomingSharePayload | null>`, `clearInitialShare(): Promise<void>`, and `addIncomingShareListener(listener): Subscription`.
- Consumes: registration route search params from Task 5.

- [ ] **Step 1: Write failing shared-text parser tests**

Cover one French number, several numbers, no number, duplicate formats, a vCard `FN` plus `TEL`, and ordinary text that contains no sender identity.

- [ ] **Step 2: Run parser tests and verify failure**

Run: `npm test -- --runInBand tests/domain/share-payload.test.ts`

- [ ] **Step 3: Implement pure share parsing**

Parse text and `text/x-vcard` defensively, normalize candidate numbers through Task 3, preserve a vCard name only when paired to the selected number, and never infer the sender from WhatsApp message metadata.

- [ ] **Step 4: Implement Kotlin intent bridge**

Handle cold-start intent in `onCreate` and warm intents in `onNewIntent`. Accept `ACTION_SEND` for `text/plain` and contact/vCard MIME types. Store one pending payload, expose it through an async function, emit `onShareReceived`, and clear it only after JavaScript acknowledgment. Do not log payload content.

- [ ] **Step 5: Add manifest config plugin**

Add an exported intent filter for `android.intent.action.SEND`, `android.intent.category.DEFAULT`, `text/plain`, `text/x-vcard`, and `text/vcard`. Keep the plugin idempotent and test it by running prebuild twice.

- [ ] **Step 6: Route incoming payloads**

At root startup and event receipt, show event selection when several events are upcoming, then navigate to registration with parsed phone/name. Multiple phone candidates use a simple selection screen before navigation. No candidate opens the paste-ready registration form.

- [ ] **Step 7: Verify native generation**

Run:

```bash
npm test -- --runInBand tests/domain/share-payload.test.ts
npx expo prebuild --platform android --clean
npx expo prebuild --platform android --clean
npx expo-doctor
```

Inspect generated `android/app/src/main/AndroidManifest.xml` and confirm exactly one filter set. Do not commit generated `android/` when CNG remains configured.

- [ ] **Step 8: Commit**

```bash
git add src/sharing modules/partyplanner-share-intent plugins app.json app/_layout.tsx tests/domain
git commit -m "feat: receive Android contact shares"
```

### Task 7: Generate QR invitations and share them through Android

**Files:**
- Create: `src/sharing/invitation.ts`, `src/sharing/outgoingShare.ts`
- Create: `src/components/InvitationCard.tsx`
- Modify: `app/events/[eventId]/register.tsx`
- Modify: `app/registrations/[registrationId].tsx`
- Create: `tests/domain/invitation.test.ts`, `tests/components/invitation-card.test.tsx`

**Interfaces:**
- Produces: `buildInvitationMessage(event, registration): string`.
- Produces: `renderInvitationImage(ref): Promise<string>` and `shareInvitation({ imageUri, message }): Promise<'shared' | 'cancelled'>`.

- [ ] **Step 1: Write failing invitation tests**

Assert French event name, entry number, total party size, no phone number in QR payload, singular/plural correctness, and a one-line fallback when image sharing is unavailable.

- [ ] **Step 2: Run tests and verify failure**

Run: `npm test -- --runInBand tests/domain/invitation.test.ts tests/components/invitation-card.test.tsx`

- [ ] **Step 3: Implement the invitation card**

Render a real React Native invitation component with event name, `Entrée n° 14`, `3 personnes`, and `QRCode` using the random payload. Capture it with `react-native-view-shot` to a cache file. Avoid exposing the phone number or internal registration UUID.

- [ ] **Step 4: Implement outgoing share and cancellation semantics**

Use the Android share sheet with image and prepared French message. If the platform API cannot attach both through one call, use an Android intent adapter limited to `ACTION_SEND` with `image/png`, `EXTRA_STREAM`, and `EXTRA_TEXT`. Treat cancellation as a successful registration with pending invitation, never as rollback.

- [ ] **Step 5: Add resend to registration details**

Create the details route if absent. Resend regenerates from current event/registration data and reports errors inline.

- [ ] **Step 6: Verify and commit**

Run: `npm test -- --runInBand tests/domain/invitation.test.ts tests/components/invitation-card.test.tsx && npx tsc --noEmit`

```bash
git add src/sharing src/components app tests
git commit -m "feat: generate and share QR invitations"
```

### Task 8: Build event guest list, registration details, and check-in

**Files:**
- Create: `app/events/[eventId]/index.tsx`, `app/events/[eventId]/scan.tsx`, `app/registrations/[registrationId].tsx`
- Create: `src/components/GuestRow.tsx`, `src/components/CheckInResult.tsx`
- Create: `tests/components/event-details.test.tsx`, `tests/components/check-in.test.tsx`

**Interfaces:**
- Consumes: dynamic `ContactDirectory`, repository queries, and Task 3 check-in services.
- Produces: filters `Tous`, `Arrivés`, `Absents` and identical result rendering for QR and number lookup.

- [ ] **Step 1: Write failing event and check-in tests**

Verify contact name primary/phone secondary, renamed contact refresh on focus, phone-only fallback, filter counts, valid scan, repeat scan time, unknown code, blocked warning, numeric fallback, permission denial, edit validations, and undo confirmation.

- [ ] **Step 2: Run tests and verify failure**

Run: `npm test -- --runInBand tests/components/event-details.test.tsx tests/components/check-in.test.tsx`

- [ ] **Step 3: Implement event details and guest list**

Show `Ajouter un invité`, `Scanner un QR`, and `Saisir un numéro` as prominent labeled actions. Display expected people and checked-in people rather than registration-only totals. Use a single-column list with stable keys and no hidden swipe-only action.

- [ ] **Step 4: Implement scanner and shared result component**

Request camera permission just in time. Stop processing frames after the first accepted QR until the organizer resets. Route scanner and numeric input through the same service. Success, warning, and error states use heading, icon, text, and action, not color alone.

- [ ] **Step 5: Implement editable registration details**

Re-run duplicate, blocklist, and capacity evaluation for edits. Keep entry number and QR token stable. Confirm delete and undo check-in.

- [ ] **Step 6: Verify and commit**

Run: `npm test -- --runInBand tests/components/event-details.test.tsx tests/components/check-in.test.tsx && npx tsc --noEmit && npx expo lint`

```bash
git add app src/components tests/components
git commit -m "feat: add guest list and event check-in"
```

### Task 9: Close events and manage the internal blocklist

**Files:**
- Create: `app/events/[eventId]/close.tsx`, `app/settings/blocked.tsx`, `app/settings/messages.tsx`
- Create: `src/components/NoShowSelector.tsx`
- Modify: `app/events/[eventId]/index.tsx`
- Create: `tests/components/close-event.test.tsx`, `tests/components/blocklist.test.tsx`

**Interfaces:**
- Consumes: `blockNoShows`, repository block methods, and outgoing text share.
- Produces: close-event confirmation with exact selected count and optional shared explanation.
- Produces: editable invitation and block-explanation templates persisted through `AppSettings`.

- [ ] **Step 1: Write failing no-show and blocklist tests**

Test individual/select-all behavior, accompanied registrations counting as one phone to block, existing block updates, optional explanation, no automatic message send, explicit share action, override preservation, edit, unblock, and saving both French message templates.

- [ ] **Step 2: Run tests and verify failure**

Run: `npm test -- --runInBand tests/components/close-event.test.tsx tests/components/blocklist.test.tsx`

- [ ] **Step 3: Implement event closing**

List only registrations without attendance. Require confirmation text such as `Bloquer 7 numéros et clôturer l'événement`. Perform block upserts and event closure in one transaction. Keep the explanation share separate and optional.

- [ ] **Step 4: Implement settings blocklist**

Resolve current contact names for display but keep block identity phone-based. Support editing explanations and removing blocks after confirmation.

- [ ] **Step 5: Implement editable message templates**

Provide labeled multiline fields for invitation and optional block explanation messages. Preserve required interpolation tokens for event name, entry number, and party size; validate missing required tokens inline and provide `Rétablir le texte par défaut`.

- [ ] **Step 6: Verify and commit**

Run: `npm test -- --runInBand tests/components/close-event.test.tsx tests/components/blocklist.test.tsx && npx tsc --noEmit`

```bash
git add app src/components tests/components
git commit -m "feat: close events and block no-shows"
```

### Task 10: Implement versioned automatic Google Drive backup and restore

**Files:**
- Create: `src/backup/format.ts`, `src/backup/destination.ts`, `src/backup/backupService.ts`
- Create: `modules/partyplanner-document-tree/index.ts`, `modules/partyplanner-document-tree/expo-module.config.json`
- Create: `modules/partyplanner-document-tree/android/src/main/java/expo/modules/partyplannertree/PartyPlannerDocumentTreeModule.kt`
- Create: `app/settings/index.tsx`
- Modify: `src/state/appServices.tsx`, `app/onboarding.tsx`, `app.json`
- Create: `tests/backup/format.test.ts`, `tests/backup/backup-service.test.ts`, `tests/components/settings-backup.test.tsx`

**Interfaces:**
- Produces: `BackupEnvelopeV1 { format: 'partyplanner-backup'; version: 1; createdAt: string; data: BackupDataV1 }`.
- Produces: `BackupDestination` with `chooseTree`, `hasAccess`, `writeAtomic`, `listRecoveryFiles`, `readFile`, and `chooseRestoreFile`.
- Produces: `BackupService` with `schedule`, `flush`, `retry`, `restore`, and `getStatus`.

- [ ] **Step 1: Write failing backup format tests**

Test deterministic export, rejected unknown format/version, missing required arrays, normalized restored data, and unchanged database after invalid restore.

- [ ] **Step 2: Write failing backup service tests**

Use fake timers and a fake destination. Verify multiple mutations within five seconds produce one write, failure becomes `failed` without rejecting the original mutation, retry succeeds, retention keeps the newest five recovery files, and successful restore schedules a fresh backup.

- [ ] **Step 3: Run tests and verify failure**

Run: `npm test -- --runInBand tests/backup`

- [ ] **Step 4: Implement versioned format and atomic database import**

Validate every field before beginning a restore transaction. Restore into temporary tables, verify unique constraints and references, then replace live tables and commit. Roll back on any error.

- [ ] **Step 5: Implement Android Storage Access Framework module**

Use `ACTION_OPEN_DOCUMENT_TREE`, call `takePersistableUriPermission`, and store only the tree URI in settings. Implement writes through `DocumentFile` or `DocumentsContract`, using a temporary document followed by provider-supported rename/replacement. Implement `ACTION_OPEN_DOCUMENT` for restore. Return structured errors `PERMISSION_REVOKED`, `PROVIDER_UNAVAILABLE`, `WRITE_FAILED`, and `INVALID_URI`. Never request broad storage permission or Google OAuth.

- [ ] **Step 6: Implement debounced and opportunistic backup orchestration**

Call `schedule()` after successful repository mutations. Flush on app background when feasible. Register an Expo background task for opportunistic retry and clearly document that Android scheduling is inexact. If Drive is offline, retain pending state and retry later.

- [ ] **Step 7: Implement onboarding and Settings UI**

Explain that the backup contains phone numbers and is protected by the selected folder's account permissions, not a PartyPlanner password. Show `Sauvegarde à jour`, `Sauvegarde en attente`, or `Échec de la sauvegarde`, last success time, `Réessayer`, `Changer de dossier`, `Sauvegarder maintenant`, and `Restaurer`.

- [ ] **Step 8: Verify native and TypeScript behavior**

Run:

```bash
npm test -- --runInBand tests/backup tests/components/settings-backup.test.tsx
npx tsc --noEmit
npx expo prebuild --platform android --clean
npx expo-doctor
```

- [ ] **Step 9: Commit**

```bash
git add src/backup modules/partyplanner-document-tree app src/state app.json tests
git commit -m "feat: add automatic Drive backup and restore"
```

### Task 11: Complete French copy, accessibility states, and end-to-end verification

**Files:**
- Modify: `src/copy/fr.ts`, all files under `app/`, relevant files under `src/components/`
- Create: `docs/android-device-checklist.md`
- Create: `tests/components/error-states.test.tsx`
- Modify: `README.md`

**Interfaces:**
- Consumes all prior tasks.
- Produces a release-candidate Android development build and a repeatable manual verification checklist.

- [ ] **Step 1: Write failing error-state tests**

Cover database retry preserving form data, no-number share fallback, multiple-number selection, invitation share failure with resend, camera denial with numeric entry, contact denial, backup permission revocation, and non-destructive restore failure.

- [ ] **Step 2: Run tests and verify failure**

Run: `npm test -- --runInBand tests/components/error-states.test.tsx`

- [ ] **Step 3: Finish loading, empty, and error states**

Use layout-matching skeletons, focused empty-state actions, inline validation below labeled fields, and contextual retry actions. Toasts are allowed only for transient confirmations.

- [ ] **Step 4: Audit visible French copy mechanically**

Run:

```bash
rg -n "—|–|TODO|TBD|Lorem|John Doe|Jane Doe|Acme" app src
rg -n "accessibilityLabel|accessibilityRole" app src/components
```

Expected: the first command returns no visible-copy violations. Manually read every string in `src/copy/fr.ts` for grammar, singular/plural behavior, and plain wording.

- [ ] **Step 5: Run the full automated verification suite**

Run:

```bash
npm test -- --runInBand
npx tsc --noEmit
npx expo lint
npx expo-doctor
npx expo export --platform android
```

Expected: all commands succeed with no skipped business-rule suites.

- [ ] **Step 6: Build and run on a physical Android device**

Run `npx expo run:android` or the configured EAS development profile. Follow `docs/android-device-checklist.md` to verify cold and warm WhatsApp shares, shared vCard names, renamed contacts, permission revocation, capacity override, duplicate scan, blocked override, no-show blocking, airplane-mode use, Drive offline retry, restore on a cleared app install, dark appearance, 200 percent font size, TalkBack labels, and Android back navigation.

- [ ] **Step 7: Document known platform constraints**

In `README.md`, state that an ordinary WhatsApp message does not reveal its sender, background backup timing is controlled by Android, Google Drive must be exposed as a document provider, and automatic sending/blocking inside WhatsApp is not supported.

- [ ] **Step 8: Commit release-candidate cleanup**

```bash
git add app src tests docs/android-device-checklist.md README.md
git commit -m "test: verify PartyPlanner MVP workflows"
```

## Final Review Gate

Before calling the MVP complete:

1. Compare every acceptance criterion in the spec against Tasks 1-11.
2. Confirm no phone, name, QR token, or backup body appears in production logs.
3. Confirm generated Android manifest contains the intended share filters only once.
4. Confirm all database mutation entry points schedule backup without coupling mutation success to cloud success.
5. Confirm contact permission denial and backup opt-out still permit the complete local event workflow.
6. Confirm QR and entry-number check-in use the same service and result states.
7. Confirm physical-device evidence is recorded in `docs/android-device-checklist.md`.
