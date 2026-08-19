# Google Cloud setup for internal backup

PartyPlanner stores backups in the signed-in user's hidden Google Drive App Data area. The APK can remain private and sideloaded, but Google still requires an OAuth project that identifies the Android package and its signing certificate.

## Create the project

1. Open Google Cloud Console and create a project for PartyPlanner.
2. Enable **Google Drive API** for the project.
3. Open **Google Auth Platform** and configure the app for **External** users because the account is a personal Gmail account.
4. Add your Gmail account as a test user while configuring the integration.
5. Before relying on daily automatic backup, publish the consent configuration to production. Leaving an external project in temporary testing mode can cause authorization to expire and force repeated sign-in.

The app requests only `https://www.googleapis.com/auth/drive.appdata`. It cannot browse or modify the user's ordinary Drive files.

## Register the Android APK

The OAuth identity must match both of these values:

- Package: `com.imnibis.partyplanner`
- SHA-1: the certificate used to sign the installed APK

Get the current fingerprints with:

```bash
cd android
./gradlew signingReport
```

Create an **Android OAuth client** for every signing certificate actually used for installation. The debug fingerprint and a later private release-key fingerprint are different; register both if both APK types will be installed.

No Play Store listing is required.

## Create the client identifier used by the app

Create an OAuth client of type **Web application** in the same project. PartyPlanner uses its public client identifier to configure Google authorization; it does not embed a client secret.

Copy `.env.example` to `.env.local` and set:

```bash
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=your-client-id.apps.googleusercontent.com
```

Environment files are ignored by Git. Rebuild the native APK after changing OAuth clients or signing configuration:

```bash
npm run android:build
```

## Verify before trusting recovery

1. Install the APK signed by a registered certificate.
2. Complete onboarding and choose the intended Gmail account.
3. Create an event and confirm Settings reports a successful backup.
4. Uninstall PartyPlanner, reinstall the same signed APK, and sign into the same Gmail account.
5. Confirm the event restores automatically before recording recovery as verified.

Never commit OAuth secret JSON, access tokens, refresh tokens, or a private signing key.
