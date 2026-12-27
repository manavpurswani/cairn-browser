# Cairn Browser

Cairn Browser (Cairn for short) is a free, open-source web browser for Mac, Windows and Linux, with spaces, split view and ad blocking built in. Its whole shape lives in one readable file on your computer.

Cairn has a sidebar with spaces, a command bar, favorites, pinned tabs and folders, and unpinned tabs that tidy themselves into an archive. All of it is described by a **Setup**: one JSON file you can read, edit, diff, share, fork, or keep in a synced folder. There's no account and no sync server, and Cairn sends nothing about you.

> **Status: 0.1, an early preview.** macOS (Apple silicon and Intel) first, with Windows (64-bit) and Linux builds (AppImage and .deb). It isn't signed yet, so macOS and Windows will warn you the first time you open it (see [Install](#install)).

## What's in it

- **Spaces, pinned tabs, folders and favorites**, with unpinned tabs archived after a while you choose. A tab fades a little as its time runs out, and says when it goes.
- **A sidebar that keeps its shape**: links open under the tab they came from, three or more tabs from one site gather into a stack, and the top of each space shows the Google account it's signed in as and when its scheduled time ends. Spaces sit in a rail along the edge, and favorites in a dock along the bottom with the unread counts their sites show.
- **A Library** in the rail: downloads (kept after you restart, with thumbnails), captures and the archive. Drag a file straight out into another app. Turn on **screenshots** there and the ones you take with ⌘⇧4 show up next to your captures, copied as soon as you take them. The Library's Capture button keeps part of a page.
- **The sidebar hides with ⌘S** and slides back when the pointer reaches that edge of the window, even in full screen.
- **History** kept only on your computer, searchable from the command bar, and clearable by the hour, the day or all at once.
- **Ads and trackers blocked**, with a per-site switch for the sites it breaks.
- **Split view**: two tabs side by side.
- **Link previews (Peek)**: links from other apps, and links a pinned tab or favorite opens to another site, show in a card first, which you can keep as a tab or dismiss. Right-click any link for Peek at link. Set it to any tab, or off, in Settings (`behavior.peekLinks`).
- **Separate logins per space**, so work and personal accounts stay signed in side by side.
- **A private space** (⇧⌘N) whose tabs, cookies and history are never saved.
- **Reader mode** for articles, and **picture-in-picture** when you switch away from a playing video.
- **Site settings** from the lock next to the address: permissions, ad blocking and the site's stored data.
- **Protected video** (Netflix, Spotify and most streaming sites) through Widevine.
- **Sites that know their space**: send a site to a space and its links open there, from any app.
- **A timetable** that switches spaces on its own, and a **focus timer** that shuts the other spaces for 25 or 50 minutes.
- **Notes over the page** (⌘⇧E): a see-through notebook that floats over what you're reading. Each page gets its own notebook, and it's there again when you come back. Notebooks have pages, headings and to-dos; right-click a passage to quote it with a link back, add a capture, or mark a moment in a video. Hold ⌥ to see through it. Search notes from the command bar, and save them as Markdown or PDF.
- **Remind me and Snooze**: right-click a tab to get a notification about it at a time you pick, or the next time you open its space. A snoozed tab leaves the sidebar until then.
- **Watch a page**: right-click part of a page (or use the tab's menu) and Cairn checks it every so often, and tells you when it changes.
- **Text you type is kept**: if a tab closes or crashes before you send what you wrote in it, Cairn offers it back next time you open the page. Password, card and code fields are never kept, and nothing is kept in a private space.
- **Find in all tabs** (⌘⇧F) searches the text of every open tab at once.
- **Where you left off**: open a long page again and Cairn offers to take you back to where you'd read to, and a thin line under the tab shows how far that is. On pinned tabs, favorites and watched pages it can highlight what's new since your last visit.
- **Send to phone**: with sync on, a tab sent from the menu shows up at the top of the iPhone and Android apps.
- **Quiet hours per space**: a space can turn off site notifications while you're in it.
- **Citations**: copy the page as an APA, MLA or Chicago reference, or copy a link that jumps to the text you've selected.
- **Link hints** (⌘J) to click links from the keyboard, and **shortcuts you can change** in Settings.
- **Extensions (preview)** from the Chrome Web Store, turned on in Settings. Each one's buttons sit in the sidebar. Extensions that need parts of Chrome that Cairn doesn't have yet won't work, and on Linux an extension's background can't add right-click items or open windows yet.
- **For developers**: JSON opens as a tree, and the command bar finds servers running on localhost.
- **Text size per space**, a large layout with bigger tabs, and a high-contrast theme.
- **Sync through iCloud Drive or Google Drive**, off until you turn it on. The iPhone and Android apps read your spaces from there.

## Switching from another browser

Settings, and the first-run screen, have **Import from another browser**. It lists the browsers it finds on your computer and what each can bring over. Cairn only reads the other browser's files; nothing there is changed.

- **Chrome, Brave, Edge, Vivaldi, Opera and Chromium:** bookmarks (as a space of their own, folders kept) and history, from every profile.
- **Firefox:** bookmarks and history.
- **Safari:** bookmarks and history. macOS protects Safari's files, so Cairn asks you to give it Full Disk Access first.
- **Arc:** spaces with their names, emoji and colours; pinned tabs and folders, including tabs you renamed; favorites; open tabs; site icons; history; Air Traffic Control rules that send a site to one space (they become that space's sites); the tabs Arc had archived; and the bookmarks Arc kept outside its sidebar, as a space of their own. Arc stopped opening on **December 22, 2026**, but its files stay on your computer, and Cairn reads them from disk without Arc running. It can copy Arc's sidebar files to `Documents/Arc backup <date>` first (never Arc's sign-in or key files). It also imports a list of links: Arc's old `Arc Data Export.md`, or the open tabs Arc Search on iPhone can still export.
- **Arc's passwords:** Arc can't export them anymore, but they're still in its files. Cairn can write them to a file that Apple's Passwords app or a password manager imports (macOS asks you to allow access to "Arc Safe Storage" first; on Windows no prompt). Cairn doesn't keep them, and offers to move the file to the Trash once you've imported it.
- **Arc's extensions:** after the import, Cairn lists the Chrome Web Store extensions Arc had, by name. Each one you pick comes fresh from the Web Store, with the usual question about what it can access. Nothing is copied from Arc's folder.

Arc is a trademark of The Browser Company. Cairn is an independent project, not affiliated with or endorsed by The Browser Company, and imports from Arc the way any browser imports from another.

## The Setup file

```json
{
  "setup": 1,
  "name": "Classic",
  "basedOn": "classic",
  "layout": { "sidebar": "left", "compact": false, "favorites": "grid", "address": "sidebar", "spaceSwitcher": "icons" },
  "behavior": { "archiveAfterHours": 12, "newTab": "command-bar", "restoreSession": true, "searchSuggestions": false, "blockAds": true, "history": true, "autoPip": true, "peekLinks": "pinned", "checkUpdates": true },
  "theme": { "mode": "system", "accent": "#d4573b", "radius": "soft", "density": "comfortable", "font": "system" },
  "search": { "engine": "duckduckgo" },
  "sites": [{ "match": "youtube.com", "css": "#related { display: none; }" }, { "match": "example.com", "ads": false }]
}
```

- **Every option is one of a fixed set of choices**, tested together. A value Cairn doesn't know falls back to the preset's value, and Settings shows the line it skipped and why. A hand-edited file can't put the browser in a state nobody has tried.
- **It's data, never code.** A Setup a friend sends you can rearrange and restyle your browser. It can't read your pages or your logins. Site tweaks are CSS, zoom, and turning ad blocking off for a site.
- **Edit it anywhere.** Cairn watches the file and applies changes as you save, from any editor or a sync tool.
- **See what you changed.** Settings lists every field that differs from the preset you started from, with one click back to the original.

Five presets ship with Cairn: Classic, Minimal, Student, Developer and Keyboard-only.

The file lives at `~/Library/Application Support/Cairn/setup.json` on macOS, next to `library.json` (your spaces and tabs), `prefs.json` (language and site permissions) and `history.sqlite`.

## What Cairn sends

- No account, telemetry or crash reports, and no sync unless you turn it on.
- Cairn connects to the sites you visit, and to your search engine when you search.
- Search suggestions are **off** by default. When you turn them on, what you type goes to your search engine as you type.
- It downloads two things on its own, and neither carries anything about you: the Widevine module from Google's component updater (for protected video), and the ad and tracker filter lists from Ghostery's CDN. Both are cached in your profile.
- **iCloud sync** is off by default. Turned on, it copies your Setup and spaces to a Cairn folder in your iCloud Drive; history, cookies and unpinned tabs stay on your Mac.
- **Google Drive sync** is off by default too. Turned on, you sign in with Google in your browser, and Cairn keeps the same two files in a hidden folder in your Drive that only Cairn can see. It never sees your other files. Turning it off deletes Cairn's sign-in from your computer and tells Google to forget it.
- **Extensions** are off by default. Turned on, adding one downloads it from the Chrome Web Store's servers (Cairn checks Google's signature before unpacking it), and every five hours Cairn asks those servers whether the extensions you added have updates. Those requests carry each extension's ID and version, and nothing about your browsing. What an extension itself sends is up to its maker.
- When a space is signed in to Google, Cairn asks Google which address that is (the request Chrome makes for its profile menu), to show it next to the space.
- Twice a day it asks GitHub for the latest Cairn release. On Windows and the Linux AppImage it downloads a newer one from GitHub and installs it when you restart; on the Mac and the .deb it tells you it's out. Turn this off with `behavior.checkUpdates` or in Settings.
- **Watched pages** are fetched by Cairn on their own, every 5 minutes to 12 hours as you choose, with that space's logins. Notes, kept text and reading positions stay on your computer and never sync.
- Spell-check uses your operating system's dictionary (Linux has no spell-check for now, because it would download dictionaries from Google).

## Keyboard

| | macOS | Windows / Linux |
|---|---|---|
| Command bar (new tab) | ⌘T | Ctrl+T |
| Edit the address | ⌘L | Ctrl+L |
| Close tab | ⌘W | Ctrl+W |
| Reopen closed tab | ⌘⇧T | Ctrl+Shift+T |
| New private space | ⌘⇧N | Ctrl+Shift+N |
| Reader mode | ⌥⌘R | Ctrl+Alt+R |
| Pin or unpin | ⌘D | Ctrl+D |
| Duplicate the tab | ⌘⇧D | Ctrl+Shift+D |
| Clear unpinned tabs (to the archive) | ⌘⇧K | Ctrl+Shift+K |
| Show or hide the sidebar | ⌘S | Ctrl+S |
| Find in page | ⌘F | Ctrl+F |
| Copy the page's URL | ⌘⇧C | Ctrl+Shift+C |
| Copy a citation (APA) | ⌥⇧⌘C | Ctrl+Shift+Alt+C |
| Notes over the page | ⌘⇧E | Ctrl+Shift+E |
| Find in all tabs | ⌘⇧F | Ctrl+Shift+F |
| Click a link with the keyboard | ⌘J | Ctrl+J |
| Favorites and pinned tabs 1 to 9 | ⌘1 to ⌘9 | Ctrl+1 to Ctrl+9 |
| Back or forward | ⌘[ / ⌘], or swipe two fingers on the page | Ctrl+[ / Ctrl+] |
| Next or previous space | ⌥⌘→ / ⌥⌘←, or swipe two fingers on the sidebar | Ctrl+Alt+→ / Ctrl+Alt+← |
| Space 1 to 9 | ⌃1 to ⌃9 | Alt+1 to Alt+9 on Windows |
| Move a space left or right | ⌥← / ⌥→ on its icon | Alt+← / Alt+→ on its icon |
| Setup and settings | ⌘, | Ctrl+, |

Every shortcut in the menus can be changed in Settings, under Shortcuts.

## Install

**macOS:** download `Cairn-mac-arm64.dmg` (Apple silicon, M1 or later) or `Cairn-mac-x64.dmg` (Intel) from Releases and drag Cairn to Applications. Because 0.1 isn't signed yet, the first time you open it, go to System Settings, Privacy & Security, and choose "Open Anyway".

**Windows:** download `Cairn-win-x64.exe` from Releases and run it (64-bit Windows 10 and 11). The installer isn't code-signed yet, so Windows says it protected your PC: click **More info**, then **Run anyway**. To make Cairn your default browser, use the button in Settings; Windows opens its Default apps page with Cairn listed. On Windows and Linux, sync through Google Drive to use your spaces on a phone.

**Linux:** download the `.deb` from Releases for Ubuntu and Debian, or the `.AppImage` for other distributions. On Ubuntu 24.04 and later the AppImage won't start, because Ubuntu restricts the user namespaces Chromium's sandbox needs; use the `.deb` there. Don't run Cairn with `--no-sandbox`: it turns off the sandbox that keeps websites away from your computer.

**iPhone and Android:** not in the stores yet. To build them yourself, see [ios/README.md](ios/README.md) and [android/README.md](android/README.md).

**From source (any platform):**

```sh
nvm use          # Node 22
npm install
npm run dev      # run it
npm test         # tests
npm run dist:mac # or dist:linux, dist:win
```

## How it's built

Cairn runs on [castLabs' build of Electron](https://github.com/castlabs/electron-releases), so it uses Chromium's engine and most sites work as they do in other Chromium browsers, without the project having to compile Chromium itself. Security updates arrive by updating Electron.

- `src/main/browser.ts`: the window, one `WebContentsView` per tab, and a transparent overlay for the command bar, find bar, prompts and link previews.
- `src/shared/setup.ts`: the Setup format, presets, validation and diff.
- `src/main/browsers.ts`, `src/shared/bookmarks.ts`, `src/shared/arc.ts`: importing from other browsers. Each reads the other browser's own files, from copies. The Arc reader is written from the format as documented by Firefox's Arc migrator, and none of that code is copied.
- `src/renderer`: the sidebar, settings and onboarding (React, Tailwind, Framer Motion), in English and Spanish.

Web pages run sandboxed, context-isolated, in their own session, with no access to the browser's IPC. The scripts Cairn adds to pages are small and run only when needed: the ad blocker's, which hides ad slots (none when `behavior.blockAds` is off); link hints, when you press ⌘J; the JSON viewer, on pages that are JSON; a reader for the page's title and author, when you copy a citation; and a call that floats a playing video into picture-in-picture when you switch away (`behavior.autoPip`). All but the last run in their own isolated world, out of the page's reach. Reader mode shows articles in a separate view with JavaScript turned off. Local `file://` pages can't read other files on your computer.

## Not yet

- **Passwords.** Cairn doesn't save passwords itself. Use a password manager, through its extension (Settings → Extensions, a preview) or its own app.
- **Passkeys**, until Cairn is signed. When Google asks for a passkey, choose "Try another way".
- **Signed releases.** Until Cairn is signed with an Apple Developer ID, macOS asks for your keychain password after each update; type it and choose Always Allow. The Windows installer isn't signed either.

## License

MIT
