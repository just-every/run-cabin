# Cabin Cleaner for Android

Cabin Cleaner is a single-screen app for assigned turnovers. It connects to an existing Cabin installation and uses the same team invitations, property grants and completion rules as the browser.

## Build and install

Use Android Studio or JDK 17+, Gradle 8.10.2, Android SDK Platform 35 and Android SDK Build Tools 34.0.0. With `ANDROID_HOME` set, build from the Cabin checkout:

```sh
gradle -p android assembleDebug
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

For a release APK, open `android/` in Android Studio and generate a signed APK with your distribution key. The app runs on Android 9 and later. The installation needs HTTPS and Cabin email-link sign-in.

## Mark a turnover ready

1. Have the installation owner invite you as a cleaner and grant access to the home and turnover completion. Enter the installation’s HTTPS address in Cabin Cleaner.
2. Copy your invitation link from your email and paste it into Cabin Cleaner, then tap **Confirm sign-in**. After accepting your invitation, you can request a fresh link from the same screen.
3. Open a turnover under **To do**. After checkout, tick every item, add a note and take the required number of photos. Tap **Mark ready**.
4. The manager can open the job and its photos under **Turnovers → Recently ready**. If the job changes while you’re working, tap **Refresh job** and review the latest checklist before sending.

The app needs an active connection. Sign-in and unfinished checklists stay in app memory. Camera originals are removed after capture, and evidence is uploaded when you mark the job ready.

## Run the emulator test

Start an Android 11 (API 30) AOSP emulator with an emulated rear camera and an unlocked screen. If you have multiple devices connected, set `ANDROID_SERIAL` to the emulator. The test uses the built debug APK, the repository’s Node version and its installed dependencies:

```sh
node --test tests/android-cleaner.test.mjs
```

The test starts an isolated Cabin with the normal Worker routes and a local mail outbox, uses ADB to forward the debug app’s loopback traffic, and takes and submits a photo using the emulator’s camera. It then checks the manager’s turnover page and private photo route and signs in as a second cleaner to check access and offboarding.
