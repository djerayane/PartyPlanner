# Guided onboarding and automatic Google Drive backup

## Objective

Make PartyPlanner understandable to a nontechnical organizer on first use. Replace the crowded onboarding form with a short guided sequence, enable Android contact names through an explicit permission request, replace typed event dates with native date and time controls, and fix safe-area scrolling. Replace document-folder backup with automatic, hidden Google Drive backup and recovery.

The Android app remains an internally distributed, sideloaded application. It is not required to be published through Google Play.

## Experience principles

- Present one decision per onboarding screen.
- Use concise French copy, large touch targets, strong contrast, and a single primary action.
- Keep technical concepts such as folders, files, revisions, OAuth scopes, and backup generations out of the interface.
- Preserve full local functionality when contacts, network access, or Google authorization are unavailable.
- Never risk silently replacing newer data with an older phone's data.

## Guided onboarding

Onboarding is a four-step flow with a visible progress indicator and persistent bottom navigation. Each step is independently scrollable and must remain usable with gesture navigation, display cutouts, the software keyboard, and 200 percent font scaling.

### Welcome

The first screen briefly explains that PartyPlanner creates events, registers guests, and checks people in. Its only primary action is `Commencer`.

### Phone region

The second screen explains that the region is used to understand locally formatted phone numbers. It shows France, Belgium, Switzerland, and Luxembourg as large radio choices. France is selected by default. `Continuer` saves the in-memory selection and advances.

### Contact names

The third screen explains that PartyPlanner can display the names already associated with guest phone numbers on the device. `Autoriser les contacts` immediately requests Android contact permission.

When permission is granted, contact lookup is enabled by default and the screen confirms success. When it is denied or cancelled, registration by phone remains fully available and the screen offers a clear continue action. `Continuer sans les contacts` remains available before the request. Permission can be enabled later from Settings.

PartyPlanner reads contacts locally. It does not upload the address book or include live Android contact data in the backup.

### Automatic backup

The fourth screen describes automatic recovery in plain language. `Continuer avec Google` opens the native Google account chooser and requests only the authorization needed for PartyPlanner's hidden Drive application-data area.

After authorization, PartyPlanner checks Drive before enabling uploads:

- If the Drive area has no PartyPlanner backup, the app completes onboarding and creates the initial backup.
- If it contains a valid backup and the local installation has no meaningful user data, the app restores it automatically, shows a short success summary, and completes onboarding.
- If it contains a backup and meaningful local user data also exists, the app pauses synchronization and presents a recovery choice instead of overwriting either copy.
- If authorization, Drive access, or network access fails, local use remains available and the user can retry or choose `Configurer plus tard`.

No folder picker is shown. The normal path does not expose backup files or ask the user where to store them.

## Google authorization and deployment

PartyPlanner uses native Google authorization for the Android package `com.imnibis.partyplanner` and requests the Drive `appDataFolder` scope. A free Google Cloud project, OAuth consent configuration for personal Google accounts, and an Android OAuth client are required even though the APK is only distributed internally.

The OAuth client must be registered against the package name and the SHA-1 fingerprints of every certificate used to sign distributed APKs. The consent configuration must support durable authorization; a temporary testing configuration that causes authorization to expire repeatedly is not acceptable for automatic backup.

OAuth client identifiers and signing fingerprints are deployment configuration. Access and refresh credentials are stored using Android-protected credential storage and are never written to SQLite, logs, or backup JSON.

## Drive storage model

The hidden Drive application-data area contains:

- one current backup;
- up to five recent recovery generations;
- minimal metadata needed for safe synchronization, including format version, logical generation, installation identifier, creation time, and content integrity information.

The existing versioned JSON backup envelope remains the portable data payload. Drive-specific metadata wraps or accompanies it without weakening the current validation rules.

Before upload, the client reads the remote metadata and compares the expected Drive revision and logical generation. A write succeeds only when the remote state still matches what the client observed. This prevents a stale or second device from silently replacing newer data.

The design assumes one active phone per Google account but supports replacement after loss or theft. If two installations become active concurrently, the stale installation enters a conflict state and stops automatic writes until the user resolves it.

## Backup lifecycle

Local SQLite remains the source of truth while the app is in use. Repository mutations mark a backup generation pending as they do today. The backup coordinator debounces foreground changes, retries failures, and participates in Android background scheduling.

Backup proceeds as follows:

1. Export and validate a complete versioned backup from a consistent local snapshot.
2. Read current Drive metadata and confirm that the installation is allowed to advance it.
3. Upload a new recovery generation.
4. Atomically promote its metadata as the current generation using Drive revision preconditions.
5. Retain the newest five recoveries and delete older PartyPlanner generations.
6. Persist success state locally only after Drive confirms the write.

