/**
 * A Setup is the whole shape of the browser, as one readable JSON file:
 * layout, behaviour, theme, search and per-site tweaks. It is data, never
 * code, so a Setup someone shares can't run anything on your machine.
 *
 * Every field is one of a finite set of tested choices. Unknown or broken
 * values fall back to the base preset's value and are reported, so a hand-
 * edited file never leaves the browser in a state nobody tested.
 */

import { ACCELERATOR, SHORTCUT_IDS } from "./shortcuts";

export const SETUP_VERSION = 1;

export type PresetId = "classic" | "minimal" | "student" | "developer" | "keyboard";

export interface SiteRule {
  /** Host pattern: "youtube.com" matches it and its subdomains; "*.example.com" only subdomains. */
  match: string;
  /** CSS injected into matching pages. Declarative: it can restyle, not read or send. */
  css?: string;
  /** Page zoom, 0.5 to 3. */
  zoom?: number;
  /** false lets this site show ads (for sites the blocker breaks). */
  ads?: false;
}

export interface Setup {
  setup: typeof SETUP_VERSION;
  name: string;
  /** The preset this Setup started from; used for "what did I change". */
  basedOn: PresetId;
  layout: {
    sidebar: "left" | "right";
    /** Compact hides the sidebar until the pointer reaches the window edge. */
    compact: boolean;
    favorites: "grid" | "list" | "off";
    /** Where the address of the current page shows. */
    address: "sidebar" | "hidden";
    spaceSwitcher: "icons" | "names";
  };
  behavior: {
    /** Unpinned tabs move to the archive after this many hours without use. 0 = never. */
    archiveAfterHours: 0 | 6 | 12 | 24 | 168;
    /** What a new tab does: open the command bar, or a blank start page. */
    newTab: "command-bar" | "start-page";
    /** Reopen the tabs you had when Cairn last closed. */
    restoreSession: boolean;
    /** Show web search suggestions while typing. Off sends nothing until you press Enter. */
    searchSuggestions: boolean;
    /** Block ads and trackers. Site rules with "ads": false are let through. */
    blockAds: boolean;
    /** Remember visited pages (on this computer only) so ⌘T can find them. */
    history: boolean;
    /** A video playing with sound pops out into picture-in-picture when you switch tabs. */
    autoPip: boolean;
    /** Which links a page opens in a new tab show in a Peek card instead: from pinned tabs and favorites, any tab, or none. */
    peekLinks: "pinned" | "always" | "off";
    /** Ask GitHub, now and then, whether a newer Cairn is out, and say so in the sidebar. Sends nothing about you. */
    checkUpdates: boolean;
  };
  theme: {
    mode: "system" | "light" | "dark";
    /** Hex. Each space can override it with its own tint. */
    accent: string;
    radius: "square" | "soft" | "round";
    /** "large" makes rows and text bigger: easier targets. */
    density: "comfortable" | "compact" | "large";
    font: "system" | "rounded" | "mono";
    /** "high": stronger text and lines, no tint mixed into the chrome. */
    contrast: "normal" | "high";
  };
  search: {
    engine: "duckduckgo" | "startpage" | "brave" | "google" | "kagi" | "ecosia" | "custom";
    /** Only for "custom": must contain %s, e.g. https://example.com/search?q=%s */
    customUrl?: string;
  };
  sites: SiteRule[];
  /** Shortcuts changed from the defaults, by name: { "linkHints": "CmdOrCtrl+Shift+J" }. "" turns one off. */
  keys: Record<string, string>;
}

const BASE: Omit<Setup, "name" | "basedOn"> = {
  setup: SETUP_VERSION,
  layout: { sidebar: "left", compact: false, favorites: "grid", address: "sidebar", spaceSwitcher: "icons" },
  behavior: { archiveAfterHours: 12, newTab: "command-bar", restoreSession: true, searchSuggestions: false, blockAds: true, history: true, autoPip: true, peekLinks: "pinned", checkUpdates: true },
  theme: { mode: "system", accent: "#d4573b", radius: "soft", density: "comfortable", font: "system", contrast: "normal" },
  search: { engine: "duckduckgo" },
  sites: [],
  keys: {},
};

