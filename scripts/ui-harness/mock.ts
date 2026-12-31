/**
 * A stand-in for Cairn's main process, so the built UI (out/renderer) can be driven in an
 * ordinary headless browser: no Electron window ever opens. It answers the bridge the
 * preload normally provides (window.cairn) with a small, honest model of the real state
 * and handles the actions the first run, the import and the sidebar use. Everything else
 * answers ok and changes nothing, and is logged in window.__acts for checks to read.
 *
 * The data is invented: example spaces and well-known public sites, never anyone's own.
 */
import { applyArcRouting, parseArcArchive, parseArcSidebar } from "../../src/shared/arc";
import { emptyLibrary, mainAccount, newId, SPACE_TINTS } from "../../src/shared/library";
import type { Library, Space, TabItem } from "../../src/shared/library";
import { diffSetup, PRESETS, readSetup, serializeSetup } from "../../src/shared/setup";
import type { Action, ActionResult, AppState, BrowserSource, CairnBridge, LiveTab } from "../../src/shared/state";
import { translate } from "../../src/shared/i18n";
import { narrowWindow } from "../../src/shared/sidebar";

interface Options {
  surface?: "chrome" | "overlay" | "notes";
  /** Start in the first run, or already set up with example spaces. */
  start?: "onboarding" | "browser";
  lang?: "en" | "es";
  dark?: boolean;
  platform?: NodeJS.Platform;
  /** Which other browsers "this computer" has. */
  browsers?: ("arc" | "arc-no-sidebar" | "chrome" | "safari")[];
  /** What saving Arc's passwords answers: written, or a refusal at the keychain. */
  passwords?: "ok" | "denied";
}

/** An Arc sidebar file in Arc's own shape, with invented spaces. */
export function exampleArc() {
  const items: unknown[] = [];
  const add = (id: string, node: Record<string, unknown>) => items.push(id, { id, ...node });
  const tab = (id: string, parent: string, url: string, title: string, rename?: string) => add(id, { parentID: parent, title: rename ?? null, childrenIds: [], data: { tab: { savedURL: url, savedTitle: title } } });
  add("p1", { childrenIds: ["p1a", "p1b", "p1f"], data: { itemContainer: {} } });
  tab("p1a", "p1", "https://en.wikipedia.org/wiki/Main_Page", "Wikipedia");
  tab("p1b", "p1", "https://news.ycombinator.com/", "Hacker News");
  add("p1f", { parentID: "p1", title: "Recipes", childrenIds: ["p1f1", "p1f2"], data: { list: {} } });
  tab("p1f1", "p1f", "https://www.allrecipes.com/", "Allrecipes");
  tab("p1f2", "p1f", "https://cooking.nytimes.com/", "NYT Cooking", "Weeknight dinners");
  add("u1", { childrenIds: ["u1a"], data: { itemContainer: {} } });
  tab("u1a", "u1", "https://www.youtube.com/", "YouTube");
  add("p2", { childrenIds: ["p2a", "p2f"], data: { itemContainer: {} } });
  tab("p2a", "p2", "https://classroom.google.com/", "Google Classroom");
  add("p2f", { parentID: "p2", title: "Biology", childrenIds: ["p2f1", "p2f2"], data: { list: {} } });
  tab("p2f1", "p2f", "https://www.khanacademy.org/science/biology", "Biology | Khan Academy");
  tab("p2f2", "p2f", "https://quizlet.com/", "Quizlet");
  add("u2", { childrenIds: [], data: { itemContainer: {} } });
  add("p3", { childrenIds: ["p3a", "p3b"], data: { itemContainer: {} } });
  tab("p3a", "p3", "https://github.com/", "GitHub");
  tab("p3b", "p3", "https://developer.mozilla.org/", "MDN Web Docs");
  add("u3", { childrenIds: ["u3a"], data: { itemContainer: {} } });
  tab("u3a", "u3", "https://stackoverflow.com/", "Stack Overflow");
  add("fav", { childrenIds: ["f1", "f2", "f3"], data: { itemContainer: {} } });
  tab("f1", "fav", "https://mail.google.com/", "Gmail");
  tab("f2", "fav", "https://calendar.google.com/", "Google Calendar");
  tab("f3", "fav", "https://open.spotify.com/", "Spotify");
  const theme = (r: number, g: number, b: number) => ({ windowTheme: { primaryColorPalette: { midTone: { red: r, green: g, blue: b } } } });
  const spaces = [
    "S1", { id: "S1", title: "Personal", containerIDs: [{ pinned: {} }, "p1", { unpinned: {} }, "u1"], customInfo: { iconType: { emoji_v2: "🏠" }, ...theme(0.83, 0.34, 0.23) }, profile: { default: true } },
    "S2", { id: "S2", title: "School", containerIDs: [{ pinned: {} }, "p2", { unpinned: {} }, "u2"], customInfo: { iconType: { emoji_v2: "📚" }, ...theme(0.23, 0.45, 0.85) }, profile: { custom: { _0: { directoryBasename: "Profile 1" } } } },
    "S3", { id: "S3", title: "Side project", containerIDs: [{ pinned: {} }, "p3", { unpinned: {} }, "u3"], customInfo: { iconType: { emoji_v2: "🛠️" }, ...theme(0.23, 0.65, 0.46) }, profile: { default: true } },
  ];
  return { sidebar: { containers: [{ global: {} }, { spaces, items, topAppsContainerIDs: [{ default: {} }, "fav"] }] } };
}

