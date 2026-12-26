/**
 * Reads Arc's sidebar file (StorableSidebar.json) straight from disk, so the
 * import works without Arc running. Arc stopped opening on December 22, 2026;
 * its files stay on the computer, and this keeps reading them.
 *
 * Written from the format as documented by Firefox's Arc migrator (MPL-2.0)
 * and community notes; no code is copied. Arc encodes Swift dictionaries as
 * flat [key, value, key, value] arrays, and keys can be plain strings or
 * tagged objects like {"pinned": {}}.
 */
import { cleanRoute, newId, SPACE_TINTS } from "./library";
import type { ArchivedTab, FolderItem, Item, TabItem } from "./library";

export interface ImportedSpace {
  name: string;
  icon: string;
  tint: string;
  pinned: string[];
  today: string[];
  /** Arc profile the space used ("default", or a folder name like "Profile 1"); spaces on one profile share logins. */
  profile?: string;
  /** Arc's own id for the space, so Air Traffic Control rules and archived tabs can find it. */
  arcId?: string;
  /** Sites that open in this space wherever they're clicked (from Arc's Air Traffic Control). */
  routes?: string[];
}

export interface ImportResult {
  spaces: ImportedSpace[];
  favorites: string[];
  items: Record<string, Item>;
  /** Tabs Arc had archived, newest first, for Cairn's own archive. */
  archive?: ArchivedTab[];
  counts: { spaces: number; pinned: number; today: number; favorites: number; folders: number; routes?: number; archived?: number; bookmarks?: number };
}

type Json = unknown;
type Obj = Record<string, Json>;

const isObj = (v: Json): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const ALLOWED = /^(https?|file|ftp):/i;
const MAX_DEPTH = 32;

/** A key in Arc's flat arrays: "pinned" or {"pinned": {}}. */
function keyName(key: Json): string | null {
  if (typeof key === "string") return key;
  if (isObj(key)) {
    const names = Object.keys(key);
    return names.length === 1 ? names[0] : null;
  }
  return null;
}

/** [k, v, k, v] into pairs. Also accepts a plain object keyed by id. */
function pairs(list: Json): [Json, Json][] {
  if (isObj(list)) return Object.entries(list);
  if (!Array.isArray(list)) return [];
  const out: [Json, Json][] = [];
  for (let i = 0; i + 1 < list.length; i += 2) out.push([list[i], list[i + 1]]);
  return out;
}

/** Arc colours are extended sRGB 0..1 floats that may fall outside the range. */
function tintFrom(space: Obj, fallback: string): string {
  const mid = (((space.customInfo as Obj | undefined)?.windowTheme as Obj | undefined)?.primaryColorPalette as Obj | undefined)?.midTone as Obj | undefined;
  if (!mid) return fallback;
  const c = (v: Json) => Math.round(Math.min(1, Math.max(0, typeof v === "number" ? v : 0)) * 255).toString(16).padStart(2, "0");
  return `#${c(mid.red)}${c(mid.green)}${c(mid.blue)}`;
}

/** Which Arc profile a space used: {"default": true}, or {"custom": {"_0": {"directoryBasename": "Profile 1"}}}. */
export function profileOf(space: Obj): string {
  const p = space.profile;
  if (!isObj(p) || p.default === true) return "default";
  const custom = isObj(p.custom) ? p.custom : undefined;
  const inner = custom ? Object.values(custom).find(isObj) : undefined;
  return inner && typeof inner.directoryBasename === "string" ? inner.directoryBasename : "default";
}

function iconFrom(space: Obj): string {
  const iconType = (space.customInfo as Obj | undefined)?.iconType as Obj | undefined;
  const emoji = iconType?.emoji_v2 ?? iconType?.emoji;
  return typeof emoji === "string" ? [...emoji].slice(0, 2).join("") : "";
}

function mainContainer(file: Json): Obj | null {
  const containers = (isObj(file) && isObj(file.sidebar) ? file.sidebar.containers : undefined) as Json;
  if (!Array.isArray(containers)) return null;
  // Containers are [key, value] pairs too: {"global": {}} is the main window; "littleBrowser" is Little Arc.
  for (const [key, value] of pairs(containers)) {
    if (keyName(key) === "global" && isObj(value)) return value;
  }
  // Some files hold the container objects directly; take the first one with spaces.
  return (containers.find((c) => isObj(c) && "spaces" in c) as Obj | undefined) ?? null;
}

