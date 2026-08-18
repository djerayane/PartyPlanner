# PartyPlanner

Android-first Expo application for planning events and their attendees.

## Foundation

Generated from the current stable TypeScript Expo Router scaffold using Expo SDK 57 (`expo` `~57.0.14`).

```bash
npm start
npm test
```

## Verification

Run the release-candidate checks with:

```bash
npm test -- --runInBand
npx tsc --noEmit
npx expo lint
npx expo-doctor
npx expo export --platform android
```

Physical-device evidence must be recorded in [docs/android-device-checklist.md](docs/android-device-checklist.md). The checklist covers WhatsApp and vCard shares, contact permissions, QR and numeric check-in, offline use, Google Drive backup and restore, dark appearance, 200 percent font size, TalkBack, and Android Back navigation.

## Platform constraints

- An ordinary WhatsApp message does not reveal its sender to PartyPlanner. A phone number must be present in the shared content, or entered manually, before Android Contacts can provide a matching name.
- Android controls background-task timing. PartyPlanner schedules and retries backups, but cannot guarantee an exact background execution time.
- Google Drive must be exposed as a document provider in Android's system document picker. PartyPlanner does not connect directly to a Google account.
- PartyPlanner cannot send messages automatically or block people inside WhatsApp. Every outbound share and every WhatsApp action remains manual.