const exampleRouting = {
  version: 1,
  rules: [
    { id: "r1", destination: { space: { _0: { specific: { _0: "S2" } } } }, sourceComponents: [{ id: "c1", componentType: { urlMatch: { _0: { contains: {} }, _1: "classroom.google.com" } } }] },
    { id: "r2", destination: { space: { _0: { mostRecent: {} } } }, sourceComponents: [{ id: "c2", componentType: { urlMatch: { _0: { contains: {} }, _1: "news.example.com" } } }] },
  ],
};
const exampleArchive = {
  version: 1,
  items: ["a1", { reason: "auto", archivedAt: 819000000, source: { space: { _0: "S3" } }, sidebarItem: { id: "a1", title: null, data: { tab: { savedURL: "https://www.npmjs.com/", savedTitle: "npm" } } } }],
};

/** Invented extensions (made-up names and ids) for the Arc import screens. */
const arcExtensionsExample = [
  { id: "abcdefghijklmnopabcdefghijklmnop", name: "Example Password Vault" },
  { id: "bcdefghijklmnopabcdefghijklmnopa", name: "Example Reading Mode" },
  { id: "cdefghijklmnopabcdefghijklmnopab", name: "Example Tab Notes" },
];

function live(tab: TabItem): LiveTab {
  return { url: tab.url, title: tab.rename ?? tab.title, loading: false, canGoBack: false, canGoForward: false, audible: false, muted: false };
}