export function parseArcSidebar(file: Json): ImportResult {
  const container = mainContainer(file);
  if (!container) throw new Error("This doesn't look like Arc's StorableSidebar.json.");

  const arcItems = new Map<string, Obj>();
  for (const [key, value] of pairs(container.items)) {
    if (isObj(value)) arcItems.set(typeof key === "string" ? key : String(value.id), value);
  }

  const items: Record<string, Item> = {};
  const counts = { spaces: 0, pinned: 0, today: 0, favorites: 0, folders: 0 };
  const now = new Date().toISOString();

  const childrenOf = (id: string, node: Obj): string[] => {
    const ids = Array.isArray(node.childrenIds) ? node.childrenIds.filter((c): c is string => typeof c === "string") : [];
    if (ids.length) return ids;
    return [...arcItems.entries()].filter(([, v]) => v.parentID === id).map(([k]) => k);
  };

  /** Converts an Arc item into Cairn items; returns the new ids (split views flatten into their tabs). */
  const convert = (id: string, seen: Set<string>, depth: number, zone: "pinned" | "today" | "favorites"): string[] => {
    if (depth > MAX_DEPTH || seen.has(id)) return [];
    seen.add(id);
    const node = arcItems.get(id);
    if (!node) return [];
    const data = isObj(node.data) ? node.data : {};
    const kids = () => childrenOf(id, node).flatMap((c) => convert(c, seen, depth + 1, zone));

    if (isObj(data.tab)) {
      const tab = data.tab;
      const url = [tab.savedURL, tab.currentURL].find((u): u is string => typeof u === "string" && ALLOWED.test(u));
      const out: string[] = [];
      if (url) {
        const title = (typeof node.title === "string" && node.title.trim()) || (typeof tab.savedTitle === "string" && tab.savedTitle) || url;
        const item: TabItem = { id: newId("tab"), kind: "tab", url, title, lastActive: now };
        if (typeof node.title === "string" && node.title.trim() && node.title !== tab.savedTitle) item.rename = node.title.trim();
        items[item.id] = item;
        counts[zone] += 1;
        out.push(item.id);
      }
      // A tab can have children in Arc; keep them beside it rather than losing them.
      return [...out, ...kids()];
    }
    if (isObj(data.list) && zone !== "favorites") {
      const folder: FolderItem = {
        id: newId("folder"),
        kind: "folder",
        name: (typeof node.title === "string" && node.title.trim()) || "Folder",
        children: kids(),
        open: false,
      };
      items[folder.id] = folder;
      counts.folders += 1;
      return [folder.id];
    }
    // Split views, favourites folders and container roots: keep their tabs, drop the wrapper.
    return kids();
  };

  const spaces: ImportedSpace[] = [];
  const seen = new Set<string>();
  let index = 0;
  for (const [key, value] of pairs(container.spaces)) {
    if (!isObj(value)) continue;
    const arcId = typeof value.id === "string" ? value.id : typeof key === "string" ? key : undefined;
    const roles = new Map<string, string>();
    for (const [k, v] of pairs(value.containerIDs ?? value.newContainerIDs)) {
      const name = keyName(k);
      if (name && typeof v === "string") roles.set(name, v);
    }
    const title = typeof value.title === "string" && value.title.trim() ? value.title.trim() : index === 0 ? "Personal" : `Space ${index + 1}`;
    const fromRole = (role: "pinned" | "unpinned", zone: "pinned" | "today") => {
      const root = roles.get(role);
      const node = root ? arcItems.get(root) : undefined;
      return root && node ? childrenOf(root, node).flatMap((c) => convert(c, seen, 1, zone)) : [];
    };
    spaces.push({
      name: title.slice(0, 60),
      icon: iconFrom(value),
      tint: tintFrom(value, SPACE_TINTS[index % SPACE_TINTS.length]),
      pinned: fromRole("pinned", "pinned"),
      today: fromRole("unpinned", "today"),
      profile: profileOf(value),
      ...(arcId ? { arcId } : {}),
    });
    index += 1;
  }
  counts.spaces = spaces.length;

  // Favorites: one container per Arc profile. Cairn has one favorites row, so they merge (duplicates dropped).
  const favoriteSources = [container.topAppsContainerIDs, (((file as Obj).sidebarSyncState as Obj | undefined)?.container as Obj | undefined)?.value as Obj | undefined];
  const favRoots = new Set<string>();
  for (const src of favoriteSources) {
    const list = isObj(src) ? src.topAppsContainerIDs : src;
    for (const [, v] of pairs(list)) if (typeof v === "string") favRoots.add(v);
  }
  const favorites: string[] = [];
  const favUrls = new Set<string>();
  for (const root of favRoots) {
    const node = arcItems.get(root);
    if (!node) continue;
    for (const id of childrenOf(root, node).flatMap((c) => convert(c, seen, 1, "favorites"))) {
      const item = items[id];
      if (item?.kind === "tab" && !favUrls.has(item.url)) {
        favUrls.add(item.url);
        favorites.push(id);
      } else {
        delete items[id];
        counts.favorites -= 1;
      }
    }
  }
  return { spaces, favorites, items, counts };
}

/** Every string anywhere inside a value (Arc nests ids in tagged enums like {"space": {"_0": …}}). */
function strings(v: Json, depth = 0, out: string[] = []): string[] {
  if (depth > 8) return out;
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) for (const x of v) strings(x, depth + 1, out);
  else if (isObj(v)) for (const x of Object.values(v)) strings(x, depth + 1, out);
  return out;
}

/**
 * Arc's Air Traffic Control (StorableLinkRouting.json): a rule that sends a site to one
 * particular space becomes a route on that space, so the site keeps opening there.
 * Rules Cairn can't say the same way are skipped and counted: ones that send links to
 * "the space you were in last" or to Little Arc (Cairn's default already does that),
 * and ones that also depend on which app the link came from.
 */