function preset(id: PresetId, name: string, patch: DeepPartial<Setup>): Setup {
  return merge({ ...structuredClone(BASE), name, basedOn: id } as Setup, patch);
}

export const PRESETS: Record<PresetId, Setup> = {
  classic: preset("classic", "Classic", {}),
  minimal: preset("minimal", "Minimal", {
    layout: { compact: true, favorites: "off", address: "hidden", spaceSwitcher: "icons" },
    behavior: { archiveAfterHours: 24, newTab: "start-page" },
    theme: { accent: "#3c3a36", radius: "square", density: "compact" },
  }),
  student: preset("student", "Student", {
    layout: { favorites: "list", spaceSwitcher: "names" },
    behavior: { archiveAfterHours: 168, newTab: "start-page" },
    theme: { accent: "#2f6fdf", radius: "round", font: "rounded" },
  }),
  developer: preset("developer", "Developer", {
    layout: { favorites: "list", spaceSwitcher: "names" },
    behavior: { archiveAfterHours: 24, newTab: "command-bar" },
    theme: { mode: "dark", accent: "#3aa676", radius: "square", density: "compact", font: "mono" },
  }),
  keyboard: preset("keyboard", "Keyboard-only", {
    layout: { compact: true, favorites: "off", address: "hidden" },
    behavior: { archiveAfterHours: 12, newTab: "command-bar" },
    theme: { accent: "#8a5cf6", radius: "soft", density: "compact" },
  }),
};

export const PRESET_IDS = Object.keys(PRESETS) as PresetId[];

/* ---------- Validation ---------- */

export interface SetupProblem {
  path: string;
  message: string;
}

const HEX = /^#[0-9a-f]{6}$/i;
const ENUMS: Record<string, readonly unknown[]> = {
  "layout.sidebar": ["left", "right"],
  "layout.favorites": ["grid", "list", "off"],
  "layout.address": ["sidebar", "hidden"],
  "layout.spaceSwitcher": ["icons", "names"],
  "behavior.archiveAfterHours": [0, 6, 12, 24, 168],
  "behavior.newTab": ["command-bar", "start-page"],
  "behavior.peekLinks": ["pinned", "always", "off"],
  "theme.mode": ["system", "light", "dark"],
  "theme.radius": ["square", "soft", "round"],
  "theme.density": ["comfortable", "compact", "large"],
  "theme.contrast": ["normal", "high"],
  "theme.font": ["system", "rounded", "mono"],
  "search.engine": ["duckduckgo", "startpage", "brave", "google", "kagi", "ecosia", "custom"],
};
const BOOLS = ["layout.compact", "behavior.restoreSession", "behavior.searchSuggestions", "behavior.blockAds", "behavior.history", "behavior.autoPip", "behavior.checkUpdates"];

/** A host pattern: letters, digits, dots and dashes, optionally starting with "*.". */
const HOST_PATTERN = /^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)*$/i;
const MAX_CSS = 20_000;
/**
 * Anything in CSS that makes a request (and so could carry page data out). Any backslash counts:
 * CSS escapes spell a function name in pieces ("u\rl(" and "u\72l(" both read as "url("),
 * and restyling a page never needs one.
 */