export function install(opts: Options = {}) {
  const lang = opts.lang ?? "en";
  const t = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate(lang, k, v);
  let setup = structuredClone(PRESETS.classic);
  let library: Library = emptyLibrary(lang === "es" ? "Personal" : "Personal");
  library.accounts = [mainAccount()];
  const acts: Action[] = [];
  (window as unknown as { __acts: Action[] }).__acts = acts;

  const state: AppState = {
    platform: opts.platform ?? "darwin",
    darkIcons: [],
    dark: opts.dark ?? false,
    setup,
    setupPath: "~/Library/Application Support/Cairn/setup.json",
    problems: [],
    changes: diffSetup(setup),
    library,
    live: {},
    activeTabId: null,
    reader: null,
    split: null,
    paneRects: [],
    narrow: narrowWindow(innerWidth, false),
    overlay: null,
    view: opts.start === "browser" ? "browser" : "onboarding",
    prefs: { lang, onboarded: opts.start === "browser", permissions: {} },
    find: null,
    suggestions: [],
    downloads: [],
    captures: [],
    screenshots: null,
    watches: [],
    drafts: [],
    noteHits: [],
    notes: { open: false, book: null, rev: 0, pinned: false, scope: null, pageTitle: "", spaceName: "", list: [], opacity: 0.92, video: false },
    sent: [],
    history: [],
    version: "0.1.0",
    update: null,
    ports: [],
    icloud: true,
    drive: { available: true, email: null, memoryOnly: false, busy: false, error: null, at: null },
    extensions: { on: false, list: [], busy: null },
  };

  const listeners = new Set<(s: AppState) => void>();
  const emit = () => {
    state.setup = setup;
    state.changes = diffSetup(setup);
    state.library = library;
    const snapshot = structuredClone(state);
    for (const l of listeners) l(snapshot);
  };

  const importArc = (): ActionResult => {
    const result = parseArcSidebar(exampleArc());
    const routes = applyArcRouting(exampleRouting, result.spaces).added;
    const archive = parseArcArchive(exampleArchive, result.spaces);
    const fresh = library.spaces.length === 1 && Object.keys(library.items).length === 0;
    Object.assign(library.items, result.items);
    const byProfile = new Map<string, string>();
    const spaces: Space[] = result.spaces.map((s) => {
      const space: Space = { id: newId("space"), name: s.name, icon: s.icon, tint: s.tint, pinned: s.pinned, today: s.today };
      if (s.routes?.length) space.routes = s.routes;
      if (s.profile && s.profile !== "default") {
        if (!byProfile.has(s.profile)) {
          const acct = { id: newId("acct"), name: s.name, partition: `persist:x-${s.profile}` };
          library.accounts.push(acct);
          byProfile.set(s.profile, acct.id);
        }
        space.account = byProfile.get(s.profile);
      }
      return space;
    });
    library.spaces = fresh ? spaces : [...library.spaces, ...spaces];
    library.favorites.push(...result.favorites);
    library.archive = [...archive, ...library.archive];
    library.activeSpaceId = spaces[0].id;
    const tabs = result.counts.pinned + result.counts.today + result.counts.favorites;
    return { ok: true, message: [t("import.resultArc", { tabs, pages: 1240 }), routes ? t("import.arcRoutes", { n: routes }) : "", archive.length ? t("import.arcArchive", { n: archive.length }) : ""].filter(Boolean).join(" ") };
  };

  const activate = (id: string) => {
    const item = library.items[id];
    if (item?.kind !== "tab") return;
    state.activeTabId = id;
    state.live[id] = live(item);
    item.lastActive = new Date().toISOString();
  };

  const act = async (a: Action): Promise<ActionResult> => {
    acts.push(a);
    let result: ActionResult = { ok: true };
    switch (a.type) {
      case "view":
        state.view = a.view;
        break;
      case "lang":
        state.prefs.lang = a.lang;
        break;
      case "applyPreset":
        setup = structuredClone(PRESETS[a.id]);
        break;
      case "finishOnboarding":
        setup = { ...structuredClone(PRESETS[a.preset]), sites: setup.sites };
        state.prefs.onboarded = true;
        state.view = "browser";
        break;
      case "rerunSetup":
        state.view = "onboarding";
        break;
      case "setSetup": {
        const raw = JSON.parse(serializeSetup(setup)) as Record<string, unknown>;
        const keys = a.path.split(".");
        const last = keys.pop() as string;
        let node = raw;
        for (const k of keys) node = (node[k] ?? (node[k] = {})) as Record<string, unknown>;
        node[last] = a.value;
        setup = readSetup(raw).setup;
        state.dark = setup.theme.mode === "dark" ? true : setup.theme.mode === "light" ? false : (opts.dark ?? false);
        break;
      }
      case "importBrowser":
        if (a.id === "arc" && a.library) result = importArc();
        else result = { ok: true, message: t("import.result", { tabs: a.library ? 42 : 0, pages: a.history ? 3100 : 0, browser: a.id === "chrome" ? "Google Chrome" : a.id }) };
        break;
      case "importArc":
        result = { ok: false };
        break;
      case "arcPasswords":
        if (a.op === "export") result = opts.passwords === "denied" ? { ok: false, message: t("arcpw.noKey") } : { ok: true, message: t("arcpw.saved", { n: 87, file: "Arc passwords.csv" }) };
        else if (a.op === "trash") result = { ok: true, message: t("arcpw.trashed") };
        break;
      case "arcSignIns":
        result = { ok: true, message: t("arcsign.done", { n: 23 }) };
        break;
      case "notifyTest":
        result = { ok: true };
        break;
      case "newSpace": {
        const space: Space = { id: newId("space"), name: a.name.trim() || t("sidebar.newSpace"), icon: a.icon, tint: a.tint || SPACE_TINTS[library.spaces.length % SPACE_TINTS.length], pinned: [], today: [] };
        if (a.account === "new") {
          const acct = { id: newId("acct"), name: space.name, partition: `persist:x-${space.id}` };
          library.accounts.push(acct);
          space.account = acct.id;
        }
        library.spaces.push(space);
        library.activeSpaceId = space.id;
        break;
      }
      case "editSpace": {
        const space = library.spaces.find((s) => s.id === a.id);
        if (space) {
          Object.assign(space, { name: a.name, icon: a.icon, tint: a.tint || space.tint });
          if (a.account === "new") {
            const acct = { id: newId("acct"), name: space.name, partition: `persist:x-${space.id}` };
            library.accounts.push(acct);
            space.account = acct.id;
          } else if (a.account) space.account = a.account === "main" ? undefined : a.account;
        }
        break;
      }
      case "switchSpace":
        library.activeSpaceId = a.id;
        state.activeTabId = null;
        break;
      case "cycleSpace": {
        const i = library.spaces.findIndex((s) => s.id === library.activeSpaceId);
        library.activeSpaceId = library.spaces[(i + a.dir + library.spaces.length) % library.spaces.length].id;
        break;
      }
      case "activate":
        state.view = "browser";
        activate(a.id);
        break;
      case "close": {
        for (const s of library.spaces) {
          s.today = s.today.filter((x) => x !== a.id);
        }
        if (state.activeTabId === a.id) state.activeTabId = null;
        break;
      }
      case "open": {
        const url = /^https?:\/\//.test(a.input) ? a.input : `https://duckduckgo.com/?q=${encodeURIComponent(a.input)}`;
        const tab: TabItem = { id: newId("tab"), kind: "tab", url, title: url, lastActive: new Date().toISOString() };
        library.items[tab.id] = tab;
        library.spaces.find((s) => s.id === library.activeSpaceId)?.today.unshift(tab.id);
        state.overlay = null;
        activate(tab.id);
        break;
      }
      case "command":
        state.overlay = { kind: "command", mode: a.mode, query: "" };
        break;
      case "query":
        if (state.overlay?.kind === "command") state.overlay = { ...state.overlay, query: a.query };
        break;
      case "closeOverlay":
        state.overlay = null;
        break;
      case "peekSidebar":
        state.overlay = { kind: "sidebar" };
        break;
      case "extensions":
        state.extensions = { ...state.extensions, on: a.on };
        break;
      case "addExtension": {
        const ext = arcExtensionsExample.find((x) => x.id === a.id);
        if (!state.extensions.on) result = { ok: false, message: t("ext.off") };
        else if (ext) state.extensions = { ...state.extensions, list: [...state.extensions.list, { id: ext.id, name: ext.name, version: "1.0", unpacked: false }] };
        break;
      }
      default:
        break;
    }
    emit();
    return result;
  };

  const arcPreview = parseArcSidebar(exampleArc());
  const counts = { ...arcPreview.counts, routes: applyArcRouting(exampleRouting, arcPreview.spaces).added, archived: parseArcArchive(exampleArchive, arcPreview.spaces).length };
  const sources: Record<string, BrowserSource> = {
    arc: { id: "arc", name: "Arc", spaces: true, bookmarks: false, history: true, passwords: true, signIns: true, counts, extensions: arcExtensionsExample },
    "arc-no-sidebar": { id: "arc", name: "Arc", spaces: false, bookmarks: false, history: true, passwords: true },
    chrome: { id: "chrome", name: "Google Chrome", spaces: false, bookmarks: true, history: true },
    safari: { id: "safari", name: "Safari", spaces: false, bookmarks: true, history: true, needsAccess: true },
  };

  addEventListener("resize", () => {
    const next = narrowWindow(innerWidth, state.narrow ?? false);
    if (next !== state.narrow) {
      state.narrow = next;
      emit();
    }
  });

  const bridge: CairnBridge = {
    surface: opts.surface ?? "chrome",
    getState: async () => structuredClone(state),
    act,
    browsers: async () => (opts.browsers ?? ["arc", "chrome", "safari"]).map((b) => sources[b]),
    onState(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  (window as unknown as { cairn: CairnBridge }).cairn = bridge;
  /** For checks that want to set up a moment directly (an overlay, a crashed tab). */
  (window as unknown as { __mock: unknown }).__mock = { state, emit, importArc, get library() { return library; } };
}

const params = new URLSearchParams(location.search);
const raw = params.get("mock");
install(raw ? (JSON.parse(raw) as Options) : {});
