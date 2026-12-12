Cairn is a calm, local-only browser. Its whole shape (layout, behaviour, theme) lives in one readable Setup file.

### Install

**macOS (Apple Silicon)**

1. Download `Cairn-mac-arm64.dmg` below and drag Cairn to Applications.
2. Open it. macOS will say it can't verify the developer, because this preview isn't signed with an Apple Developer ID yet.
3. Go to **System Settings → Privacy & Security**, scroll down, and click **Open Anyway** next to Cairn. You only do this once.
4. macOS then asks for your keychain password so Cairn can read the key that encrypts your cookies. Type your Mac login password and choose **Always Allow**. Until Cairn is signed, this happens again after each update.

**Linux:** the `.deb` is recommended. The `.AppImage` may need `--no-sandbox` on Ubuntu 24.04 and later.

`SHA256SUMS.txt` lists the checksums of the files.

### What's in it

- Spaces, pinned tabs, folders and favorites; today's tabs tidy themselves into an archive.
- History kept only on your computer, searchable from ⌘T.
- Ads and trackers blocked (Ghostery's open-source engine and lists), with a per-site switch.
- Split view, link previews from other apps, separate logins per space, a private space (⇧⌘N), reader mode (⌥⌘R), picture-in-picture, a downloads list and site settings.
- Netflix, Spotify and most protected video play, using the Widevine module Google provides to browsers. Cairn downloads it the first time you open it.
- Send a site to a space and its links open there. Links from other apps open in a card where you pick the space.
- Spaces can follow a timetable, and a focus timer shuts the other spaces for 25 or 50 minutes.
- Copy a citation (APA or MLA), click links from the keyboard (⌘J), and change any shortcut in Settings.
- JSON opens as a tree; type "localhost" in ⌘T to find your dev servers.
- Text size per space, a large layout, a high-contrast theme, and optional sync through iCloud Drive.
- Reorder spaces by dragging their icons, and swipe the sidebar with two fingers to switch spaces.
- When a newer version is out, the sidebar says so and links to the download. Preview builds can't update themselves yet. You can turn the check off in Settings.

### Switching browsers

**Import from another browser** (first run, or Settings) brings over bookmarks and history from Chrome, Brave, Edge, Vivaldi, Opera, Firefox and Safari, and spaces, tabs and history from Arc. Cairn only reads the other browser's files.

Arc stops working on December 22, 2026. Before then, also export your Arc passwords from `arc://password-manager/settings` into a password manager you keep; Cairn walks you through it after the import. Arc is a trademark of The Browser Company; Cairn isn't affiliated with it.

### Not in this preview

Passwords and browser extensions, passkeys (until Cairn is signed: choose "Try another way" when signing in to Google), Intel Macs and Windows. No account or telemetry: Cairn sends nothing about you.

Found a problem? Open an issue on this repository.
