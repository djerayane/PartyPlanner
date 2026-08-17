# PartyPlanner MVP Design

## Product goal

PartyPlanner is an Android-first Expo application for a non-technical event organizer who currently manages registrations through WhatsApp. It must make guest registration and event check-in reliable while keeping every record on one phone.

The first release is a single-user, single-device, offline-first product. It has no accounts, backend, cloud synchronization, waitlist, or silent WhatsApp automation.

## Product language and design direction

All interface copy, validation, system explanations, and prepared WhatsApp messages are in French.

Design read: an accessibility-first native product for a non-technical organizer, using familiar Android interaction patterns, large forgiving controls, and calm visual hierarchy.

- `DESIGN_VARIANCE: 3`
- `MOTION_INTENSITY: 2`
- `VISUAL_DENSITY: 4`

The application uses a pale neutral background, charcoal text, and one deep-blue interactive accent. Green, orange, and red are reserved for semantic success, warning, and refusal states. Cards and controls use one consistent soft radius scale. Essential touch targets are at least 48 by 48 density-independent pixels. Important icons always have text labels. Typography respects Android font scaling. The app follows the device light or dark appearance setting.

Animation is limited to brief feedback and state transitions. No workflow depends on animation, color alone, a hidden gesture, or an unlabeled icon.

## Technical architecture

The app uses Expo, React Native, TypeScript, and Expo Router. SQLite is the local source of truth. Application services isolate persistence, phone normalization, capacity rules, QR token handling, incoming Android shares, invitation generation, and outgoing sharing from the screen components.

Receiving content from the Android share menu requires an Android `ACTION_SEND` intent filter and native integration supplied through an Expo config plugin or compatible native module. Development and production therefore use custom Expo builds rather than Expo Go. Manual paste is always available as a fallback.

No core event-management or check-in workflow requires an internet connection.

## Domain model

### Event

- Stable UUID
- Name
- Start date and time
- Optional location
- Optional maximum capacity
- Status: upcoming, active, or closed
- Created and updated timestamps

Capacity counts expected people, not registrations. Each registration contributes one primary guest plus its number of additional guests. The capacity is advisory and can be exceeded only after an explicit warning.

### Registration

- Stable UUID
- Parent event UUID
- Sequential entry number, unique within the event
- Normalized phone number
- Optional display name
- Non-negative additional-guest count
- Random QR token, unique across the local database
- Created and updated timestamps

Entry numbering starts at 1 for each event and increases transactionally. Deleted registrations do not cause old numbers to be reused. A normalized phone number is unique within an event unless a future migration explicitly changes that rule.

The QR payload contains a version marker and a random token. It does not contain a phone number, name, entry number, or other directly identifying information.

### Attendance

- Registration UUID
- Check-in timestamp
- Check-in method: QR or entry number

A registration has at most one active attendance record. Repeated scans show the original check-in time and do not create another entry. The organizer can undo an accidental check-in after confirmation.

### Blocked phone

- Normalized phone number
- Optional explanation
- Optional source event UUID
- Blocked timestamp

The blocklist applies only inside PartyPlanner. It does not block contacts in WhatsApp or Android. Adding a blocked number to a later event displays its explanation and requires an explicit override. An override does not remove the number from the blocklist.

### Settings

- Default phone country, initially selected during onboarding
- Editable French invitation message template
- Editable French block-explanation message template

The default country is used to interpret local phone formats. The app stores and compares normalized international numbers while displaying a readable local format when possible.

## Primary registration flow

1. In WhatsApp, the organizer shares a message or contact through Android's Share menu and selects PartyPlanner.
2. PartyPlanner extracts plausible phone numbers from the shared content.
3. If one number is found, the registration form opens with it prefilled. If several are found, the organizer chooses one. If none is found, the phone field is focused and ready for paste or typing.
4. The organizer selects an event, verifies or adds an optional name, and chooses the number of additional guests.
5. The app validates the number, checks for an existing registration, checks the internal blocklist, and calculates the resulting event attendance total.
6. A duplicate opens the existing registration instead of silently creating another. A blocked number requires an override. A capacity overrun requires a separate, highly visible confirmation showing both the proposed total and the configured limit.
7. SQLite transactionally creates the registration, assigns the next entry number, and stores a random QR token.
8. PartyPlanner renders a compact invitation image containing the event name, entry number, total party size, and QR code.
9. The Android share sheet opens with the image and a prepared French message. The organizer chooses the WhatsApp conversation and taps Send.
10. Canceling the outgoing share does not roll back registration. The invitation remains available through a Resend action.

The manual Add guest action follows the same flow beginning at phone entry.

## Event and capacity flows

The home screen lists upcoming events first. Each event summary shows its name, date, expected-person count, checked-in-person count, and optional capacity. The primary action is `Créer un événement`.

Event creation asks for a name, date and time, optional location, and optional maximum capacity. Labels appear above inputs, with contextual validation below them.

An event's main screen gives three prominent actions:

- `Ajouter un invité`
- `Scanner un QR`
- `Saisir un numéro`

