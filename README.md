# Cairn

A calm browser whose whole shape lives in one readable file on your computer.

Cairn has a sidebar with spaces, a command bar, favorites, pinned tabs and folders, and today's tabs that tidy themselves into an archive. All of it is described by a **Setup**: one JSON file you can read, edit, diff, share, fork, or keep in a synced folder. There's no account and no sync server, and Cairn sends nothing about you.

> **Status: 0.1, an early preview for macOS on Apple Silicon.** It isn't signed yet, so macOS will warn you the first time you open it (see [Install](#install)). Linux and Windows build from source.

## Coming from Arc?

Arc stops working on **December 22, 2026**. Cairn reads Arc's own sidebar file straight from disk, so the import works without Arc running, and keeps working after the shutdown as long as the file is still on your Mac.

It brings over:

- your spaces, with their names, emoji and colours
- pinned tabs and folders, including tabs you renamed
- favorites
- open tabs (split views become their individual tabs)
- each site's icon, from Arc's own icon cache, so everything looks right before a page loads

It can also copy Arc's small sidebar files to `Documents/Arc backup <date>` first, so you keep a copy whatever happens to Arc's folder.

If you've already exported from Arc, Cairn also imports the `Arc Data Export.md` file.

Not imported yet: passwords, history, Boosts and Easels. Before December 22, export your passwords from Arc's password manager (`arc://password-manager/settings`, "Export passwords") into a password manager you keep.

## The Setup file

```json
{
  "setup": 1,
  "name": "Arc-like",
  "basedOn": "arc-like",
  "layout": { "sidebar": "left", "compact": false, "favorites": "grid", "address": "sidebar", "spaceSwitcher": "icons" },
  "behavior": { "archiveAfterHours": 12, "newTab": "command-bar", "restoreSession": true, "searchSuggestions": false },
  "theme": { "mode": "system", "accent": "#d4573b", "radius": "soft", "density": "comfortable", "font": "system" },
  "search": { "engine": "duckduckgo" },
  "sites": [{ "match": "youtube.com", "css": "#related { display: none; }" }]
}
```

- **Every option is one of a fixed set of choices**, tested together. A value Cairn doesn't know falls back to the preset's value, and Settings shows the line it skipped and why. A hand-edited file can't put the browser in a state nobody has tried.
- **It's data, never code.** A Setup a friend sends you can rearrange and restyle your browser. It can't read your pages or your logins. Site tweaks are CSS only.
- **Edit it anywhere.** Cairn watches the file and applies changes as you save, from any editor or a sync tool.
- **See what you changed.** Settings lists every field that differs from the preset you started from, with one click back to the original.

Five presets ship with Cairn: Arc-like, Minimal, Student, Developer and Keyboard-only.

The file lives at `~/Library/Application Support/Cairn/setup.json` on macOS, next to `library.json` (your spaces and tabs) and `prefs.json` (language and site permissions).

## What Cairn sends

- No account, telemetry, crash reports or sync.
- Cairn connects to the sites you visit, and to your search engine when you search.
- Search suggestions are **off** by default. When you turn them on, what you type goes to your search engine as you type.
- Spell-check uses your operating system's dictionary (Linux has no spell-check for now, because it would download dictionaries from Google).

## Keyboard

| | macOS | Windows / Linux |
|---|---|---|
| Command bar (new tab) | ⌘T | Ctrl+T |
| Edit the address | ⌘L | Ctrl+L |
| Close tab | ⌘W | Ctrl+W |
| Reopen closed tab | ⌘⇧T | Ctrl+Shift+T |
| Pin or unpin | ⌘D | Ctrl+D |
| Show or hide the sidebar | ⌘S | Ctrl+S |
| Find in page | ⌘F | Ctrl+F |
| Copy the page's URL | ⌘⇧C | Ctrl+Shift+C |
| Favorites and pinned tabs 1 to 9 | ⌘1 to ⌘9 | Ctrl+1 to Ctrl+9 |
| Next or previous space | Ctrl+→ / Ctrl+← | Ctrl+→ / Ctrl+← |
| Setup and settings | ⌘, | Ctrl+, |

## Install

**macOS (Apple Silicon):** download the `.dmg` from Releases and drag Cairn to Applications. Because 0.1 isn't signed yet, the first time you open it, go to System Settings, Privacy & Security, and choose "Open Anyway".

**From source (any platform):**

```sh
nvm use          # Node 22
npm install
npm run dev      # run it
npm test         # tests
npm run dist:mac # or dist:linux, dist:win
```

## How it's built

Cairn runs on [Electron](https://www.electronjs.org/), so it uses Chromium's engine and sites work as they do in Chrome, without the project having to compile Chromium itself. Security updates arrive by updating Electron.

- `src/main/browser.ts`: the window, one `WebContentsView` per tab, and a transparent overlay for the command bar, find bar and permission prompts.
- `src/shared/setup.ts`: the Setup format, presets, validation and diff.
- `src/shared/arc.ts`: the Arc importer. It's written from the format as documented by Firefox's Arc migrator, and none of that code is copied.
- `src/renderer`: the sidebar, settings and onboarding (React, Tailwind, Framer Motion), in English and Spanish.

Web pages run sandboxed, context-isolated, in their own session, with no access to the browser's IPC. The only script Cairn adds to pages is the ad blocker's, which hides ad slots; turn blocking off (`behavior.blockAds`) and pages get none.

Cairn downloads two things on its own, and neither carries anything about you: the Widevine module from Google's component updater (for Netflix, Spotify and other protected video), and the ad and tracker filter lists from Ghostery's CDN. Both are cached in your profile. Cairn identifies itself honestly in its user agent (`… Chrome/x Cairn/y Electron/z`); Google's sign-in rejects browsers that pretend to be Chrome.

## Not yet

- **Passwords.** Use a password manager for now.
- **Chrome extensions.**
- **Netflix and other DRM video.** This needs a separate build with Widevine, planned as an opt-in download.
- **Signed releases**, plus Linux and Windows downloads.
- **Peek, split view and Little Arc.**

## License

MIT
