# Cairn Browser for iPhone

A small iPhone browser that carries your Cairn spaces with you. It reads the spaces, pinned tabs, folders and favorites your Mac writes to iCloud Drive, and keeps a separate login per account, so the School space on the phone signs in to the school account. It only reads the Mac's files; it never writes them. The plan and the reasons behind it are in [docs/mobile.md](../docs/mobile.md).

## Layout

- `CairnKit/`: a Swift package that reads `setup.json` and `library.json` exactly as the Mac does (`readSetup`, `readLibrary`, `resolveInput`, routes, timetables and citations in `src/shared`). No UI, so its tests run on a Mac with `swift test`.
- `CairnKit/Tests/CairnKitTests/Fixtures/`: written by the Mac app's own code in `test/ios-contract.test.ts`. If a format changes, that test fails until the fixtures are regenerated, and the Swift tests then check the phone still agrees.
- `Cairn/`: the SwiftUI app (iOS 17+, no third-party code). Xcode picks up every file in the folder, so adding one needs no project edit.
- `Cairn/Scripts/`: the page scripts for citations and reader mode, copied from the Mac's by `test/ios-contract.test.ts`. They run in Cairn's own content world.
- `Cairn/Localizable.xcstrings`: English and Spanish. `check-strings.py` (run in CI) fails when a string has no Spanish.

## Build and test

```sh
cd ios/CairnKit && swift test
cd ios && xcodebuild -project Cairn.xcodeproj -scheme Cairn \
  -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
```

After changing the Mac's file formats:

```sh
UPDATE_FIXTURES=1 npx vitest run test/ios-contract.test.ts
cd ios/CairnKit && swift test
```

UI tests (`CairnUITests/`) tap through the app in a simulator. They run in CI (`.github/workflows/ci.yml`), not on the owner's Mac: a simulator touching files can raise macOS permission prompts there. To check the real filter lists compile in WebKit:

```sh
mkdir lists && curl -o lists/easylist.txt https://easylist.to/easylist/easylist.txt \
  && curl -o lists/easyprivacy.txt https://easylist.to/easylist/easyprivacy.txt
CAIRN_FILTER_LISTS=$PWD/lists swift test --package-path ios/CairnKit --filter testWebKitCompilesRealLists
```

## Running it

On your own iPhone: open `ios/Cairn.xcodeproj` in Xcode, pick your Apple ID under Signing & Capabilities (a free one works for your own phone), plug the phone in and press Run.

Debug builds take two launch arguments, used for screenshots in a simulator booted with `xcrun simctl boot` (no Simulator window):

- `-CairnDemoFolder /path/to/folder` reads that folder in place of iCloud Drive/Cairn.
- `-CairnDemoOpen <address>` opens a page on launch.
- `-CairnNoSchedule YES` turns timetables off, so UI tests don't change space with the time of day.
