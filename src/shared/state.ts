/** What the main process tells the UI, and what the UI can ask for. One source of truth: main. */
import type { ExtensionInfo } from "./extensions";
import type { Library, ScheduleSlot } from "./library";
import type { PresetId, Setup, SetupChange, SetupProblem } from "./setup";
import type { Lang } from "./i18n";
import type { LaterPreset } from "./later";
import type { Notebook, NoteHit, NoteScope, NoteSummary } from "./notes";
import type { Rect, Side, SplitNode } from "./split";

export interface LiveTab {
  url: string;
  title: string;
  favicon?: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  audible: boolean;
  muted: boolean;
  /** The page's process died; Cairn shows its own "stopped working" page instead. */
  crashed?: boolean;
  /** The page stopped answering (it may still come back); a reload replaces it. */
  hung?: boolean;
  /** How far down a long page you've read, 0 to 1 (absent for short pages). */
  progress?: number;
}

/** A tab's matches when searching every open tab. */
export interface FindAllHit {
  tabId: string;
  title: string;
  url: string;
  count: number;
  snippets: string[];
  /** Not loaded: only its title and address were searched. */
  asleep: boolean;
}

/** The notebook over the page. */
export interface NotesState {
  open: boolean;
  /** The notebook showing (a blank one for a page that has none yet). */
  book: Notebook | null;
  /** Goes up when Cairn adds to the notebook itself (a quote, a capture), so the surface reloads it. */
  rev: number;
  /** Following the page you're on, or kept on one notebook. */
  pinned: boolean;
  /** What a notebook here would be for, and that page's title. */
  scope: NoteScope | null;
  pageTitle: string;
  spaceName: string;
  /** Every notebook, newest first, for the list. */
  list: NoteSummary[];
  /** How solid the panel is: 0.35 (see-through) to 1. */
  opacity: number;
  /** The page has a video to take a point from. */
  video: boolean;
}

export interface DownloadInfo {
  id: number;
  name: string;
  received: number;
  total: number;
  state: "progressing" | "completed" | "cancelled" | "interrupted";
  /** When it started, or finished once it has, ms since 1970. */
  at: number;
  /** A picture, so the Library shows it as one. */
  image: boolean;
  /** Moved or deleted since: the Library can't open it. */
  missing?: boolean;
}

/** A picture in the Library's Captures: taken with Cairn's Capture button, or a system screenshot. */
export interface CaptureInfo {
  /** What the sidebar asks for it by: a Cairn capture's file name, or a screenshot's id. */
  id: string;
  name: string;
  at: number;
  /** A screenshot from the system's own keys, in its own folder (deleting moves it to the Trash). */
  system?: boolean;
}

/** A page being watched, as the Library lists it. */
export interface WatchInfo {
  id: string;
  url: string;
  label: string;
  every: number;
  checkedAt: number;
  changedAt: number | null;
  seen: boolean;
  /** The last check couldn't read the part watched. */
  error: boolean;
  change: string;
}

/** Text you typed into a page, kept in case it's lost (the text itself stays in the main process). */
export interface DraftInfo {
  id: string;
  url: string;
  label: string;
  words: number;
  at: number;
}

export type Overlay =
  | { kind: "command"; mode: "new" | "edit"; query: string }
  | { kind: "sidebar" }
  /** Drawing the area of the page to capture. */
  | { kind: "capture" }
  | { kind: "find" }
  | { kind: "permission"; id: number; origin: string; permission: string }
  /** A link from another app, previewed in a floating card before it becomes a tab. */
  | { kind: "peek"; url: string; title: string; frame: { x: number; y: number; width: number; height: number } }
  /** A tab dragged from the sidebar over the page: each pane it could split, relative to the page area. */
  | { kind: "drop"; id: string; panes: { id: string; rect: Rect }[]; gap: number; full: boolean }
  /** A small, non-blocking card over the page; it never takes focus. */
  | { kind: "notice"; notice: "passkey"; tabId: string }
  /** Text you typed here before was lost (the field is empty): put it back? */
  | { kind: "notice"; notice: "draft"; tabId: string; draftId: string; words: number; label: string }
  /** You'd read part of this page before: go back there? */
  | { kind: "notice"; notice: "resume"; tabId: string; percent: number }
  /** A page you keep has new things since you last looked. */
  | { kind: "notice"; notice: "news"; tabId: string; count: number; since: number }
  /** A reminder, a snoozed tab back, or a watched page changed, while you're in Cairn (otherwise a system notification). */
  | { kind: "notice"; notice: "alert"; tabId: string; title: string; body: string; icon: "remind" | "watch" }
  /** Search every open tab. */
  | { kind: "findAll"; query: string; results: FindAllHit[]; busy: boolean }
  /** A short confirmation ("Citation copied") that fades on its own. */
  | { kind: "toast"; text: string }
  /**
   * A snapshot of the page that was showing, over the page area, so a swipe or a space switch
   * moves instead of cutting: it holds still until the new page is ready (go), then slides
   * off towards `dir` (1 right, -1 left) and fades.
   */
  | { kind: "slide"; image: string; dir: 1 | -1; go: boolean };

