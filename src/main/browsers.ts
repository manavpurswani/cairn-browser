/**
 * Other browsers on this computer and what Cairn can bring over from each: bookmarks and
 * history from Chrome-family browsers, Firefox and Safari, and spaces and tabs from Arc.
 * Everything is read from copies of their files; nothing of theirs is ever changed.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { addArcBookmarks, bookmarksToImport, chromiumBookmarkRoots, safariBookmarkRoots } from "../shared/bookmarks";
import type { BNode } from "../shared/bookmarks";
import type { ImportResult } from "../shared/arc";
import type { BrowserSource } from "../shared/state";
import { arcCounts, arcFolder, arcRoot, readArc } from "./arc-files";
import { arcHasPasswords } from "./arc-passwords";
import { cookieFiles } from "./arc-cookies";
import { arcExtensions } from "./arc-extensions";
import type { History } from "./history";

type Kind = "arc" | "chromium" | "firefox" | "safari";
interface Known {
  id: string;
  name: string;
  kind: Kind;
  /** Folder holding the browser's profiles (Chrome family), Profiles folder (Firefox) or data folder (Safari). */
  dir: () => string | null;
}

const home = homedir();
const mac = process.platform === "darwin";
const win = process.platform === "win32";
const appSupport = join(home, "Library", "Application Support");
const local = process.env.LOCALAPPDATA ?? "";
const roaming = process.env.APPDATA ?? "";
const config = join(home, ".config");

function firstExisting(...dirs: string[]): string | null {
  return dirs.find((d) => d && existsSync(d)) ?? null;
}

const chromium = (id: string, name: string, macDir: string, winDir: string, linuxDir: string): Known => ({
  id,
  name,
  kind: "chromium",
  // Windows: under LOCALAPPDATA with a "User Data" folder, except "roaming:" paths (Opera) under APPDATA as-is.
  dir: () =>
    mac
      ? firstExisting(join(appSupport, macDir))
      : win
        ? firstExisting(winDir.startsWith("roaming:") ? join(roaming, winDir.slice(8)) : join(local, winDir, "User Data"))
        : firstExisting(join(config, linuxDir)),
});

const KNOWN: Known[] = [
  { id: "arc", name: "Arc", kind: "arc", dir: () => arcRoot() },
  chromium("chrome", "Google Chrome", "Google/Chrome", "Google/Chrome", "google-chrome"),
  chromium("brave", "Brave", "BraveSoftware/Brave-Browser", "BraveSoftware/Brave-Browser", "BraveSoftware/Brave-Browser"),
  chromium("edge", "Microsoft Edge", "Microsoft Edge", "Microsoft/Edge", "microsoft-edge"),
  chromium("vivaldi", "Vivaldi", "Vivaldi", "Vivaldi", "vivaldi"),
  chromium("opera", "Opera", "com.operasoftware.Opera", "roaming:Opera Software/Opera Stable", "opera"),
  chromium("chromium", "Chromium", "Chromium", "Chromium", "chromium"),
  {
    id: "firefox",
    name: "Firefox",
    kind: "firefox",
    dir: () => (mac ? firstExisting(join(appSupport, "Firefox", "Profiles")) : win ? firstExisting(join(roaming, "Mozilla", "Firefox", "Profiles")) : firstExisting(join(home, ".mozilla", "firefox"))),
  },
  { id: "safari", name: "Safari", kind: "safari", dir: () => (mac ? firstExisting(join(home, "Library", "Safari")) : null) },
];

/** Chrome-family profile folders: Default, Profile 1, …; Opera keeps its files at the top level. */
function chromiumProfiles(dir: string): string[] {
  try {
    const subs = readdirSync(dir)
      .filter((n) => n === "Default" || /^Profile \d+$/.test(n))
      .map((n) => join(dir, n));
    return subs.length ? subs : existsSync(join(dir, "Bookmarks")) || existsSync(join(dir, "History")) ? [dir] : [];
  } catch {
    return [];
  }
}

function firefoxProfiles(dir: string): string[] {
  try {
    return readdirSync(dir)
      .map((n) => join(dir, n))
      .filter((p) => existsSync(join(p, "places.sqlite")));
  } catch {
    return [];
  }
}

/** Safari's folder is protected by macOS: without Full Disk Access even listing it fails. */
function safariReadable(dir: string): boolean {
  try {
    readdirSync(dir);
    return true;
  } catch {
    return false;
  }
}

/** The browsers found on this computer, and what Cairn can import from each. */
export function detectBrowsers(): BrowserSource[] {
  const out: BrowserSource[] = [];
  for (const b of KNOWN) {
    const dir = b.dir();
    if (!dir) continue;
    if (b.kind === "arc") out.push({ id: b.id, name: b.name, spaces: arcFolder() !== null, bookmarks: hasUrl(arcBookmarkRoots(dir, { other: "", mobile: "" })), history: existsSync(join(dir, "User Data")), passwords: arcHasPasswords(dir), signIns: cookieFiles(dir).length > 0, counts: arcCounts(), extensions: arcExtensions(dir) });
    else if (b.kind === "chromium") {
      const profiles = chromiumProfiles(dir);
      if (profiles.length) out.push({ id: b.id, name: b.name, spaces: false, bookmarks: profiles.some((p) => existsSync(join(p, "Bookmarks"))), history: profiles.some((p) => existsSync(join(p, "History"))) });
    } else if (b.kind === "firefox") {
      if (firefoxProfiles(dir).length) out.push({ id: b.id, name: b.name, spaces: false, bookmarks: true, history: true });
    } else if (b.kind === "safari") {
      const readable = safariReadable(dir);
      out.push({ id: b.id, name: b.name, spaces: false, bookmarks: true, history: true, needsAccess: !readable });
    }
  }
  return out;
}

