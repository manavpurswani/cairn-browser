Cairn Browser is a calm, local-only browser. Its whole shape (layout, behaviour, theme) lives in one readable Setup file.

### Install

**macOS**

1. Download `Cairn-mac-arm64.dmg` for a Mac with Apple silicon (M1 or later), or `Cairn-mac-x64.dmg` for an Intel Mac. Apple menu → About This Mac shows which one you have: a "Chip" line means Apple silicon, a "Processor" line means Intel. Open it and drag Cairn to Applications.
2. Open it. macOS will say it can't verify the developer, because this preview isn't signed with an Apple Developer ID yet.
3. Go to **System Settings → Privacy & Security**, scroll down, and click **Open Anyway** next to Cairn. You only do this once.
4. macOS then asks for your keychain password so Cairn can read the key that encrypts your cookies. Type your Mac login password and choose **Always Allow**. Until Cairn is signed, this happens again after each update.

**Windows:** run `Cairn-win-x64.exe` (64-bit Windows 10 and 11). The installer isn't code-signed yet, so Windows says it protected your PC: click **More info**, then **Run anyway**. To take your spaces to a phone, turn on Sync through Google Drive in Settings.

**Linux:** use the `.deb` on Ubuntu and Debian. The `.AppImage` is for other distributions; on Ubuntu 24.04 and later it won't start, because Ubuntu restricts the sandbox it needs. Don't run it with `--no-sandbox`, which turns off the sandbox that keeps websites away from your computer.

`SHA256SUMS.txt` lists the checksums of the files.

### What's in it

- Spaces, pinned tabs, folders and favorites; unpinned tabs tidy themselves into an archive, fading a little as their time runs out.
- Links open under the tab they came from, and three or more tabs from one site gather into a stack. Each space shows the Google account it's signed in as and when its scheduled time ends; spaces sit in a rail along the sidebar's edge and favorites in a dock with unread counts.
- A Library in the rail holds your downloads (kept across restarts), captures and the archive; drag files out into other apps. Turn on screenshots there and the ones you take with ⌘⇧4 (or your system's keys) show up too, copied the moment you take them. The Capture button keeps part of a page.
- ⌘S hides the sidebar; it slides back when the pointer reaches that edge of the window.
- History kept only on your computer, searchable from ⌘T.
- Ads and trackers blocked (Ghostery's open-source engine and lists), with a per-site switch.
- Split view, link previews from other apps, separate logins per space, a private space (⇧⌘N), reader mode (⌥⌘R), picture-in-picture and site settings.
- Netflix, Spotify and most protected video play, using the Widevine module Google provides to browsers. Cairn downloads it the first time you open it.
- Send a site to a space and its links open there. Links from other apps open in a card where you pick the space, and so do a pinned tab's links to other sites (Peek).
- Spaces can follow a timetable, and a focus timer shuts the other spaces for 25 or 50 minutes.
- Notes over the page (⇧⌘E): a see-through notebook for the page you're reading, with pages, to-dos, quotes that link back, captures and video moments. It comes back with the page, and saves as Markdown or PDF.
- Right-click a tab to be reminded about it later, or to snooze it out of the sidebar until a time you pick.
- Watch part of a page and get a notification when it changes. Text you type into a page is kept for a week in case the tab closes before you send it (never from password or card fields).
- Find in all tabs (⇧⌘F), go back to where you'd read to on long pages, see what's new on pages you pin or watch, send a tab to your phone, and turn off site notifications per space.
- Copy a citation (APA, MLA or Chicago), copy a link to the text you've selected, click links from the keyboard (⌘J), duplicate a tab with its history (⇧⌘D), and change any shortcut in Settings.
- Extensions from the Chrome Web Store, as a preview you turn on in Settings. Cairn checks Google's signature on each one before installing it. Many popular ones work, such as Dark Reader, Bitwarden, Proton Pass and Grammarly; some, like 1Password and LastPass, don't yet. On Linux, extensions can't add right-click items yet.
- JSON opens as a tree; type "localhost" in ⌘T to find your dev servers.
- Text size per space, a large layout, a high-contrast theme, and optional sync through iCloud Drive or Google Drive.
- Reorder spaces by dragging them in the rail. Swipe two fingers on the sidebar to switch spaces, or on a page to go back and forward.
- Updates: on Windows and the Linux AppImage, Cairn downloads a new version in the background and installs it when you restart. On the Mac and the .deb, the sidebar says when one is out and links to it. You can turn this off in Settings.

### Switching browsers

**Import from another browser** (first run, or Settings) brings over bookmarks and history from Chrome, Brave, Edge, Vivaldi, Opera, Firefox and Safari, and spaces, tabs and history from Arc. Cairn only reads the other browser's files.

Arc stopped opening on December 22, 2026, but its files stay on your computer. Cairn reads them from disk without Arc running: spaces, pinned tabs, folders, favorites, history, Air Traffic Control rules, the archive, and the bookmarks Arc kept outside its sidebar. It lists the Chrome Web Store extensions Arc had, to add again one by one, and can save Arc's passwords to a file for Apple's Passwords app or your password manager, then put that file in the Trash. If you choose, it also brings over your sign-ins, so pinned tabs open signed in: Arc's cookies go straight into the Cairn account each Arc profile's spaces use, and nowhere else.

Arc's keys work too: ⌥⌘← and ⌥⌘→ (Ctrl+Alt+← → on Windows) for the next and previous space, ⌃1 to ⌃9 (Alt+1 to Alt+9 on Windows) to jump to one, ⌥⌘↑ ↓ or Ctrl+Tab for tabs, and ⌘⇧K to clear the unpinned tabs into the archive.

**Find on the page first.** ⌘F (Ctrl+F) goes to the page before Cairn: Google Docs, Sheets and Slides open their own find, and Cairn's find bar opens everywhere else. The same goes for ⇧⌘C (word count in Docs) and ⌘[ ⌘] (indent), and in Docs, Sheets and Slides for ⇧⌘E (centre) and ⌘D (fill down), and ⇧⌘V pastes without formatting, as in Chrome. Arc is a trademark of The Browser Company; Cairn isn't affiliated with it.

### Not in this preview

Saved passwords, passkeys (until Cairn is signed: choose "Try another way" when signing in to Google), and code signing on Windows. No account or telemetry: Cairn sends nothing about you. Google Drive sync only uses a hidden folder of its own in your Drive.

Found a problem? Open an issue on this repository.