export function applyArcRouting(file: Json, spaces: ImportedSpace[]): { added: number; skipped: number } {
  const rules = isObj(file) && Array.isArray(file.rules) ? file.rules : [];
  const byArcId = new Map(spaces.filter((s) => s.arcId).map((s) => [s.arcId as string, s]));
  let added = 0;
  let skipped = 0;
  for (const rule of rules.slice(0, 500)) {
    if (!isObj(rule)) continue;
    const target = strings(rule.destination).map((id) => byArcId.get(id)).find(Boolean);
    const parts = Array.isArray(rule.sourceComponents) ? rule.sourceComponents.filter(isObj) : [];
    const urls: string[] = [];
    let other = false;
    for (const part of parts) {
      const match = isObj(part.componentType) && isObj(part.componentType.urlMatch) ? part.componentType.urlMatch : null;
      const text = match && typeof match._1 === "string" ? match._1 : null;
      if (!text) {
        other = true;
        continue;
      }
      const route = cleanRoute(text);
      if (route && route.includes(".")) urls.push(route);
      else other = true;
    }
    if (!target || other || urls.length === 0) {
      skipped += 1;
      continue;
    }
    target.routes = [...new Set([...(target.routes ?? []), ...urls])].slice(0, 100);
    added += urls.length;
  }
  return { added, skipped };
}

/** Arc counts time in seconds since 2001-01-01 (Apple's reference date). */
const APPLE_EPOCH = Date.UTC(2001, 0, 1);

/**
 * Arc's archive (StorableArchiveItems.json): the tabs it tidied away, newest first, with
 * the name of the space each came from. Only web addresses are kept.
 */
export function parseArcArchive(file: Json, spaces: ImportedSpace[], limit = 2000): ArchivedTab[] {
  const names = new Map(spaces.filter((s) => s.arcId).map((s) => [s.arcId as string, s.name]));
  const out: { tab: ArchivedTab; at: number }[] = [];
  for (const [, value] of pairs(isObj(file) ? file.items : undefined)) {
    if (!isObj(value) || !isObj(value.sidebarItem)) continue;
    const node = value.sidebarItem;
    const tab = isObj(node.data) && isObj(node.data.tab) ? node.data.tab : null;
    const url = tab && typeof tab.savedURL === "string" && /^https?:/i.test(tab.savedURL) ? tab.savedURL : null;
    if (!tab || !url) continue;
    const seconds = typeof value.archivedAt === "number" && Number.isFinite(value.archivedAt) ? value.archivedAt : 0;
    const at = APPLE_EPOCH + seconds * 1000;
    const title = (typeof node.title === "string" && node.title.trim()) || (typeof tab.savedTitle === "string" && tab.savedTitle.trim()) || url;
    const from = strings(value.source).map((id) => names.get(id)).find(Boolean);
    out.push({ tab: { url, title: title.slice(0, 300), spaceName: from ?? "Arc", archivedAt: new Date(at).toISOString() }, at });
  }
  out.sort((a, b) => b.at - a.at);
  return out.slice(0, limit).map((x) => x.tab);
}

/**
 * Fallback: Arc's own "Export Data" Markdown file (Arc Data Export.md), with
 * one heading per space and links under it. Folders flatten; links become
 * pinned tabs.
 */
export function parseArcMarkdown(text: string): ImportResult {
  const items: Record<string, Item> = {};
  const spaces: ImportedSpace[] = [];
  const now = new Date().toISOString();
  let current: ImportedSpace | null = null;
  let pinned = 0;
  for (const line of text.split(/\r?\n/)) {
    const heading = /^#{1,2}\s+(.+?)\s*$/.exec(line);
    if (heading) {
      current = { name: heading[1].replace(/^space:\s*/i, "").slice(0, 60), icon: "", tint: SPACE_TINTS[spaces.length % SPACE_TINTS.length], pinned: [], today: [] };
      spaces.push(current);
      continue;
    }
    // Markdown links, or bare addresses one per line (Arc Search's "Export Open Tabs" list).
    const links: (readonly [string, string])[] = [...line.matchAll(/\[([^\]]*)\]\(([^)\s]+)\)/g)].map((m) => [m[1], m[2]] as const);
    if (!links.length) for (const m of line.matchAll(/https?:\/\/[^\s<>()"']+/g)) links.push(["", m[0].replace(/[.,;:!?]+$/, "")] as const);
    for (const [label, url] of links) {
      if (!ALLOWED.test(url)) continue;
      if (!current) {
        current = { name: "Imported", icon: "", tint: SPACE_TINTS[0], pinned: [], today: [] };
        spaces.push(current);
      }
      const item: TabItem = { id: newId("tab"), kind: "tab", url, title: label.trim() || url, lastActive: now };
      items[item.id] = item;
      current.pinned.push(item.id);
      pinned += 1;
    }
  }
  const kept = spaces.filter((s) => s.pinned.length > 0);
  if (kept.length === 0) throw new Error("No links found in this file.");
  return { spaces: kept, favorites: [], items, counts: { spaces: kept.length, pinned, today: 0, favorites: 0, folders: 0 } };
}
