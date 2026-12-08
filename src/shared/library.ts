/**
 * Your browsing stuff, separate from your Setup: spaces, their pinned and
 * today tabs, folders, favorites and the archive. The Setup is what you share;
 * the library is what's yours. Both are plain JSON files on this computer.
 */

export const LIBRARY_VERSION = 1;

export interface TabItem {
  id: string;
  kind: "tab";
  url: string;
  title: string;
  /** Custom name you gave a pinned tab; shown instead of the page title. */
  rename?: string;
  favicon?: string;
  /** ISO 8601. Drives auto-archive of today tabs. */
  lastActive: string;
}

export interface FolderItem {
  id: string;
  kind: "folder";
  name: string;
  children: string[];
  open: boolean;
}

export type Item = TabItem | FolderItem;

export interface Space {
  id: string;
  name: string;
  /** One emoji, or empty for the first letter of the name. */
  icon: string;
  /** Hex tint for the sidebar while you're in this space. */
  tint: string;
  pinned: string[];
  today: string[];
  /** Separate logins: this space keeps its own cookies and storage. */
  isolated?: boolean;
  /** Private: kept in memory only. Never written to disk, archived or remembered in history. */
  private?: boolean;
}

export interface ArchivedTab {
  url: string;
  title: string;
  spaceName: string;
  archivedAt: string;
}

export interface Library {
  version: typeof LIBRARY_VERSION;
  spaces: Space[];
  activeSpaceId: string;
  favorites: string[];
  items: Record<string, Item>;
  archive: ArchivedTab[];
}

export const SPACE_TINTS = ["#d4573b", "#2f6fdf", "#3aa676", "#c28a1e", "#8a5cf6", "#d0457f", "#2a9bb0", "#6b6f78"];