/** A browser found on this computer, and what Cairn can import from it. */
export interface BrowserSource {
  id: string;
  name: string;
  /** Spaces, pinned tabs and favorites (Arc). */
  spaces: boolean;
  bookmarks: boolean;
  history: boolean;
  /** macOS protects its files (Safari): Cairn needs Full Disk Access first. */
  needsAccess?: boolean;
  /** Arc left saved passwords that Cairn can write to a file for a password manager. */
  passwords?: boolean;
  /** Arc left cookies (sign-ins) that Cairn can bring into the accounts its spaces use. */
  signIns?: boolean;
  /** What Arc left, counted before importing (Arc only). */
  counts?: { spaces: number; pinned: number; today: number; favorites: number; folders: number; routes?: number; archived?: number };
  /** Chrome Web Store extensions Arc had, to add again by name (Arc only). */
  extensions?: { id: string; name: string }[];
}

export interface ArcStatus {
  found: boolean;
  /** Where the sidebar file is, shown so people know what's being read. */
  path?: string;
  counts?: { spaces: number; pinned: number; today: number; favorites: number; folders: number };
  error?: string;
}

export interface Prefs {
  lang: Lang;
  onboarded: boolean;
  /** Per-origin answers to permission prompts: "https://meet.google.com media" -> true. */
  permissions: Record<string, boolean>;
  /** Last window position and size. */
  window?: { x: number; y: number; width: number; height: number };
  /** Keep the Setup, spaces, pinned tabs and favorites in iCloud Drive, shared with your other Macs. */
  sync?: boolean;
  /** Sync through Google Drive too (Android, Windows, Linux): the account it's signed in to. */
  drive?: { email: string | null };
  /** Chrome extensions are on (Settings → Extensions). */
  extensions?: boolean;
  /** Folders loaded with "Load unpacked" (for developers). */
  unpackedExtensions?: string[];
  /**
   * The screenshots you take with the system's own keys (⌘⇧4 on a Mac) show in the Library,
   * and new ones are copied to the clipboard when `copy` is on. Off until turned on: the Mac
   * asks once to let Cairn see the folder they're saved in.
   */
  screenshots?: { copy: boolean };
  /** The notebook panel: where it sits over the page (from the page area's top left) and how solid it is. */
  notes?: { frame: Rect; opacity: number };
  /** Which Cairn account each imported Arc profile's spaces use ("default" or "Profile 1" → account id), for bringing over its sign-ins. */
  arcProfiles?: Record<string, string>;
}

export interface AppState {
  platform: NodeJS.Platform;
  /** How the last space switch happened: the sidebar animates pointer and swipe switches, never keyboard ones. */
  switchCause?: { space: string; by: "pointer" | "swipe"; at: number };
  /** Favicon URLs that are dark all over; on dark chrome they are flipped light so they stay visible. */
  darkIcons: string[];
  /** Resolved light or dark, from the Setup and the system. */
  dark: boolean;
  setup: Setup;
  setupPath: string;
  problems: SetupProblem[];
  changes: SetupChange[];
  library: Library;
  live: Record<string, LiveTab>;
  activeTabId: string | null;
  /** The tab shown in reader mode, or null. */
  reader: string | null;
  /** Tabs sharing the window (up to four), or null. */
  split: SplitNode | null;
  /** Where each pane of the split sits in the window, so the UI can mark the active one. */
  paneRects: { id: string; rect: Rect }[];
  /** The window is too narrow for the whole sidebar: only the rail of spaces shows, and the rest slides over the page. */
  narrow?: boolean;
  overlay: Overlay | null;
  view: "browser" | "settings" | "onboarding";
  prefs: Prefs;
  find: { query: string; matches: number; active: number } | null;
  suggestions: string[];
  /** This session's downloads, newest first. */
  downloads: DownloadInfo[];
  /** Captures and (when turned on) system screenshots, newest first. */
  captures: CaptureInfo[];
  /** System screenshots, when shown in the Library: the folder read, and whether the system refused it. */
  screenshots: { dir: string; denied: boolean; copy: boolean } | null;
  /** Pages being watched for changes. */
  watches: WatchInfo[];
  /** Text kept from pages, newest first. */
  drafts: DraftInfo[];
  /** Notes matching the command bar's current query. */
  noteHits: NoteHit[];
  notes: NotesState;
  /** Whether "Send to phone" has somewhere to go (sync is on), and what was sent. */
  sent: { url: string; title: string; at: number }[];
  /** History matches for the command bar's current query. */
  history: { url: string; title: string; lastVisit: number }[];
  version: string;
  /** A newer release than this one, when the update check found one and it wasn't dismissed. */
  /** ready: downloaded and verified, and installs on restart (Windows, Linux AppImage). */
  update: { version: string; url: string; ready: boolean } | null;
  /** Local dev servers answering right now, for the command bar ("localhost"). */
  ports: number[];
  /** Whether iCloud Drive is there to sync through (macOS, signed in). */
  icloud: boolean;
  /** Google Drive sync: whether this build can sign in, and how the last sync went. */
  drive: { available: boolean; email: string | null; memoryOnly: boolean; busy: boolean; error: string | null; at: number | null };
  /** Chrome extensions: whether they're on, what's installed, and the Web Store extension being added right now. */
  extensions: { on: boolean; list: ExtensionInfo[]; busy: string | null };
}