The current capacity state uses direct copy such as `46 personnes prévues sur 50`. Near-capacity presentation is prominent without blocking work. If a registration would exceed the limit, a full-screen warning states the resulting total and limit, such as `Cette inscription porterait le total à 52 personnes pour une limite de 50.` The organizer chooses `Revenir` or `Ajouter quand même`. After an override, the event continues to show the over-capacity state until registrations or the limit change.

## Guest list and registration details

The guest list can be filtered by `Tous`, `Arrivés`, and `Absents`. Each row shows the entry number, display name or phone number, total party size, and attendance state. Selecting a row opens registration details.

Registration details allow the organizer to:

- Correct the optional name, phone number, or additional-guest count
- See resulting capacity changes before saving
- Resend the invitation
- Check the guest in or undo an erroneous check-in
- Remove the registration after confirmation

Editing a phone number repeats duplicate and blocklist validation. Editing party size repeats capacity validation. Entry number and QR token do not change during ordinary edits.

## Check-in

The organizer can scan a QR code with the phone camera or type an entry number. Both paths resolve to the same check-in service and result states.

- Valid and not previously used: a large success view shows the guest, entry number, and total authorized party size, then records attendance.
- Already checked in: an orange warning shows the first check-in time and offers no duplicate action.
- Unknown QR or number: a red error explains that the entry cannot be found and keeps manual entry available.
- Blocked registration: a red warning shows the block explanation. Check-in requires an explicit organizer override because registration may have been intentionally restored without unblocking the phone.

Color is supported by icons, headings, and plain-language text. Camera denial or unreadable codes route directly to entry-number input.

## Closing an event and blocklist management

Closing an event shows registrations without attendance records. The organizer may select people individually or select all no-shows. The confirmation view shows the exact number of phones to be blocked and accepts an optional shared explanation.

Confirming adds the selected normalized phone numbers to the internal blocklist and closes the event. Existing block records are updated deliberately rather than duplicated. Blocking does not send a message automatically.

The organizer can optionally prepare and share an explanation using the saved French template. Each outbound message still requires a visible Android share action and manual send. A settings screen lists blocked phones and supports reviewing, editing, and removing blocks.

## Backup and restore

Settings provide local export and restore. An export includes events, registrations, attendance, blocklist entries, and relevant settings in a versioned file format. Before invoking the share sheet, the app warns that the file contains personal data and should be stored securely.

Restore validates format and schema version before changing the database. Invalid or incompatible files leave existing data unchanged. A successful restore is atomic and reports the restored record counts.

## Loading, empty, and error states

- Initial database preparation uses a skeleton matching the home layout.
- An empty home explains how to create the first event and presents one primary action.
- An event with no registrations directs the organizer to Add guest or share from WhatsApp.
- A share with no detected number focuses a paste-ready phone input.
- A share with multiple detected numbers presents a simple selection list.
- Database write failure leaves the form content intact and offers Retry.
- Invitation rendering or outgoing sharing failure leaves the saved registration intact and exposes Resend.
- Camera permission denial explains how to grant access and keeps manual entry available.
- Restore failure is non-destructive and gives a concrete reason when available.

## Privacy and safety

Guest data stays in the app's private SQLite database unless the organizer explicitly exports a backup or shares an invitation or explanation. QR payloads do not reveal personal data. Logs and error messages must not print phone numbers or QR tokens in production.

Destructive actions require confirmation. Capacity overrides, blocklist overrides, and blocked check-in overrides are explicit and auditable in the immediate UI. The app never claims to send or block something in WhatsApp automatically.

## Testing strategy

Unit tests cover:

- Phone normalization and equivalent-number comparison
- Per-event sequential numbering and concurrency safety
- Duplicate registration detection
- Additional-guest totals
- Capacity calculations, warnings, and permitted overrides
- Blocklist detection and overrides
- QR payload generation and lookup without personal data
- Idempotent check-in and undo
- No-show selection and blocklist updates
- Backup validation and atomic restore behavior

Integration tests cover SQLite transactions and repository behavior. Component tests cover French validation messages, capacity warning actions, blocked-number warnings, check-in states, and persistence of a registration when invitation sharing is canceled.

Android device verification covers incoming WhatsApp text and contact shares, number extraction, outgoing QR image sharing, camera permission and scanning, offline operation, system back navigation, dark appearance, enlarged text, screen-reader labels, and restore from an exported backup.

## Explicitly excluded from the MVP

- User accounts or organizer roles
- Cloud storage or cross-device synchronization
- Multiple simultaneous check-in phones
- WhatsApp Business API integration
- Silent or automatic WhatsApp sending
- Blocking contacts inside WhatsApp or Android
- Automatic waitlists
- Web or iOS-specific share-receiver support
- Analytics requiring guest data to leave the device

## Acceptance criteria

The MVP is complete when an organizer can create a capacity-limited event, add a primary guest with optional additional guests through either Android sharing or manual entry, share a French invitation containing an entry number and QR code, check that registration in by QR or number, identify no-shows, add selected phones to an internal blocklist, and encounter clear override warnings for future blocked registrations and capacity overruns. These workflows must continue to work without network access and survive an application restart.
