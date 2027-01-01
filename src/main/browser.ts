/**
 * The browser: one window whose own page is the chrome (sidebar), one
 * WebContentsView per live tab, and one transparent overlay view for the
 * command bar, compact sidebar, find bar and permission prompts.
 *
 * All state lives here and is pushed to both UI surfaces. Web pages get no
 * preload and no IPC: they're sandboxed, context-isolated and in their own
 * session, so a page can't reach the browser's internals.
 */
import { iconIsDark } from "./icon-tone";
import { app, BrowserWindow, clipboard, ClipboardItem, desktopCapturer, dialog, ipcMain, Menu, nativeImage, nativeTheme, net, Notification, powerMonitor, safeStorage, screen, session, shell, WebContentsView } from "electron";
import type { ContextMenuParams, DownloadItem, IpcMainEvent, IpcMainInvokeEvent, MenuItemConstructorOptions, NativeImage, Rectangle, Session, WebContents } from "electron";
import { basename, dirname, join } from "node:path";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, watch, writeFileSync } from "node:fs";
import type { FSWatcher } from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { execFile } from "node:child_process";
import { arcRoot, backupArc, readArcMarkdown } from "./arc-files";
import { arcKey, exportArcPasswords, passwordSaveOptions } from "./arc-passwords";
import { importArcCookies } from "./arc-cookies";
import { detectBrowsers, importBrowser } from "./browsers";
import { debouncedWriter, readJson, watchFile, writeAtomic } from "./store";
import { accountOf, activeSpace, archiveStale, cleanRoute, focusOn, MAIN_ACCOUNT, MAIN_PARTITION, archiveTabs, moveSpace, moveToSpace, isTab, locate, mergeSynced, newId, persistable, readLibrary, removeItem, routeFor, scheduledSpace, spaceOf, SPACE_TINTS, syncedView, tabsIn, TEXT_SIZES, validSlot } from "../shared/library";
import type { Library, Space, TabItem } from "../shared/library";
import { diffSetup, PRESETS, readSetup, resolveInput, ruleMatches, serializeSetup } from "../shared/setup";
import type { Setup, SetupProblem } from "../shared/setup";
import { pickLang, translate } from "../shared/i18n";
import type { Lang, MessageKey } from "../shared/i18n";
import type { Action, ActionResult, AppState, CaptureInfo, DownloadInfo, FindAllHit, LiveTab, NotesState, Overlay, Prefs } from "../shared/state";
import { CAPTURE_NAME, captureName, clipToPage, filesRequest, isImageName, macScreenshotDir, readDownloadRecords, SCREENSHOT_NAME } from "../shared/files";
import type { DownloadRecord } from "../shared/files";
import { markDownloaded, uniqueName } from "./downloads";
import type { ImportResult } from "../shared/arc";
import { isPasskeyStep } from "../shared/passkey";
import { AdBlock } from "./adblock";
import { extractArticle, readerHtml } from "./reader";
import { History } from "./history";
import { checkForUpdate } from "./updates";
import { canSelfUpdate, selfUpdate } from "./auto-update";
import type { SelfUpdate } from "./auto-update";
import { browserUserAgent } from "./user-agent";
import { gmailAccount, googleEmail, GOOGLE_SIGNED_IN } from "./google-account";
import { shouldPeek, unwrapRedirect } from "../shared/peek";
import { insertPane, MAX_PANES, panes, paneRects, removePane } from "../shared/split";
import { citeApa, citeChicago, citeMla } from "../shared/cite";
import { MISSED_AFTER, presetTime, validLater } from "../shared/later";
import { pageKey, textFragmentUrl, videoAt } from "../shared/pages";
import { blankNotebook, newNoteId, notesHtml, toMarkdown } from "../shared/notes";
import type { Block, Notebook, NoteHit, NoteScope } from "../shared/notes";
import { FNV_JS } from "../shared/news";
import { readSent } from "../shared/library";
import { PageMemory } from "./memory";
import { Watcher } from "./watcher";
import { NotesStore } from "./notes";
import type { LaterPreset } from "../shared/later";
import { fieldRestore, fieldState, findText, jsonViewer, LINK_HINTS, newsBlocks, newsShow, PAGE_META, scrollTo, VIDEO_TIME, videoSeek, watchPick, WORLD } from "./page-scripts";
import { wordCount } from "../shared/drafts";
import { pathToFileURL } from "node:url";
import { mayOpenExternally, popupTitle } from "../shared/safety";
import { devPorts } from "./ports";
import { icloudAvailable, syncPaths } from "./sync";
import { builtInClient, DriveError, DriveFiles, md5, revoke, signIn } from "./drive";
import type { Side, SplitNode } from "../shared/split";

const SIDES: Side[] = ["left", "right", "top", "bottom"];
/** Google's sign-in, landing in Gmail: once you're in, every Google site in that account's spaces is too. */
const GOOGLE_SIGN_IN = "https://accounts.google.com/ServiceLogin?continue=https%3A%2F%2Fmail.google.com%2Fmail%2F";

/** The signed-in address in Google's ListAccounts answer (the same request Chrome makes for its profile menu). */
import type { HistoryHit } from "./history";
import { displayName, Extensions } from "./extensions";
import { isExtensionId } from "./crx";
import { keyFor, normalAccelerator, pageHearsFirst, pressedAccelerator, SHORTCUTS } from "../shared/shortcuts";
import type { ShortcutId } from "../shared/shortcuts";
import { narrowWindow } from "../shared/sidebar";
import { nextAfterClose, touchRecent } from "../shared/close";
import { describePermissions } from "../shared/extensions";

/** The sidebar: its space rail (44) and its list (244). Keep in step with Sidebar.tsx. */
const SIDEBAR_W = 288;
const COMPACT_EDGE = 8;
/** The rail of spaces alone, when the window is too narrow for the whole sidebar. */
const RAIL_W = 44;
/** With the sidebar hidden, the pointer this close to its edge (in px) brings it back. */
const REVEAL_EDGE = 6;
const GAP = 8;
const RADIUS: Record<Setup["theme"]["radius"], number> = { square: 4, soft: 10, round: 16 };
const MAX_LIVE_TABS = 16;
/**
 * Pops the playing, audible video out into picture-in-picture (needs a user gesture: executeJavaScript(…, true)).
 * Some players (Netflix) mark their video disablePictureInPicture; since this only runs for the video already
 * playing aloud, and only when the user has auto picture-in-picture on, Cairn lifts that flag.
 */
const PIP_ENTER = `(() => {
  if (document.pictureInPictureElement) return;
  const playing = [...document.querySelectorAll("video")].filter((v) => !v.paused && !v.muted && v.volume > 0 && v.readyState > 2 && v.videoWidth > 0);
  const v = playing.find((v) => !v.disablePictureInPicture) ?? playing[0];
  if (!v) return;
  v.disablePictureInPicture = false;
  v.requestPictureInPicture().catch(() => {});
})()`;
const PIP_EXIT = `document.pictureInPictureElement ? document.exitPictureInPicture().catch(() => {}) : undefined`;
/** Height of the preview card's toolbar, above its page. */
const PEEK_BAR = 44;
const DEFAULT_PARTITION = MAIN_PARTITION;
/** No "persist:" prefix: Electron keeps this session in memory only. */
const PRIVATE_PARTITION = "cairn-private";
const ASK = new Set(["media", "geolocation", "notifications", "clipboard-read", "midi", "midiSysex", "idle-detection", "speaker-selection"]);
// Never keyboardLock: with it, a full-screen page can swallow Escape and pass itself off as your
// whole screen (the fake "your computer is infected" pages). Escape always leaves full screen.
/** Where a person downloads Cairn by hand; the sidebar links here when an update is downloaded. */
const RELEASES = "https://github.com/manavpurswani/cairn-browser/releases/latest";
const ALWAYS = new Set(["fullscreen", "clipboard-sanitized-write", "pointerLock"]);


interface Paths {
  setup: string;
  library: string;
  prefs: string;
}

export class Cairn {
  readonly win: BrowserWindow;
  private overlay: WebContentsView;
  private overlayShown = false;
  /** Reader mode for one tab: an inert view (no JS) shown in place of the page. */
  private reader: { tabId: string; view: WebContentsView } | null = null;
  /** The page shown in a preview card, above the overlay. */
  private peekView: WebContentsView | null = null;
  /** The tab a Peek card's link came from: kept as a tab, it sits under that one. */
  private peekParent: string | undefined;
  /** The link the card was opened for, before any redirects: where a tab under another login starts. */
  private peekStart: string | undefined;
  /** Takes the card's own listeners off its page, when the page becomes a tab. */
  private peekOff: (() => void) | null = null;
  private readonly tabSession: Session;
  /** Chrome extensions (Settings → Extensions); null until they're first turned on. */
  private extensions: Extensions | null = null;
  private readonly adblock: AdBlock;
  private readonly history: History;
  private historyHits: HistoryHit[] = [];
  /** This session's downloads (with their DownloadItem) and earlier ones, read from downloads.json. */
  private downloads: (DownloadInfo & { path: string; item?: DownloadItem })[] = [];
  private readonly downloadsWriter: { write: (text: string) => void; flush: () => void };
  /** Where captures (the Library's Capture button) are kept: Cairn's own folder, so the Mac never asks for access to Desktop or Pictures. */
  private readonly capturesDir: string;
  private captures: CaptureInfo[] = [];
  /** System screenshots (⌘⇧4) shown in the Library, when that's on. */
  private shots: { id: string; path: string; name: string; at: number }[] = [];
  private shotsDir: string | null = null;
  private shotsDenied = false;
  private shotsWatcher: FSWatcher | null = null;
  private shotsTimer: ReturnType<typeof setTimeout> | null = null;
  /** Files already checked for the Mac's "is a screen capture" mark, and the answer. */
  private readonly shotMarks = new Map<string, boolean>();
  /** Small pictures the sidebar shows for Library files, by path. */
  private readonly thumbs = new Map<string, Buffer>();
  private downloadSeq = 0;
  private readonly views = new Map<string, WebContentsView>();
  private readonly configured = new Set<Session>();
  /** Which partition each tab's web contents lives in, so its popups (sign-in windows) share it. */
  private readonly partitions = new Map<number, string>();
  private readonly lru: string[] = [];
  /** Tabs you went to this session, most recent first (not emptied when a page sleeps, unlike lru). */
  private readonly recent: string[] = [];
  /** When Cairn started: tabs last used before this came from a restored window. */
  private readonly startedAt = Date.now();
  private readonly insertedCss = new Map<string, string[]>();
  private readonly lastTabInSpace = new Map<string, string>();
  private readonly closed: { url: string; title: string }[] = [];
  private readonly pendingPermissions = new Map<number, { origin: string; permission: string; callback: (allow: boolean) => void }>();
  private permissionSeq = 0;
  /**
   * When Cairn floated a tab's video out (PIP_ENTER runs with a user gesture), by webContents id.
   * That gesture is the page's too, so for a moment afterwards the tab gets no pop-ups and none
   * of the always-allowed permissions: switching tabs must not hand a page a free click.
   */
  private pipAt = new Map<number, number>();
  private switchCause: AppState["switchCause"];
  /** Favicons checked this run, and whether each is dark all over (dark chrome flips those light). */
  private iconTone = new Map<string, boolean>();
  private darkIcons: string[] = [];

  private setup: Setup;
  private problems: SetupProblem[];
  private setupText = "";
  private library: Library;
  private prefs: Prefs;
  private live: Record<string, LiveTab> = {};
  private activeTabId: string | null = null;
  /** Tabs sharing the window (split view); the active one is whichever was clicked last. */
  private split: SplitNode | null = null;
  private overlayState: Overlay | null = null;
  private view: AppState["view"];
  /** Setup was opened again from Settings: finishing it applies the chosen layout, keeping sites and shortcuts. */
  private rerunning = false;
  private findState: AppState["find"] = null;
  private suggestions: string[] = [];
  private fullscreen = false;
  private emitQueued = false;
  private readonly libraryWriter;
  private readonly prefsWriter;
  private readonly stopWatching: () => void;
  private readonly archiveTimer: NodeJS.Timeout;
  private readonly scheduleTimer: NodeJS.Timeout;
  /** Reminders and snoozed tabs: checked every few seconds. */
  private readonly laterTimer: NodeJS.Timeout;
  /** The space you were in at the last check, for "remind me next time I'm in this space". */
  private laterSpace = "";
  /** Typed text, reading positions and what kept pages said last time. */
  private readonly memory: PageMemory;
  private readonly watcher: Watcher;
  private readonly notesStore: NotesStore;
  /** The notebook over the page: its own small view, made the first time it opens. */
  private notesView: WebContentsView | null = null;
  private notesOpen = false;
  /** A notebook you chose to keep showing (null: whichever belongs to the page you're on). */
  private notesPinned: string | null = null;
  /** Blank notebooks for pages that have none yet, so one keeps its id while you start typing. */
  private readonly notesBlank = new Map<string, Notebook>();
  private notesRev = 0;
  private notesVideo = false;
  /** The next capture goes into the notebook too. */
  private captureToNotes = false;
  /** When each tab's current page began loading: drafts from before then are from an earlier visit. */
  private readonly loadedAt = new Map<number, number>();
  /** Drafts already offered back this session, so a page doesn't ask twice. */
  private readonly offeredDrafts = new Set<string>();
  /** Pages closing (by WebContents id) whose last typing may still arrive: which tab, and whether it's in a private space. */
  private readonly leaving = new Map<number, { id: string; private: boolean }>();
  /** Kept tabs that loaded in the background: compare what's new when you first look at them. */
  private readonly newsPending = new Set<string>();
  /** What's new on a tab, waiting for "Show me". */
  private readonly newsFresh = new Map<string, string[]>();
  private resumeY = new Map<string, number>();
  private noteHits: NoteHit[] = [];
  /** The timetable slot that was on at the last check, so a space comes forward once per slot. */
  private lastSlot: string | null = null;
  private focusTimer: NodeJS.Timeout | null = null;
  private toastTimer: NodeJS.Timeout | null = null;
  private ports: number[] = [];
  private portsAt = 0;
  /** Where the Setup and library sync (iCloud Drive, Google Drive): what was last written there (or read), and how to stop. */
  private clouds: Cloud[] = [];
  /** Google Drive sync's state, for Settings. */
  private driveState: { busy: boolean; error: string | null; at: number | null } = { busy: false, error: null, at: null };