export type Action =
  | { type: "open"; input: string; where: "current" | "new" }
  | { type: "newTab" }
  | { type: "dismissUpdate" }
  | { type: "installUpdate" }
  | { type: "activate"; id: string }
  | { type: "close"; id: string }
  | { type: "duplicate"; id?: string }
  | { type: "notes"; op: "toggle" | "space" | "follow" | "capture" | "time" | "close" | "new" }
  | { type: "notes"; op: "save"; book: Notebook }
  | { type: "notes"; op: "show" | "delete" | "copy" | "exportMd" | "exportPdf"; id: string }
  | { type: "notes"; op: "opacity"; value: number }
  /** Moving or resizing the panel by a pointer drag: how far since the last step. */
  | { type: "notes"; op: "move" | "resize"; dx: number; dy: number }
  /** A quote's or a video point's link: open it (in its tab when it's that page). */
  | { type: "notes"; op: "jump"; url: string; t?: number }
  | { type: "findAll"; query: string }
  | { type: "findAllOpen"; tabId: string; query: string }
  | { type: "notice"; op: "draft" | "draftCopy" | "resume" | "news" | "open" }
  /** Onboarding: one notification now, so the system asks for permission before the first reminder. */
  | { type: "notifyTest" }
  | { type: "watchPage"; id: string }
  | { type: "sendToPhone"; id: string }
  | { type: "unsend"; url: string }
  | { type: "watch"; op: "open" | "check" | "stop"; id: string }
  | { type: "watch"; op: "every"; id: string; every: number }
  /** Text kept from a page: open the page, copy it, put it back in its field, or forget it. */
  | { type: "draft"; op: "open" | "copy" | "restore" | "delete"; id: string }
  /** Remind me about a tab, or snooze it: at a time, a preset, "space" (next time you're in its space), or null to clear. */
  | { type: "later"; id: string; op: "remind" | "snooze"; at: number | LaterPreset | "space" | null }
  | { type: "copyLink"; id: string }
  | { type: "pin"; id: string }
  | { type: "unpin"; id: string }
  | { type: "favorite"; id: string }
  | { type: "unfavorite"; id: string }
  | { type: "rename"; id: string; name: string }
  | { type: "newFolder" }
  | { type: "toggleFolder"; id: string }
  /** keepTabs: the folder goes and its tabs take its place; otherwise its tabs close with it. */
  | { type: "deleteFolder"; id: string; keepTabs: boolean }
  | { type: "move"; id: string; to: "pinned" | "today" | "favorites"; index: number; folderId?: string }
  /** Tabs or folders to another space (they were opened or made in the wrong one). */
  | { type: "moveToSpace"; ids: string[]; space: string }
  /** Several sidebar items dragged together to one place (as "move" does for one). */
  | { type: "moveMany"; ids: string[]; to: "pinned" | "today" | "favorites"; index: number; folderId?: string }
  /** What the sidebar's selection menu does to the items picked (⌘-click, ⇧-click); "folder" answers the new folder's id. */
  | { type: "many"; op: "close" | "pin" | "unpin" | "folder"; ids: string[] }
  | { type: "clearToday" }
  | { type: "switchSpace"; id: string }
  /** account: an account id, "new" for a fresh one named after the space, or absent for the main one. */
  | { type: "newSpace"; name: string; icon: string; tint: string; account?: string }
  | { type: "editSpace"; id: string; name: string; icon: string; tint: string; account?: string }
  | { type: "moveSpace"; id: string; to: number }
  | { type: "cycleSpace"; dir: 1 | -1; by?: "swipe" }
  | { type: "account"; op: "rename" | "remove" | "signIn" | "forget"; id: string; name?: string; on?: boolean }
  /** Routes, timetable and text size for a space. Each field given replaces the old one. */
  | { type: "spaceExtras"; id: string; routes?: string[]; schedule?: ScheduleSlot[]; textSize?: number; quiet?: boolean }
  /** Focus on the current space for some minutes; null ends it. */
  | { type: "focus"; minutes: number | null }
  | { type: "cite"; style: "apa" | "mla" | "chicago" }
  /** Search every open tab (the overlay). */
  | { type: "openFindAll" }
  | { type: "linkHints" }
  /** An account's cookies and site storage: list sites, or clear one ("" clears all). */
  | { type: "siteData"; account: string; op: "list" | "clear"; domain?: string }
  | { type: "sync"; on: boolean }
  | { type: "extensions"; on: boolean }
  | { type: "addExtension"; id: string }
  | { type: "removeExtension"; id: string }
  | { type: "loadUnpacked" }
  /** Google Drive sync on (signs in through the browser) or off (signs out). */
  | { type: "drive"; on: boolean }
  | { type: "deleteSpace"; id: string }
  | { type: "nav"; op: "back" | "forward" | "reload" | "stop" }
  | { type: "command"; mode: "new" | "edit" }
  | { type: "query"; query: string }
  | { type: "closeOverlay" }
  | { type: "peekSidebar" }
  | { type: "capture" }
  /** rect: the area drawn, in window coordinates; null for the whole page. */
  | { type: "captureArea"; rect: Rect | null }
  | { type: "captureFile"; id: string; op: "open" | "copy" | "reveal" | "delete" }
  /** Show system screenshots in the Library (on: null turns it off), and copy new ones. */
  | { type: "screenshots"; on: { copy: boolean } | null }
  /** Open the system's privacy settings where Cairn can be let into a folder. */
  | { type: "filesPrivacy" }
  /** Drag a Library file out of Cairn, into Finder or another app. */
  | { type: "dragFile"; kind: "download" | "capture"; id: string }
  | { type: "find"; query: string; forward?: boolean }
  | { type: "permission"; id: number; allow: boolean }
  | { type: "view"; view: AppState["view"] }
  | { type: "applyPreset"; id: PresetId }
  | { type: "setSetup"; path: string; value: unknown }
  | { type: "setSites"; sites: Setup["sites"] }
  | { type: "resetSetup" }
  | { type: "revealSetup" }
  | { type: "exportSetup" }
  | { type: "importSetup" }
  /** Arc's exported Markdown file (Arc's own files go through importBrowser). */
  | { type: "importArc"; source: "markdown"; backup: boolean }
  | { type: "reopenArchived"; index: number }
  | { type: "clearArchive" }
  | { type: "clearHistory"; since: "hour" | "day" | "all" }
  | { type: "importBrowser"; id: string; library: boolean; history: boolean; backup: boolean }
  | { type: "fullDiskAccess" }
  /** Save Arc's passwords to a file (Arc no longer opens to export them), open the Passwords app, or bin the file. */
  | { type: "arcPasswords"; op: "export" | "openManager" | "trash" }
  /** Bring Arc's sign-ins (cookies) into the accounts its spaces use. Only when the person asks. */
  | { type: "arcSignIns" }
  | { type: "download"; id: number; op: "open" | "reveal" | "cancel" }
  | { type: "clearDownloads" }
  | { type: "privateSpace" }
  | { type: "split"; id: string }
  | { type: "unsplit" }
  | { type: "splitDrop"; id: string; target: string; side: Side }
  /** A sidebar tab started (id) or stopped (null) being dragged. */
  | { type: "dragTab"; id: string | null }
  | { type: "peekOpen"; space?: string }
  | { type: "mute"; id: string }
  | { type: "reader" }
  | { type: "makeDefault" }
  | { type: "resetPermission"; key: string }
  | { type: "clearSiteData"; origin: string }
  | { type: "lang"; lang: Lang }
  | { type: "finishOnboarding"; preset: PresetId }
  | { type: "rerunSetup" };

export interface ActionResult {
  ok: boolean;
  message?: string;
  counts?: ArcStatus["counts"];
  sites?: { domain: string; cookies: number }[];
}

export type { Notebook, NoteHit, NoteScope, NoteSummary };

export interface CairnBridge {
  getState(): Promise<AppState>;
  act(action: Action): Promise<ActionResult>;
  browsers(): Promise<BrowserSource[]>;
  onState(listener: (state: AppState) => void): () => void;
  /** Which surface this renderer is: the window chrome or the floating overlay. */
  surface: "chrome" | "overlay" | "notes";
}