export const LOADS_SOMETHING = /url\s*\(|@import|image-set\s*\(|-webkit-image-set\s*\(|src\s*\(|\\/i;
const MAX_SITES = 200;

/**
 * Reads anything (parsed JSON from disk, a shared file) into a valid Setup.
 * Never throws: bad fields take the base preset's value and are listed.
 */
export function readSetup(raw: unknown): { setup: Setup; problems: SetupProblem[] } {
  const problems: SetupProblem[] = [];
  const r = isObject(raw) ? raw : {};
  if (!isObject(raw)) problems.push({ path: "", message: "Not a Setup file. Using the Classic preset." });
  else if (raw.setup !== SETUP_VERSION) problems.push({ path: "setup", message: `Unknown Setup version ${String(raw.setup)}. Read as version ${SETUP_VERSION}.` });

  // Setup files from Cairn 0.1 previews named the Classic preset "arc-like"; read them as Classic.
  const rawBase = r.basedOn === "arc-like" ? "classic" : r.basedOn;
  const basedOn: PresetId = PRESET_IDS.includes(rawBase as PresetId) ? (rawBase as PresetId) : "classic";
  if (rawBase !== undefined && basedOn !== rawBase) problems.push({ path: "basedOn", message: `Unknown preset "${String(r.basedOn)}".` });
  const base = PRESETS[basedOn];
  const out = structuredClone(base);
  out.name = typeof r.name === "string" && r.name.trim() && r.name.trim() !== "Arc-like" ? r.name.trim().slice(0, 60) : base.name;

  for (const [path, allowed] of Object.entries(ENUMS)) {
    const value = get(r, path);
    if (value === undefined) continue;
    if (allowed.includes(value)) set(out, path, value);
    else problems.push({ path, message: `"${String(value)}" isn't one of: ${allowed.join(", ")}.` });
  }
  for (const path of BOOLS) {
    const value = get(r, path);
    if (value === undefined) continue;
    if (typeof value === "boolean") set(out, path, value);
    else problems.push({ path, message: "Must be true or false." });
  }
  const accent = get(r, "theme.accent");
  if (accent !== undefined) {
    if (typeof accent === "string" && HEX.test(accent)) out.theme.accent = accent.toLowerCase();
    else problems.push({ path: "theme.accent", message: "Must be a colour like #d4573b." });
  }
  const customUrl = get(r, "search.customUrl");
  if (out.search.engine === "custom") {
    if (typeof customUrl === "string" && /^https:\/\/[^\s]+%s/.test(customUrl)) out.search.customUrl = customUrl;
    else {
      problems.push({ path: "search.customUrl", message: "A custom search needs an https:// address containing %s." });
      out.search = { ...base.search };
    }
  }

  const sites = get(r, "sites");
  if (sites !== undefined) {
    if (!Array.isArray(sites)) problems.push({ path: "sites", message: "Must be a list." });
    else {
      out.sites = [];
      sites.slice(0, MAX_SITES).forEach((s, i) => {
        const rule = readSiteRule(s);
        if (rule?.css && LOADS_SOMETHING.test(rule.css)) {
          // CSS that fetches can leak what's on a page (attribute selectors + url()). Site tweaks only restyle.
          problems.push({ path: `sites.${i}.css`, message: "Site CSS can't load anything: url(), @import, image-set() and backslash escapes aren't allowed. The rest of the rule still applies." });
          delete rule.css;
          if (rule.zoom || rule.ads === false) out.sites.push(rule);
        } else if (rule) out.sites.push(rule);
        else problems.push({ path: `sites.${i}`, message: "Needs a host in \"match\" (like youtube.com) and css, zoom or \"ads\": false." });
      });
      if (sites.length > MAX_SITES) problems.push({ path: "sites", message: `Only the first ${MAX_SITES} site rules are used.` });
    }
  }
  const keys = get(r, "keys");
  if (keys !== undefined) {
    if (!isObject(keys)) problems.push({ path: "keys", message: "Must be an object of shortcut names and keys." });
    else {
      out.keys = {};
      const used = new Map<string, string>();
      for (const [id, accel] of Object.entries(keys)) {
        if (!SHORTCUT_IDS.includes(id)) problems.push({ path: `keys.${id}`, message: `No shortcut called "${id}".` });
        else if (typeof accel !== "string" || (accel !== "" && !ACCELERATOR.test(accel))) problems.push({ path: `keys.${id}`, message: 'Must be a key like "CmdOrCtrl+Shift+J", or "" to turn it off.' });
        else if (accel && used.has(accel)) problems.push({ path: `keys.${id}`, message: `"${accel}" is already ${used.get(accel)}.` });
        else {
          out.keys[id] = accel;
          if (accel) used.set(accel, id);
        }
      }
    }
  }
  return { setup: out, problems };
}

function readSiteRule(raw: unknown): SiteRule | null {
  if (!isObject(raw) || typeof raw.match !== "string") return null;
  const match = raw.match.trim().toLowerCase();
  if (!HOST_PATTERN.test(match)) return null;
  const rule: SiteRule = { match };
  if (typeof raw.css === "string" && raw.css.trim()) rule.css = raw.css.slice(0, MAX_CSS);
  if (typeof raw.zoom === "number" && raw.zoom >= 0.5 && raw.zoom <= 3) rule.zoom = Math.round(raw.zoom * 100) / 100;
  if (raw.ads === false) rule.ads = false;
  return rule.css || rule.zoom || rule.ads === false ? rule : null;
}

/** Does a site rule apply to this page's host? */
export function ruleMatches(rule: SiteRule, host: string): boolean {
  const h = host.toLowerCase();
  if (rule.match.startsWith("*.")) return h.endsWith(rule.match.slice(1));
  return h === rule.match || h.endsWith(`.${rule.match}`);
}

/* ---------- Diff against the preset it came from ---------- */

export interface SetupChange {
  path: string;
  from: unknown;
  to: unknown;
}

/** What this Setup changes from its base preset, field by field. */
export function diffSetup(setup: Setup): SetupChange[] {
  const base = PRESETS[setup.basedOn];
  const changes: SetupChange[] = [];
  const walk = (a: unknown, b: unknown, path: string) => {
    if (path === "sites" || path === "keys") {
      if (JSON.stringify(a) !== JSON.stringify(b)) changes.push({ path, from: Object.keys(a as object).length, to: Object.keys(b as object).length });
      return;
    }
    if (isObject(a) && isObject(b)) {
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) walk(a[key], b[key], path ? `${path}.${key}` : key);
    } else if (a !== b) changes.push({ path, from: a, to: b });
  };
  walk(base, setup, "");
  return changes.filter((c) => c.path !== "name");
}

/** The file as written to disk: stable key order, two-space indent, trailing newline (diff- and git-friendly). */
export function serializeSetup(setup: Setup): string {
  const ordered: Setup = {
    setup: setup.setup,
    name: setup.name,
    basedOn: setup.basedOn,
    layout: setup.layout,
    behavior: setup.behavior,
    theme: setup.theme,
    search: setup.search,
    sites: setup.sites,
    keys: setup.keys,
  };
  return `${JSON.stringify(ordered, null, 2)}\n`;
}

/* ---------- Search ---------- */

const ENGINES: Record<Exclude<Setup["search"]["engine"], "custom">, string> = {
  duckduckgo: "https://duckduckgo.com/?q=%s",
  startpage: "https://www.startpage.com/do/search?q=%s",
  brave: "https://search.brave.com/search?q=%s",
  google: "https://www.google.com/search?q=%s",
  kagi: "https://kagi.com/search?q=%s",
  ecosia: "https://www.ecosia.org/search?q=%s",
};

export function searchUrl(search: Setup["search"], query: string): string {
  const template = search.engine === "custom" && search.customUrl ? search.customUrl : ENGINES[search.engine === "custom" ? "duckduckgo" : search.engine];
  return template.replace("%s", encodeURIComponent(query));
}

/**
 * Turns what someone typed into a URL: a full address, a bare domain
 * ("github.com/x", "localhost:3000"), or otherwise a search.
 */
export function resolveInput(input: string, search: Setup["search"]): string {
  const text = input.trim();
  if (!text) return "";
  if (/^(https?|file):\/\//i.test(text)) return text;
  if (/^about:blank$/i.test(text)) return text;
  if (!/\s/.test(text)) {
    // Loopback and names that only exist on a local network get plain http, as in Chrome.
    if (/^([a-z0-9-]+\.)*(localhost|[a-z0-9-]+\.(local|lan|internal|test|home\.arpa))(:\d+)?(\/.*)?$/i.test(text) || /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(text)) return `http://${text}`;
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(text)) return `https://${text}`;
  }
  return searchUrl(search, text);
}

/* ---------- helpers ---------- */

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? (T[K] extends unknown[] ? T[K] : DeepPartial<T[K]>) : T[K] };

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function merge<T>(target: T, patch: DeepPartial<T>): T {
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
    const t = target as Record<string, unknown>;
    if (isObject(v) && isObject(t[k])) merge(t[k], v as never);
    else t[k] = v;
  }
  return target;
}

function get(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (isObject(o) ? o[k] : undefined), obj);
}

function set(obj: unknown, path: string, value: unknown): void {
  const keys = path.split(".");
  const last = keys.pop() as string;
  const parent = keys.reduce<Record<string, unknown>>((o, k) => o[k] as Record<string, unknown>, obj as Record<string, unknown>);
  parent[last] = value;
}
