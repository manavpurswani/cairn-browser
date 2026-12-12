# Cairn Browser for Android

A small Android browser that carries your Cairn spaces with you. It reads the Setup and the spaces, pinned tabs, folders and favorites your computer writes, and keeps a separate login per account, so the School space on the phone signs in to the school account. It only reads the computer's files; it never writes them. The plan behind it is in [docs/mobile.md](../docs/mobile.md).

It runs on GeckoView, Firefox's engine for Android apps, because Android's own WebView can't keep separate cookies per space or run a real ad blocker.

## Where it gets your spaces

- **Google Drive (the usual way).** On the computer, turn on **Sync through Google Drive** in Setup and settings. On the phone, choose **Use Google Drive** and the same Google account. Both apps use Drive's hidden app-data folder (`drive.appdata`), so Cairn sees only its own two files and none of yours, and nothing goes through a Cairn server.
- **A synced folder.** If you already sync a folder to the phone (Syncthing, Dropbox, OneDrive, or iCloud Drive's Cairn folder copied over), pick it, or the `Cairn` folder inside it. The phone reads `setup.json` and `library.json` from there.
- **Phone only.** Start with one empty space and no computer.

## Layout

- `core/`: plain Kotlin that reads `setup.json` and `library.json` exactly as the desktop does, plus address resolving, routes, timetables and citations. Its tests run on any JVM against the same fixtures as the iPhone app (`ios/CairnKit/Tests/CairnKitTests/Fixtures/`, written by the desktop's own code in `test/ios-contract.test.ts`).
- `app/`: the Compose app (Android 8 and later). `Cairn.kt` holds the state, `Tabs.kt` the GeckoView sessions, `Sync.kt` Drive and the folder, `ui/` the screens.
- `extension/`: the app's built-in WebExtension, in TypeScript: Ghostery's ad and tracker blocker, cosmetic filtering, and the desktop's page-meta script for citations. `node scripts/android-extension.mjs` builds it into `app/src/main/assets/extension/`, which is committed so the Android build needs no Node. `test/android-extension.test.ts` fails when the built copy is out of date.
- `app/src/main/res/values*/strings.xml`: English and Spanish.

## Build and test

```sh
cd android
./gradlew :core:test                      # the file readers, on the JVM
./gradlew :app:assembleDebug              # every ABI; add -Pcairn.abi=arm64-v8a for one
./gradlew :app:lintDebug
./gradlew :app:connectedDebugAndroidTest  # needs an emulator or phone
```

CI (`.github/workflows/ci.yml`) runs all four, with the UI tests on an x86_64 emulator. The UI tests serve their own pages from `127.0.0.1`, so they need no network.

Release builds are signed when `CAIRN_ANDROID_KEYSTORE`, `CAIRN_ANDROID_KEYSTORE_PASSWORD`, `CAIRN_ANDROID_KEY_ALIAS` and `CAIRN_ANDROID_KEY_PASSWORD` are set.

## Google sign-in

Drive needs two OAuth clients in one Google Cloud project, both with the `drive.appdata` scope on the consent screen:

- **Android**, for package `com.cairnbrowser.android` and the SHA-1 of the signing key (debug and release each need their own). The app finds it by package and signature, so there's nothing to put in the code.
- **Desktop app**, whose id and secret go into the `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` repository secrets for release builds of the desktop app. A desktop build without them shows Drive sync as unavailable.

## Running it

On your own phone: turn on USB debugging, plug it in, and run `./gradlew :app:installDebug`.

Debug builds read four intent extras, used by the UI tests:

- `cairn.reset` (boolean) clears everything.
- `cairn.setup` and `cairn.library` (strings) load those files' text as if they came from the computer.
- `cairn.phoneOnly` (boolean) skips the welcome screen.
