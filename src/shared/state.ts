/** What the main process tells the UI, and what the UI can ask for. One source of truth: main. */
import type { ExtensionInfo } from "./extensions";
import type { Library, ScheduleSlot } from "./library";
import type { PresetId, Setup, SetupChange, SetupProblem } from "./setup";
import type { Lang } from "./i18n";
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
  | { type: "copyLink"; id: string }
  | { type: "pin"; id: string }
  | { type: "unpin"; id: string }
  | { type: "favorite"; id: string }
  | { type: "unfavorite"; id: string }
  | { type: "rename"; id: string; name: string }
  | { type: "newFolder" }
  | { type: "toggleFolder"; id: string }
  | { type: "move"; id: string; to: "pinned" | "today" | "favorites"; index: number; folderId?: string }
  | { type: "clearToday" }
  | { type: "switchSpace"; id: string }
  /** account: an account id, "new" for a fresh one named after the space, or absent for the main one. */
  | { type: "newSpace"; name: string; icon: string; tint: string; account?: string }
  | { type: "editSpace"; id: string; name: string; icon: string; tint: string; account?: string }
  | { type: "moveSpace"; id: string; to: number }
  | { type: "cycleSpace"; dir: 1 | -1; by?: "swipe" }
  | { type: "account"; op: "rename" | "remove" | "signIn" | "forget"; id: string; name?: string; on?: boolean }
  /** Routes, timetable and text size for a space. Each field given replaces the old one. */
  | { type: "spaceExtras"; id: string; routes?: string[]; schedule?: ScheduleSlot[]; textSize?: number }
  /** Focus on the current space for some minutes; null ends it. */
  | { type: "focus"; minutes: number | null }
  | { type: "cite"; style: "apa" | "mla" }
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
  | { type: "arcPasswords"; op: "copy" | "openArc" }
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

export interface CairnBridge {
  getState(): Promise<AppState>;
  act(action: Action): Promise<ActionResult>;
  browsers(): Promise<BrowserSource[]>;
  onState(listener: (state: AppState) => void): () => void;
  /** Which surface this renderer is: the window chrome or the floating overlay. */
  surface: "chrome" | "overlay";
}