let counter = 0;
export function newId(prefix: string): string {
  counter = (counter + 1) % 1_000_000;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function emptyLibrary(name = "Personal"): Library {
  const space: Space = { id: newId("space"), name, icon: "", tint: SPACE_TINTS[0], pinned: [], today: [] };
  return { version: LIBRARY_VERSION, spaces: [space], activeSpaceId: space.id, favorites: [], items: {}, archive: [] };
}

export function activeSpace(lib: Library): Space {
  return lib.spaces.find((s) => s.id === lib.activeSpaceId) ?? lib.spaces[0];
}

export function isTab(item: Item | undefined): item is TabItem {
  return item?.kind === "tab";
}

/** Every tab id inside a list, folders opened up. */
export function tabsIn(lib: Library, ids: string[], depth = 0): string[] {
  if (depth > 32) return [];
  return ids.flatMap((id) => {
    const item = lib.items[id];
    if (!item) return [];
    return item.kind === "tab" ? [id] : tabsIn(lib, item.children, depth + 1);
  });
}

/** Where a tab lives, so it can be moved or closed. */
export function locate(lib: Library, id: string): { list: string[]; space?: Space; zone: "favorites" | "pinned" | "today" | "folder" } | null {
  if (lib.favorites.includes(id)) return { list: lib.favorites, zone: "favorites" };
  for (const space of lib.spaces) {
    if (space.today.includes(id)) return { list: space.today, space, zone: "today" };
    if (space.pinned.includes(id)) return { list: space.pinned, space, zone: "pinned" };
  }
  for (const item of Object.values(lib.items)) {
    if (item.kind === "folder" && item.children.includes(id)) {
      const space = lib.spaces.find((s) => tabsIn(lib, s.pinned).includes(id));
      return { list: item.children, space, zone: "folder" };
    }
  }
  return null;
}

/** Removes an item (and a folder's contents) from the library entirely. */
export function removeItem(lib: Library, id: string): void {
  const where = locate(lib, id);
  if (where) where.list.splice(where.list.indexOf(id), 1);
  const item = lib.items[id];
  if (item?.kind === "folder") for (const child of [...item.children]) removeItem(lib, child);
  delete lib.items[id];
}

/**
 * Today tabs you haven't touched in `hours` move to the archive, like Arc.
 * Pinned tabs and favorites never archive. Returns the ids archived.
 */
export function archiveStale(lib: Library, hours: number, now: Date, keep: Set<string> = new Set()): string[] {
  if (hours <= 0) return [];
  const cutoff = now.getTime() - hours * 3_600_000;
  const archived: string[] = [];
  for (const space of lib.spaces) {
    if (space.private) continue;
    for (const id of [...space.today]) {
      const item = lib.items[id];
      if (!isTab(item) || keep.has(id)) continue;
      if (Date.parse(item.lastActive) < cutoff) {
        lib.archive.unshift({ url: item.url, title: item.title, spaceName: space.name, archivedAt: now.toISOString() });
        space.today.splice(space.today.indexOf(id), 1);
        delete lib.items[id];
        archived.push(id);
      }
    }
  }
  lib.archive = lib.archive.slice(0, 2000);
  return archived;
}

/** Moves today tabs to the archive now: one space, or every space. Returns the ids archived. */
export function archiveTabs(lib: Library, now: Date, spaceId?: string): string[] {
  const archived: string[] = [];
  for (const space of lib.spaces) {
    if (spaceId && space.id !== spaceId) continue;
    for (const id of space.today) {
      const item = lib.items[id];
      if (isTab(item) && !space.private) lib.archive.unshift({ url: item.url, title: item.title, spaceName: space.name, archivedAt: now.toISOString() });
      delete lib.items[id];
      archived.push(id);
    }
    space.today = [];
  }
  lib.archive = lib.archive.slice(0, 2000);
  return archived;
}

/** The library as written to disk: private spaces and everything in them left out. */
export function persistable(lib: Library): Library {
  const hidden = lib.spaces.filter((s) => s.private);
  if (!hidden.length) return lib;
  const drop = new Set<string>();
  const walk = (ids: string[]) => {
    for (const id of ids) {
      drop.add(id);
      const item = lib.items[id];
      if (item?.kind === "folder") walk(item.children);
    }
  };
  for (const s of hidden) walk([...s.pinned, ...s.today]);
  const spaces = lib.spaces.filter((s) => !s.private);
  return {
    ...lib,
    spaces,
    items: Object.fromEntries(Object.entries(lib.items).filter(([id]) => !drop.has(id))),
    activeSpaceId: spaces.some((s) => s.id === lib.activeSpaceId) ? lib.activeSpaceId : (spaces[0]?.id ?? lib.activeSpaceId),
  };
}

/** Reads a library from disk; anything unusable becomes a fresh library rather than a crash. */
export function readLibrary(raw: unknown): Library {
  if (typeof raw !== "object" || raw === null) return emptyLibrary();
  const r = raw as Partial<Library>;
  if (r.version !== LIBRARY_VERSION || !Array.isArray(r.spaces) || r.spaces.length === 0 || typeof r.items !== "object" || r.items === null) return emptyLibrary();
  const items: Record<string, Item> = {};
  for (const [id, item] of Object.entries(r.items)) {
    if (item && (item.kind === "tab" ? typeof item.url === "string" : item.kind === "folder" && Array.isArray(item.children))) items[id] = item;
  }
  const known = (ids: unknown) => (Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string" && id in items) : []);
  const spaces = r.spaces
    .filter((s) => s && typeof s.id === "string" && s.private !== true)
    .map((s) => ({ id: s.id, name: String(s.name ?? "Space"), icon: String(s.icon ?? ""), tint: /^#[0-9a-f]{6}$/i.test(s.tint) ? s.tint : SPACE_TINTS[0], pinned: known(s.pinned), today: known(s.today), ...(s.isolated === true ? { isolated: true } : {}) }));
  if (spaces.length === 0) return emptyLibrary();
  for (const item of Object.values(items)) if (item.kind === "folder") item.children = known(item.children);
  return {
    version: LIBRARY_VERSION,
    spaces,
    activeSpaceId: spaces.some((s) => s.id === r.activeSpaceId) ? (r.activeSpaceId as string) : spaces[0].id,
    favorites: known(r.favorites),
    items,
    archive: Array.isArray(r.archive) ? r.archive.slice(0, 2000) : [],
  };
}
