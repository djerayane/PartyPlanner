# PartyPlanner

Android-first Expo application for planning events and their attendees.

## Foundation

Generated from the current stable TypeScript Expo Router scaffold using Expo SDK 57 (`expo` `~57.0.14`).

```bash
npm start
npm test
```

## Lancer sur Android

PartyPlanner utilise du code Android natif et ne peut donc pas fonctionner dans Expo Go.
Avec un téléphone connecté en USB et visible par `adb devices`, lancez :

```bash
npm run android
```

Cette commande compile et installe l’application PartyPlanner sur le téléphone. La première
compilation est plus longue. Pour les lancements suivants, si l’application est déjà installée
et que le code natif n’a pas changé, démarrez seulement Metro avec :

```bash
npm run android:metro
```

Automatic backup requires a one-time Google OAuth project even for a private,
sideloaded APK. Follow [docs/google-cloud-setup.md](docs/google-cloud-setup.md)
before testing sign-in or reinstall recovery.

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
- Google Drive backup uses the signed-in account's hidden App Data area. PartyPlanner cannot browse ordinary Drive files.
- PartyPlanner cannot send messages automatically or block people inside WhatsApp. Every outbound share and every WhatsApp action remains manual.