Offline operation never blocks local mutations. Pending work resumes when authorization and connectivity return.

## Restore safety

Automatic restore happens only on an installation with no meaningful local user data. The downloaded envelope is fully parsed, normalized, and validated before repository mutation begins. Restore remains transactional; malformed, incompatible, truncated, or unauthorized content leaves local data unchanged.

If local data exists, PartyPlanner does not guess. It shows the remote backup date and local-data warning, then offers explicit recovery actions. No background upload runs while this conflict is unresolved.

Disconnecting Google stops future synchronization without deleting local data. The hidden Drive backup is retained unless the user separately confirms permanent deletion.

## Error states

The interface distinguishes:

- offline or temporarily unavailable Drive service;
- Google authorization cancelled;
- authorization revoked or expired;
- account changed;
- invalid or incompatible remote backup;
- Drive quota or upload failure;
- stale-device or concurrent-device conflict.

Every state uses plain-language French copy, preserves local data, and offers the narrowest relevant action such as retrying, signing in again, or resolving a conflict. Technical exception text is never displayed.

## Settings

The existing document-folder controls are replaced by a Google backup panel showing the connected account, backup state, and last successful time. Available actions are `Sauvegarder maintenant`, `Se reconnecter` when required, `Changer de compte`, `Désactiver la sauvegarde`, and a separately confirmed destructive action to delete the hidden cloud backup.

Manual restore-file selection and persisted Android document-tree permission management are removed from the normal interface and service boundary.

## Event date and time

The event creation form replaces the editable date string with a large pressable control displaying a localized date and time. Pressing it opens Android's native date dialog followed by its native time dialog. The chosen local wall time is converted to an ISO instant only when the event is saved.

The control defaults to a sensible future time, remains accessible by label and value, and returns to the form without losing other fields when either dialog is cancelled. Legacy ISO parsing may remain only where needed for previously persisted drafts; users are never asked to type a date format.

## Safe areas and scrolling

The shared `Screen` component becomes the single owner of content insets. It applies safe-area values explicitly and avoids combining them with automatic adjustments that double-count or omit edges.

Scrollable screens receive reliable top and bottom content padding, keyboard-aware behavior, and enough trailing space for the final control to scroll above Android gesture navigation. Non-scrolling screens receive the same horizontal and safe-edge rules. Insets are added to design spacing rather than replacing it, and the content remains centered at the existing maximum width on large displays.

## Component boundaries

- The onboarding route coordinates step state and completion but delegates each decision to a focused step component.
- A Google authorization adapter owns sign-in, sign-out, credential retrieval, and account identity.
- A Drive App Data destination owns Drive file discovery, conditional upload, download, retention, and deletion.
- The backup coordinator owns scheduling, generations, conflict detection, and status publication while depending on destination interfaces rather than Google SDK details.
- The backup formatter continues to own serialization and strict validation.
- The shared screen container owns inset and scrolling behavior.
- The event date-time control owns native dialog sequencing and localized presentation.

These boundaries keep Google integration testable without network access and prevent screen components from handling tokens or Drive requests.

## Migration

Existing installations may have a persisted document-tree backup location. An update does not delete that folder or its files. The app stops scheduling new document-tree writes after the Google migration is accepted, releases obsolete Android grants where safe, and explains that the previous folder copy is no longer updated.

On first launch after the update, an existing user can connect Google from Settings. Their current local database becomes the first Drive backup unless Drive already contains a newer PartyPlanner backup, in which case the normal conflict rules apply.

## Verification

Automated tests cover:

- navigation and state retention across all onboarding steps;
- default country selection and alternative regions;
- contact permission grant, denial, cancellation, and later enablement;
- Google authorization success, cancellation, revocation, and account changes;
- first backup creation and recovery retention;
- automatic restore on a fresh empty installation;
- refusal to overwrite meaningful local data automatically;
- invalid backup rollback and incompatible-version handling;
- offline mutation followed by retry;
- Drive revision and logical-generation conflicts;
- native date selection, time selection, cancellation, and ISO persistence;
- explicit safe-area padding, complete scrolling, keyboard interaction, and enlarged text.

Physical Android verification covers sideloaded Google account authorization, reinstall recovery, background retry, contact permission, native date and time dialogs, gesture navigation, display cutouts, dark appearance, TalkBack, and 200 percent font scaling.

## Success criteria

The change is complete when a first-time nontechnical organizer can finish the four short onboarding screens without choosing a file or folder; contact names become active immediately when permission is granted; a Google-authorized installation backs up to hidden Drive App Data; a replacement empty phone restores automatically after the same account signs in; stale phones cannot silently overwrite newer data; event dates require no typing; and every onboarding and form action remains fully reachable within Android safe areas at enlarged text sizes.