/**
 * Copies a file to a temp path, runs `use` on the copy, and removes it. The copy (another
 * browser's history or bookmarks) goes in a fresh folder only you can open, never at a guessable
 * name in a temp folder other people on the computer can write to.
 */
function withCopy<T>(file: string, use: (copy: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "cairn-import-"));
  const copy = join(dir, "copy");
  copyFileSync(file, copy);
  try {
    return use(copy);
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* already gone */
    }
  }
}

function firefoxBookmarks(placesFile: string, labels: { other: string; mobile: string; menu: string }): BNode[] {
  return withCopy(placesFile, (copy) => {
    const db = new DatabaseSync(copy, { readOnly: true });
    const rows = db
      .prepare("SELECT b.id AS id, b.type AS type, b.parent AS parent, IFNULL(b.title, '') AS title, b.guid AS guid, p.url AS url FROM moz_bookmarks b LEFT JOIN moz_places p ON p.id = b.fk ORDER BY b.parent, b.position")
      .all() as { id: number; type: number; parent: number; title: string; guid: string; url: string | null }[];
    db.close();
    const byParent = new Map<number, typeof rows>();
    for (const r of rows) byParent.set(r.parent, [...(byParent.get(r.parent) ?? []), r]);
    const build = (id: number, depth = 0): BNode[] =>
      depth > 32
        ? []
        : (byParent.get(id) ?? []).flatMap((r): BNode[] => (r.type === 1 && r.url ? [{ title: r.title, url: r.url }] : r.type === 2 ? [{ title: r.title, children: build(r.id, depth + 1) }] : []));
    const root = (guid: string) => rows.find((r) => r.guid === guid);
    const out: BNode[] = [];
    const toolbar = root("toolbar_____");
    if (toolbar) out.push(...build(toolbar.id));
    for (const [guid, title] of [["menu________", labels.menu], ["unfiled_____", labels.other], ["mobile______", labels.mobile]] as const) {
      const r = root(guid);
      const children = r ? build(r.id) : [];
      if (children.length) out.push({ title, children });
    }
    return out;
  });
}

function safariBookmarks(dir: string): BNode[] {
  const json = withCopy(join(dir, "Bookmarks.plist"), (copy) => execFileSync("plutil", ["-convert", "json", "-o", "-", copy], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));
  return safariBookmarkRoots(JSON.parse(json));
}

export interface BrowserImport {
  /** Spaces and tabs (Arc) or bookmarks as a space (the others), ready to merge into the library. */
  library: ImportResult | null;
  /** History pages added or updated. */
  history: number;
}

/**
 * Imports from one browser. Bookmarks and Arc's spaces come back as an ImportResult to merge;
 * history goes straight into Cairn's history store. Throws with a readable message on failure.
 */
const hasUrl = (nodes: BNode[]): boolean => nodes.some((n) => Boolean(n.url) || hasUrl(n.children ?? []));

/** The bookmarks in Arc's Chrome-style Bookmarks files. A file that won't read is skipped, not fatal. */
function arcBookmarkRoots(dir: string, labels: { other: string; mobile: string }): BNode[] {
  return chromiumProfiles(join(dir, "User Data")).flatMap((p) => {
    try {
      return chromiumBookmarkRoots(JSON.parse(readFileSync(join(p, "Bookmarks"), "utf8")), labels);
    } catch {
      return [];
    }
  });
}

export function importBrowser(id: string, what: { library: boolean; history: boolean }, history: History, labels: { other: string; mobile: string; menu: string; arcBookmarks?: string }): BrowserImport {
  const b = KNOWN.find((k) => k.id === id);
  const dir = b?.dir();
  if (!b || !dir) throw new Error("That browser wasn't found on this computer.");
  let library: ImportResult | null = null;
  let pages = 0;
  if (b.kind === "arc") {
    if (what.library) {
      library = readArc();
      addArcBookmarks(library, arcBookmarkRoots(dir, labels), labels.arcBookmarks ?? "Arc bookmarks");
    }
    if (what.history) pages = history.importChromium(chromiumProfiles(join(dir, "User Data")).map((p) => join(p, "History")).filter((f) => existsSync(f)));
  } else if (b.kind === "chromium") {
    const profiles = chromiumProfiles(dir);
    if (what.library) {
      const roots = profiles.filter((p) => existsSync(join(p, "Bookmarks"))).flatMap((p) => chromiumBookmarkRoots(JSON.parse(readFileSync(join(p, "Bookmarks"), "utf8")), labels));
      library = bookmarksToImport(b.name, roots);
    }
    if (what.history) pages = history.importChromium(profiles.map((p) => join(p, "History")).filter((f) => existsSync(f)));
  } else if (b.kind === "firefox") {
    const profiles = firefoxProfiles(dir);
    if (what.library) library = bookmarksToImport(b.name, profiles.flatMap((p) => firefoxBookmarks(join(p, "places.sqlite"), labels)));
    if (what.history) pages = history.importFirefox(profiles.map((p) => join(p, "places.sqlite")));
  } else {
    if (!safariReadable(dir)) throw new Error("NEEDS_ACCESS");
    if (what.library && existsSync(join(dir, "Bookmarks.plist"))) library = bookmarksToImport(b.name, safariBookmarks(dir));
    if (what.history && existsSync(join(dir, "History.db"))) pages = history.importSafari([join(dir, "History.db")]);
  }
  return { library, history: pages };
}