  constructor(private readonly paths: Paths, private readonly onMenuChange: () => void) {
    const dataDir = dirname(paths.prefs);
    this.downloadsWriter = debouncedWriter(join(dataDir, "downloads.json"));
    this.capturesDir = join(dataDir, "Captures");
    this.loadFiles(join(dataDir, "downloads.json"));
    const prefs = readJson(paths.prefs) as Partial<Prefs> | undefined;
    this.prefs = {
      lang: prefs?.lang === "es" || prefs?.lang === "en" ? prefs.lang : pickLang(app.getPreferredSystemLanguages()),
      onboarded: prefs?.onboarded === true,
      permissions: typeof prefs?.permissions === "object" && prefs.permissions ? prefs.permissions : {},
      window: prefs?.window,
      ...(prefs?.sync === true ? { sync: true } : {}),
      ...(prefs?.drive && typeof prefs.drive === "object" ? { drive: { email: typeof prefs.drive.email === "string" ? prefs.drive.email : null } } : {}),
      ...(prefs?.extensions === true ? { extensions: true } : {}),
      ...(Array.isArray(prefs?.unpackedExtensions) ? { unpackedExtensions: prefs.unpackedExtensions.filter((x): x is string => typeof x === "string").slice(0, 50) } : {}),
      ...(prefs?.screenshots && typeof prefs.screenshots === "object" ? { screenshots: { copy: prefs.screenshots.copy !== false } } : {}),
      ...(prefs?.notes && typeof prefs.notes === "object" && prefs.notes.frame && typeof prefs.notes.frame.width === "number"
        ? { notes: { frame: { x: Number(prefs.notes.frame.x) || 0, y: Number(prefs.notes.frame.y) || 0, width: Number(prefs.notes.frame.width) || 360, height: Number(prefs.notes.frame.height) || 520 }, opacity: Math.min(1, Math.max(0.35, Number(prefs.notes.opacity) || 0.92)) } }
        : {}),
      ...(prefs?.arcProfiles && typeof prefs.arcProfiles === "object"
        ? { arcProfiles: Object.fromEntries(Object.entries(prefs.arcProfiles).filter(([k, v]) => (k === "default" || /^Profile \d+$/.test(k)) && typeof v === "string").slice(0, 50)) }
        : {}),
    };
    if (this.prefs.screenshots) void this.startShots();
    this.memory = new PageMemory(dataDir);
    this.notesStore = new NotesStore(dataDir);
    this.watcher = new Watcher(dataDir, {
      partitionOf: (account) => this.library.accounts.find((x) => x.id === account)?.partition ?? null,
      prepare: (partition) => void this.sessionFor(partition),
      changed: (w) =>
        this.notify(
          this.t("watch.notifyTitle", { label: w.label }),
          w.change,
          () => {
            this.watcher.markSeen(w.id);
            this.openUrl(w.url, "new");
          },
          "watch",
        ),
      emit: () => this.emit(),
    });
    this.watcher.start();
    const rawSetup = readJson(paths.setup);
    const read = readSetup(rawSetup ?? PRESETS.classic);
    this.setup = read.setup;
    this.problems = rawSetup === undefined ? [] : read.problems;
    this.setupText = serializeSetup(this.setup);
    if (rawSetup === undefined) writeAtomic(paths.setup, this.setupText);
    this.library = readLibrary(readJson(paths.library));
    this.view = this.prefs.onboarded ? "browser" : "onboarding";
    this.libraryWriter = debouncedWriter(paths.library);
    this.prefsWriter = debouncedWriter(paths.prefs);
    nativeTheme.themeSource = this.setup.theme.mode;

    this.tabSession = session.fromPartition(DEFAULT_PARTITION);
    this.configureSession(this.tabSession);
    this.configured.add(this.tabSession);
    this.adblock = new AdBlock(this.tabSession, join(app.getPath("userData"), "adblock-engine.bin"));
    this.history = new History(join(app.getPath("userData"), "history.sqlite"));
    this.applyAdBlock();
    this.scheduleUpdateChecks();
    // Which Google account each account is signed in to, for the sidebar (only where signed in to Google).
    if (!process.env.CAIRN_SMOKE_TEST) setTimeout(() => this.library.accounts.forEach((a) => void this.refreshEmail(a.id)), 8000).unref?.();

    const bounds = this.prefs.window;
    this.win = new BrowserWindow({
      width: bounds?.width ?? 1280,
      height: bounds?.height ?? 820,
      ...(bounds ? { x: bounds.x, y: bounds.y } : {}),
      minWidth: 640,
      minHeight: 420,
      show: false,
      title: "Cairn",
      backgroundColor: nativeTheme.shouldUseDarkColors ? "#181716" : "#efedea",
      titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "hidden",
      ...(process.platform === "darwin" ? { trafficLightPosition: { x: 16, y: 16 } } : { titleBarOverlay: { height: 40, color: "#00000000", symbolColor: "#888888" } }),
      webPreferences: { preload: join(__dirname, "../preload/index.js"), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
    });
    this.lockDownUi(this.win.webContents);
    // Cairn's shortcuts work wherever the keyboard is, the sidebar included: ⌘R reaches a page
    // even when the page itself has stopped answering.
    this.claimShortcuts(this.win.webContents);
    // Back after a while (the Mac slept, the screen locked, or Cairn sat in the background): the
    // page on screen may have stopped taking clicks, or its process may be gone. Fix both.
    let awayFrom = 0;
    this.win.on("blur", () => (awayFrom = Date.now()));
    this.win.on("focus", () => {
      if (awayFrom && Date.now() - awayFrom > 5 * 60_000) this.backFromAway();
      awayFrom = 0;
    });
    powerMonitor.on("resume", () => this.backFromAway());
    powerMonitor.on("unlock-screen", () => this.backFromAway());
    // A swipe on a page moves that tab (or the preview card) back or forward; nothing else can be asked.
    ipcMain.on("cairn:swipe", (e, dir: unknown) => {
      if ((dir !== 1 && dir !== -1) || e.senderFrame !== e.sender.mainFrame) return;
      const isTab = [...this.views.values()].some((v) => v.webContents === e.sender) || this.peekView?.webContents === e.sender;
      if (!isTab) return;
      const history = e.sender.navigationHistory;
      const wc = e.sender;
      if (dir === -1 ? !history.canGoBack() : !history.canGoForward()) return;
      const navigate = () => (dir === -1 ? history.goBack() : history.goForward());
      // Back: the page you leave slides off to the right; forward: to the left.
      if (wc === this.activeContents()) void this.slideAway(wc, dir === -1 ? 1 : -1, navigate, wc);
      else navigate();
    });
    // The page didn't handle a page-first key (find, ⇧⌘C, ⌘[ ⌘]): now Cairn does, once.
    ipcMain.on("cairn:key-unhandled", (e, code: unknown) => {
      const p = this.pageFirst;
      if (!p || p.wc !== e.sender.id || p.code !== code || Date.now() - p.at > 1500) return;
      this.pageFirst = null;
      if (!p.item.enabled) return;
      this.ranPageFirst = { item: p.item, at: Date.now() };
      this.clickingPageFirst = true;
      try {
        p.item.click();
      } finally {
        this.clickingPageFirst = false;
      }
    });
    // What a page's memory preload reports: typed text, sent forms, how far you've read.
    ipcMain.on("cairn:draft", (e, raw: unknown) => {
      if (e.senderFrame !== e.sender.mainFrame || !raw || typeof raw !== "object") return;
      const { field, label, text } = raw as Record<string, unknown>;
      if (typeof field !== "string" || typeof text !== "string" || field.length > 400) return;
      const leaving = this.leaving.get(e.sender.id);
      const id = this.tabOf(e.sender) ?? leaving?.id;
      const key = pageKey(e.sender.getURL());
      if (!id || !key || (leaving ? leaving.private : locate(this.library, id)?.space?.private)) return;
      if (this.memory.keepDraft(key, e.sender.getURL(), field, typeof label === "string" ? label : "", text)) this.emit();
    });
    ipcMain.on("cairn:draft-sent", (e, raw: unknown) => {
      if (e.senderFrame !== e.sender.mainFrame || !Array.isArray(raw)) return;
      const key = pageKey(e.sender.getURL());
      if (!key || !(this.tabOf(e.sender) ?? this.leaving.get(e.sender.id))) return;
      if (this.memory.sent(key, raw.filter((f): f is string => typeof f === "string").slice(0, 200))) this.emit();
    });
    ipcMain.on("cairn:scroll", (e, raw: unknown) => {
      if (e.senderFrame !== e.sender.mainFrame || !raw || typeof raw !== "object") return;
      const { y, max, view } = raw as Record<string, unknown>;
      if (typeof y !== "number" || typeof max !== "number" || typeof view !== "number") return;
      const id = this.tabOf(e.sender);
      const key = pageKey(e.sender.getURL());
      if (!id || !key || !this.live[id]) return;
      const isPrivate = locate(this.library, id)?.space?.private;
      const ratio = isPrivate ? (max >= view * 2 ? Math.min(1, y / max) : null) : this.memory.keepPosition(key, y, max, view);
      const before = this.live[id].progress;
      if (ratio === null) {
        if (before !== undefined) {
          delete this.live[id].progress;
          this.emit();
        }
      } else if (before === undefined || Math.abs(before - ratio) >= 0.02) {
        this.live[id].progress = ratio;
        this.emit();
      }
    });
    this.checkIcons();
    if (this.prefs.extensions) void this.startExtensions();
    this.loadSurface(this.win.webContents, "chrome");

    this.overlay = new WebContentsView({
      webPreferences: { preload: join(__dirname, "../preload/index.js"), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, transparent: true },
    });
    this.overlay.setBackgroundColor("#00000000");
    this.lockDownUi(this.overlay.webContents);
    this.loadSurface(this.overlay.webContents, "overlay");

    this.win.once("ready-to-show", () => this.win.show());
    this.win.on("resize", () => {
      const was = this.narrow;
      this.narrow = narrowWindow(this.win.getContentBounds().width, was);
      // Wide again: the whole sidebar is back in the window, so the one slid over the page goes.
      if (was && !this.narrow && !this.setup.layout.compact && this.overlayState?.kind === "sidebar") this.hideOverlay();
      this.layout();
      if (this.narrow !== was) this.emit();
    });
    this.narrow = narrowWindow(this.win.getContentBounds().width, false);
    this.win.on("enter-full-screen", () => this.layout());
    this.win.on("leave-full-screen", () => this.layout());
    this.win.on("close", () => this.beforeClose());
    this.win.on("closed", () => this.watchEdge(false));
    this.watchEdge();

    nativeTheme.on("updated", () => {
      if (!this.win.isDestroyed()) this.win.setBackgroundColor(nativeTheme.shouldUseDarkColors ? "#181716" : "#efedea");
      this.emit();
    });
    this.stopWatching = watchFile(paths.setup, () => this.setupText, (text) => this.loadSetupText(text));
    this.archiveTidy();
    this.archiveTimer = setInterval(() => this.archiveTidy(), 10 * 60_000);
    this.scheduleTimer = setInterval(() => this.checkSchedule(), 30_000);
    this.laterSpace = this.library.activeSpaceId;
    this.laterTimer = setInterval(() => this.checkLater(), 15_000);
    setTimeout(() => this.checkLater(), 3000);
    this.armFocus();
    if (this.prefs.sync) this.startSync(false);
    if (this.prefs.drive && !this.readDriveToken()) {
      // Signed in last time, but the token is gone: kept in memory only (no keyring), or deleted.
      delete this.prefs.drive;
      this.savePrefs();
    }
    if (this.prefs.drive) void this.startDrive(false);

    // Reopen where you were: the space's most recent tab, loaded lazily.
    if (this.setup.behavior.restoreSession && this.view === "browser") {
      const first = this.mostRecentTab(activeSpace(this.library));
      if (first) this.activate(first);
    }
    this.layout();
    if (this.view === "browser") this.checkSchedule();
  }

  /* ---------- Timetable, focus, toasts ---------- */

  /** A space whose class (or work) time has just started comes forward, once per slot. */
  private checkSchedule(): void {
    const space = scheduledSpace(this.library, new Date());
    const id = space ? `${space.id}` : null;
    if (id === this.lastSlot) return;
    this.lastSlot = id;
    if (space && space.id !== this.library.activeSpaceId && this.view === "browser" && !focusOn(this.library, new Date())) {
      this.switchSpace(space.id);
      this.toast(this.t("schedule.switched", { name: space.name }));
    }
  }

  /** While a focus session runs, other spaces stay shut. Says so (once) and returns false. */
  private mayEnter(spaceId: string | undefined): boolean {
    const focus = focusOn(this.library, new Date());
    if (!focus || !spaceId || focus.id === spaceId) return true;
    this.toast(this.t("focus.blocked", { name: focus.name }));
    return false;
  }

  private armFocus(): void {
    if (this.focusTimer) clearTimeout(this.focusTimer);
    this.focusTimer = null;
    const focus = this.library.focus;
    if (!focus) return;
    const left = Date.parse(focus.until) - Date.now();
    if (left <= 0) {
      delete this.library.focus;
      return;
    }
    this.focusTimer = setTimeout(() => {
      delete this.library.focus;
      this.focusTimer = null;
      this.saveLibrary();
      this.toast(this.t("focus.done"));
      this.emit();
    }, Math.min(left, 2 ** 31 - 1));
  }

  /** A short message at the bottom of the page that fades on its own. Never covers a prompt. */
  private toast(text: string): void {
    if (this.overlayState?.kind === "command") this.hideOverlay();
    if (this.overlayState && this.overlayState.kind !== "toast" && this.overlayState.kind !== "notice" && this.overlayState.kind !== "slide") return;
    // A reminder waiting for an answer isn't covered by a passing message.
    if (this.overlayState?.kind === "notice" && this.overlayState.notice === "alert") return;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.showOverlay({ kind: "toast", text });
    this.toastTimer = setTimeout(() => {
      if (this.overlayState?.kind === "toast") this.hideOverlay();
    }, 2400);
  }

  /* ---------- Sync: iCloud Drive and Google Drive ---------- */

  /** Starts syncing through iCloud. fresh: just turned on, so take what's in iCloud (another Mac's) over what's here. */
  private startSync(fresh: boolean): void {
    if (this.clouds.some((c) => c.name === "icloud") || !icloudAvailable()) return;
    const paths = syncPaths();
    const read = (p: string) => {
      try {
        return readFileSync(p, "utf8");
      } catch {
        return "";
      }
    };
    const newer = (p: string, local: string) => {
      try {
        return statSync(p).mtimeMs > statSync(local).mtimeMs;
      } catch {
        return existsSync(p);
      }
    };
    const cloud: Cloud = {
      name: "icloud",
      setup: "",
      library: "",
      write: (file, text) => writeAtomic(file === "setup" ? paths.setup : paths.library, text),
      stop: () => undefined,
    };
    this.clouds.push(cloud);
    const setupText = read(paths.setup);
    if (setupText && (fresh || newer(paths.setup, this.paths.setup))) this.takeCloudSetup(cloud, setupText);
    const libraryText = read(paths.library);
    if (libraryText && (fresh || newer(paths.library, this.paths.library))) this.takeCloudLibrary(cloud, libraryText);
    this.pushCloud();
    const stopSetup = watchFile(paths.setup, () => cloud.setup, (text) => this.takeCloudSetup(cloud, text));
    const stopLibrary = watchFile(paths.library, () => cloud.library, (text) => this.takeCloudLibrary(cloud, text));
    cloud.stop = () => {
      stopSetup();
      stopLibrary();
    };
  }

  private stopSync(name: Cloud["name"]): void {
    for (const c of this.clouds.filter((c) => c.name === name)) c.stop();
    this.clouds = this.clouds.filter((c) => c.name !== name);
  }

  private takeCloudSetup(cloud: Cloud, text: string): void {
    if (!this.clouds.includes(cloud)) return;
    cloud.setup = text;
    if (text === this.setupText) return;
    writeAtomic(this.paths.setup, text);
    this.loadSetupText(text);
    this.onMenuChange();
  }

  private takeCloudLibrary(cloud: Cloud, text: string): void {
    if (!this.clouds.includes(cloud)) return;
    cloud.library = text;
    let remote: Library;
    try {
      remote = readLibrary(JSON.parse(text));
    } catch {
      return;
    }
    const merged = mergeSynced(this.library, remote);
    for (const id of [...this.views.keys()]) if (!merged.items[id]) this.unload(id);
    this.library = merged;
    if (this.activeTabId && !this.library.items[this.activeTabId]) this.activeTabId = null;
    this.libraryWriter.write(JSON.stringify(persistable(this.library)));
    // Any other place this syncs to gets the change too.
    if (this.clouds.length > 1) this.saveLibrary();
    this.layout();
    this.emit();
  }

  /** Writes the Setup and the library's shape everywhere it syncs to, where either changed. */
  private pushCloud(): void {
    if (this.clouds.length === 0) return;
    const lib = JSON.stringify(syncedView(this.library), null, 1);
    for (const cloud of this.clouds) {
      if (this.setupText !== cloud.setup) {
        cloud.setup = this.setupText;
        cloud.write("setup", this.setupText);
      }
      if (lib !== cloud.library) {
        cloud.library = lib;
        cloud.write("library", lib);
      }
    }
  }

  private get driveTokenPath(): string {
    return join(dirname(this.paths.prefs), "drive-token");
  }

  /** Held only in memory when there's no keychain to lock it with. */
  private driveTokenInMemory: string | null = null;

  /**
   * Whether the system can lock the token away. Linux without a keyring (GNOME Keyring, KWallet)
   * falls back to "basic_text", a key built into Chromium: as good as plain text, so Cairn won't
   * write the token to disk there.
   */
  private get keychain(): boolean {
    if (!safeStorage.isEncryptionAvailable()) return false;
    return process.platform !== "linux" || safeStorage.getSelectedStorageBackend() !== "basic_text";
  }

  /**
   * For Settings: whether Drive's sign-in can only be kept until you quit. Only Linux can lack a
   * keyring, and asking touches the keychain, so it's asked there alone, once (a Mac would be
   * asked for the keychain on every screen update otherwise).
   */
  private memoryOnlyAnswer: boolean | null = null;
  private get driveMemoryOnly(): boolean {
    if (process.platform !== "linux" || !app.isReady()) return false;
    this.memoryOnlyAnswer ??= !this.keychain;
    return this.memoryOnlyAnswer;
  }

  /** The refresh token, encrypted with the system keychain. */
  private readDriveToken(): string | null {
    if (!this.keychain) return this.driveTokenInMemory;
    try {
      return safeStorage.decryptString(readFileSync(this.driveTokenPath));
    } catch {
      return null;
    }
  }

  private writeDriveToken(token: string): void {
    if (!this.keychain) {
      this.driveTokenInMemory = token;
      rmSync(this.driveTokenPath, { force: true });
      return;
    }
    writeFileSync(this.driveTokenPath, safeStorage.encryptString(token), { mode: 0o600 });
  }

  private forgetDriveToken(): void {
    this.driveTokenInMemory = null;
    rmSync(this.driveTokenPath, { force: true });
  }

  /**
   * Starts syncing through Google Drive. fresh: just turned on, so what's already in Drive
   * (another computer's) wins; otherwise whichever side changed last does. Drive has no file
   * watching, so Cairn looks every minute, and whenever its window comes to the front.
   */
  private async startDrive(fresh: boolean): Promise<void> {
    const client = builtInClient();
    const token = this.readDriveToken();
    if (!client || !token || this.clouds.some((c) => c.name === "drive")) return;
    const files = new DriveFiles(client, token, (url, init) => net.fetch(url, init));
    let lastLook = 0;
    const cloud: Cloud = {
      name: "drive",
      setup: "",
      library: "",
      write: (file, text) => {
        files.write(file === "setup" ? "setup.json" : "library.json", text).then(
          () => this.driveDone(null),
          (e: unknown) => this.driveDone(e),
        );
      },
      stop: () => {
        clearInterval(timer);
        this.win.off("focus", onFocus);
      },
    };
    const look = async (first: boolean) => {
      lastLook = Date.now();
      try {
        const remote = await files.list();
        for (const [name, r] of remote) {
          const kind = name === "setup.json" ? "setup" : "library";
          const known = cloud[kind];
          if (known && md5(known) === r.md5) continue;
          if (first && !fresh) {
            const local = kind === "setup" ? this.paths.setup : this.paths.library;
            const localAt = existsSync(local) ? statSync(local).mtimeMs : 0;
            if (r.modified <= localAt) continue;
          }
          const text = await files.download(r.id);
          if (kind === "setup") this.takeCloudSetup(cloud, text);
          else this.takeCloudLibrary(cloud, text);
        }
        this.driveDone(null);
      } catch (e) {
        this.driveDone(e);
      }
    };
    const onFocus = () => {
      if (Date.now() - lastLook > 15_000) void look(false);
    };
    const timer = setInterval(() => void look(false), 60_000);
    this.win.on("focus", onFocus);
    this.clouds.push(cloud);
    await look(true);
    this.pushCloud();
  }

  private driveDone(e: unknown): void {
    if (e instanceof DriveError && e.signedOut) {
      // Google ended Cairn's access (you removed it, or changed your password): stop, and say so.
      this.stopSync("drive");
      this.forgetDriveToken();
      delete this.prefs.drive;
      this.savePrefs();
      this.driveState = { busy: false, error: this.t("sync.drive.signedOut"), at: null };
    } else if (e) this.driveState = { ...this.driveState, error: this.t("sync.drive.offline") };
    else this.driveState = { ...this.driveState, error: null, at: Date.now() };
    this.emit();
  }

  private async setDrive(on: boolean): Promise<ActionResult> {
    if (!on) {
      this.stopSync("drive");
      const token = this.readDriveToken();
      this.forgetDriveToken();
      delete this.prefs.drive;
      this.savePrefs();
      this.driveState = { busy: false, error: null, at: null };
      this.emit();
      if (token) void revoke(token, (url, init) => net.fetch(url, init));
      return { ok: true };
    }
    const client = builtInClient();
    if (!client) return { ok: false, message: this.t("sync.drive.unavailable") };
    this.driveState = { busy: true, error: null, at: null };
    this.emit();
    try {
      const r = await signIn(client, (url) => shell.openExternal(url), (url, init) => net.fetch(url, init));
      this.writeDriveToken(r.refreshToken);
      this.prefs.drive = { email: r.email };
      this.savePrefs();
      this.driveState = { busy: false, error: null, at: null };
      await this.startDrive(true);
      return { ok: true };
    } catch {
      this.driveState = { busy: false, error: null, at: null };
      this.emit();
      return { ok: false, message: this.t("sync.drive.failed") };
    }
  }

  /* ---------- Extensions (experimental) ---------- */

  /** Turns extensions on: every account's logins get them, and the open tabs are known to them. */
  private async startExtensions(): Promise<void> {
    if (!this.extensions) {
      this.extensions = new Extensions(
        {
          win: this.win,
          openTab: (url, active) => {
            const id = this.openTab(url, "new", active, /^chrome-extension:\/\//.test(url));
            return id ? (this.ensureView(id)?.webContents ?? null) : null;
          },
          selectTab: (wc) => {
            const id = this.tabIdOf(wc);
            if (id) this.activate(id);
          },
          // An extension closing a tab (chrome.tabs.remove). The library says the same when a page is
          // destroyed under it, as every page is while Cairn quits: that must never take the tab away.
          closeTab: (wc) => {
            if (this.closing || wc.isDestroyed()) return;
            const id = this.tabIdOf(wc);
            if (id) this.closeTab(id);
          },
          changed: () => this.emit(),
          remove: (id) => void this.removeExtensionAsking(id),
          label: (key) => this.t(key),
        },
        this.prefs.unpackedExtensions ?? [],
      );
    }
    const sessions = [...this.configured].filter((s) => s.isPersistent());
    await this.extensions.start(sessions, [...this.views.values()].map((v) => v.webContents), this.activeContents());
  }

  private tabIdOf(wc: WebContents): string | undefined {
    // A view whose page is gone has no webContents (as Cairn quits): skip it.
    return [...this.views].find(([, v]) => v.webContents && !v.webContents.isDestroyed() && v.webContents.id === wc.id)?.[0];
  }

  private async removeExtension(id: string): Promise<void> {
    if (!this.extensions) return;
    const unpacked = await this.extensions.remove(id);
    if (unpacked.length) this.prefs.unpackedExtensions = unpacked;
    else delete this.prefs.unpackedExtensions;
    this.savePrefs();
  }

  /** From an extension button's right-click menu: asks first, as Chrome does (its settings go too). */
  private async removeExtensionAsking(id: string): Promise<void> {
    const name = this.extensions?.list().find((e) => e.id === id)?.name ?? id;
    const r = await dialog.showMessageBox(this.win, {
      type: "question",
      buttons: [this.t("ext.remove"), this.t("ext.cancel")],
      defaultId: 0,
      cancelId: 1,
      message: this.t("ext.removeAsk", { name }),
      detail: this.t("ext.removeDetail"),
    });
    if (r.response !== 0) return;
    await this.removeExtension(id);
    this.toast(this.t("ext.removed", { name }));
  }

  /** Adds an extension from the Chrome Web Store, after showing what it can do and asking. */
  private async addExtension(id: string, ask = true): Promise<ActionResult> {
    if (!this.extensions?.enabled) return { ok: false, message: this.t("ext.off") };
    if (this.extensions.has(id)) return { ok: true };
    this.extensionBusy = id;
    this.emit();
    try {
      const pending = await this.extensions.download(id);
      const name = displayName(pending.path, pending.manifest);
      if (ask) {
        const can = describePermissions(pending.manifest).map((p) => `• ${this.t(`ext.perm.${p}` as MessageKey)}`);
        const r = await dialog.showMessageBox(this.win, {
          type: "question",
          buttons: [this.t("ext.add"), this.t("ext.cancel")],
          defaultId: 0,
          cancelId: 1,
          message: this.t("ext.confirm", { name }),
          detail: [can.length ? this.t("ext.itCan") : this.t("ext.itCanLittle"), ...can, "", this.t("ext.trust")].join("\n"),
        });
        if (r.response !== 0) {
          await this.extensions.discard(pending);
          return { ok: true };
        }
      }
      await this.extensions.add(pending);
      this.toast(this.t("ext.added", { name }));
      return { ok: true };
    } catch (e) {
      return { ok: false, message: this.t("ext.failed", { reason: e instanceof Error ? e.message : String(e) }) };
    } finally {
      this.extensionBusy = null;
      this.emit();
    }
  }

  /** The Web Store extension being downloaded right now, for the sidebar's button. */
  private extensionBusy: string | null = null;

  /** For CI's extension test only (index.ts exposes it in development builds with a throwaway profile). */
  extensionTestHooks() {
    return {
      loadUnpacked: async (path: string) => (await this.extensions?.addUnpacked(path))?.id ?? null,
      install: (id: string) => this.addExtension(id, false),
      list: () => this.extensions?.list() ?? [],
      menu: (url: string) => {
        const wc = [...this.views.values()].map((v) => v.webContents).find((w) => w.getURL() === url);
        const params = { x: 0, y: 0, linkURL: "", srcURL: "", pageURL: url, frameURL: "", selectionText: "", isEditable: false, mediaType: "none", editFlags: {} } as unknown as ContextMenuParams;
        return wc ? (this.extensions?.menuItems(wc, params) ?? []).map((i) => i.label) : [];
      },
    };
  }

  /* ---------- Surfaces ---------- */

  private loadSurface(wc: WebContents, surface: "chrome" | "overlay" | "notes"): void {
    const dev = process.env.ELECTRON_RENDERER_URL;
    if (dev) void wc.loadURL(`${dev}?surface=${surface}`);
    else void wc.loadURL(`cairn://app/index.html?surface=${surface}`);
  }

  /** The browser's own UI never navigates, never opens windows, never gets permissions. */
  private lockDownUi(wc: WebContents): void {
    wc.on("will-navigate", (e) => e.preventDefault());
    wc.setWindowOpenHandler(() => ({ action: "deny" }));
    wc.session.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
  }

  private justPipped(wc: WebContents | null | undefined): boolean {
    const at = wc ? this.pipAt.get(wc.id) : undefined;
    return at !== undefined && Date.now() - at < 2000;
  }

  isUi(event: IpcMainInvokeEvent): boolean {
    return event.sender.id === this.win.webContents.id || event.sender.id === this.overlay.webContents.id || (this.notesView !== null && event.sender.id === this.notesView.webContents.id);
  }

  t(key: MessageKey, vars?: Record<string, string | number>): string {
    return translate(this.prefs.lang, key, vars);
  }

  get keys(): Record<string, string> {
    return this.setup.keys;
  }

  get lang(): Lang {
    return this.prefs.lang;
  }

  /* ---------- State ---------- */

  state(): AppState {
    return {
      platform: process.platform,
      narrow: this.narrow,
      switchCause: this.switchCause,
      darkIcons: this.darkIcons,
      dark: nativeTheme.shouldUseDarkColors,
      setup: this.setup,
      setupPath: this.paths.setup,
      problems: this.problems,
      changes: diffSetup(this.setup),
      library: this.library,
      live: this.live,
      activeTabId: this.activeTabId,
      split: this.split,
      paneRects: this.split && !this.fullscreen && this.view === "browser" ? [...this.paneLayout()].map(([id, rect]) => ({ id, rect })) : [],
      reader: this.reader?.tabId ?? null,
      overlay: this.overlayState,
      view: this.view,
      prefs: this.prefs,
      find: this.findState,
      suggestions: this.suggestions,
      history: this.historyHits.map(({ url, title, lastVisit }) => ({ url, title, lastVisit })),
      downloads: this.downloads.map(({ id, name, received, total, state, at, image, missing }) => ({ id, name, received, total, state, at, image, ...(missing ? { missing } : {}) })),
      watches: this.watcher.info(),
      drafts: this.memory.draftInfo(),
      noteHits: this.noteHits,
      notes: this.notesState(),
      sent: readSent(this.library.sent),
      captures: [...this.captures, ...this.shots.map(({ id, name, at }) => ({ id, name, at, system: true }))].sort((a, b) => b.at - a.at).slice(0, 300),
      screenshots: this.prefs.screenshots && this.shotsDir ? { dir: this.shotsDir, denied: this.shotsDenied, copy: this.prefs.screenshots.copy } : null,
      version: app.getVersion(),
      update: this.update && this.setup.behavior.checkUpdates && this.update.version !== this.dismissedUpdate ? this.update : null,
      ports: this.ports,
      icloud: icloudAvailable(),
      drive: { available: builtInClient() !== null, email: this.prefs.drive?.email ?? null, memoryOnly: this.driveMemoryOnly, ...this.driveState },
      extensions: { on: this.extensions?.enabled === true, list: this.extensions?.enabled ? this.extensions.list() : [], busy: this.extensionBusy },
    };
  }

  /* ---------- Updates ---------- */



  private update: AppState["update"] = null;
  private dismissedUpdate: string | null = null;

  /** Windows and the Linux AppImage download updates themselves; null elsewhere, or once that failed. */
  private selfUpdater: Promise<SelfUpdate | null> | null = null;

  /**
   * Checks for a newer release shortly after launch and every 12 hours, while the Setup allows it.
   * Where Cairn can update itself (auto-update.ts) it downloads the update and offers a restart;
   * elsewhere, or if that fails, the sidebar says a new version is out and links to it.
   */
  private scheduleUpdateChecks(): void {
    const test = process.env.CAIRN_SMOKE_TEST;
    if ((test && test !== "update") || !app.isPackaged) return;
    if (canSelfUpdate()) {
      const failed = (error: unknown) => {
        if (test) console.log("CAIRN_UPDATE_FAILED", error);
        // Fall back to the notice, unless an update is already downloaded and waiting.
        if (this.selfUpdater && !this.update?.ready) {
          this.selfUpdater = null;
          void run();
        }
      };
      const ready = (version: string) => {
        this.update = { version, url: RELEASES, ready: true };
        this.emit();
        if (test) console.log(`CAIRN_UPDATE_READY ${version}`);
      };
      this.selfUpdater = selfUpdate(ready, failed).catch((e: unknown) => {
        failed(e);
        return null;
      });
    }
    const run = async () => {
      if (!this.setup.behavior.checkUpdates || this.update?.ready) return;
      const self = await this.selfUpdater;
      if (self) return void self.check();
      const found = await checkForUpdate(app.getVersion());
      if (found?.version !== this.update?.version) {
        this.update = found ? { ...found, ready: false } : null;
        this.emit();
      }
    };
    setTimeout(() => void run(), test ? 0 : 20_000).unref?.();
    setInterval(() => void run(), 12 * 60 * 60 * 1000).unref?.();
  }

  private installUpdate(): void {
    if (!this.update?.ready || !this.selfUpdater) return;
    void this.selfUpdater.then((u) => u?.install());
  }

  /** Set once the window starts closing: pages and timers still fire as Cairn quits, with nothing left to show them in. */
  private closing = false;

  private emit(): void {
    if (this.emitQueued || this.closing) return;
    this.emitQueued = true;
    setImmediate(() => {
      this.emitQueued = false;
      // Reading a closed window's webContents throws ("Object has been destroyed"): during quit
      // that was an error dialog for every page and timer still running.
      if (this.closing || this.win.isDestroyed()) return;
      const state = this.state();
      for (const wc of [this.win.webContents, this.overlay.webContents, this.notesView?.webContents]) if (wc && !wc.isDestroyed()) wc.send("cairn:state", state);
    });
  }

  /** Checks each favicon once, in the background; dark ones are announced in state. */
  private checkIcon(url: string | undefined): void {
    if (!url || this.iconTone.has(url) || this.iconTone.size > 2000) return;
    this.iconTone.set(url, false);
    void iconIsDark(url).then((dark) => {
      if (!dark) return;
      this.iconTone.set(url, true);
      this.darkIcons = [...this.darkIcons, url];
      this.emit();
    });
  }

  private checkIcons(): void {
    for (const item of Object.values(this.library.items)) if ("favicon" in item) this.checkIcon(item.favicon);
  }

  private saveLibrary(): void {
    this.checkIcons();
    if (this.clouds.length > 0) {
      if (this.cloudTimer) clearTimeout(this.cloudTimer);
      this.cloudTimer = setTimeout(() => this.pushCloud(), 1500);
    }
    this.libraryWriter.write(JSON.stringify(persistable(this.library)));
    this.emit();
  }

  private cloudTimer: NodeJS.Timeout | null = null;

  private savePrefs(): void {
    this.prefsWriter.write(JSON.stringify(this.prefs, null, 2));
  }

  private saveSetup(next: Setup, problems: SetupProblem[] = []): void {
    this.setup = next;
    this.problems = problems;
    this.setupText = serializeSetup(next);
    writeAtomic(this.paths.setup, this.setupText);
    this.applySetup();
    this.pushCloud();
    this.onMenuChange();
  }

  private loadSetupText(text: string): void {
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch (e) {
      this.problems = [{ path: "", message: `Your Setup file isn't valid JSON yet (${e instanceof Error ? e.message : "parse error"}). Keeping the last good version.` }];
      this.emit();
      return;
    }
    const { setup, problems } = readSetup(raw);
    this.setup = setup;
    this.problems = problems;
    this.setupText = text;
    this.applySetup();
    this.pushCloud();
    this.onMenuChange();
  }

  private applyAdBlock(): void {
    const allow = this.setup.sites.filter((r) => r.ads === false);
    void this.adblock.apply(this.setup.behavior.blockAds, allow);
  }

  private applySetup(): void {
    nativeTheme.themeSource = this.setup.theme.mode;
    this.watchEdge();
    this.applyAdBlock();
    for (const [id, view] of this.views) this.applySiteRules(id, view.webContents);
    this.layout();
    this.emit();
  }

  /* ---------- Layout ---------- */

  private contentBounds(): Rectangle {
    const { width, height } = this.win.getContentBounds();
    if (this.fullscreen) return { x: 0, y: 0, width, height };
    // The page sits flush against the sidebar and the window's edges: no frame around it.
    const side = this.setup.layout.compact ? COMPACT_EDGE : this.narrow ? RAIL_W : SIDEBAR_W;
    const x = this.setup.layout.sidebar === "left" ? side : 0;
    return { x, y: 0, width: Math.max(100, width - side), height };
  }

  private inSplit(id: string): boolean {
    return panes(this.split).includes(id);
  }

  /** Where each tab on screen goes: the panes of a split, or the whole content area for one tab. */
  private paneLayout(): Map<string, Rectangle> {
    const b = this.contentBounds();
    if (this.split && !this.fullscreen) return paneRects(this.split, b, GAP);
    return new Map(this.activeTabId ? [[this.activeTabId, b]] : []);
  }

  private layout(): void {
    if (this.win.isDestroyed()) return;
    const showTab = this.view === "browser" && this.activeTabId !== null;
    const pair = showTab && this.split && !this.fullscreen ? this.split : null;
    const rects = this.paneLayout();
    for (const [id, view] of this.views) {
      const attached = this.win.contentView.children.includes(view);
      const rect = showTab ? rects.get(id) : undefined;
      const readerHere = !pair && this.reader?.tabId === id;
      if (rect && !this.live[id]?.crashed && !readerHere) {
        if (!attached) this.win.contentView.addChildView(view, 0);
        view.setBounds(rect);
        view.setBorderRadius(0);
      } else if (attached) {
        this.win.contentView.removeChildView(view);
      }
    }
    if (this.reader) {
      const show = showTab && !pair && this.reader.tabId === this.activeTabId;
      const attached = this.win.contentView.children.includes(this.reader.view);
      if (show) {
        if (!attached) this.win.contentView.addChildView(this.reader.view, 0);
        this.reader.view.setBounds(this.contentBounds());
        this.reader.view.setBorderRadius(0);
      } else if (attached) this.win.contentView.removeChildView(this.reader.view);
    }
    this.layoutNotes();
    if (this.overlayShown) {
      const { width, height } = this.win.getContentBounds();
      if (this.overlayState?.kind === "find") {
        const b = this.contentBounds();
        this.overlay.setBounds({ x: b.x + b.width - 380, y: b.y + 8, width: 372, height: 64 });
      } else if (this.overlayState?.kind === "drop" || this.overlayState?.kind === "slide") {
        this.overlay.setBounds(this.contentBounds());
      } else if (this.overlayState?.kind === "toast") {
        const b = this.contentBounds();
        this.overlay.setBounds({ x: b.x + Math.round(b.width / 2) - 260, y: b.y + b.height - 96, width: 520, height: 84 });
      } else if (this.overlayState?.kind === "notice") {
        const b = this.contentBounds();
        this.overlay.setBounds({ x: b.x + b.width - 380, y: b.y + 8, width: 372, height: this.overlayState.notice === "passkey" ? 128 : 150 });
      } else {
        this.overlay.setBounds({ x: 0, y: 0, width, height });
      }
    }
    if (this.peekView && this.overlayState?.kind === "peek") {
      const frame = this.peekFrame();
      if (JSON.stringify(frame) !== JSON.stringify(this.overlayState.frame)) {
        this.overlayState = { ...this.overlayState, frame };
        this.emit();
      }
      this.peekView.setBounds({ x: frame.x, y: frame.y + PEEK_BAR, width: frame.width, height: frame.height - PEEK_BAR });
    }
  }

  /** Toggles reader mode on the active tab. Returns a message when the page isn't an article. */
  async toggleReader(): Promise<ActionResult> {
    const id = this.activeTabId;
    if (this.reader && this.reader.tabId === id) {
      this.exitReader();
      return { ok: true };
    }
    this.exitReader();
    const wc = this.activeContents();
    if (!id || !wc) return { ok: false };
    const article = await extractArticle(wc).catch(() => null);
    if (!article) return { ok: false, message: this.t("reader.none") };
    const view = new WebContentsView({ webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false, partition: "cairn-reader", spellcheck: false } });
    view.setBackgroundColor(nativeTheme.shouldUseDarkColors ? "#15181c" : "#f8f9fa");
    const page = wc.getURL();
    // Links leave reader mode and open in the tab; nothing opens windows.
    view.webContents.on("will-navigate", (e) => {
      e.preventDefault();
      if (/^https?:/i.test(e.url)) {
        this.exitReader();
        void wc.loadURL(e.url).catch(() => undefined);
      }
    });
    view.webContents.setWindowOpenHandler((d) => {
      if (/^https?:/i.test(d.url)) this.openUrl(d.url, "new");
      return { action: "deny" };
    });
    this.reader = { tabId: id, view };
    void view.webContents.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(readerHtml(article, page, { dark: nativeTheme.shouldUseDarkColors, font: this.setup.theme.font }))}`);
    this.layout();
    this.emit();
    return { ok: true };
  }

  private exitReader(): void {
    const r = this.reader;
    if (!r) return;
    this.reader = null;
    if (this.win.contentView.children.includes(r.view)) this.win.contentView.removeChildView(r.view);
    r.view.webContents.close();
    this.layout();
    this.emit();
  }

  /** The preview card: centred over the page area, leaving the page visible around it. */
  private peekFrame(): { x: number; y: number; width: number; height: number } {
    const b = this.contentBounds();
    const width = Math.min(1040, Math.round(b.width * 0.86));
    const height = Math.round(b.height * 0.88);
    return { x: b.x + Math.round((b.width - width) / 2), y: b.y + Math.round((b.height - height) / 2), width, height };
  }

  /**
   * Preview a link in a card; Open as tab keeps it, anything else dismisses it. partition: the
   * account of the tab the link came from, so a link from a School tab peeks signed in as School.
   */
  peek(url: string, partition?: string, from?: string): void {
    if (this.view === "onboarding") return this.openUrl(url, "new");
    if (this.peekView && this.overlayState?.kind === "peek") {
      this.peekStart = url;
      void this.peekView.webContents.loadURL(url).catch(() => undefined);
      return;
    }
    this.hideOverlay();
    this.peekParent = from;
    this.peekStart = url;
    const peekPartition = partition ?? this.spacePartitionOf(activeSpace(this.library));
    this.sessionFor(peekPartition);
    const view = new WebContentsView({
      webPreferences: { partition: peekPartition, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, safeDialogs: true, spellcheck: true },
    });
    view.setBackgroundColor(nativeTheme.shouldUseDarkColors ? "#15181c" : "#ffffff");
    view.setBorderRadius(RADIUS[this.setup.theme.radius]);
    const wc = view.webContents;
    this.partitions.set(wc.id, peekPartition);
    const sync = () => {
      if (this.overlayState?.kind !== "peek") return;
      this.overlayState = { ...this.overlayState, url: wc.getURL() || this.overlayState.url, title: wc.getTitle() };
      this.emit();
    };
    // Kept so they can come off again: "Open as tab" hands this very page to a tab, which wires its own.
    const off: (() => void)[] = [];
    const listen = <A extends unknown[]>(event: string, fn: (...args: A) => void) => {
      const emitter = wc as unknown as NodeJS.EventEmitter;
      emitter.on(event, fn as (...args: unknown[]) => void);
      off.push(() => emitter.removeListener(event, fn as (...args: unknown[]) => void));
    };
    listen("page-title-updated", sync);
    listen("did-navigate", sync);
    listen("did-navigate-in-page", sync);
    listen("will-navigate", (e: Electron.Event<Electron.WebContentsWillNavigateEventParams>) => this.guardScheme(e, e.url, wc));
    listen("context-menu", (_e: Electron.Event, params: ContextMenuParams) => this.contextMenu(wc, params));
    wc.setWindowOpenHandler((details) => {
      if (/^https?:/i.test(details.url)) this.openUrl(details.url, "new");
      return { action: "deny" };
    });
    listen("before-input-event", (e: Electron.Event, input: Electron.Input) => {
      if (input.type === "keyDown" && input.key === "Escape") {
        e.preventDefault();
        this.hideOverlay();
      }
    });
    off.push(this.claimShortcuts(wc));
    this.peekOff = () => off.forEach((f) => f());
    this.peekView = view;
    this.showOverlay({ kind: "peek", url, title: "", frame: this.peekFrame() });
    this.win.contentView.addChildView(view);
    this.layout();
    void wc.loadURL(url).catch(() => undefined);
    wc.focus();
  }

  /**
   * Closes a page once it has handed over what you typed in the last moment (src/preload/memory.ts
   * waits a little after each key): at most 300 ms, silent, and already off screen meanwhile.
   */
  private closeAfterFlush(wc: WebContents, id: string, isPrivate: boolean): void {
    if (wc.isDestroyed()) return;
    const wcId = wc.id;
    this.leaving.set(wcId, { id, private: isPrivate });
    wc.setAudioMuted(true);
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      ipcMain.removeListener("cairn:flushed", answered);
      if (!wc.isDestroyed()) wc.close();
      this.leaving.delete(wcId);
    };
    const answered = (e: IpcMainEvent): void => {
      if (e.sender === wc) finish();
    };
    const timer = setTimeout(finish, 300);
    ipcMain.on("cairn:flushed", answered);
    try {
      wc.send("cairn:flush");
    } catch {
      finish();
    }
  }

  /**
   * "Open as tab": the card's page itself becomes the tab, as it is (signed in, half-filled, where
   * the video was), when the tab browses with the same login as the card. Under another login it
   * can't: the tab starts again from the link that was clicked, not from wherever redirects took
   * the card, since those can be one step of a sign-in that only works under the login it began
   * in (a college portal's cookie check failed exactly so).
   */
  private peekToTab(): void {
    const view = this.peekView;
    const state = this.overlayState;
    if (!view || state?.kind !== "peek") return;
    const wc = view.webContents;
    const parent = this.peekParent;
    const start = this.peekStart ?? state.url;
    const url = wc.isDestroyed() ? "" : wc.getURL();
    const routed = url ? routeFor(this.library, url) : null;
    const space = routed && !focusOn(this.library, new Date()) ? routed : activeSpace(this.library);
    if (!url || !/^https?:/i.test(url) || this.partitions.get(wc.id) !== this.spacePartitionOf(space)) {
      this.hideOverlay();
      this.openUrl(start, "new", true, parent);
      return;
    }
    // Off the card, still alive: hideOverlay finds no card to close.
    this.peekOff?.();
    this.peekOff = null;
    this.peekView = null;
    this.hideOverlay();
    if (this.win.contentView.children.includes(view)) this.win.contentView.removeChildView(view);
    const title = wc.getTitle() || url;
    const item: TabItem = { id: newId("tab"), kind: "tab", url, title, lastActive: new Date().toISOString() };
    if (parent && locate(this.library, parent)?.space?.id === space.id) item.parent = parent;
    this.library.items[item.id] = item;
    space.today.unshift(item.id);
    this.views.set(item.id, view);
    this.live[item.id] = { url, title, loading: wc.isLoading(), canGoBack: wc.navigationHistory.canGoBack(), canGoForward: wc.navigationHistory.canGoForward(), audible: wc.isCurrentlyAudible(), muted: wc.isAudioMuted() };
    this.wireTab(item.id, wc);
    this.extensions?.addTab(wc);
    this.applySiteRules(item.id, wc);
    if (this.remembers(item.id)) this.history.visit(url, title);
    this.activate(item.id);
    this.trimLiveTabs();
  }

  private closePeek(): void {
    const view = this.peekView;
    if (!view) return;
    this.peekOff = null;
    this.peekView = null;
    if (this.win.contentView.children.includes(view)) this.win.contentView.removeChildView(view);
    this.partitions.delete(view.webContents.id);
    view.webContents.close();
  }

  private showOverlay(next: Overlay): void {
    if (this.closing || this.win.isDestroyed()) return;
    this.overlayState = next;
    if (!this.overlayShown) {
      this.win.contentView.addChildView(this.overlay);
      this.overlayShown = true;
    }
    this.layout();
    // Notices sit over the page without taking the keyboard from it; a preview card gives it to its page.
    if (next.kind !== "notice" && next.kind !== "peek" && next.kind !== "drop" && next.kind !== "toast" && next.kind !== "slide") this.overlay.webContents.focus();
    this.emit();
  }

  /** Shows or hides the passkey notice for the active tab as it moves through sign-in. */
  syncNotice(id: string, url: string): void {
    if (id !== this.activeTabId) return;
    const showing = this.overlayState?.kind === "notice" && this.overlayState.notice === "passkey" && this.overlayState.tabId === id;
    if (isPasskeyStep(url)) {
      if (!this.overlayState) this.showOverlay({ kind: "notice", notice: "passkey", tabId: id });
    } else if (showing) {
      this.hideOverlay();
    }
  }

  hideOverlay(): void {
    if (this.overlayState?.kind === "find") this.activeContents()?.stopFindInPage("clearSelection");
    if (this.overlayState?.kind === "capture") this.captureToNotes = false;
    this.noteHits = [];
    if (this.overlayState?.kind === "peek") this.closePeek();
    if (this.overlayState?.kind === "permission") {
      const pending = this.pendingPermissions.get(this.overlayState.id);
      if (pending) this.answerPermission(this.overlayState.id, false, false);
    }
    this.overlayState = null;
    this.findState = null;
    this.suggestions = [];
    this.historyHits = [];
    // A toast's timer can end after the window has gone, as Cairn quits.
    if (this.closing || this.win.isDestroyed()) return;
    if (this.overlayShown) {
      this.win.contentView.removeChildView(this.overlay);
      this.overlayShown = false;
    }
    this.activeContents()?.focus();
    this.emit();
    this.nextPermission();
  }

  /* ---------- Tabs ---------- */

  private activeContents(): WebContents | null {
    return this.activeTabId ? (this.views.get(this.activeTabId)?.webContents ?? null) : null;
  }

  private tab(id: string): TabItem | null {
    const item = this.library.items[id];
    return isTab(item) ? item : null;
  }

  /** History a duplicated tab starts with, used once when its page is first created. */
  private readonly restoreHistory = new Map<string, { entries: Electron.NavigationEntry[]; index: number }>();

  private ensureView(id: string): WebContentsView | null {
    const existing = this.views.get(id);
    if (existing) return existing;
    const item = this.tab(id);
    if (!item) return null;
    const partition = this.partitionFor(id);
    this.sessionFor(partition);
    const view = new WebContentsView({
      webPreferences: {
        partition,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        allowRunningInsecureContent: false,
        navigateOnDragDrop: false,
        safeDialogs: true,
        spellcheck: true,
      },
    });
    view.setBackgroundColor(nativeTheme.shouldUseDarkColors ? "#15181c" : "#ffffff");
    this.views.set(id, view);
    this.partitions.set(view.webContents.id, partition);
    this.live[id] = { url: item.url, title: item.title, favicon: item.favicon, loading: true, canGoBack: false, canGoForward: false, audible: false, muted: false };
    this.wireTab(id, view.webContents);
    this.extensions?.addTab(view.webContents);
    const history = this.restoreHistory.get(id);
    this.restoreHistory.delete(id);
    if (history) void view.webContents.navigationHistory.restore(history).catch(() => view.webContents.loadURL(item.url).catch(() => undefined));
    else void view.webContents.loadURL(item.url).catch(() => undefined);
    this.trimLiveTabs();
    return view;
  }

  /** Keeps memory bounded: the least recently used background tabs unload (and reload when you return). */
  private trimLiveTabs(): void {
    while (this.views.size > MAX_LIVE_TABS) {
      const victim = this.lru.find((id) => id !== this.activeTabId && this.views.has(id) && !this.views.get(id)?.webContents.isCurrentlyAudible());
      if (!victim) break;
      this.unload(victim);
    }
  }

  /** Takes a tab's page away; `secret` says whether it was in a private space (unknown counts as private). */
  private unload(id: string, secret?: boolean): void {
    const view = this.views.get(id);
    if (!view) return;
    const where = locate(this.library, id);
    const isPrivate = secret ?? (!where || where.space?.private === true);
    if (this.win.contentView.children.includes(view)) this.win.contentView.removeChildView(view);
    this.extensions?.removeTab(view.webContents);
    this.partitions.delete(view.webContents.id);
    if (this.inSplit(id)) this.split = removePane(this.split, id);
    if (this.reader?.tabId === id) this.exitReader();
    this.views.delete(id);
    this.closeAfterFlush(view.webContents, id, isPrivate);
    delete this.live[id];
    this.insertedCss.delete(id);
    const i = this.lru.indexOf(id);
    if (i >= 0) this.lru.splice(i, 1);
  }

  /** Cairn's menu shortcuts by key ("Cmd+Shift+E"), read again whenever the menu is rebuilt. */
  private shortcutsOf: { menu: Menu | null; items: Map<string, Electron.MenuItem>; ids: Map<string, ShortcutId> } = { menu: null, items: new Map(), ids: new Map() };
  /** The window is too narrow for the whole sidebar (a small window, or the system's display zoom): only the rail of spaces shows. */
  private narrow = false;
  /** A page-first shortcut (PAGE_FIRST) waiting to hear whether the page handled it. */
  private pageFirst: { wc: number; code: string; item: Electron.MenuItem; at: number } | null = null;
  /** The page-first command Cairn ran itself, and whether it's running right now. */
  private ranPageFirst: { item: Electron.MenuItem; at: number } | null = null;
  private clickingPageFirst = false;

  /**
   * Whether a menu command should run. A page-first key the page leaves alone reaches the command
   * twice, from Cairn (cairn:key-unhandled) and from the menu's own accelerator, in either order:
   * the first one runs and the second is dropped, so ⌘[ goes back one page, not two.
   */
  menuMayRun(mi: Electron.MenuItem): boolean {
    const same = (a: Electron.MenuItem) => a === mi || (a.label === mi.label && String(a.accelerator) === String(mi.accelerator));
    const now = Date.now();
    if (this.clickingPageFirst) return true;
    const p = this.pageFirst;
    if (p && same(p.item) && now - p.at < 1500) {
      this.pageFirst = null;
      return true;
    }
    const r = this.ranPageFirst;
    if (r && same(r.item) && now - r.at < 1500) {
      this.ranPageFirst = null;
      return false;
    }
    return true;
  }

  /**
   * Cairn's shortcuts run before the page sees the key, so they work on any site (a page that takes
   * every key can't keep them) and on a page that has stopped answering. The exceptions hear the
   * key first, as in Chrome, and Cairn runs only if the page leaves it alone: PAGE_FIRST everywhere,
   * and EDITOR_FIRST in Google Docs, Sheets and Slides. Editing keys (copy, paste, undo) are the menu's roles, not Cairn's
   * commands, so pages keep those.
   */
  /**
   * After the Mac sleeps, a page can stay on screen but stop getting clicks until its view is put
   * back in the window; a page whose process died while you were away is reloaded.
   */
  private backFromAway(): void {
    const id = this.activeTabId;
    if (!id || this.win.isDestroyed()) return;
    if (this.live[id]?.crashed) {
      this.revive(id);
      this.toast(this.t("toast.revived"));
      return;
    }
    const view = this.views.get(id);
    if (view && this.win.contentView.children.includes(view)) {
      this.win.contentView.removeChildView(view);
      this.layout();
    }
  }

  /** Replaces a tab's dead or frozen page with a fresh one at the same address. */
  private revive(id: string): void {
    const live = this.live[id];
    const url = live?.url;
    const old = this.views.get(id)?.webContents;
    // A frozen page never answers the reload (or a "leave this page?" question): end it first.
    if (live?.hung && old && !old.isDestroyed()) {
      try {
        old.forcefullyCrashRenderer();
      } catch {
        // already gone
      }
    }
    this.unload(id);
    const view = this.ensureView(id);
    if (view && url && url !== this.tab(id)?.url) void view.webContents.loadURL(url).catch(() => undefined);
    this.layout();
  }

  /** Returns how to take the claim off again. */
  private claimShortcuts(wc: WebContents): () => void {
    const mac = process.platform === "darwin";
    const claim = (e: Electron.Event, input: Electron.Input): void => {
      const pressed = pressedAccelerator(input, mac);
      if (!pressed) return;
      const menu = Menu.getApplicationMenu();
      if (menu !== this.shortcutsOf.menu) {
        const items = new Map<string, Electron.MenuItem>();
        const walk = (list: Electron.MenuItem[]) => {
          for (const item of list) {
            if (item.submenu) walk(item.submenu.items);
            else if (item.accelerator && !item.role) items.set(normalAccelerator(String(item.accelerator), mac), item);
          }
        };
        walk(menu?.items ?? []);
        const ids = new Map<string, ShortcutId>();
        for (const s of SHORTCUTS) {
          const key = keyFor(this.setup.keys, s.id, mac);
          if (key) ids.set(normalAccelerator(key, mac), s.id);
        }
        this.shortcutsOf = { menu, items, ids };
      }
      const item = this.shortcutsOf.items.get(pressed);
      if (!item || !item.enabled) return;
      // Find and the other PAGE_FIRST keys go to the page first, as in Chrome: Google Docs, Sheets
      // and Slides open their own find, count words, change the indent. Only if the page leaves the
      // key alone does Cairn's command run (the page's preload says so: cairn:key-unhandled).
      const id = this.shortcutsOf.ids.get(pressed);
      if (wc !== this.win.webContents && id && pageHearsFirst(id, wc.getURL())) {
        this.pageFirst = { wc: wc.id, code: input.code, item, at: Date.now() };
        return;
      }
      e.preventDefault();
      item.click();
    };
    wc.on("before-input-event", claim);
    return () => wc.removeListener("before-input-event", claim);
  }

  private wireTab(id: string, wc: WebContents): void {
    this.claimShortcuts(wc);
    // A page that closes itself (window.close(), which Chromium allows a page with one history
    // entry, like a sign-in page's "you can close this tab"): the tab closes, as in Chrome, and
    // you land where you came from. While Cairn quits, pages close too: those tabs stay.
    // Electron emits "close" just before it destroys the page (WebContents::CloseContents); it isn't in its types.
    (wc as unknown as NodeJS.EventEmitter).once("close", () => {
      if (!this.closing && this.views.get(id)?.webContents === wc) this.closeTab(id);
    });
    // Pinch on a trackpad zooms into the page, as in Chrome and Safari (Electron leaves it off).
    // Set again on each page, since a new document can start back at the default.
    const pinch = () => void wc.setVisualZoomLevelLimits(1, 4).catch(() => undefined);
    pinch();
    wc.on("did-finish-load", pinch);
    // Windows and Linux trackpads send a pinch as Ctrl+scroll, which Electron only reports: page zoom, as in Chrome.
    wc.on("zoom-changed", (_e, dir) => {
      (globalThis as { __cairnZoom?: string[] }).__cairnZoom?.push(`${dir} ${wc === this.activeContents() ? "active" : "background"}`);
      if (process.platform !== "darwin" && wc === this.activeContents()) this.zoom(dir === "in" ? 1 : -1);
    });
    const update = (patch: Partial<LiveTab>) => {
      const live = this.live[id];
      if (!live) return;
      Object.assign(live, patch);
      this.emit();
    };
    const navState = () => {
      const item = this.tab(id);
      const url = wc.getURL();
      update({ url, canGoBack: wc.navigationHistory.canGoBack(), canGoForward: wc.navigationHistory.canGoForward() });
      if (this.remembers(id)) this.history.visit(url, wc.getTitle());
      if (/^https:\/\/([\w-]+\.)*google\.com\//.test(url)) this.scheduleEmail(this.partitions.get(wc.id));
      this.syncNotice(id, url);
      if (this.reader?.tabId === id) this.exitReader();
      // Today tabs follow you around; pinned tabs and favorites keep the address you pinned.
      const where = locate(this.library, id);
      if (item && where?.zone === "today" && url && /^https?:/.test(url)) {
        item.url = url;
        this.saveLibrary();
      }
    };
    wc.on("page-title-updated", (_e, title) => {
      update({ title });
      if (this.remembers(id)) this.history.title(wc.getURL(), title);
      // Gmail's title names the signed-in account ("Inbox (3) - you@gmail.com - Gmail"). Only
      // mail.google.com is trusted for this: any other site could put any address in its title.
      const signedInAs = gmailAccount(wc.getURL(), title);
      if (signedInAs) this.setAccountEmail(this.partitions.get(wc.id), signedInAs);
      const item = this.tab(id);
      const where = locate(this.library, id);
      if (item && where?.zone === "today") {
        item.title = title;
        this.saveLibrary();
      }
    });
    wc.on("page-favicon-updated", (_e, favicons) => {
      const favicon = favicons.find((f) => /^https:/.test(f)) ?? favicons[0];
      this.checkIcon(favicon);
      update({ favicon });
      const item = this.tab(id);
      if (item && favicon && item.favicon !== favicon) {
        item.favicon = favicon;
        this.saveLibrary();
      }
    });
    wc.on("did-start-loading", () => update({ loading: true }));
    // In split view, clicking a pane makes it the active tab (address, shortcuts, find follow it).
    const claim = () => {
      if (this.inSplit(id) && this.activeTabId !== id) {
        this.activeTabId = id;
        this.emit();
      }
    };
    wc.on("focus", claim);
    wc.on("input-event", (_e, input) => {
      if (input.type === "mouseDown") claim();
    });
    wc.on("did-stop-loading", () => update({ loading: false }));
    wc.on("did-navigate", () => {
      this.loadedAt.set(wc.id, Date.now());
      if (this.live[id]) delete this.live[id].progress;
    });
    wc.on("did-finish-load", () => setTimeout(() => void this.afterLoad(id, wc), 1200));
    wc.on("did-navigate", navState);
    wc.on("did-navigate-in-page", navState);
    wc.on("dom-ready", () => {
      this.applySiteRules(id, wc);
      void wc.executeJavaScriptInIsolatedWorld(WORLD.json, [{ code: this.jsonScript() }]).catch(() => undefined);
    });
    wc.on("media-started-playing", () => update({ audible: true }));
    wc.on("media-paused", () => update({ audible: wc.isCurrentlyAudible() }));
    wc.on("audio-state-changed", (e) => update({ audible: e.audible }));
    wc.on("found-in-page", (_e, result) => {
      if (!this.findState) return;
      this.findState = { ...this.findState, matches: result.matches, active: result.activeMatchOrdinal };
      this.emit();
    });
    wc.on("enter-html-full-screen", () => {
      this.fullscreen = true;
      this.layout();
      // Say how to leave, as Chrome does: a full-screen page can look like anything, your desktop included.
      this.toast(this.t("fullscreen.leave"));
    });
    // Escape leaves full screen whatever the page does: it never sees the key, and the exit runs
    // in Cairn's own world, where the page can't have replaced exitFullscreen.
    wc.on("before-input-event", (e, input) => {
      if (!this.fullscreen || input.type !== "keyDown" || input.key !== "Escape") return;
      e.preventDefault();
      void wc.executeJavaScriptInIsolatedWorld(WORLD.fullscreen, [{ code: "document.fullscreenElement && Document.prototype.exitFullscreen.call(document)" }]).catch(() => undefined);
    });
    wc.on("leave-html-full-screen", () => {
      this.fullscreen = false;
      this.layout();
    });
    wc.on("render-process-gone", (_e, details) => {
      if (details.reason === "clean-exit") return;
      update({ loading: false, audible: false, crashed: true });
      this.layout();
    });
    // A page that stops answering: reloading replaces it (it's never reloaded on its own, since
    // a frozen editor may still hold what you typed).
    wc.on("unresponsive", () => update({ hung: true }));
    wc.on("responsive", () => update({ hung: false }));
    wc.on("context-menu", (_e, params) => this.contextMenu(wc, params));
    wc.on("will-navigate", (e) => {
      this.guardScheme(e, e.url, wc);
      this.routeNavigation(e, id, wc);
    });
    wc.on("will-frame-navigate", (e) => {
      if (e.isMainFrame) return;
      // Extensions draw some of their UI in frames inside pages (a password manager's fill menu).
      if (/^chrome-extension:\/\//i.test(e.url) && this.extensions?.enabled) return;
      if (!/^(https?|about|data|blob):/i.test(e.url)) e.preventDefault();
    });
    // Popups (sign-in windows) follow the same rules as tabs: app links ask first, new windows become tabs.
    wc.on("did-create-window", (popup) => {
      // A pop-up has no address bar, so its title bar says whose site it is, never what the page
      // calls itself: a fake "Sign in with Google" window can't pass for the real one.
      const showSite = () => {
        if (!popup.isDestroyed()) popup.setTitle(popupTitle(popup.webContents.getURL(), this.t("popup.notSecure")) || " ");
      };
      popup.on("page-title-updated", (e) => {
        e.preventDefault();
        showSite();
      });
      popup.webContents.on("did-navigate", showSite);
      showSite();
      popup.webContents.on("will-navigate", (e) => this.guardScheme(e, e.url, popup.webContents));
      popup.webContents.setWindowOpenHandler((d) => {
        if (/^https?:/i.test(d.url)) this.openUrl(d.url, "new");
        return { action: "deny" };
      });
    });
    wc.setWindowOpenHandler((details) => {
      if (!/^(https?|about):/i.test(details.url) || this.justPipped(wc)) return { action: "deny" };
      // Real popups (sign-in windows) keep window.opener; links that open "in a new tab" become tabs.
      // A local page's never do: with the file privileges Cairn can't turn off (file-guard.ts),
      // it could read whatever site the pop-up went to.
      const local = /^file:/i.test(wc.getURL());
      if (local && !/^https?:/i.test(details.url)) return { action: "deny" };
      if (details.disposition === "new-window" && !local) {
        return {
          action: "allow",
          overrideBrowserWindowOptions: {
            width: 520,
            height: 680,
            autoHideMenuBar: true,
            webPreferences: { partition: this.partitions.get(wc.id) ?? DEFAULT_PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false },
          },
        };
      }
      (globalThis as { __cairnOpens?: string[] }).__cairnOpens?.push(`${details.disposition} ${locate(this.library, id)?.zone ?? "?"} ${details.url}`);
      // A link from a tab you keep (or any tab, by setting) to another site: a Peek card, as in Arc.
      if (!local && shouldPeek(this.setup.behavior.peekLinks, locate(this.library, id)?.zone ?? null, wc.getURL(), details.url, details.disposition)) {
        this.peek(unwrapRedirect(details.url), this.partitions.get(wc.id), id);
        return { action: "deny" };
      }
      this.openUrl(details.url, "new", details.disposition !== "background-tab", id);
      return { action: "deny" };
    });
  }

  /**
   * A link in this tab to a site another space claims (its routes) opens there instead, as a
   * new tab, unless this page is itself on that space's sites (a sign-in moving between them).
   */
  private routeNavigation(e: { preventDefault: () => void; url: string; isMainFrame?: boolean }, id: string, wc: WebContents): void {
    if (e.isMainFrame === false || !/^https?:/i.test(e.url)) return;
    const target = routeFor(this.library, e.url);
    if (!target) return;
    const here = locate(this.library, id)?.space ?? activeSpace(this.library);
    if (target.id === here.id || routeFor(this.library, wc.getURL())?.id === target.id) return;
    if (focusOn(this.library, new Date())) return;
    e.preventDefault();
    this.openUrl(e.url, "new");
  }

  private jsonScript(): string {
    return jsonViewer({ tree: this.t("json.tree"), raw: this.t("json.raw"), copy: this.t("json.copy"), copied: this.t("json.copied") });
  }

  /** Pages that have already asked to open an app since they loaded; they get one ask per load. */
  private askedForApp = new WeakSet<WebContents>();
  private askingForApp = false;

  /**
   * Links to apps (mailto:, zoommtg:, …) open the app only after you say so. Dangerous link types
   * never ask, a page gets one ask per load, and never while another ask is on screen, so a page
   * can't bury you in dialogs until you click yes.
   */
  private guardScheme(e: { preventDefault: () => void }, url: string, wc: WebContents): void {
    if (/^(https?|about|data|blob|file):/i.test(url)) return;
    // Extension pages open in tabs (their settings, a password manager's vault) when extensions are on.
    if (/^chrome-extension:\/\//i.test(url) && this.extensions?.enabled) return;
    e.preventDefault();
    if (!mayOpenExternally(url) || this.askingForApp || this.askedForApp.has(wc)) return;
    const appName = app.getApplicationNameForProtocol(url);
    if (!appName) return;
    this.askedForApp.add(wc);
    wc.once("did-navigate", () => this.askedForApp.delete(wc));
    this.askingForApp = true;
    void dialog
      .showMessageBox(this.win, { type: "question", buttons: [this.t("perm.allow"), this.t("perm.deny")], defaultId: 0, cancelId: 1, message: `${appName}?`, detail: url.slice(0, 200) })
      .then((r) => {
        if (r.response === 0) void shell.openExternal(url);
      })
      .finally(() => {
        this.askingForApp = false;
      });
  }

  private applySiteRules(id: string, wc: WebContents): void {
    let host = "";
    try {
      host = new URL(wc.getURL()).hostname;
    } catch {
      return;
    }
    for (const key of this.insertedCss.get(id) ?? []) void wc.removeInsertedCSS(key).catch(() => undefined);
    this.insertedCss.set(id, []);
    const rules = this.setup.sites.filter((r) => ruleMatches(r, host));
    for (const rule of rules) {
      if (rule.css) void wc.insertCSS(rule.css, { cssOrigin: "user" }).then((key) => this.insertedCss.get(id)?.push(key), () => undefined);
    }
    const zoom = rules.find((r) => r.zoom)?.zoom ?? (locate(this.library, id)?.space ?? activeSpace(this.library)).textSize;
    if (zoom) wc.setZoomFactor(zoom);
  }

  private contextMenu(wc: WebContents, p: ContextMenuParams): void {
    const items: MenuItemConstructorOptions[] = [];
    if (p.linkURL && /^https?:/.test(p.linkURL)) {
      const from = [...this.views].find(([, v]) => v.webContents === wc)?.[0];
      items.push({ label: this.t("ctx.openNewTab"), click: () => this.openUrl(p.linkURL, "new", false, from) });
      if (wc !== this.peekView?.webContents) items.push({ label: this.t("ctx.peek"), click: () => this.peek(p.linkURL, this.partitions.get(wc.id), from) });
      items.push({ label: this.t("ctx.copyLink"), click: () => { clipboard.writeText(p.linkURL); this.toast(this.t("toast.linkCopied")); } });
      items.push({ type: "separator" });
    }
    if (p.mediaType === "image" && p.srcURL) {
      items.push({ label: this.t("ctx.copyImage"), click: () => wc.copyImageAt(p.x, p.y) });
      items.push({ label: this.t("ctx.saveImage"), click: () => wc.downloadURL(p.srcURL) });
      items.push({ type: "separator" });
    }
    if (p.isEditable) {
      items.push({ label: this.t("ctx.cut"), role: "cut", enabled: p.editFlags.canCut });
      items.push({ label: this.t("ctx.copy"), role: "copy", enabled: p.editFlags.canCopy });
      items.push({ label: this.t("ctx.paste"), role: "paste", enabled: p.editFlags.canPaste });
      items.push({ label: this.t("ctx.selectAll"), role: "selectAll" });
      for (const word of p.dictionarySuggestions.slice(0, 4)) items.unshift({ label: word, click: () => wc.replaceMisspelling(word) });
      items.push({ type: "separator" });
    } else if (p.selectionText.trim()) {
      const text = p.selectionText.trim();
      items.push({ label: this.t("ctx.copy"), role: "copy" });
      const link = textFragmentUrl(wc.getURL(), text);
      if (link) {
        items.push({ label: this.t("ctx.copyHighlight"), click: () => { clipboard.writeText(link); this.toast(this.t("toast.highlightCopied")); } });
        if (!this.privateContents(wc)) items.push({ label: this.t("ctx.addToNotes"), click: () => this.addToNotes({ id: newNoteId(), type: "quote", text: text.slice(0, 4000), url: link }, wc) });
      }
      items.push({ label: this.t("ctx.searchFor", { text: text.length > 28 ? `${text.slice(0, 28)}…` : text }), click: () => this.openUrl(text, "new", true) });
      items.push({ type: "separator" });
    }
    if (p.mediaType === "video" && /^https?:/.test(wc.getURL()) && !this.privateContents(wc)) {
      items.push({ label: this.t("ctx.videoMoment"), click: () => void this.addVideoMoment(wc) });
      items.push({ type: "separator" });
    }
    if (!p.linkURL && !p.isEditable && !p.selectionText) {
      items.push({ label: this.t("nav.back"), enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() });
      items.push({ label: this.t("nav.forward"), enabled: wc.navigationHistory.canGoForward(), click: () => wc.navigationHistory.goForward() });
      items.push({ label: this.t("nav.reload"), click: () => wc.reload() });
      items.push({ type: "separator" });
      const tabId = this.tabOf(wc);
      if (tabId && /^https?:/.test(wc.getURL()) && !this.privateContents(wc)) {
        items.push({ label: this.t("ctx.watchPart"), click: () => void this.watchPart(tabId, wc, p.x, p.y) });
        items.push({ type: "separator" });
      }
    }
    const fromExtensions = this.extensions?.menuItems(wc, p) ?? [];
    if (fromExtensions.length) items.push(...(fromExtensions as unknown as MenuItemConstructorOptions[]), { type: "separator" });
    items.push({ label: this.t("ctx.inspect"), click: () => wc.inspectElement(p.x, p.y) });
    Menu.buildFromTemplate(items).popup({ window: this.win });
  }

  activate(id: string): void {
    const item = this.tab(id);
    if (!item) return;
    const leaving = this.activeTabId && this.activeTabId !== id ? this.views.get(this.activeTabId)?.webContents : undefined;
    if (leaving && this.setup.behavior.autoPip && !this.inSplit(id)) {
      this.pipAt.set(leaving.id, Date.now());
      void leaving.executeJavaScript(PIP_ENTER, true).catch(() => undefined);
    }
    // A page's own card goes with the page; an alert (a reminder) stays until you answer it.
    if (this.overlayState?.kind === "notice" && this.overlayState.notice !== "alert" && this.overlayState.tabId !== id) this.hideOverlay();
    // Opening a tab outside the split leaves split view; another tab leaves reader mode.
    if (this.split && !this.inSplit(id)) this.split = null;
    if (this.reader && this.reader.tabId !== id) this.exitReader();
    const where = locate(this.library, id);
    if (where?.space && where.space.id !== this.library.activeSpaceId) {
      const before = accountOf(this.library, activeSpace(this.library)).id;
      this.library.activeSpaceId = where.space.id;
      if (accountOf(this.library, where.space).id !== before) this.reloadMismatched();
    }
    // Opened on purpose (from the command bar, a notification): it's back from its snooze.
    if (item.snoozeUntil) delete item.snoozeUntil;
    this.activeTabId = id;
    touchRecent(this.recent, id);
    this.lastTabInSpace.set(this.library.activeSpaceId, id);
    item.lastActive = new Date().toISOString();
    const i = this.lru.indexOf(id);
    if (i >= 0) this.lru.splice(i, 1);
    this.lru.push(id);
    if (this.view !== "browser" && this.view !== "onboarding") this.view = "browser";
    // A page whose process died in the background comes back fresh when you return to it.
    if (this.live[id]?.crashed) {
      this.revive(id);
      this.toast(this.t("toast.revived"));
    }
    const selected = this.ensureView(id);
    // Coming back to the tab whose video popped out: put it back in the page. It's yours again,
    // so its links open as usual (the pop-out's short guard against windows ends here).
    if (selected) {
      this.pipAt.delete(selected.webContents.id);
      void selected.webContents.executeJavaScript(PIP_EXIT, true).catch(() => undefined);
    }
    if (selected) this.extensions?.selectTab(selected.webContents);
    this.layout();
    this.activeContents()?.focus();
    this.saveLibrary();
    if (this.laterSpace !== this.library.activeSpaceId) this.checkLater();
    if (this.newsPending.has(id) && selected) {
      this.newsPending.delete(id);
      const wc = selected.webContents;
      const key = pageKey(wc.getURL());
      if (key && !wc.isLoading()) void this.checkNews(id, wc, key);
    }
    if (this.notesOpen) this.notesFollow();
  }

  /** parent: the tab a link came from; the new tab sits under it when both are in one space. */
  openUrl(input: string, where: "current" | "new", focus = true, parent?: string): void {
    this.openTab(input, where, focus, false, parent);
  }

  /** Opens an address or search; returns the new tab's id. raw: an exact URL (an extension's page), never searched. */
  private openTab(input: string, where: "current" | "new", focus = true, raw = false, parent?: string): string | undefined {
    const url = raw ? input : resolveInput(input, this.setup.search);
    if (!url) return;
    const current = this.activeTabId ? this.tab(this.activeTabId) : null;
    if (where === "current" && current) {
      const wc = this.activeContents();
      if (wc) void wc.loadURL(url).catch(() => undefined);
      else {
        current.url = url;
        this.activate(current.id);
      }
      this.view = "browser";
      this.layout();
      return;
    }
    // A site a space claims opens in that space (Docs in School), unless you're focusing elsewhere.
    const routed = routeFor(this.library, url);
    const space = routed && !focusOn(this.library, new Date()) ? routed : activeSpace(this.library);
    if (focus && space.id !== this.library.activeSpaceId) {
      const before = accountOf(this.library, activeSpace(this.library)).id;
      this.library.activeSpaceId = space.id;
      if (accountOf(this.library, space).id !== before) this.reloadMismatched();
    }
    const item: TabItem = { id: newId("tab"), kind: "tab", url, title: url, lastActive: new Date().toISOString() };
    const from = parent ? locate(this.library, parent) : null;
    if (parent && from?.space?.id === space.id) item.parent = parent;
    this.library.items[item.id] = item;
    space.today.unshift(item.id);
    if (focus) this.activate(item.id);
    else {
      this.ensureView(item.id);
      this.saveLibrary();
    }
    return item.id;
  }

  closeTab(id: string): void {
    const item = this.tab(id);
    const where = locate(this.library, id);
    if (!item || !where) return;
    const secret = where.space?.private === true;
    // The list it sits in, in order, while it's still there: the last choice of where to go next.
    const space = activeSpace(this.library);
    const list = where.zone === "favorites" ? [...this.library.favorites] : where.zone === "today" ? [...where.list] : where.space ? tabsIn(this.library, where.space.pinned) : [...where.list];
    // Closing a tab removes it, pinned ones too (⇧⌘T brings it back). A favorite stays in the
    // dock: closing one only puts its page to sleep.
    if (where.zone !== "favorites") {
      this.closed.push({ url: this.live[id]?.url || item.url, title: item.title });
      // Its children move up to its own parent (or the top), keeping their place in the tree.
      for (const other of Object.values(this.library.items)) {
        if (other.kind !== "tab" || other.parent !== id) continue;
        if (item.parent) other.parent = item.parent;
        else delete other.parent;
      }
      removeItem(this.library, id);
    }
    const wasActive = this.activeTabId === id;
    this.unload(id, secret);
    const at = this.recent.indexOf(id);
    if (at >= 0 && where.zone !== "favorites") this.recent.splice(at, 1);
    if (wasActive) {
      this.activeTabId = null;
      // Back where you came from (src/shared/close.ts): the tab it was opened from or sits under,
      // then the tab you were on before it, and only then the tab next to it.
      const next = nextAfterClose({
        closed: id,
        parent: item.parent,
        space: space.id,
        spaceOf: (x) => {
          const w = locate(this.library, x);
          return !w ? undefined : w.zone === "favorites" ? null : (w.space?.id ?? spaceOf(this.library, x)?.id);
        },
        usable: (x) => {
          const t = this.tab(x);
          return Boolean(t && !t.snoozeUntil);
        },
        recent: this.recent,
        earlier: this.earlierTabs(space),
        list,
      });
      if (next) this.activate(next);
      else this.layout();
    }
    this.saveLibrary();
  }

  /** The space's tabs by when you last used them before Cairn started this time (a restored window), newest first. */
  private earlierTabs(space: Space): string[] {
    const all = [...space.today, ...tabsIn(this.library, space.pinned), ...this.library.favorites];
    return all
      .map((x) => this.tab(x))
      .filter((t): t is TabItem => Boolean(t && t.lastActive && Date.parse(t.lastActive) < this.startedAt))
      .sort((a, b) => Date.parse(b.lastActive) - Date.parse(a.lastActive))
      .map((t) => t.id);
  }

  reopenClosed(): void {
    const last = this.closed.pop();
    if (last) return this.openUrl(last.url, "new");
    if (this.library.archive.length) this.reopenArchived(0);
  }

  private reopenArchived(index: number): void {
    const entry = this.library.archive[index];
    if (!entry) return;
    this.library.archive.splice(index, 1);
    this.openUrl(entry.url, "new");
  }

  private mostRecentTab(space: Space): string | null {
    const remembered = this.lastTabInSpace.get(space.id);
    if (remembered && this.tab(remembered) && !this.tab(remembered)?.snoozeUntil) return remembered;
    const all = [...space.today, ...tabsIn(this.library, space.pinned)].map((id) => this.tab(id)).filter((t): t is TabItem => t !== null && !t.snoozeUntil);
    all.sort((a, b) => Date.parse(b.lastActive) - Date.parse(a.lastActive));
    return all[0]?.id ?? null;
  }

  switchSpace(id: string): void {
    const space = this.library.spaces.find((s) => s.id === id);
    if (!space) return;
    const before = accountOf(this.library, activeSpace(this.library)).id;
    this.library.activeSpaceId = id;
    if (accountOf(this.library, space).id !== before || space.private) this.reloadMismatched();
    const next = this.mostRecentTab(space);
    if (next) this.activate(next);
    else {
      this.activeTabId = null;
      this.layout();
      this.saveLibrary();
      this.checkLater();
    }
  }

  /* ---------- Page memory: typed text, reading position, what's new ---------- */

  private tabOf(wc: WebContents): string | undefined {
    for (const [id, v] of this.views) if (v.webContents === wc) return id;
    return undefined;
  }

  private privateContents(wc: WebContents): boolean {
    const id = this.tabOf(wc);
    return id ? locate(this.library, id)?.space?.private === true : this.partitions.get(wc.id) === PRIVATE_PARTITION;
  }

  /**
   * Whether a page's notifications are held back right now: another space has a focus session,
   * or its space is quiet and another space's times are on.
   */
  private quiet(wc: WebContents | null): boolean {
    if (!wc) return false;
    const id = this.tabOf(wc);
    const space = id ? locate(this.library, id)?.space : undefined;
    if (!space) return false;
    const now = new Date();
    const focus = focusOn(this.library, now);
    if (focus && focus.id !== space.id) return true;
    if (!space.quiet) return false;
    const on = scheduledSpace(this.library, now);
    return on !== null && on.id !== space.id;
  }

  /** The overlay is free for a notice (nothing else showing but a toast). */
  private noticeFree(id: string): boolean {
    return this.activeTabId === id && (!this.overlayState || this.overlayState.kind === "toast");
  }

  /** A notice that goes away on its own if you don't use it. */
  private noticeTimeout(id: string, ms: number): void {
    setTimeout(() => {
      const o = this.overlayState;
      if (o?.kind === "notice" && o.tabId === id && (o.notice === "resume" || o.notice === "news")) this.hideOverlay();
    }, ms);
  }

  /**
   * After a page loads: offer back text you typed there that's gone from its field, say what's
   * new on a page you keep, or offer to go back to where you were reading. One at a time.
   */
  private async afterLoad(id: string, wc: WebContents): Promise<void> {
    if (wc.isDestroyed() || wc.isLoading()) return;
    const where = locate(this.library, id);
    if (!where || where.space?.private) return;
    const url = wc.getURL();
    const key = pageKey(url);
    if (!key) return;
    const kept = where.zone !== "today" || this.watcher.isWatched(url);
    if (this.activeTabId !== id) {
      if (kept) this.newsPending.add(id);
      return;
    }
    if (this.notesOpen) this.notesFollow();
    const since = this.loadedAt.get(wc.id) ?? Date.now();
    for (const d of this.memory.draftsFor(key, since)) {
      if (this.offeredDrafts.has(d.id)) continue;
      const state = (await wc.executeJavaScriptInIsolatedWorld(WORLD.memory, [{ code: fieldState(d.field) }]).catch(() => null)) as { found: boolean; empty: boolean } | null;
      if (!state?.found || !state.empty) continue;
      this.offeredDrafts.add(d.id);
      if (!this.noticeFree(id)) return;
      this.showOverlay({ kind: "notice", notice: "draft", tabId: id, draftId: d.id, words: wordCount(d.text), label: d.label });
      return;
    }
    if (kept && (await this.checkNews(id, wc, key))) return;
    // Where you'd got to on a long read, unless the address points somewhere in the page.
    const pos = this.memory.position(key);
    if (!pos || url.includes("#") || !this.noticeFree(id)) return;
    const y = (await wc.executeJavaScriptInIsolatedWorld(WORLD.memory, [{ code: "window.scrollY" }]).catch(() => 0)) as number;
    if (typeof y !== "number" || y > 200 || !this.noticeFree(id)) return;
    this.resumeY.set(id, pos.y);
    this.showOverlay({ kind: "notice", notice: "resume", tabId: id, percent: Math.round(pos.ratio * 100) });
    this.noticeTimeout(id, 12_000);
  }

  /** Compares a kept page with last time; true when it told you about something new. */
  private async checkNews(id: string, wc: WebContents, key: string): Promise<boolean> {
    const hashes = (await wc.executeJavaScriptInIsolatedWorld(WORLD.news, [{ code: newsBlocks(FNV_JS) }]).catch(() => null)) as unknown;
    if (!Array.isArray(hashes)) return false;
    const result = this.memory.compare(key, hashes.filter((h): h is string => typeof h === "string" && h.length < 12));
    if (!result || !this.noticeFree(id)) return false;
    this.newsFresh.set(id, result.fresh);
    this.showOverlay({ kind: "notice", notice: "news", tabId: id, count: result.fresh.length, since: result.since });
    this.noticeTimeout(id, 15_000);
    return true;
  }

  /** A notice's button. */
  private async noticeAction(op: "draft" | "draftCopy" | "resume" | "news" | "open"): Promise<ActionResult> {
    const o = this.overlayState;
    if (o?.kind !== "notice") return { ok: false };
    if (o.notice === "alert") {
      const open = this.alertTarget;
      this.alertTarget = null;
      this.hideOverlay();
      open?.();
      return { ok: true };
    }
    const wc = this.views.get(o.tabId)?.webContents;
    this.hideOverlay();
    if (!wc || wc.isDestroyed()) return { ok: false };
    if (o.notice === "draft") {
      const d = this.memory.draft(o.draftId);
      if (!d) return { ok: false };
      if (op === "draftCopy") {
        clipboard.writeText(d.text);
        this.toast(this.t("drafts.copied"));
        return { ok: true };
      }
      const ok = await wc.executeJavaScriptInIsolatedWorld(WORLD.memory, [{ code: fieldRestore(d.field, d.text) }]).catch(() => false);
      if (ok !== true) {
        clipboard.writeText(d.text);
        this.toast(this.t("drafts.notFound"));
      }
    } else if (o.notice === "resume") {
      const y = this.resumeY.get(o.tabId);
      if (y !== undefined) await wc.executeJavaScriptInIsolatedWorld(WORLD.memory, [{ code: scrollTo(y) }]).catch(() => undefined);
    } else if (o.notice === "news") {
      await wc.insertCSS("::highlight(cairn-new) { background-color: rgba(250, 190, 40, 0.38); }").catch(() => undefined);
      await wc.executeJavaScriptInIsolatedWorld(WORLD.news, [{ code: newsShow(FNV_JS, this.newsFresh.get(o.tabId) ?? []) }]).catch(() => undefined);
    }
    wc.focus();
    return { ok: true };
  }

  private async draftAction(op: "open" | "copy" | "restore" | "delete", id: string): Promise<ActionResult> {
    const d = this.memory.draft(id);
    if (!d) return { ok: false };
    if (op === "delete") this.memory.forgetDraft(id);
    else if (op === "copy") {
      clipboard.writeText(d.text);
      this.toast(this.t("drafts.copied"));
    } else if (op === "open") {
      // Opening the page offers the text back once it's loaded (if its box is empty).
      this.offeredDrafts.delete(id);
      this.openUrl(d.url, "new");
    } else {
      const wc = this.activeContents();
      const ok = wc && pageKey(wc.getURL()) === d.key ? await wc.executeJavaScriptInIsolatedWorld(WORLD.memory, [{ code: fieldRestore(d.field, d.text) }]).catch(() => false) : false;
      if (ok !== true) {
        clipboard.writeText(d.text);
        this.toast(this.t("drafts.notFound"));
      }
    }
    this.emit();
    return { ok: true };
  }

  /* ---------- Watching pages ---------- */

  /** "Watch this part for changes": the block of the page under the pointer. */
  private async watchPart(tabId: string, wc: WebContents, x: number, y: number): Promise<void> {
    const zoom = wc.getZoomFactor() || 1;
    const pick = (await wc.executeJavaScriptInIsolatedWorld(WORLD.watch, [{ code: watchPick(x / zoom, y / zoom) }]).catch(() => null)) as { selector: string | null; text: string } | null;
    if (!pick || typeof pick.text !== "string") return;
    this.startWatch(tabId, wc.getURL(), typeof pick.selector === "string" ? pick.selector : null, wc.getTitle(), pick.text);
  }

  private startWatch(tabId: string, url: string, selector: string | null, title: string, text: string): ActionResult {
    const space = locate(this.library, tabId)?.space ?? activeSpace(this.library);
    if (space.private) {
      this.toast(this.t("watch.private"));
      return { ok: false };
    }
    if (!/^https?:/.test(url)) return { ok: false };
    const first = text.replace(/\s+/g, " ").trim().slice(0, 60);
    const page = title.trim() || new URL(url).hostname.replace(/^www\./, "");
    const label = selector && first ? `${page.slice(0, 60)}: ${first}` : page;
    const watch = this.watcher.add(url, accountOf(this.library, space).id, selector, label);
    this.toast(watch ? this.t("watch.started") : this.t("watch.full"));
    return { ok: watch !== null };
  }

  private async watchAction(a: Extract<Action, { type: "watch" }>): Promise<ActionResult> {
    const w = this.watcher.get(a.id);
    if (!w) return { ok: false };
    if (a.op === "open") {
      this.watcher.markSeen(w.id);
      this.openUrl(w.url, "new");
    } else if (a.op === "check") await this.watcher.checkNow(w.id);
    else if (a.op === "stop") this.watcher.remove(w.id);
    else if (a.op === "every") this.watcher.setEvery(w.id, a.every);
    this.emit();
    return { ok: true };
  }

  /* ---------- Find in every tab ---------- */

  private findAllToken = 0;

  private async findAll(query: string): Promise<void> {
    if (this.overlayState?.kind !== "findAll") return;
    const q = query.trim();
    const token = ++this.findAllToken;
    this.overlayState = { ...this.overlayState, query, busy: q.length >= 2, results: q.length >= 2 ? this.overlayState.results : [] };
    this.emit();
    if (q.length < 2) return;
    const results: FindAllHit[] = [];
    const lower = q.toLowerCase();
    const within = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);
    await Promise.all(
      [...this.views].map(async ([id, view]) => {
        const wc = view.webContents;
        if (wc.isDestroyed() || !this.tab(id)) return;
        const r = (await within(wc.executeJavaScriptInIsolatedWorld(WORLD.find, [{ code: findText(q) }]).catch(() => null), 3000)) as { count: number; snippets: string[] } | null;
        if (r && r.count > 0) results.push({ tabId: id, title: wc.getTitle() || this.tab(id)?.title || "", url: wc.getURL(), count: r.count, snippets: (r.snippets ?? []).slice(0, 2).map((x) => String(x).slice(0, 200)), asleep: false });
      }),
    );
    // Tabs that aren't loaded: only what Cairn knows of them.
    for (const item of Object.values(this.library.items)) {
      if (item.kind !== "tab" || this.views.has(item.id) || !locate(this.library, item.id)) continue;
      if (`${item.rename ?? ""} ${item.title} ${item.url}`.toLowerCase().includes(lower)) results.push({ tabId: item.id, title: item.rename || item.title, url: item.url, count: 0, snippets: [], asleep: true });
    }
    if (token !== this.findAllToken || this.overlayState?.kind !== "findAll") return;
    results.sort((a, b) => b.count - a.count);
    this.overlayState = { ...this.overlayState, results: results.slice(0, 40), busy: false };
    this.emit();
  }

  /** A result: that tab, with the find bar already looking for the words. */
  private findAllOpen(tabId: string, query: string): void {
    this.hideOverlay();
    if (!this.tab(tabId)) return;
    this.activate(tabId);
    const wc = this.views.get(tabId)?.webContents;
    if (!wc) return;
    const go = () => {
      if (this.activeTabId !== tabId) return;
      this.openFind();
      void this.act({ type: "find", query });
    };
    if (wc.isLoading()) wc.once("did-stop-loading", () => setTimeout(go, 200));
    else go();
  }

  /* ---------- Send to phone ---------- */

  private sendToPhone(id: string): ActionResult {
    const item = this.tab(id);
    const where = locate(this.library, id);
    if (!item || !where || where.space?.private) return { ok: false };
    if (!this.prefs.sync && !this.prefs.drive) {
      this.toast(this.t("phone.needsSync"));
      return { ok: false };
    }
    const url = this.live[id]?.url || item.url;
    if (!/^https?:/.test(url)) return { ok: false };
    this.library.sent = readSent([{ url, title: this.live[id]?.title || item.title, at: Date.now() }, ...(this.library.sent ?? [])]);
    this.saveLibrary();
    this.toast(this.t("phone.sent"));
    return { ok: true };
  }

  /* ---------- Notes ---------- */

  private pageScope(url: string): NoteScope | null {
    const key = pageKey(url);
    return key ? { kind: "page", key, url } : null;
  }

  /** What a notebook here would be for: the page you're on, or (on the start page) the space. */
  private currentScope(): { scope: NoteScope; title: string } {
    const wc = this.activeContents();
    if (wc && !this.privateContents(wc)) {
      const scope = this.pageScope(wc.getURL());
      if (scope) return { scope, title: wc.getTitle() };
    }
    const space = activeSpace(this.library);
    return { scope: { kind: "space", spaceId: space.id }, title: space.name };
  }

  private scopeKey(s: NoteScope): string {
    return s.kind === "page" ? `p ${s.key}` : s.kind === "space" ? `s ${s.spaceId}` : "free";
  }

  private notesCurrent(): Notebook {
    if (this.notesPinned) {
      const pinned = this.notesStore.get(this.notesPinned);
      if (pinned) return pinned;
      this.notesPinned = null;
    }
    const { scope, title } = this.currentScope();
    const found = this.notesStore.find(scope);
    if (found) return found;
    const k = this.scopeKey(scope);
    let blank = this.notesBlank.get(k);
    if (!blank) {
      blank = blankNotebook(scope, title);
      this.notesBlank.set(k, blank);
      if (this.notesBlank.size > 60) this.notesBlank.delete(this.notesBlank.keys().next().value as string);
    }
    return blank;
  }

  private bookById(id: string): Notebook | undefined {
    return this.notesStore.get(id) ?? [...this.notesBlank.values()].find((b) => b.id === id);
  }

  private notesState(): NotesState {
    const open = this.notesOpen;
    const here = open ? this.currentScope() : null;
    return {
      open,
      book: open ? this.notesCurrent() : null,
      rev: this.notesRev,
      pinned: this.notesPinned !== null,
      scope: here?.scope ?? null,
      pageTitle: here?.title ?? "",
      spaceName: activeSpace(this.library).name,
      list: open ? this.notesStore.list() : [],
      opacity: this.prefs.notes?.opacity ?? 0.92,
      video: this.notesVideo,
    };
  }

  /** Where the panel sits: as you left it, kept inside the page area. */
  private notesFrame(): Rectangle {
    const b = this.contentBounds();
    const f = this.prefs.notes?.frame ?? { x: b.width - 376, y: 16, width: 360, height: Math.min(580, b.height - 32) };
    const width = Math.round(Math.max(280, Math.min(f.width, b.width - 16)));
    const height = Math.round(Math.max(220, Math.min(f.height, b.height - 16)));
    const x = Math.round(Math.max(8, Math.min(f.x, b.width - width - 8)));
    const y = Math.round(Math.max(8, Math.min(f.y, b.height - height - 8)));
    return { x: b.x + x, y: b.y + y, width, height };
  }

  private layoutNotes(): void {
    const view = this.notesView;
    if (!view) return;
    const show = this.notesOpen && this.view === "browser" && !this.fullscreen;
    const children = this.win.contentView.children;
    const attached = children.includes(view);
    if (show) {
      // Over the page, under the command bar and other overlays.
      if (!attached) {
        const i = this.overlayShown ? children.indexOf(this.overlay) : -1;
        if (i >= 0) this.win.contentView.addChildView(view, i);
        else this.win.contentView.addChildView(view);
      }
      view.setBounds(this.notesFrame());
    } else if (attached) this.win.contentView.removeChildView(view);
  }

  private openNotes(): void {
    if (activeSpace(this.library).private) {
      this.toast(this.t("notes.private"));
      return;
    }
    if (!this.notesView) {
      const view = new WebContentsView({ webPreferences: { preload: join(__dirname, "../preload/index.js"), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: true, transparent: true } });
      view.setBackgroundColor("#00000000");
      view.setBorderRadius(14);
      this.lockDownUi(view.webContents);
      this.loadSurface(view.webContents, "notes");
      this.notesView = view;
    }
    this.notesOpen = true;
    this.layout();
    this.emit();
    void this.checkVideo();
    this.notesView.webContents.focus();
  }

  private closeNotes(): void {
    this.notesOpen = false;
    this.layout();
    this.emit();
    this.activeContents()?.focus();
  }

  /** The page changed under the notebook: it follows (unless kept on one), and checks for a video. */
  private notesFollow(): void {
    void this.checkVideo();
    this.emit();
  }

  private async checkVideo(): Promise<void> {
    const wc = this.activeContents();
    const has = wc ? ((await wc.executeJavaScriptInIsolatedWorld(WORLD.video, [{ code: VIDEO_TIME }]).catch(() => null)) as unknown) !== null : false;
    if (has !== this.notesVideo) {
      this.notesVideo = has;
      this.emit();
    }
  }

  /** Puts a quote, a capture or a point in a video into the notebook for that page (or the one you kept open). */
  private addToNotes(block: Block, wc: WebContents): void {
    if (this.privateContents(wc)) return;
    let book = this.notesOpen && this.notesPinned ? this.notesStore.get(this.notesPinned) : undefined;
    if (!book) {
      const scope = this.pageScope(wc.getURL());
      if (!scope) return;
      const k = this.scopeKey(scope);
      book = this.notesStore.find(scope) ?? this.notesBlank.get(k) ?? blankNotebook(scope, wc.getTitle());
      this.notesBlank.delete(k);
    }
    const page = book.pages[book.pages.length - 1];
    const only = page.blocks.length === 1 && page.blocks[0].type === "text" && !page.blocks[0].text.trim();
    if (only) page.blocks = [];
    page.blocks.push(block, { id: newNoteId(), type: "text", text: "" });
    this.notesStore.add(book);
    this.notesRev++;
    if (!this.notesOpen) this.openNotes();
    else this.emit();
    this.toast(this.t("notes.added"));
  }

  private async addVideoMoment(wc: WebContents): Promise<void> {
    const r = (await wc.executeJavaScriptInIsolatedWorld(WORLD.video, [{ code: VIDEO_TIME }]).catch(() => null)) as { t: number } | null;
    if (!r || typeof r.t !== "number") return this.toast(this.t("notes.noVideo"));
    this.addToNotes({ id: newNoteId(), type: "time", t: Math.floor(r.t), url: videoAt(wc.getURL(), r.t), text: "" }, wc);
  }

  /** A quote's link or a point in a video: in this tab when it's the same page, else a new one. */
  private notesJump(url: string, t?: number): void {
    if (!/^https?:\/\//i.test(url)) return;
    const wc = this.activeContents();
    const same = wc && pageKey(wc.getURL()) === pageKey(url);
    if (same && wc && t !== undefined) {
      void wc.executeJavaScriptInIsolatedWorld(WORLD.video, [{ code: videoSeek(t) }]).catch(() => undefined);
      return;
    }
    if (same && wc) void wc.loadURL(url).catch(() => undefined);
    else this.openUrl(url, "new");
  }

  private async exportNotes(id: string, format: "md" | "pdf"): Promise<void> {
    const book = this.bookById(id);
    if (!book) return;
    const base = (book.title || this.t("notes.title")).replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "Notes";
    const res = await dialog.showSaveDialog(this.win, { defaultPath: join(app.getPath("documents"), `${base}.${format}`), filters: [format === "md" ? { name: "Markdown", extensions: ["md"] } : { name: "PDF", extensions: ["pdf"] }] });
    if (res.canceled || !res.filePath) return;
    if (format === "md") {
      writeFileSync(res.filePath, toMarkdown(book, (n) => {
        const path = this.capturePath(n);
        return path ? pathToFileURL(path).href : n;
      }));
    } else {
      const html = notesHtml(book, (n) => {
        const path = this.capturePath(n);
        try {
          return path ? `data:image/png;base64,${readFileSync(path).toString("base64")}` : "";
        } catch {
          return "";
        }
      });
      const view = new WebContentsView({ webPreferences: { javascript: false, sandbox: true, partition: "cairn-print", spellcheck: false } });
      try {
        await view.webContents.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
        writeFileSync(res.filePath, await view.webContents.printToPDF({ printBackground: true }));
      } finally {
        view.webContents.close();
      }
    }
    this.toast(this.t("notes.saved", { name: basename(res.filePath) }));
  }

  private async notesAct(a: Extract<Action, { type: "notes" }>): Promise<ActionResult> {
    switch (a.op) {
      case "toggle":
        if (this.notesOpen) this.closeNotes();
        else this.openNotes();
        return { ok: true };
      case "close":
        this.closeNotes();
        return { ok: true };
      case "save": {
        const book = this.notesStore.put(a.book);
        if (book) for (const [k, b] of this.notesBlank) if (b.id === book.id) this.notesBlank.delete(k);
        break;
      }
      case "show":
        this.notesPinned = this.notesStore.get(a.id) ? a.id : null;
        this.notesRev++;
        break;
      case "follow":
        this.notesPinned = null;
        this.notesRev++;
        break;
      case "space": {
        const space = activeSpace(this.library);
        if (space.private) break;
        let book = this.notesStore.find({ kind: "space", spaceId: space.id });
        if (!book) {
          book = blankNotebook({ kind: "space", spaceId: space.id }, space.name);
          this.notesStore.add(book);
        }
        this.notesPinned = book.id;
        this.notesRev++;
        break;
      }
      case "new": {
        const book = blankNotebook({ kind: "free" }, this.t("notes.newFree"));
        this.notesStore.add(book);
        this.notesPinned = book.id;
        this.notesRev++;
        break;
      }
      case "delete":
        this.notesStore.remove(a.id);
        for (const [k, b] of this.notesBlank) if (b.id === a.id) this.notesBlank.delete(k);
        if (this.notesPinned === a.id) this.notesPinned = null;
        this.notesRev++;
        break;
      case "copy": {
        const book = this.bookById(a.id);
        if (book) {
          clipboard.writeText(toMarkdown(book));
          this.toast(this.t("notes.copied"));
        }
        break;
      }
      case "exportMd":
      case "exportPdf":
        await this.exportNotes(a.id, a.op === "exportMd" ? "md" : "pdf");
        break;
      case "opacity":
        this.prefs.notes = { frame: this.notesRelFrame(), opacity: Math.min(1, Math.max(0.35, a.value)) };
        this.savePrefs();
        break;
      case "move":
      case "resize": {
        const f = this.notesRelFrame();
        if (a.op === "move") {
          f.x += a.dx;
          f.y += a.dy;
        } else {
          f.width += a.dx;
          f.height += a.dy;
        }
        this.prefs.notes = { frame: f, opacity: this.prefs.notes?.opacity ?? 0.92 };
        this.prefs.notes.frame = this.notesRelFrame();
        this.savePrefs();
        this.layoutNotes();
        return { ok: true };
      }
      case "capture":
        this.captureToNotes = true;
        this.startCapture();
        return { ok: true };
      case "time": {
        const wc = this.activeContents();
        if (wc) await this.addVideoMoment(wc);
        return { ok: true };
      }
      case "jump":
        this.notesJump(a.url, a.t);
        return { ok: true };
    }
    this.emit();
    return { ok: true };
  }

  /** The panel's frame, from the page area's top left (as kept in prefs). */
  private notesRelFrame(): Rectangle {
    const b = this.contentBounds();
    const f = this.notesFrame();
    return { x: f.x - b.x, y: f.y - b.y, width: f.width, height: f.height };
  }

  /* ---------- Later: reminders and snoozed tabs ---------- */

  /** Sets (or with at null, clears) a reminder or a snooze. at: a time, a preset, or "space" (next time you're in its space). */
  private later(id: string, op: "remind" | "snooze", at: number | LaterPreset | "space" | null): ActionResult {
    const item = this.tab(id);
    const where = locate(this.library, id);
    if (!item || !where) return { ok: false };
    if (where.space?.private) return { ok: false, message: this.t("later.private") };
    const now = Date.now();
    const when = typeof at === "string" && at !== "space" ? presetTime(at, new Date(now)) : at;
    if (op === "remind") {
      delete item.remindAt;
      delete item.remindSpace;
      if (when === "space") item.remindSpace = true;
      else if (when !== null) {
        if (!validLater(when, now)) return { ok: false };
        item.remindAt = when;
      }
      this.toast(when === null ? this.t("later.reminderOff") : when === "space" ? this.t("later.remindSpaceSet", { space: where.space?.name ?? "" }) : this.t("later.reminderSet", { when: this.when(when) }));
    } else {
      if (when === null) return this.wake(id, false);
      if (when === "space" || !validLater(when, now)) return { ok: false };
      item.snoozeUntil = when;
      // Out of sight, and out of memory: its page closes until it's back.
      if (this.activeTabId === id) {
        this.activeTabId = null;
        const space = activeSpace(this.library);
        const next = space.today.find((t) => t !== id && !this.tab(t)?.snoozeUntil);
        if (next) this.activate(next);
        else this.layout();
      }
      this.unload(id);
      this.toast(this.t("later.snoozed", { when: this.when(when) }));
    }
    this.saveLibrary();
    return { ok: true };
  }

  /** "6:00 PM", "Tue 9:00 AM", or a date further out: how a later time reads. */
  private when(ms: number): string {
    const d = new Date(ms);
    const now = new Date();
    const lang = this.prefs.lang === "es" ? "es" : "en-US";
    const time = d.toLocaleTimeString(lang, { hour: "numeric", minute: "2-digit" });
    if (d.toDateString() === now.toDateString()) return time;
    if (ms - now.getTime() < 6 * 86_400_000) return `${d.toLocaleDateString(lang, { weekday: "short" })} ${time}`;
    return `${d.toLocaleDateString(lang, { month: "short", day: "numeric" })} ${time}`;
  }

  /** A snoozed tab comes back: at the top of Today (a pinned tab keeps its place). */
  private wake(id: string, announce: boolean): ActionResult {
    const item = this.tab(id);
    if (!item?.snoozeUntil) return { ok: false };
    delete item.snoozeUntil;
    item.lastActive = new Date().toISOString();
    const space = this.library.spaces.find((s) => s.today.includes(id));
    if (space) {
      space.today.splice(space.today.indexOf(id), 1);
      space.today.unshift(id);
    }
    if (announce) this.notify(this.t("later.backTitle"), item.rename || item.title || item.url, id);
    this.saveLibrary();
    return { ok: true };
  }

  /** What the alert card's Open button does (see notify). */
  private alertTarget: (() => void) | null = null;

  /**
   * Tells you something that's due: a card over the page while you're in Cairn (it stays until you
   * open or dismiss it), a system notification when you're elsewhere, since a card would go unseen.
   * Opening either opens the tab (or does `target`). Test runs record it instead.
   */
  private notify(title: string, body: string, target: string | (() => void), icon: "remind" | "watch" = "remind"): void {
    const record = (globalThis as { __cairnNotified?: { title: string; body: string; tabId: string }[] }).__cairnNotified;
    if (record) {
      record.push({ title, body, tabId: typeof target === "string" ? target : "" });
      return;
    }
    const open = () => {
      if (typeof target === "function") target();
      else if (this.tab(target)) this.activate(target);
    };
    const here = !this.win.isDestroyed() && this.win.isFocused() && this.win.isVisible() && !this.win.isMinimized();
    const free = !this.overlayState || this.overlayState.kind === "toast" || this.overlayState.kind === "notice";
    if (here && free) {
      this.alertTarget = open;
      this.showOverlay({ kind: "notice", notice: "alert", tabId: typeof target === "string" ? target : "", title, body: body.slice(0, 200), icon });
      return;
    }
    if (!Notification.isSupported()) return this.toast(`${title}: ${body}`);
    const n = new Notification({ title, body: body.slice(0, 200), silent: false });
    n.on("click", () => {
      if (this.win.isDestroyed()) return;
      if (this.win.isMinimized()) this.win.restore();
      this.win.show();
      this.win.focus();
      open();
    });
    n.show();
  }

  /**
   * A finished download: a passing message while you're in Cairn (the Library has the file), a
   * system notification when you're elsewhere, which shows the file in its folder when clicked.
   */
  private announceDownload(name: string, path: string): void {
    const title = this.t("downloads.doneTitle");
    const record = (globalThis as { __cairnNotified?: { title: string; body: string; tabId: string }[] }).__cairnNotified;
    if (record) {
      record.push({ title, body: name, tabId: "" });
      return;
    }
    const here = !this.win.isDestroyed() && this.win.isFocused() && this.win.isVisible() && !this.win.isMinimized();
    if (here || !Notification.isSupported()) return this.toast(`${title}: ${name}`);
    const n = new Notification({ title, body: name.slice(0, 200), silent: false });
    n.on("click", () => shell.showItemInFolder(path));
    n.show();
  }

  /** Fires reminders that are due, and brings back snoozed tabs whose time has come. */
  private checkLater(): void {
    const now = Date.now();
    const entered = this.laterSpace !== this.library.activeSpaceId ? this.library.activeSpaceId : null;
    this.laterSpace = this.library.activeSpaceId;
    let changed = false;
    for (const item of Object.values(this.library.items)) {
      if (item.kind !== "tab") continue;
      if (item.snoozeUntil && item.snoozeUntil <= now) {
        this.wake(item.id, true);
        changed = true;
      }
      const inEntered = entered && item.remindSpace && locate(this.library, item.id)?.space?.id === entered;
      if ((item.remindAt && item.remindAt <= now) || inEntered) {
        const missed = item.remindAt && now - item.remindAt > MISSED_AFTER;
        delete item.remindAt;
        if (inEntered) delete item.remindSpace;
        this.notify(missed ? this.t("later.missedTitle") : this.t("later.remindTitle"), item.rename || item.title || item.url, item.id);
        changed = true;
      }
    }
    if (changed) this.saveLibrary();
  }

  /** From the keyboard (no cause) it switches at once; from a swipe it moves. */
  cycleSpace(step: 1 | -1, by?: "swipe"): void {
    const i = this.library.spaces.findIndex((s) => s.id === this.library.activeSpaceId);
    const next = this.library.spaces[(i + step + this.library.spaces.length) % this.library.spaces.length];
    if (!this.mayEnter(next.id)) return;
    if (by) this.switchSpaceMoving(next.id, by);
    else this.switchSpace(next.id);
  }

  /** A space switch by pointer or swipe: the sidebar slides (switchCause) and the page slides with it. */
  private switchSpaceMoving(id: string, by: "pointer" | "swipe"): void {
    const from = this.library.spaces.findIndex((s) => s.id === this.library.activeSpaceId);
    const to = this.library.spaces.findIndex((s) => s.id === id);
    if (from === to || to < 0) return this.switchSpace(id);
    this.switchCause = { space: id, by, at: Date.now() };
    // Moving to a later space, the old page leaves to the left.
    void this.slideAway(this.activeContents() ?? undefined, to > from ? -1 : 1, () => this.switchSpace(id));
  }

  /**
   * Shows a snapshot of `wc` over the page area, runs `change`, and slides the snapshot off towards
   * `dir` once `ready` (a navigation in `waitFor`, or at once). Without a page to show, in split
   * view, fullscreen or with another overlay up, it just runs `change`.
   */
  private async slideAway(wc: WebContents | undefined, dir: 1 | -1, change: () => void, waitFor?: WebContents): Promise<void> {
    const busy = this.overlayState && this.overlayState.kind !== "toast" && this.overlayState.kind !== "slide";
    if (!wc || wc.isDestroyed() || this.split || this.fullscreen || this.view !== "browser" || busy) return change();
    let image = "";
    try {
      const shot = await wc.capturePage();
      const width = Math.min(shot.getSize().width, 1600);
      image = `data:image/jpeg;base64,${shot.resize({ width, quality: "good" }).toJPEG(78).toString("base64")}`;
    } catch {
      return change();
    }
    this.showOverlay({ kind: "slide", image, dir, go: false });
    change();
    let started = false;
    const go = () => {
      if (started) return;
      started = true;
      if (this.overlayState?.kind !== "slide") return;
      this.overlayState = { ...this.overlayState, go: true };
      this.emit();
      setTimeout(() => this.overlayState?.kind === "slide" && this.overlayState.go && this.hideOverlay(), 300);
    };
    if (waitFor && !waitFor.isDestroyed()) {
      // Hold the snapshot until the destination has painted something, at most 450 ms.
      waitFor.once("did-navigate", () => setTimeout(go, 40));
      waitFor.once("did-navigate-in-page", () => setTimeout(go, 20));
      setTimeout(go, 450);
    } else setTimeout(go, 16);
  }

  /** Next or previous tab in sidebar order (favorites, pinned, today). */
  cycleTab(step: 1 | -1): void {
    const space = activeSpace(this.library);
    const order = [...this.library.favorites, ...tabsIn(this.library, space.pinned), ...space.today];
    if (!order.length) return;
    const i = this.activeTabId ? order.indexOf(this.activeTabId) : -1;
    this.activate(order[(i + step + order.length) % order.length]);
  }

  /** Cmd+1..9: the nth favorite, then pinned tabs. */
  /** Space n (1 to 9) in the rail's order, with Arc's keys. */
  switchToSpace(n: number): void {
    const space = this.library.spaces[n - 1];
    if (space) void this.act({ type: "switchSpace", id: space.id });
  }

  activateNth(n: number): void {
    const space = activeSpace(this.library);
    const order = [...this.library.favorites, ...tabsIn(this.library, space.pinned)];
    const id = n === 9 ? order[order.length - 1] : order[n - 1];
    if (id) this.activate(id);
  }

  private archiveTidy(): void {
    const keep = new Set(this.activeTabId ? [this.activeTabId] : []);
    for (const [id, view] of this.views) if (view.webContents.isCurrentlyAudible()) keep.add(id);
    const archived = archiveStale(this.library, this.setup.behavior.archiveAfterHours, new Date(), keep);
    for (const id of archived) this.unload(id);
    if (archived.length) this.saveLibrary();
  }

  /** "Clear": today's tabs in this space go to the archive. Returns how many went. */
  private clearToday(): number {
    // Private spaces' tabs are dropped, never archived (archiveTabs skips writing them).
    const gone = archiveTabs(this.library, new Date(), this.library.activeSpaceId);
    for (const id of gone) this.unload(id);
    if (this.activeTabId && !this.library.items[this.activeTabId]) this.activeTabId = null;
    this.layout();
    this.saveLibrary();
    return gone.length;
  }

  /** "Clear" from the menu or its key (Arc's ⌘⇧K): the sidebar may be hidden, so a toast says where the tabs went. */
  clearUnpinned(): void {
    const n = this.clearToday();
    this.emit();
    const kind = activeSpace(this.library).private ? "clear.closed" : "clear.archived";
    this.toast(n === 0 ? this.t("clear.none") : this.t((n === 1 ? `${kind}.one` : kind) as MessageKey, { n }));
  }

  /** From the menu or its shortcut (no id), a toast says what happened, since the sidebar may be hidden. */
  /** A copy of a tab, with its back and forward history, just below it in the same space. */
  duplicateTab(tabId?: string): void {
    const id = tabId ?? this.activeTabId;
    const item = id ? this.tab(id) : null;
    const where = id ? locate(this.library, id) : null;
    if (!id || !item || !where) return;
    const space = where.space ?? activeSpace(this.library);
    const live = this.live[id];
    const copy: TabItem = { id: newId("tab"), kind: "tab", url: live?.url || item.url, title: live?.title || item.title, favicon: live?.favicon ?? item.favicon, lastActive: new Date().toISOString() };
    if (item.parent) copy.parent = item.parent;
    this.library.items[copy.id] = copy;
    const at = where.zone === "today" ? space.today.indexOf(id) + 1 : 0;
    space.today.splice(at, 0, copy.id);
    const wc = this.views.get(id)?.webContents;
    if (wc && !wc.isDestroyed()) {
      const entries = wc.navigationHistory.getAllEntries();
      const index = wc.navigationHistory.getActiveIndex();
      if (entries.length > 1 && index >= 0) this.restoreHistory.set(copy.id, { entries, index });
    }
    this.activate(copy.id);
  }

  togglePin(tabId?: string): void {
    const id = tabId ?? this.activeTabId;
    if (!id) return;
    const where = locate(this.library, id);
    if (!where) return;
    const pinning = where.zone === "today";
    this.move(id, pinning ? "pinned" : "today", 0);
    if (!tabId) this.toast(this.t(pinning ? "toast.pinned" : "toast.unpinned"));
  }

  private move(id: string, to: "pinned" | "today" | "favorites", index: number, folderId?: string): void {
    const where = locate(this.library, id);
    const item = this.library.items[id];
    if (!where || !item) return;
    if (to !== "pinned" && item.kind === "folder") return;
    // Favorites are saved to disk; a private tab can't become one.
    if (to === "favorites" && where.space?.private) return;
    if (folderId) {
      const folder = this.library.items[folderId];
      if (folder?.kind !== "folder" || folderId === id) return;
      if (item.kind === "folder" && this.contains(id, folderId)) return;
    }
    where.list.splice(where.list.indexOf(id), 1);
    // Dragged somewhere on purpose, a tab leaves the tree it was opened in.
    if (isTab(item)) delete item.parent;
    const space = activeSpace(this.library);
    const target = folderId ? (this.library.items[folderId] as { children: string[] }).children : to === "favorites" ? this.library.favorites : to === "pinned" ? space.pinned : space.today;
    target.splice(Math.max(0, Math.min(index, target.length)), 0, id);
    // Pinning keeps the current address as the tab's home.
    const live = this.live[id];
    if (isTab(item) && live && to !== "today" && /^https?:/.test(live.url)) {
      item.url = live.url;
      item.title = live.title || item.title;
    }
    this.saveLibrary();
  }

  /**
   * A tab or folder to another space. The tab you're on goes with you into that space (unless a
   * focus session keeps you here); any other just leaves this list, and a toast says where it went.
   * A page whose new space browses as another account (or is private, or stops being) reloads as
   * that one, keeping its back and forward history.
   */
  private moveToSpace(ids: string[], spaceId: string): ActionResult {
    const list = this.topLevel(ids, true);
    const target = this.library.spaces.find((s) => s.id === spaceId);
    if (!list.length || !target) return { ok: false };
    const wasPrivate = spaceOf(this.library, list[0])?.private === true;
    // Each lands on top of its list: the last first, so they keep their order.
    const moved = [...list].reverse().flatMap((id) => moveToSpace(this.library, id, spaceId) ?? []);
    if (!moved.length) return { ok: false };
    for (const tabId of moved) {
      if (this.inSplit(tabId)) this.split = removePane(this.split, tabId);
      for (const [space, last] of this.lastTabInSpace) if (last === tabId) this.lastTabInSpace.delete(space);
      const view = this.views.get(tabId);
      if (!view || this.partitions.get(view.webContents.id) === this.partitionFor(tabId)) continue;
      const wc = view.webContents;
      if (!wc.isDestroyed()) {
        const entries = wc.navigationHistory.getAllEntries();
        const index = wc.navigationHistory.getActiveIndex();
        if (entries.length > 0 && index >= 0) this.restoreHistory.set(tabId, { entries, index });
      }
      this.unload(tabId, wasPrivate);
    }
    const active = this.activeTabId;
    if (active && moved.includes(active)) {
      const focus = focusOn(this.library, new Date());
      if (!focus || focus.id === target.id) {
        this.switchCause = { space: target.id, by: "pointer", at: Date.now() };
        this.activate(active);
        return { ok: true };
      }
      this.activeTabId = null;
      const next = activeSpace(this.library).today.find((t) => !this.tab(t)?.snoozeUntil);
      if (next) this.activate(next);
    }
    this.layout();
    this.saveLibrary();
    this.toast(this.t("toast.movedTo", { name: target.name }));
    return { ok: true };
  }

  /**
   * The items of a selection that move on their own: not those inside a folder that's also picked
   * (they go with it), nor, with trees, tabs opened from a picked tab (moving to a space takes those along).
   */
  private topLevel(ids: string[], trees = false): string[] {
    const picked = new Set(ids);
    return [...picked].filter((id) => {
      if (!this.library.items[id]) return false;
      for (const other of picked) if (other !== id && this.library.items[other]?.kind === "folder" && this.contains(other, id)) return false;
      if (trees) {
        let parent = this.tab(id)?.parent;
        for (let n = 0; parent && n < 64; n++) {
          if (picked.has(parent)) return false;
          parent = this.tab(parent)?.parent;
        }
      }
      return true;
    });
  }

  /** A dragged selection: in its order, to where the drop line was. */
  private moveMany(ids: string[], to: "pinned" | "today" | "favorites", index: number, folderId?: string): void {
    const target = (): string[] | undefined => {
      if (folderId) {
        const folder = this.library.items[folderId];
        return folder?.kind === "folder" ? folder.children : undefined;
      }
      const space = activeSpace(this.library);
      return to === "favorites" ? this.library.favorites : to === "pinned" ? space.pinned : space.today;
    };
    let at = index;
    for (const id of this.topLevel(ids).filter((x) => x !== folderId)) {
      const list = target();
      if (!list) return;
      const from = list.indexOf(id);
      if (from >= 0 && from < at) at -= 1;
      this.move(id, to, at, folderId);
      if (target()?.includes(id)) at += 1;
    }
  }

  /** The selection menu: close, pin or unpin the picked tabs, or put the picked items in a new folder. */
  private many(op: "close" | "pin" | "unpin" | "folder", ids: string[]): ActionResult {
    const list = this.topLevel(ids);
    if (!list.length) return { ok: false };
    if (op === "close") {
      for (const id of list) if (this.tab(id)) this.closeTab(id);
      return { ok: true };
    }
    if (op === "pin" || op === "unpin") {
      // Each goes to the top: the last first, so they keep their order.
      for (const id of [...list].reverse()) {
        const zone = locate(this.library, id)?.zone;
        if (!this.tab(id) || !zone || zone === "favorites") continue;
        if (op === "pin" && zone === "today") this.move(id, "pinned", 0);
        if (op === "unpin" && zone !== "today") this.move(id, "today", 0);
      }
      return { ok: true };
    }
    const space = spaceOf(this.library, list[0]) ?? activeSpace(this.library);
    const folder = { id: newId("folder"), kind: "folder" as const, name: this.t("sidebar.folder"), children: [] as string[], open: true };
    this.library.items[folder.id] = folder;
    // Where the first picked item sat, when that's among the pinned tabs; otherwise on top.
    const first = space.pinned.indexOf(list[0]);
    space.pinned.splice(first >= 0 ? first : 0, 0, folder.id);
    for (const id of list) this.move(id, "pinned", Number.MAX_SAFE_INTEGER, folder.id);
    this.saveLibrary();
    return { ok: true, message: folder.id };
  }

  private contains(folderId: string, target: string, depth = 0): boolean {
    if (depth > 32) return true;
    const folder = this.library.items[folderId];
    if (folder?.kind !== "folder") return false;
    return folder.children.some((c) => c === target || this.contains(c, target, depth + 1));
  }

  /* ---------- Find, command bar, compact ---------- */

  openCommand(mode: "new" | "edit"): void {
    const query = mode === "edit" && this.activeTabId ? (this.live[this.activeTabId]?.url ?? this.tab(this.activeTabId)?.url ?? "") : "";
    this.suggestions = [];
    this.showOverlay({ kind: "command", mode, query });
  }

  newTab(): void {
    if (this.setup.behavior.newTab === "command-bar") return this.openCommand("new");
    this.activeTabId = null;
    this.view = "browser";
    this.layout();
    this.emit();
  }

  openFind(): void {
    if (!this.activeContents()) return;
    this.findState = { query: "", matches: 0, active: 0 };
    this.showOverlay({ kind: "find" });
  }

  /* ---------- Library files: downloads and captures ---------- */

  private loadFiles(recordsPath: string): void {
    const records = readDownloadRecords(readJson(recordsPath));
    this.downloads = records.map((r) => ({ ...r, received: r.total, image: isImageName(r.name), ...(existsSync(r.path) ? {} : { missing: true }) }));
    this.downloadSeq = records.reduce((m, r) => Math.max(m, r.id), 0);
    this.captures = this.readCaptures();
  }

  private saveDownloads(): void {
    const done: DownloadRecord[] = this.downloads
      .filter((d): d is typeof d & { state: DownloadRecord["state"] } => d.state !== "progressing")
      .map(({ id, name, path, total, state, at }) => ({ id, name, path, total, state, at }));
    this.downloadsWriter.write(JSON.stringify(done, null, 1));
  }

  private readCaptures(): CaptureInfo[] {
    try {
      return readdirSync(this.capturesDir)
        .filter((n) => CAPTURE_NAME.test(n))
        .map((name) => ({ id: name, name, at: statSync(join(this.capturesDir, name)).mtimeMs }))
        .sort((a, b) => b.at - a.at)
        .slice(0, 300);
    } catch {
      return [];
    }
  }

  private capturePath(name: string): string | null {
    return CAPTURE_NAME.test(name) ? join(this.capturesDir, name) : null;
  }

  /** Capture: draw an area of the page (or press Enter for all of it). */
  startCapture(): void {
    if (!this.activeContents() || this.view !== "browser") return;
    this.hideOverlay();
    this.showOverlay({ kind: "capture" });
  }

  private async captureArea(rect: { x: number; y: number; width: number; height: number } | null): Promise<ActionResult> {
    const toNotes = this.captureToNotes;
    this.hideOverlay();
    const id = this.activeTabId;
    const wc = this.activeContents();
    const page = id ? this.paneLayout().get(id) : undefined;
    if (!wc || !page) return { ok: false };
    const clip = rect ? clipToPage(rect, page) : null;
    if (rect && !clip) return { ok: false };
    const image = await wc.capturePage(clip ?? undefined).catch(() => null);
    if (!image || image.isEmpty()) {
      this.toast(this.t("capture.failed"));
      return { ok: false };
    }
    mkdirSync(this.capturesDir, { recursive: true });
    const name = captureName(new Date(), (n) => existsSync(join(this.capturesDir, n)));
    const png = image.toPNG();
    writeFileSync(join(this.capturesDir, name), png);
    await this.copyPng(png);
    this.captures = [{ id: name, name, at: Date.now() }, ...this.captures].slice(0, 300);
    if (toNotes) {
      this.addToNotes({ id: newNoteId(), type: "image", capture: name }, wc);
    } else this.toast(this.t("capture.done"));
    this.emit();
    return { ok: true, message: name };
  }

  private async copyPng(png: Buffer): Promise<void> {
    await clipboard.write([new ClipboardItem({ "image/png": new Blob([new Uint8Array(png)], { type: "image/png" }) })]).catch(() => undefined);
  }

  /** A Library picture's file: a Cairn capture by its name, or a system screenshot by its id. */
  private picturePath(id: string): string | null {
    return this.capturePath(id) ?? this.shots.find((s) => s.id === id)?.path ?? null;
  }

  private async copyPicture(path: string): Promise<void> {
    await this.copyPng(/\.png$/i.test(path) ? readFileSync(path) : nativeImage.createFromPath(path).toPNG());
  }

  private async captureFile(id: string, op: "open" | "copy" | "reveal" | "delete"): Promise<ActionResult> {
    const path = this.picturePath(id);
    if (!path || !existsSync(path)) return { ok: false };
    if (op === "open") void shell.openPath(path);
    if (op === "reveal") shell.showItemInFolder(path);
    if (op === "copy") {
      await this.copyPicture(path);
      this.toast(this.t("capture.copied"));
    }
    if (op === "delete") {
      // To the Trash, never gone for good: a screenshot is the person's own file.
      await shell.trashItem(path).catch(() => rmSync(path, { force: true }));
      this.thumbs.delete(path);
      this.captures = this.captures.filter((c) => c.id !== id);
      this.shots = this.shots.filter((s) => s.id !== id);
      this.emit();
    }
    return { ok: true };
  }

  /** A Library file dragged out of the sidebar: hand it to the system's drag, as Finder would. */
  private dragFile(kind: "download" | "capture", id: string): void {
    const path = kind === "capture" ? this.picturePath(id) : this.downloads.find((d) => String(d.id) === id && d.state === "completed")?.path;
    if (!path || !existsSync(path)) return;
    let icon: NativeImage = isImageName(path) ? nativeImage.createFromPath(path) : nativeImage.createEmpty();
    if (!icon.isEmpty()) icon = icon.resize({ width: 64 });
    // The drag needs some picture; a plain square when the file has none of its own.
    if (icon.isEmpty()) icon = nativeImage.createFromBitmap(Buffer.alloc(32 * 32 * 4, 160), { width: 32, height: 32 });
    this.win.webContents.startDrag({ file: path, icon });
  }

  /**
   * cairn://files/…, asked for only by Cairn's own UI (pages run in other sessions, where this
   * scheme doesn't exist): a capture's picture, or a download's thumbnail or file icon.
   */
  async filesResponse(url: string): Promise<Response> {
    const req = filesRequest(url);
    const path = !req ? null : req.kind === "capture" ? this.capturePath(req.name) : req.kind === "shot" ? (this.shots.find((s) => s.id === req.id)?.path ?? null) : (this.downloads.find((d) => d.id === req.id && d.state === "completed")?.path ?? null);
    if (!path || !existsSync(path)) return new Response("Not found", { status: 404 });
    let png = this.thumbs.get(path);
    if (!png) {
      let image: NativeImage;
      if (isImageName(path)) {
        image = await nativeImage.createThumbnailFromPath(path, { width: 360, height: 360 }).catch(() => nativeImage.createFromPath(path));
        if (!image.isEmpty() && image.getSize().width > 360) image = image.resize({ width: 360 });
      } else if (process.platform === "darwin") {
        // app.getFileIcon kills the whole app on the Mac (a CHECK in Chromium's IconLoader::ReadIcon,
        // seen on macOS 26 when the Library listed a PDF), so other files get the Library's plain icon.
        return new Response("Not found", { status: 404 });
      } else {
        image = await app.getFileIcon(path, { size: "large" }).catch(() => nativeImage.createEmpty());
      }
      if (image.isEmpty()) return new Response("Not found", { status: 404 });
      png = image.toPNG();
      if (this.thumbs.size > 200) this.thumbs.clear();
      this.thumbs.set(path, png);
    }
    return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "no-store" } });
  }

  /* ---------- System screenshots in the Library ---------- */

  /** Where this system saves screenshots. */
  private shotsFolder(): Promise<string> {
    if (process.platform === "darwin") {
      return new Promise((resolve) => execFile("defaults", ["read", "com.apple.screencapture", "location"], (err, out) => resolve(macScreenshotDir(err ? null : String(out), homedir()))));
    }
    const pictures = app.getPath("pictures");
    const shots = join(pictures, "Screenshots");
    return Promise.resolve(existsSync(shots) || process.platform === "win32" ? shots : pictures);
  }

  /** The Mac marks every screenshot it takes; its name alone can't be trusted (it's localised, and can be renamed). */
  private isScreenshot(path: string, name: string): Promise<boolean> {
    if (SCREENSHOT_NAME.test(name)) return Promise.resolve(true);
    // Windows keeps screenshots in a folder of their own: everything in it is one.
    if (process.platform === "win32") return Promise.resolve(true);
    if (process.platform !== "darwin") return Promise.resolve(false);
    const known = this.shotMarks.get(path);
    if (known !== undefined) return Promise.resolve(known);
    return new Promise((resolve) =>
      execFile("xattr", ["-p", "com.apple.metadata:kMDItemIsScreenCapture", path], (err) => {
        this.shotMarks.set(path, !err);
        resolve(!err);
      }),
    );
  }

  private stopShots(): void {
    this.shotsWatcher?.close();
    this.shotsWatcher = null;
    if (this.shotsTimer) clearTimeout(this.shotsTimer);
    this.shots = [];
    this.shotsDir = null;
    this.shotsDenied = false;
  }

  /** Reads the screenshot folder (the Mac asks the person, the first time) and watches it for new ones. */
  private async startShots(): Promise<void> {
    this.stopShots();
    const dir = await this.shotsFolder();
    if (!this.prefs.screenshots) return;
    this.shotsDir = dir;
    await this.scanShots(false);
    try {
      this.shotsWatcher = watch(dir, () => {
        if (this.shotsTimer) clearTimeout(this.shotsTimer);
        this.shotsTimer = setTimeout(() => void this.scanShots(true), 600);
      });
      this.shotsWatcher.on("error", () => undefined);
    } catch {
      // A folder that can't be watched still lists; new screenshots show up on the next start.
    }
    this.emit();
  }

  /** announce: a screenshot that just appeared is copied to the clipboard (when that's on). */
  private async scanShots(announce: boolean): Promise<void> {
    const dir = this.shotsDir;
    if (!dir) return;
    let names: string[];
    try {
      names = readdirSync(dir);
      this.shotsDenied = false;
    } catch (e) {
      this.shotsDenied = (e as NodeJS.ErrnoException).code === "EPERM" || (e as NodeJS.ErrnoException).code === "EACCES";
      this.shots = [];
      this.emit();
      return;
    }
    const pictures = names
      .filter((n) => !n.startsWith(".") && isImageName(n))
      .map((name) => {
        const path = join(dir, name);
        try {
          return { name, path, at: statSync(path).mtimeMs };
        } catch {
          return null;
        }
      })
      .filter((x): x is { name: string; path: string; at: number } => x !== null)
      .sort((a, b) => b.at - a.at)
      .slice(0, 200);
    const shots: typeof this.shots = [];
    for (const p of pictures) {
      if (shots.length >= 120) break;
      if (await this.isScreenshot(p.path, p.name)) shots.push({ ...p, id: createHash("sha1").update(p.path).digest("hex").slice(0, 16) });
    }
    const before = new Set(this.shots.map((s) => s.path));
    this.shots = shots;
    const fresh = announce ? shots.find((s) => !before.has(s.path) && Date.now() - s.at < 60_000) : undefined;
    if (fresh && this.prefs.screenshots?.copy) {
      await this.copyPicture(fresh.path).catch(() => undefined);
      this.toast(this.t("shots.copied"));
    }
    this.emit();
  }

  private edgeTimer: ReturnType<typeof setInterval> | null = null;

  /**
   * With the sidebar hidden (⌘S), watch where the pointer is and slide the sidebar in when it
   * reaches that edge. A strip of the window can't do this: on the Mac the strip is where you
   * drag the window, which never reports the pointer, and a full-screen page covers it.
   */
  private watchEdge(on = this.setup.layout.compact): void {
    if (on && !this.edgeTimer) this.edgeTimer = setInterval(() => this.checkEdge(), 50);
    if (!on && this.edgeTimer) {
      clearInterval(this.edgeTimer);
      this.edgeTimer = null;
    }
  }

  private checkEdge(): void {
    if (this.win.isDestroyed() || !this.win.isFocused() || this.win.isMinimized() || this.view === "onboarding" || this.overlayState) return;
    const p = screen.getCursorScreenPoint();
    const b = this.win.getContentBounds();
    if (p.y < b.y || p.y >= b.y + b.height) return;
    const fromEdge = this.setup.layout.sidebar === "right" ? b.x + b.width - 1 - p.x : p.x - b.x;
    if (fromEdge >= 0 && fromEdge <= REVEAL_EDGE) this.showOverlay({ kind: "sidebar" });
  }

  toggleCompact(): void {
    const next = structuredClone(this.setup);
    next.layout.compact = !next.layout.compact;
    this.saveSetup(next);
  }

  private async suggest(query: string): Promise<void> {
    if (!this.setup.behavior.searchSuggestions || query.trim().length < 2 || /^[a-z]+:\/\//i.test(query)) {
      this.suggestions = [];
      return this.emit();
    }
    const q = encodeURIComponent(query.trim());
    const endpoint: Partial<Record<Setup["search"]["engine"], string>> = {
      duckduckgo: `https://duckduckgo.com/ac/?q=${q}&type=list`,
      google: `https://suggestqueries.google.com/complete/search?client=firefox&q=${q}`,
      brave: `https://search.brave.com/api/suggest?q=${q}`,
    };
    const url = endpoint[this.setup.search.engine];
    if (!url) return;
    try {
      const res = await net.fetch(url, { credentials: "omit" } as RequestInit);
      const body = (await res.json()) as unknown;
      const list = Array.isArray(body) && Array.isArray(body[1]) ? body[1].filter((s): s is string => typeof s === "string") : [];
      if (this.overlayState?.kind === "command") {
        this.suggestions = list.slice(0, 5);
        this.emit();
      }
    } catch {
      this.suggestions = [];
    }
  }

  /* ---------- Permissions ---------- */

  /**
   * Which logins a tab uses: its space's account. Favorites belong to every space, so they
   * open as the account of the space you're in (Gmail in School opens the school inbox).
   */
  private partitionFor(tabId: string): string {
    const space = locate(this.library, tabId)?.space ?? activeSpace(this.library);
    return this.spacePartitionOf(space);
  }

  private spacePartitionOf(space: Space): string {
    return space.private ? PRIVATE_PARTITION : accountOf(this.library, space).partition;
  }

  /** Tabs whose loaded page belongs to another account now reload as the right one when next shown. */
  private reloadMismatched(): void {
    for (const [id, view] of [...this.views]) {
      if (this.partitions.get(view.webContents.id) !== this.partitionFor(id)) this.unload(id);
    }
  }

  private readonly emailTimers = new Map<string, NodeJS.Timeout>();

  /** After a visit to Google, check (once things settle) which account that session is signed in to. */
  private scheduleEmail(partition: string | undefined): void {
    const account = this.library.accounts.find((a) => a.partition === partition);
    if (!account || process.env.CAIRN_SMOKE_TEST) return;
    clearTimeout(this.emailTimers.get(account.id));
    this.emailTimers.set(account.id, setTimeout(() => void this.refreshEmail(account.id), 3000));
  }

  /** Records which Google account a session is signed in to; it shows beside the spaces that use it. */
  private setAccountEmail(partition: string | undefined, email: string): void {
    const account = this.library.accounts.find((a) => a.partition === partition);
    if (!account || account.email === email) return;
    account.email = email;
    this.saveLibrary();
    this.emit();
  }

  /**
   * Asks Google which account is signed in to an account's session, to show it beside its spaces.
   * The email is only forgotten when the session has no Google sign-in cookie at all: Google's
   * account list isn't a documented API, so an answer without an address changes nothing.
   */
  private async refreshEmail(accountId: string): Promise<void> {
    const account = this.library.accounts.find((a) => a.id === accountId);
    if (!account) return;
    const ses = this.sessionFor(account.partition);
    const cookies = await ses.cookies.get({ domain: ".google.com" }).catch(() => []);
    if (!cookies.some((c) => GOOGLE_SIGNED_IN.has(c.name))) {
      if (account.email === undefined) return;
      delete account.email;
      this.saveLibrary();
      this.emit();
      return;
    }
    // Main-process requests leave cookies out unless told otherwise; without them Google says "signed out".
    const res = await ses.fetch("https://accounts.google.com/ListAccounts?gpsia=1&source=ChromiumBrowser&json=standard", { credentials: "include" } as RequestInit).catch(() => null);
    const email = googleEmail(res?.ok ? await res.text().catch(() => "") : "");
    if (email) this.setAccountEmail(account.partition, email);
  }

  /** History is on, and this tab isn't in a private space. */
  private remembers(tabId: string): boolean {
    return this.setup.behavior.history && !locate(this.library, tabId)?.space?.private;
  }

  /** ⇧⌘N: the private space, made on first use. */
  openPrivate(): void {
    let space = this.library.spaces.find((s) => s.private);
    if (!space) {
      space = { id: newId("space"), name: this.t("space.private"), icon: "", tint: "#4a4744", pinned: [], today: [], private: true };
      this.library.spaces.push(space);
    }
    this.switchSpace(space.id);
    this.openCommand("new");
  }

  private sessionFor(partition: string): Session {
    const s = session.fromPartition(partition);
    if (!this.configured.has(s)) {
      this.configured.add(s);
      this.configureSession(s);
      this.adblock.addSession(s);
      void this.extensions?.attach(s);
    }
    return s;
  }

  private configureSession(s: Session): void {
    // Two-finger swipes on a page go back and forward (src/preload/gestures.ts).
    s.registerPreloadScript({ type: "frame", filePath: join(__dirname, "../preload/gestures.js") });
    // Typed text and reading position (src/preload/memory.ts).
    s.registerPreloadScript({ type: "frame", filePath: join(__dirname, "../preload/memory.js") });
    app.userAgentFallback = browserUserAgent(app.userAgentFallback);
    s.setUserAgent(app.userAgentFallback);
    // Linux would download spellcheck dictionaries from Google's CDN; macOS and Windows use the system's.
    if (process.platform === "linux") s.setSpellCheckerEnabled(false);
    // Checks arrive as "https://site.com/" (with a slash); answers are saved as "https://site.com".
    // Without normalizing, a page you allowed still reads its permission as denied (Meet re-asks forever).
    s.setPermissionCheckHandler((wc, permission, origin) => {
      if (ALWAYS.has(permission)) return !this.justPipped(wc);
      if (permission === "notifications" && this.quiet(wc)) return false;
      try {
        return this.prefs.permissions[`${new URL(origin).origin} ${permission}`] === true;
      } catch {
        return false;
      }
    });
    s.setPermissionRequestHandler((wc, permission, callback, details) => {
      if (ALWAYS.has(permission)) return callback(!this.justPipped(wc));
      if (!ASK.has(permission)) return callback(false);
      let origin = "";
      try {
        origin = new URL(details.requestingUrl || wc.getURL()).origin;
      } catch {
        return callback(false);
      }
      const key = `${origin} ${permission}`;
      if (key in this.prefs.permissions) return callback(this.prefs.permissions[key]);
      const id = ++this.permissionSeq;
      this.pendingPermissions.set(id, { origin, permission, callback });
      this.nextPermission();
    });
    s.setDisplayMediaRequestHandler(
      (_request, callback) => {
        void desktopCapturer.getSources({ types: ["screen"] }).then((sources) => callback(sources[0] ? { video: sources[0] } : {}), () => callback({}));
      },
      { useSystemPicker: true },
    );
    s.on("will-download", (_e, item) => {
      const dir = app.getPath("downloads");
      const name = uniqueName(item.getFilename(), (n) => existsSync(join(dir, n)));
      const entry: DownloadInfo & { path: string; item?: DownloadItem } = { id: ++this.downloadSeq, name, path: join(dir, name), received: 0, total: item.getTotalBytes(), state: "progressing", at: Date.now(), image: isImageName(name), item };
      item.setSavePath(entry.path);
      this.downloads = [entry, ...this.downloads].slice(0, 100);
      item.on("updated", (_ev, state) => {
        entry.received = item.getReceivedBytes();
        entry.total = item.getTotalBytes();
        entry.state = state === "interrupted" ? "interrupted" : "progressing";
        this.emit();
      });
      item.once("done", (_ev, state) => {
        entry.received = item.getReceivedBytes();
        entry.state = state;
        entry.at = Date.now();
        entry.item = undefined;
        this.saveDownloads();
        this.emit();
        if (state !== "completed") return;
        markDownloaded(entry.path, item.getURL(), (cmd, args, done) => execFile(cmd, args, (err) => done(err)), (path, text) => writeFileSync(path, text));
        if (process.platform === "darwin") app.dock?.downloadFinished(entry.path);
        this.announceDownload(entry.name, entry.path);
      });
      this.emit();
    });
  }

  private nextPermission(): void {
    if (this.overlayState && this.overlayState.kind !== "notice" && this.overlayState.kind !== "toast" && this.overlayState.kind !== "slide") return;
    const next = this.pendingPermissions.entries().next();
    if (next.done) return;
    const [id, p] = next.value;
    this.showOverlay({ kind: "permission", id, origin: p.origin, permission: p.permission });
  }

  private answerPermission(id: number, allow: boolean, remember: boolean): void {
    const pending = this.pendingPermissions.get(id);
    if (!pending) return;
    this.pendingPermissions.delete(id);
    if (remember) {
      this.prefs.permissions[`${pending.origin} ${pending.permission}`] = allow;
      this.savePrefs();
    }
    pending.callback(allow);
  }

  /* ---------- Import ---------- */

  private mergeImport(result: ImportResult): ActionResult {
    const fresh = this.library.spaces.length === 1 && Object.keys(this.library.items).length === 0;
    Object.assign(this.library.items, result.items);
    // Arc spaces on the same profile shared logins there; here they share an account (default stays main).
    const byProfile = new Map<string, string>();
    const spaces: Space[] = result.spaces.map((s) => {
      const space: Space = { id: newId("space"), name: s.name, icon: s.icon, tint: s.tint, pinned: s.pinned, today: s.today };
      if (s.routes?.length) space.routes = s.routes;
      if (s.profile && s.profile !== "default") {
        if (!byProfile.has(s.profile)) byProfile.set(s.profile, this.accountFor("new", s.name));
        space.account = byProfile.get(s.profile);
      } else if (s.profile === "default") byProfile.set("default", MAIN_ACCOUNT);
      return space;
    });
    // Remembered so Arc's sign-ins, if the person brings them over, go to the same accounts.
    if (byProfile.size) {
      this.prefs.arcProfiles = { ...this.prefs.arcProfiles, ...Object.fromEntries(byProfile) };
      this.savePrefs();
    }
    if (fresh && spaces.length) this.library.spaces = spaces;
    else this.library.spaces.push(...spaces);
    const known = new Set(this.library.favorites.map((id) => this.tab(id)?.url));
    for (const id of result.favorites) {
      const url = this.tab(id)?.url;
      if (url && !known.has(url)) this.library.favorites.push(id);
      else delete this.library.items[id];
    }
    // Arc's archive joins Cairn's, newest first, without repeating an address already there.
    if (result.archive?.length) {
      const seen = new Set(this.library.archive.map((x) => x.url));
      const merged = [...this.library.archive, ...result.archive.filter((x) => !seen.has(x.url) && seen.add(x.url))];
      this.library.archive = merged.sort((a, b) => b.archivedAt.localeCompare(a.archivedAt)).slice(0, 2000);
    }
    // Land on what was just imported, even when it was added beside existing spaces.
    if (spaces[0]) this.library.activeSpaceId = spaces[0].id;
    this.activeTabId = null;
    this.saveLibrary();
    this.layout();
    const tabs = result.counts.pinned + result.counts.today + result.counts.favorites;
    return { ok: true, message: this.t("import.done", { spaces: result.counts.spaces, tabs }), counts: result.counts };
  }

  /** Where Arc's passwords were last saved, so the file can go to the Trash once imported. */
  private arcPasswordFile: string | null = null;

  /** Arc can't open anymore: save its passwords to a file a password manager imports, then bin it. */
  private async arcPasswords(op: "export" | "openManager" | "trash"): Promise<ActionResult> {
    if (op === "openManager") {
      if (process.platform === "darwin") execFile("open", ["-b", "com.apple.Passwords"], () => undefined);
      return { ok: true };
    }
    if (op === "trash") {
      const file = this.arcPasswordFile;
      if (!file || !existsSync(file)) return { ok: true, message: this.t("arcpw.gone") };
      try {
        await shell.trashItem(file);
        this.arcPasswordFile = null;
        return { ok: true, message: this.t("arcpw.trashed") };
      } catch {
        return { ok: false, message: this.t("arcpw.trashFailed", { file: basename(file) }) };
      }
    }
    const dir = arcRoot();
    if (!dir) return { ok: false, message: this.t("arcpw.noArc") };
    const r = await dialog.showSaveDialog(this.win, passwordSaveOptions(app.getPath("documents"), this.t("arcpw.fileNote")));
    if (r.canceled || !r.filePath) return { ok: false };
    try {
      const { written, unreadable } = exportArcPasswords(dir, r.filePath);
      if (written === 0 && unreadable === 0) return { ok: false, message: this.t("arcpw.none") };
      if (written > 0) this.arcPasswordFile = r.filePath;
      else rmSync(r.filePath, { force: true });
      const saved = written > 0 ? this.t("arcpw.saved", { n: written, file: basename(r.filePath) }) : "";
      return { ok: written > 0, message: [saved, unreadable ? this.t("arcpw.unreadable", { n: unreadable }) : ""].filter(Boolean).join(" ") };
    } catch (e) {
      if (e instanceof Error && e.message === "NO_KEY") return { ok: false, message: this.t("arcpw.noKey") };
      return { ok: false, message: this.t("arcpw.failed") };
    }
  }

  /**
   * Arc's sign-ins into Cairn, on the person's click: each Arc profile's cookies go to the account
   * its spaces use, decrypted in memory and written only to that account's own (encrypted) store.
   */
  private async arcSignIns(): Promise<ActionResult> {
    const dir = arcRoot();
    if (!dir) return { ok: false, message: this.t("arcpw.noArc") };
    const accounts = this.prefs.arcProfiles ?? { default: MAIN_ACCOUNT };
    const jarFor = (profile: string) => {
      const id = accounts[profile];
      const account = id ? this.library.accounts.find((x) => x.id === id) : undefined;
      return account ? session.fromPartition(account.partition).cookies : null;
    };
    try {
      const r = await importArcCookies(dir, jarFor, () => arcKey(dir));
      if (r.added === 0 && r.kept === 0) return { ok: false, message: this.t(r.unreadable ? "arcsign.unreadableAll" : "arcsign.none") };
      const parts = [r.added ? this.t(r.sites === 1 ? "arcsign.done.one" : "arcsign.done", { n: r.sites }) : this.t("arcsign.already")];
      if (r.unreadable) parts.push(this.t(r.unreadable === 1 ? "arcpw.unreadable.one" : "arcpw.unreadable", { n: r.unreadable }));
      // Pages already open read their cookies when they load: load them again, signed in.
      if (r.added) for (const view of this.views.values()) if (view.webContents.getURL().startsWith("http")) view.webContents.reload();
      return { ok: true, message: parts.join(" ") };
    } catch (e) {
      if (e instanceof Error && e.message === "NO_KEY") return { ok: false, message: this.t("arcsign.noKey") };
      return { ok: false, message: this.t("arcsign.failed") };
    }
  }

  /* ---------- Actions from the UI ---------- */

  async act(a: Action): Promise<ActionResult> {
    switch (a.type) {
      case "open":
        this.hideOverlay();
        this.openUrl(a.input, a.where);
        break;
      case "installUpdate":
        this.installUpdate();
        break;
      case "dismissUpdate":
        this.dismissedUpdate = this.update?.version ?? null;
        this.emit();
        break;
      case "newTab":
        this.newTab();
        break;
      case "activate": {
        const home = locate(this.library, a.id)?.space;
        if (home && !this.mayEnter(home.id)) break;
        if (this.overlayState?.kind === "command" || this.overlayState?.kind === "sidebar") this.hideOverlay();
        this.view = "browser";
        this.activate(a.id);
        break;
      }
      case "close":
        this.closeTab(a.id);
        break;
      case "deleteFolder": {
        const folder = this.library.items[a.id];
        const where = locate(this.library, a.id);
        if (folder?.kind !== "folder" || !where) break;
        if (a.keepTabs) {
          // Its tabs (and folders) take its place, in order.
          where.list.splice(where.list.indexOf(a.id), 1, ...folder.children);
          delete this.library.items[a.id];
        } else {
          for (const id of tabsIn(this.library, [a.id])) {
            const tab = this.tab(id);
            if (tab) this.closed.push({ url: this.live[id]?.url || tab.url, title: tab.title });
            this.unload(id);
          }
          removeItem(this.library, a.id);
          if (this.activeTabId && !this.library.items[this.activeTabId]) {
            this.activeTabId = null;
            this.layout();
          }
        }
        this.saveLibrary();
        break;
      }
      case "later":
        return this.later(a.id, a.op, a.at);
      case "notes":
        return this.notesAct(a);
      case "openFindAll":
        this.showOverlay({ kind: "findAll", query: "", results: [], busy: false });
        break;
      case "findAll":
        void this.findAll(a.query);
        break;
      case "findAllOpen":
        this.findAllOpen(a.tabId, a.query);
        break;
      case "notice":
        return this.noticeAction(a.op);
      case "notifyTest": {
        const record = (globalThis as { __cairnNotified?: { title: string; body: string; tabId: string }[] }).__cairnNotified;
        if (record) record.push({ title: "Cairn", body: this.t("onboard.notifyTest"), tabId: "" });
        else if (Notification.isSupported()) new Notification({ title: "Cairn", body: this.t("onboard.notifyTest") }).show();
        else return { ok: false };
        return { ok: true };
      }
      case "watchPage": {
        const item = this.tab(a.id);
        if (!item) return { ok: false };
        return this.startWatch(a.id, this.live[a.id]?.url || item.url, null, this.live[a.id]?.title || item.title, "");
      }
      case "watch":
        return this.watchAction(a);
      case "draft":
        return this.draftAction(a.op, a.id);
      case "sendToPhone":
        return this.sendToPhone(a.id);
      case "unsend":
        this.library.sent = (this.library.sent ?? []).filter((x) => x.url !== a.url);
        this.saveLibrary();
        break;
      case "duplicate":
        if (this.overlayState?.kind === "command") this.hideOverlay();
        this.duplicateTab(a.id);
        break;
      case "copyLink": {
        // The sidebar can't write the clipboard itself (Cairn's UI is denied every permission).
        const url = this.live[a.id]?.url || this.tab(a.id)?.url;
        if (url) {
          clipboard.writeText(url);
          this.toast(this.t("toast.linkCopied"));
        }
        break;
      }
      case "pin":
      case "unpin":
        this.togglePin(a.id);
        break;
      case "favorite":
        this.move(a.id, "favorites", this.library.favorites.length);
        break;
      case "unfavorite":
        this.move(a.id, "pinned", 0);
        break;
      case "rename": {
        const item = this.library.items[a.id];
        const name = a.name.trim().slice(0, 80);
        if (item?.kind === "folder" && name) item.name = name;
        if (item?.kind === "tab") item.rename = name || undefined;
        this.saveLibrary();
        break;
      }
      case "newFolder": {
        const folder = { id: newId("folder"), kind: "folder" as const, name: this.t("sidebar.folder"), children: [], open: true };
        this.library.items[folder.id] = folder;
        activeSpace(this.library).pinned.unshift(folder.id);
        this.saveLibrary();
        return { ok: true, message: folder.id };
      }
      case "toggleFolder": {
        const item = this.library.items[a.id];
        if (item?.kind === "folder") item.open = !item.open;
        this.saveLibrary();
        break;
      }
      case "move":
        this.move(a.id, a.to, a.index, a.folderId);
        break;
      case "moveToSpace":
        return this.moveToSpace(a.ids, a.space);
      case "moveMany":
        this.moveMany(a.ids, a.to, a.index, a.folderId);
        break;
      case "many":
        return this.many(a.op, a.ids);
      case "clearToday":
        this.hideOverlay();
        this.clearToday();
        break;
      case "switchSpace":
        if (this.mayEnter(a.id)) this.switchSpaceMoving(a.id, "pointer");
        break;
      case "spaceExtras": {
        const space = this.library.spaces.find((x) => x.id === a.id);
        if (!space || space.private) break;
        if (a.routes) {
          const routes = [...new Set(a.routes.map(cleanRoute).filter((r): r is string => r !== null))].slice(0, 100);
          if (routes.length) space.routes = routes;
          else delete space.routes;
        }
        if (a.schedule) {
          const slots = a.schedule.filter(validSlot).slice(0, 50);
          if (slots.length) space.schedule = slots.map((x) => ({ days: [...new Set(x.days)].sort(), start: x.start, end: x.end }));
          else delete space.schedule;
          this.lastSlot = null;
        }
        if (a.quiet !== undefined) {
          if (a.quiet) space.quiet = true;
          else delete space.quiet;
        }
        if (a.textSize !== undefined && (TEXT_SIZES as readonly number[]).includes(a.textSize)) {
          if (a.textSize === 1) delete space.textSize;
          else space.textSize = a.textSize;
          for (const [id, view] of this.views) {
            if ((locate(this.library, id)?.space ?? activeSpace(this.library)).id !== space.id) continue;
            let host = "";
            try {
              host = new URL(view.webContents.getURL()).hostname;
            } catch {
              /* not a web page */
            }
            if (!this.setup.sites.some((r) => r.zoom && ruleMatches(r, host))) view.webContents.setZoomFactor(a.textSize);
          }
        }
        this.saveLibrary();
        break;
      }
      case "focus": {
        if (a.minutes === null) delete this.library.focus;
        else if (a.minutes > 0 && a.minutes <= 480) this.library.focus = { spaceId: this.library.activeSpaceId, until: new Date(Date.now() + a.minutes * 60_000).toISOString() };
        this.armFocus();
        this.hideOverlay();
        this.saveLibrary();
        if (a.minutes) this.toast(this.t("focus.started", { n: a.minutes }));
        break;
      }
      case "cite":
        await this.cite(a.style);
        break;
      case "linkHints":
        this.hideOverlay();
        this.linkHints();
        break;
      case "siteData": {
        const account = this.library.accounts.find((x) => x.id === a.account);
        if (!account) return { ok: false };
        const ses = this.sessionFor(account.partition);
        const bare = (d: string) => d.replace(/^\./, "").replace(/^www\./, "");
        if (a.op === "clear") {
          if (!a.domain) await ses.clearStorageData().catch(() => undefined);
          else {
            const cookies = await ses.cookies.get({}).catch(() => []);
            for (const c of cookies) {
              if (bare(c.domain ?? "") !== a.domain) continue;
              await ses.cookies.remove(`${c.secure ? "https" : "http"}://${(c.domain ?? "").replace(/^\./, "")}${c.path ?? "/"}`, c.name).catch(() => undefined);
            }
            for (const origin of [`https://${a.domain}`, `https://www.${a.domain}`, `http://${a.domain}`]) await ses.clearStorageData({ origin }).catch(() => undefined);
          }
          this.reloadMismatched();
        }
        const counts = new Map<string, number>();
        for (const c of await ses.cookies.get({}).catch(() => [])) {
          const d = bare(c.domain ?? "");
          if (d) counts.set(d, (counts.get(d) ?? 0) + 1);
        }
        return { ok: true, sites: [...counts].map(([domain, cookies]) => ({ domain, cookies })).sort((x, y) => y.cookies - x.cookies || x.domain.localeCompare(y.domain)) };
      }
      case "drive":
        return this.setDrive(a.on);
      case "extensions": {
        if (a.on) {
          this.prefs.extensions = true;
          this.savePrefs();
          await this.startExtensions();
        } else {
          delete this.prefs.extensions;
          this.savePrefs();
          this.extensions?.stop();
        }
        return { ok: true };
      }
      case "addExtension":
        if (!isExtensionId(a.id)) return { ok: false };
        return this.addExtension(a.id);
      case "removeExtension":
        if (!this.extensions || typeof a.id !== "string") return { ok: false };
        await this.removeExtension(a.id);
        return { ok: true };
      case "loadUnpacked": {
        if (!this.extensions?.enabled) return { ok: false, message: this.t("ext.off") };
        const r = await dialog.showOpenDialog(this.win, { properties: ["openDirectory"], message: this.t("ext.pickFolder") });
        const path = r.filePaths[0];
        if (r.canceled || !path) return { ok: true };
        try {
          const { paths } = await this.extensions.addUnpacked(path);
          this.prefs.unpackedExtensions = paths;
          this.savePrefs();
          return { ok: true };
        } catch (e) {
          return { ok: false, message: this.t("ext.failed", { reason: e instanceof Error ? e.message : String(e) }) };
        }
      }
      case "sync": {
        if (a.on && !icloudAvailable()) return { ok: false, message: this.t("sync.noIcloud") };
        if (a.on) this.prefs.sync = true;
        else delete this.prefs.sync;
        this.savePrefs();
        if (a.on) this.startSync(true);
        else this.stopSync("icloud");
        this.emit();
        break;
      }
      case "newSpace": {
        const space: Space = { id: newId("space"), name: a.name.trim().slice(0, 60) || this.t("sidebar.newSpace"), icon: [...a.icon.trim()].slice(0, 2).join(""), tint: /^#[0-9a-f]{6}$/i.test(a.tint) ? a.tint : SPACE_TINTS[this.library.spaces.length % SPACE_TINTS.length], pinned: [], today: [] };
        const account = this.accountFor(a.account, space.name);
        if (account !== MAIN_ACCOUNT) space.account = account;
        this.library.spaces.push(space);
        this.switchSpace(space.id);
        break;
      }
      case "editSpace": {
        const space = this.library.spaces.find((s) => s.id === a.id);
        if (space) {
          space.name = a.name.trim().slice(0, 60) || space.name;
          space.icon = [...a.icon.trim()].slice(0, 2).join("");
          if (/^#[0-9a-f]{6}$/i.test(a.tint)) space.tint = a.tint;
          if (a.account !== undefined && !space.private) {
            const account = this.accountFor(a.account, space.name);
            if (account !== accountOf(this.library, space).id) {
              if (account === MAIN_ACCOUNT) delete space.account;
              else space.account = account;
              // Its tabs reload as the new account (signed in or out there) the next time they show.
              this.reloadMismatched();
              if (this.activeTabId && !this.views.has(this.activeTabId)) this.activate(this.activeTabId);
            }
          }
        }
        this.saveLibrary();
        break;
      }
      case "cycleSpace":
        this.cycleSpace(a.dir, a.by);
        break;
      case "moveSpace":
        if (moveSpace(this.library, a.id, a.to)) this.saveLibrary();
        break;
      case "deleteSpace": {
        if (this.library.spaces.length <= 1) return { ok: false, message: this.t("space.deleteLast") };
        const space = this.library.spaces.find((s) => s.id === a.id);
        if (!space) break;
        for (const id of [...space.pinned, ...space.today]) {
          for (const tabId of tabsIn(this.library, [id])) this.unload(tabId);
          removeItem(this.library, id);
        }
        this.library.spaces = this.library.spaces.filter((s) => s.id !== a.id);
        // Its account stays (other spaces may use it, or you may again); Settings removes accounts.
        if (space.private) void session.fromPartition(PRIVATE_PARTITION).clearStorageData().catch(() => undefined);
        if (this.library.activeSpaceId === a.id) this.switchSpace(this.library.spaces[0].id);
        this.saveLibrary();
        break;
      }
      case "account": {
        const account = this.library.accounts.find((x) => x.id === a.id);
        if (!account) break;
        if (a.op === "rename" && a.name?.trim()) account.name = a.name.trim().slice(0, 40);
        if (a.op === "forget") {
          if (a.on) account.forgetOnQuit = true;
          else delete account.forgetOnQuit;
        }
        if (a.op === "signIn") {
          // Sign in from a space on that account, so the login lands where it's meant to.
          const space = this.library.spaces.find((x) => !x.private && accountOf(this.library, x).id === account.id);
          if (space && space.id !== this.library.activeSpaceId) this.switchSpace(space.id);
          if (!space) return { ok: false, message: this.t("account.noSpace") };
          this.view = "browser";
          this.openUrl(GOOGLE_SIGN_IN, "new");
        }
        if (a.op === "remove" && account.id !== MAIN_ACCOUNT) {
          // Its spaces go back to the main account; its logins and site data are erased.
          for (const space of this.library.spaces) if (space.account === account.id) delete space.account;
          this.library.accounts = this.library.accounts.filter((x) => x.id !== account.id);
          this.reloadMismatched();
          void session.fromPartition(account.partition).clearStorageData().catch(() => undefined);
          if (this.activeTabId && !this.views.has(this.activeTabId)) this.activate(this.activeTabId);
        }
        this.saveLibrary();
        break;
      }
      case "nav": {
        const wc = this.activeContents();
        if (!wc) break;
        if (a.op === "back" && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
        if (a.op === "forward" && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
        if (a.op === "reload") {
          const id = this.activeTabId;
          const live = id ? this.live[id] : undefined;
          // A crashed or frozen page can't be reloaded in place: replace it with a fresh one.
          if (id && (live?.crashed || live?.hung)) this.revive(id);
          else wc.reload();
        }
        if (a.op === "stop") wc.stop();
        break;
      }
      case "command":
        this.openCommand(a.mode);
        break;
      case "query":
        if (this.overlayState?.kind === "command") this.overlayState = { ...this.overlayState, query: a.query };
        // "localhost" or ":": which dev servers are up (checked at most every few seconds).
        if (/^(localhost|127\.0\.0\.1|:)\S*$/i.test(a.query.trim()) && Date.now() - this.portsAt > 3000) {
          this.portsAt = Date.now();
          void devPorts().then((ports) => {
            this.ports = ports;
            this.emit();
          });
        }
        this.historyHits = this.setup.behavior.history ? this.history.search(a.query, 5) : [];
        this.noteHits = a.query.trim().length >= 2 ? this.notesStore.search(a.query, 4) : [];
        void this.suggest(a.query);
        break;
      case "closeOverlay":
        this.hideOverlay();
        break;
      case "peekSidebar":
        if ((this.setup.layout.compact || this.narrow) && !this.overlayState && this.view !== "onboarding") this.showOverlay({ kind: "sidebar" });
        break;
      case "find": {
        const wc = this.activeContents();
        if (!wc || !this.findState) break;
        this.findState = { ...this.findState, query: a.query };
        if (a.query) wc.findInPage(a.query, { forward: a.forward ?? true, findNext: a.forward !== undefined });
        else {
          wc.stopFindInPage("clearSelection");
          this.findState = { query: "", matches: 0, active: 0 };
        }
        this.emit();
        break;
      }
      case "permission": {
        this.answerPermission(a.id, a.allow, true);
        this.overlayState = null;
        this.hideOverlay();
        break;
      }
      case "view":
        this.hideOverlay();
        this.rerunning = false;
        this.view = a.view;
        this.layout();
        this.emit();
        break;
      case "applyPreset": {
        const next = structuredClone(PRESETS[a.id]);
        next.sites = this.setup.sites;
        next.keys = this.setup.keys;
        this.saveSetup(next);
        break;
      }
      case "setSetup": {
        const raw = JSON.parse(serializeSetup(this.setup)) as Record<string, unknown>;
        const keys = a.path.split(".");
        const last = keys.pop() as string;
        let node = raw;
        for (const k of keys) node = (node[k] ?? (node[k] = {})) as Record<string, unknown>;
        node[last] = a.value;
        const { setup, problems } = readSetup(raw);
        this.saveSetup(setup, problems.filter((p) => p.path === a.path));
        if (problems.some((p) => p.path === a.path)) return { ok: false, message: problems.find((p) => p.path === a.path)?.message };
        break;
      }
      case "setSites": {
        const { setup, problems } = readSetup({ ...JSON.parse(serializeSetup(this.setup)), sites: a.sites });
        this.saveSetup(setup, problems);
        break;
      }
      case "resetSetup": {
        const next = structuredClone(PRESETS[this.setup.basedOn]);
        this.saveSetup(next);
        break;
      }
      case "revealSetup":
        shell.showItemInFolder(this.paths.setup);
        break;
      case "exportSetup": {
        const r = await dialog.showSaveDialog(this.win, { defaultPath: `${this.setup.name.replace(/[^\w -]/g, "")}.json`, filters: [{ name: "Cairn Setup", extensions: ["json"] }] });
        if (!r.canceled && r.filePath) writeAtomic(r.filePath, serializeSetup(this.setup));
        break;
      }
      case "importSetup": {
        const r = await dialog.showOpenDialog(this.win, { properties: ["openFile"], filters: [{ name: "Cairn Setup", extensions: ["json"] }] });
        if (r.canceled || !r.filePaths[0]) break;
        const raw = readJson(r.filePaths[0]);
        if (raw === undefined) return { ok: false, message: "Not a JSON file." };
        const { setup, problems } = readSetup(raw);
        this.saveSetup(setup, problems);
        break;
      }
      case "importArc": {
        // Arc's exported Markdown file; reading Arc's own files goes through importBrowser.
        try {
          const r = await dialog.showOpenDialog(this.win, { properties: ["openFile"], filters: [{ name: "Markdown", extensions: ["md", "markdown", "txt"] }] });
          if (r.canceled || !r.filePaths[0]) return { ok: false };
          return this.mergeImport(readArcMarkdown(r.filePaths[0]));
        } catch (e) {
          return { ok: false, message: this.t("import.failed", { error: e instanceof Error ? e.message : String(e) }) };
        }
      }
      case "importBrowser": {
        try {
          if (a.backup && a.id === "arc") backupArc();
          const labels = { other: this.t("bookmarks.other"), mobile: this.t("bookmarks.mobile"), menu: this.t("bookmarks.menu"), arcBookmarks: this.t("import.arcBookmarksSpace") };
          const r = importBrowser(a.id, { library: a.library, history: a.history }, this.history, labels);
          const tabs = r.library ? r.library.counts.pinned + r.library.counts.today + r.library.counts.favorites : 0;
          if (r.library && (r.library.spaces.length || r.library.favorites.length)) this.mergeImport(r.library);
          const name = detectBrowsers().find((x) => x.id === a.id)?.name ?? a.id;
          const c = r.library?.counts;
          const extras = [c?.routes ? this.t("import.arcRoutes", { n: c.routes }) : "", c?.archived ? this.t("import.arcArchive", { n: c.archived }) : "", c?.bookmarks ? this.t("import.arcBookmarks", { n: c.bookmarks }) : ""].filter(Boolean);
          return { ok: true, message: [a.id === "arc" ? this.t("import.resultArc", { tabs, pages: r.history }) : this.t("import.result", { tabs, pages: r.history, browser: name }), ...extras].join(" ") };
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          if (msg === "NEEDS_ACCESS") return { ok: false, message: this.t("import.needsAccess") };
          return { ok: false, message: this.t("import.failed", { error: msg }) };
        }
      }
      case "fullDiskAccess":
        if (process.platform === "darwin") void shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles");
        break;
      case "reopenArchived":
        this.reopenArchived(a.index);
        this.view = "browser";
        this.layout();
        break;
      case "clearHistory": {
        const now = new Date();
        const since = a.since === "all" ? 0 : a.since === "hour" ? now.getTime() - 3_600_000 : new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const n = this.history.clear(since);
        return { ok: true, message: this.t("history.cleared", { n }) };
      }
      case "download": {
        const d = this.downloads.find((x) => x.id === a.id);
        if (!d) break;
        if (a.op === "cancel" && d.state === "progressing") d.item?.cancel();
        if (a.op === "reveal") shell.showItemInFolder(d.path);
        if (a.op === "open" && d.state === "completed") void shell.openPath(d.path);
        break;
      }
      case "resetPermission":
        delete this.prefs.permissions[a.key];
        this.savePrefs();
        this.emit();
        break;
      case "clearSiteData": {
        let origin: string;
        try {
          origin = new URL(a.origin).origin;
        } catch {
          return { ok: false };
        }
        const site = this.activeContents()?.session ?? this.tabSession;
        await site.clearStorageData({ origin });
        // Cookies are per site, not per origin: clear the whole registrable host's cookies too.
        const host = new URL(origin).hostname.replace(/^www\./, "");
        for (const c of await site.cookies.get({})) {
          const d = (c.domain ?? "").replace(/^\./, "");
          if (d === host || d.endsWith(`.${host}`) || host.endsWith(`.${d}`)) {
            await site.cookies.remove(`${c.secure ? "https" : "http"}://${d}${c.path ?? "/"}`, c.name).catch(() => undefined);
          }
        }
        this.activeContents()?.reload();
        return { ok: true, message: this.t("site.cleared") };
      }
      case "split": {
        const current = this.activeTabId;
        if (!current || current === a.id || !this.tab(a.id)) break;
        this.placeInSplit(a.id, current, "right");
        break;
      }
      case "splitDrop": {
        if (this.overlayState?.kind === "drop") this.hideOverlay();
        if (!this.tab(a.id) || !this.tab(a.target) || !SIDES.includes(a.side)) break;
        this.placeInSplit(a.id, a.target, a.side);
        break;
      }
      case "dragTab":
        // A tab dragged out of the sidebar: show where it can land over the page.
        if (a.id && !this.overlayState && this.view === "browser" && this.activeTabId && !this.fullscreen && this.tab(a.id)) {
          const b = this.contentBounds();
          const targets = [...this.paneLayout()].map(([id, r]) => ({ id, rect: { x: r.x - b.x, y: r.y - b.y, width: r.width, height: r.height } }));
          this.showOverlay({ kind: "drop", id: a.id, panes: targets, gap: GAP, full: panes(this.split).length >= MAX_PANES });
        } else if (!a.id && this.overlayState?.kind === "drop") this.hideOverlay();
        break;
      case "unsplit":
        this.split = null;
        this.layout();
        this.activeContents()?.focus();
        this.emit();
        break;
      case "reader":
        return this.toggleReader();
      case "mute": {
        const wc = this.views.get(a.id)?.webContents;
        const live = this.live[a.id];
        if (!wc || !live) break;
        wc.setAudioMuted(!wc.isAudioMuted());
        live.muted = wc.isAudioMuted();
        this.emit();
        break;
      }
      case "peekOpen": {
        if (this.overlayState?.kind !== "peek") break;
        if (a.space && a.space !== this.library.activeSpaceId && this.library.spaces.some((x) => x.id === a.space)) {
          if (!this.mayEnter(a.space)) break;
          this.switchSpace(a.space);
        }
        this.peekToTab();
        break;
      }
      case "makeDefault": {
        // Windows only lets the person choose, in Settings; the installer registered Cairn there.
        if (process.platform === "win32") {
          const ok = await shell.openExternal("ms-settings:defaultapps?registeredAppUser=Cairn").then(() => true, () => false);
          return { ok, message: ok ? this.t("default.askedWin") : this.t("default.failedWin") };
        }
        const ok = app.setAsDefaultProtocolClient("https") && app.setAsDefaultProtocolClient("http");
        if (process.platform === "linux") return { ok, message: ok ? this.t("default.doneLinux") : this.t("default.failedLinux") };
        return { ok, message: ok ? this.t("default.asked") : this.t("default.failed") };
      }
      case "privateSpace":
        this.hideOverlay();
        this.openPrivate();
        break;
      case "clearDownloads":
        this.downloads = this.downloads.filter((d) => d.state === "progressing");
        this.saveDownloads();
        this.emit();
        break;
      case "capture":
        this.startCapture();
        break;
      case "captureArea":
        return this.captureArea(a.rect);
      case "captureFile":
        return this.captureFile(a.id, a.op);
      case "screenshots":
        if (a.on) this.prefs.screenshots = { copy: a.on.copy };
        else delete this.prefs.screenshots;
        this.savePrefs();
        if (a.on) await this.startShots();
        else {
          this.stopShots();
          this.emit();
        }
        break;
      case "filesPrivacy":
        if (process.platform === "darwin") void shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_FilesAndFolders");
        break;
      case "dragFile":
        this.dragFile(a.kind, a.id);
        break;
      case "arcPasswords":
        return this.arcPasswords(a.op);
      case "arcSignIns":
        return this.arcSignIns();
      case "clearArchive":
        this.library.archive = [];
        this.saveLibrary();
        break;
      case "lang":
        this.prefs.lang = a.lang;
        this.savePrefs();
        this.onMenuChange();
        this.emit();
        break;
      case "rerunSetup":
        this.rerunning = true;
        this.view = "onboarding";
        this.layout();
        this.emit();
        break;
      case "finishOnboarding":
        if (!this.prefs.onboarded || this.rerunning) {
          const next = structuredClone(PRESETS[a.preset]);
          next.sites = this.setup.sites;
          next.keys = this.setup.keys;
          this.saveSetup(next);
        }
        this.rerunning = false;
        this.prefs.onboarded = true;
        this.savePrefs();
        this.view = "browser";
        this.layout();
        this.emit();
        break;
    }
    return { ok: true };
  }

  /** An existing account's id, or a new account named after the space for "new". */
  private accountFor(choice: string | undefined, name: string): string {
    if (choice === "new") {
      const account = { id: newId("acct"), name: name.slice(0, 40), partition: `persist:cairn-account-${newId("p")}` };
      this.library.accounts.push(account);
      return account.id;
    }
    return choice && this.library.accounts.some((x) => x.id === choice) ? choice : MAIN_ACCOUNT;
  }

  /** Puts a tab on one side of a tab on screen; the dropped tab becomes the active one. */
  private placeInSplit(id: string, target: string, side: Side): void {
    if (target !== this.activeTabId && !this.inSplit(target)) return;
    const next = insertPane(this.split, target, id, side);
    if (next === this.split) return;
    this.split = next;
    this.ensureView(id);
    this.activeTabId = id;
    this.layout();
    this.views.get(id)?.webContents.focus();
    this.emit();
  }

  /* ---------- Menu targets ---------- */

  readerMode(): void {
    void this.toggleReader();
  }

  closeSplit(): void {
    void this.act({ type: "unsplit" });
  }

  copyUrl(): void {
    const url = this.activeTabId ? this.live[this.activeTabId]?.url : undefined;
    if (!url) return;
    clipboard.writeText(url);
    this.toast(this.t("toast.linkCopied"));
  }

  devtools(): void {
    this.activeContents()?.toggleDevTools();
  }

  zoom(step: -1 | 0 | 1): void {
    const wc = this.activeContents();
    if (!wc) return;
    const factor = step === 0 ? 1 : Math.min(3, Math.max(0.3, Math.round((wc.getZoomFactor() + step * 0.1) * 10) / 10));
    wc.setZoomFactor(factor);
    this.toast(this.t("toast.zoom", { n: Math.round(factor * 100) }));
  }

  nav(op: "back" | "forward" | "reload"): void {
    void this.act({ type: "nav", op });
  }

  closeActive(): void {
    if (this.overlayState) return this.hideOverlay();
    if (this.view === "settings") return void this.act({ type: "view", view: "browser" });
    if (this.activeTabId) this.closeTab(this.activeTabId);
  }

  openSettings(): void {
    void this.act({ type: "view", view: "settings" });
  }

  focusAddressOrCommand(): void {
    this.openCommand("edit");
  }

  browsers() {
    return detectBrowsers();
  }

  /** Links from other apps (and the Dock, Finder, the command line) open in a preview card. */
  openExternalUrl(url: string): void {
    if (!/^https?:/i.test(url)) return;
    // A site one of your spaces claims goes straight there; anything else opens in a preview card.
    if (routeFor(this.library, url) && this.view !== "onboarding") return this.openUrl(url, "new");
    this.peek(url);
  }

  /** Whether quitting has accounts to sign out of first. */
  forgetsOnQuit(): boolean {
    return this.library.accounts.some((a) => a.forgetOnQuit);
  }

  /** Sign out of every account set to forget, before quitting; then every login's cookies are written out. */
  async forgetAccounts(): Promise<void> {
    const forget = this.library.accounts.filter((a) => a.forgetOnQuit);
    await Promise.all(forget.map((a) => session.fromPartition(a.partition).clearStorageData().catch(() => undefined)));
    await Promise.all([...this.configured].map((s) => s.cookies.flushStore().catch(() => undefined)));
  }

  /** ⌘J: labels on every link; type one to click it. */
  linkHints(): void {
    const wc = this.activeContents();
    if (!wc) return;
    void wc.executeJavaScriptInIsolatedWorld(WORLD.hints, [{ code: LINK_HINTS }], true).then(
      (r) => r === "none" && this.toast(this.t("hints.none")),
      () => undefined,
    );
  }

  /** Copies the page as a reference (APA or MLA), from what the page says about itself. */
  async cite(style: "apa" | "mla" | "chicago"): Promise<void> {
    const wc = this.activeContents();
    if (!wc || !/^https?:/.test(wc.getURL())) return this.toast(this.t("cite.none"));
    const meta = (await wc.executeJavaScriptInIsolatedWorld(WORLD.meta, [{ code: PAGE_META }]).catch(() => null)) as Partial<Record<"title" | "site" | "author" | "published", unknown>> | null;
    const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
    const page = {
      title: text(meta?.title, 400) || wc.getTitle(),
      site: text(meta?.site, 120) || new URL(wc.getURL()).hostname.replace(/^www\./, ""),
      url: wc.getURL(),
      author: text(meta?.author, 300),
      published: text(meta?.published, 60),
    };
    clipboard.writeText(style === "apa" ? citeApa(page) : style === "mla" ? citeMla(page, new Date()) : citeChicago(page, new Date()));
    this.toast(this.t("cite.copied", { style: style === "chicago" ? "Chicago" : style.toUpperCase() }));
  }

  private beforeClose(): void {
    this.closing = true;
    if (!this.win.isFullScreen() && !this.win.isMinimized()) {
      this.prefs.window = this.win.getBounds();
    }
    if (!this.setup.behavior.restoreSession) archiveTabs(this.library, new Date());
    this.libraryWriter.write(JSON.stringify(persistable(this.library)));
    this.libraryWriter.flush();
    this.prefsWriter.write(JSON.stringify(this.prefs, null, 2));
    this.prefsWriter.flush();
    this.stopWatching();
    clearInterval(this.archiveTimer);
    clearInterval(this.scheduleTimer);
    clearInterval(this.laterTimer);
    this.memory.flush();
    this.notesStore.flush();
    this.watcher.stop();
    if (this.cloudTimer) clearTimeout(this.cloudTimer);
    this.pushCloud();
    for (const c of this.clouds) c.stop();
    this.clouds = [];
  }
}

/** A place the Setup and library sync to. */
interface Cloud {
  name: "icloud" | "drive";
  /** What was last written there, or read from there. */
  setup: string;
  library: string;
  write: (file: "setup" | "library", text: string) => void;
  stop: () => void;
}
