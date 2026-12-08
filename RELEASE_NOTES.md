Cairn is a calm, local-only browser in the spirit of Arc. Its whole shape (layout, behaviour, theme) lives in one readable Setup file.

**Coming from Arc?** Arc stops working on December 22, 2026. Cairn imports your spaces, pinned tabs, folders, favorites, open tabs and site icons straight from Arc's own files, without Arc running. Before the 22nd, also export your passwords from `arc://password-manager/settings` into a password manager you keep.

### Install (macOS, Apple Silicon)

1. Download `Cairn-<version>-arm64.dmg` below and drag Cairn to Applications.
2. Open it. macOS will say it can't verify the developer, because this preview isn't signed with an Apple Developer ID yet.
3. Go to **System Settings → Privacy & Security**, scroll down, and click **Open Anyway** next to Cairn. You only do this once.

`SHA256SUMS.txt` lists the checksums of the files.

### Built in

- **Ads and trackers are blocked**, using Ghostery's open-source engine and filter lists. If a site breaks, turn it off for that site with a site rule (`"ads": false`) or everywhere in Settings.
- **Netflix, Spotify and other protected video play**, using the Widevine module Google provides to browsers. Cairn downloads it the first time you open it.

### Not in this preview

Passwords, history, extensions (password managers), passkeys (until Cairn is signed; choose "Try another way" when signing in to Google), Peek and split view. No account, telemetry or sync: Cairn sends nothing about you.

Found a problem? Open an issue: https://github.com/manavpurswani/cairn-browser/issues
