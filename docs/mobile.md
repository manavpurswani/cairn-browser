# Cairn Browser for iPhone and Android: plan

Status: version 1 built 2026-12-12 in `ios/` (see `ios/README.md`). It reads the Mac's files, with contract tests against the Mac's own code, and has what the Mac has where a phone can do it:
- spaces you swipe between, with favorites, pinned tabs, folders and phone-only tabs;
- one cookie store per account, with a sign-in prompt for accounts not used on the phone yet;
- the Setup's theme (mode, accent, font, density, contrast, corners), search engine, site rules (CSS, zoom, ads let through), history and archive settings;
- routes and timetables;
- ad and tracker blocking;
- reader mode, find on page, APA and MLA citations, text size, desktop site;
- private tabs;
- history with address-bar suggestions, plus search suggestions when the Setup turns them on;
- archiving of unused tabs;
- long-press to open a link in another space;
- sign-in pop-ups and downloads;
- hardware keyboard shortcuts;
- Spanish;
- UI tests in CI.

**Android:** version 1 built 2026-12-12 in `android/` (see `android/README.md`), with the same list, on GeckoView. It reads the computer's files from Google Drive's hidden app-data folder (the desktop's **Sync through Google Drive**, on Mac, Windows and Linux) or from a synced folder the user picks. Its file readers are tested against the same fixtures as the iPhone's, and its UI tests run on an emulator in CI.

Still to decide before the App Store: the name and listing, an iPhone section in the privacy policy, the signing account, and whether to ask Apple for the default-browser entitlement (`com.apple.developer.web-browser`), without which Cairn can't be chosen as the iPhone's default browser.

## What it is

A small iPhone browser that carries your Cairn spaces with you. It reads the spaces, pinned tabs, folders and favorites your Mac already writes to iCloud Drive, and keeps a separate login per space, so the School space on your phone is signed in to the school Google account like it is on the Mac. No Cairn account and no Cairn server, the same promise as the desktop app.

## Constraints that shape it

- **WebKit only.** Outside the EU every iPhone browser must use WebKit, so this is a native Swift app with `WKWebView`, not a port of the Electron app. Nothing from `src/` runs on the phone; only the data format is shared.
- **No Widevine.** Netflix doesn't play in any mobile browser, Safari included, so nothing is lost. Spotify and YouTube web work as in Safari.
- **App Store.** It ships through the App Store, so it needs the Apple Developer account and App Review. "Cairn" is almost certainly taken there by the hiking app, so the listing name is "Cairn Browser" or similar; decide before submission.
- **iOS 17 or later**, for separate per-space cookie stores (`WKWebsiteDataStore(forIdentifier:)`).

## The data contract (shared with the Mac app)

The Mac app writes two files when iCloud sync is on (`src/main/sync.ts`):

- `iCloud Drive/Cairn/setup.json`: the Setup (`src/shared/setup.ts`, versioned by `SETUP_VERSION`).
- `iCloud Drive/Cairn/library.json`: the library's shape from `syncedView()` (spaces, pinned tabs, folders, favorites, accounts). Unpinned tabs, history and private spaces are not in it. `mergeSynced()` in `src/shared/library.ts` is how the Mac merges a remote copy; the phone must follow the same rules once it writes back.

Rules for the phone:
1. Version 1 only reads. It never writes either file, so it can't damage a Mac's library.
2. Unknown fields are kept and ignored, never dropped, so a newer Mac app and an older phone app can coexist.
3. Any change to these formats on the Mac side gets a note in this file. `test/ios-contract.test.ts` fails when the formats change, until the fixtures in `ios/CairnKit` are regenerated.

**Getting at the folder:** the Mac writes into the ordinary iCloud Drive folder, not an app container. On the phone, the first run asks the user to pick the `Cairn` folder in the Files picker (`UIDocumentPickerViewController` for folders), then keeps a security-scoped bookmark. This needs no special entitlement and works with a free Apple ID while developing. A proper shared iCloud container (both apps reading `iCloud.<team>.cairn`) is nicer but needs both apps signed by the same Team ID, and the container belongs to that team; set it up once the long-term signing account is settled.

## Version 1 scope

- First-run: pick the iCloud `Cairn` folder, or skip and start with one empty space.
- Spaces: swipe between them, with their names, icons and tints from `library.json`.
- In each space: favorites, pinned tabs and folders (read-only), plus the phone's own "today" tabs, which stay on the phone.
- One `WKWebsiteDataStore` per Cairn account (keyed by a UUID derived from the account's partition name in `library.json`, which never changes), so the logins follow the spaces. Signing in happens once per space on the phone; cookies never move between devices.
- Address bar with search using the Setup's search engine.
- Ad and tracker blocking with `WKContentRuleList`. The Mac uses Ghostery's prebuilt lists, which iOS can't run, so the phone converts EasyList and EasyPrivacy itself (`ios/CairnKit/Sources/CairnKit/FilterList.swift`): about 114,000 request rules and 10,000 hiding rules, under WebKit's 150,000 per list, compiled in the background on first run and refreshed weekly. Scriptlets and extended selectors don't exist in WebKit, so YouTube-style anti-adblock workarounds aren't on the phone.
- Light and dark from the Setup's theme.
- Nothing leaves the phone except what any browser sends to the sites you visit and to the filter-list host.

Not in version 1: writing back to iCloud, history sync, split view, extensions, iPad layout.

## Later phases

1. **Two-way:** unpinned tabs and "send this tab to my Mac", through a third file in the same folder so the Setup and library files keep a single writer per change.
2. **iPad layout** with a real sidebar.
3. **Android:** done (see above). Before Google Play: Google's verification of the `drive.appdata` scope, and Play's closed test (12 testers for 14 days) for a new personal developer account.

## How it's built and tested

- Folder `ios/` in this repo, MIT like the rest. SwiftUI app, no third-party dependencies. Keep the Xcode project small enough to diff.
- Builds from the terminal with `xcodebuild`. Tests run in a simulator booted with `xcrun simctl boot`, without opening the Simulator window, and screenshots come from `xcrun simctl io booted screenshot`. Never pop windows on Manu's Mac.
- Running on Manu's iPhone: he opens `ios/` in Xcode once, signs in with an Apple ID (a free one works for his own phone), plugs in the phone and presses Run.
- Fixtures: copies of `setup.json` and `library.json` from the Mac app's tests, so the reader is tested against the real format.

## Open questions

- The App Store name and subtitle.
- Whether version 1 should also offer a share-sheet "Open in Cairn" action extension.
