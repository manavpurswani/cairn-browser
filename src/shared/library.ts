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
  /** The tab this one was opened from: a today tab sits under it in the sidebar. */
  parent?: string;
  /** A reminder: a notification at this time (ms since 1970). This computer only, never synced. */
  remindAt?: number;
  /** A reminder for the next time you open this tab's space. */
  remindSpace?: boolean;
  /** Snoozed: out of the sidebar until this time, then back at the top of Today. */
  snoozeUntil?: number;
}

/** Fields that belong to this computer: synced copies leave them out, and keep the local ones. */
const LOCAL_ONLY = ["remindAt", "remindSpace", "snoozeUntil"] as const;

function withoutLocal(item: TabItem): TabItem {
  const copy = { ...item };
  for (const k of LOCAL_ONLY) delete copy[k];
  return copy;
}

function localOf(item: TabItem | undefined): Partial<TabItem> {
  const out: Partial<TabItem> = {};
  if (!item) return out;
  for (const k of LOCAL_ONLY) if (item[k] !== undefined) (out as Record<string, unknown>)[k] = item[k];
  return out;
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
  /** The account (login) this space browses as; absent means the main one. */
  account?: string;
  /** Before accounts: this space kept its own logins. Read once and turned into an account. */
  isolated?: boolean;
  /** Private: kept in memory only. Never written to disk, archived or remembered in history. */
  private?: boolean;
  /** Sites that always open in this space, wherever you click them: "docs.google.com", "canvas.school.edu/courses". */
  routes?: string[];
  /** When this space comes forward on its own: class times, work hours. */
  schedule?: ScheduleSlot[];
  /** Page zoom for every site in this space (1 = 100%). A site rule's zoom still wins. */
  textSize?: number;
  /** Its sites can't show notifications while another space's times are on. */
  quiet?: boolean;
}

/** A weekly time slot. days: 0 = Sunday … 6 = Saturday; times "HH:MM", 24-hour, local. */
export interface ScheduleSlot {
  days: number[];
  start: string;
  end: string;
}

export const TEXT_SIZES = [0.9, 1, 1.1, 1.25, 1.5] as const;

/**
 * A login: its own cookies and storage, so whatever you sign in to there (Gmail, Docs,
 * school sites) opens as that account. Spaces that share an account share its logins.
 * "main" is always there and is what every space uses unless you pick another.
 */
export interface Account {
  id: string;
  name: string;
  /** Electron partition holding its cookies and storage. Never changes once made. */
  partition: string;
  /** The Google account signed in there, as Google reports it, once known. */
  email?: string;
  /** Sign out of everything here each time Cairn quits: cookies and site storage go. */
  forgetOnQuit?: boolean;
}

export const MAIN_ACCOUNT = "main";
export const MAIN_PARTITION = "persist:cairn";
/** Where a "Separate logins" space kept its cookies, before accounts. */
export const spacePartition = (spaceId: string) => `persist:cairn-space-${spaceId}`;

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
  /** Logins spaces can use; the first is always the main one. */
  accounts: Account[];
  /** A focus session: only this space until the time given (ISO 8601). */
  focus?: { spaceId: string; until: string };
  /** Tabs sent to your phone ("Send to phone"): they sync with the rest, and the phone apps list them. */
  sent?: SentTab[];
}

export interface SentTab {
  url: string;
  title: string;
  /** ms since 1970. */
  at: number;
}

/** Sent tabs are kept a week, twenty at most. */
export const SENT_LIMITS = { count: 20, days: 7 } as const;

export function readSent(raw: unknown, now = Date.now()): SentTab[] {
  if (!Array.isArray(raw)) return [];
  const cutoff = now - SENT_LIMITS.days * 86_400_000;
  const seen = new Set<string>();
  const out: SentTab[] = [];
  for (const t of raw as Partial<SentTab>[]) {
    if (!t || typeof t.url !== "string" || !/^https?:\/\//i.test(t.url) || typeof t.at !== "number" || t.at < cutoff) continue;
    const k = `${t.url} ${t.at}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ url: t.url.slice(0, 4000), title: typeof t.title === "string" ? t.title.slice(0, 300) : "", at: t.at });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, SENT_LIMITS.count);
}

/* ---------- Routes, schedules, focus ---------- */

const ROUTE = /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/[^\s]*)?$/i;

/** A route as typed ("https://Docs.Google.com/", "docs.google.com/a/school") made tidy, or null if it isn't one. */
export function cleanRoute(text: string): string | null {
  const r = text.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");
  return ROUTE.test(r) ? r : null;
}

/** Does a route ("host" or "host/path") cover this address? Subdomains count; paths match by prefix. */
export function routeMatches(route: string, url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(u.protocol)) return false;
  const slash = route.indexOf("/");
  const host = slash < 0 ? route : route.slice(0, slash);
  const path = slash < 0 ? "" : route.slice(slash);
  const h = u.hostname.toLowerCase().replace(/^www\./, "");
  if (h !== host && !h.endsWith(`.${host}`)) return false;
  return !path || u.pathname.toLowerCase() === path || u.pathname.toLowerCase().startsWith(path.endsWith("/") ? path : `${path}/`);
}

/** The space an address belongs to by its routes; the most specific route wins. */
export function routeFor(lib: Library, url: string): Space | null {
  let best: { space: Space; len: number } | null = null;
  for (const space of lib.spaces) {
    if (space.private) continue;
    for (const r of space.routes ?? []) if (routeMatches(r, url) && (!best || r.length > best.len)) best = { space, len: r.length };
  }
  return best?.space ?? null;
}

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

export function validSlot(slot: unknown): slot is ScheduleSlot {
  if (typeof slot !== "object" || slot === null) return false;
  const s = slot as ScheduleSlot;
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  return Array.isArray(s.days) && s.days.length > 0 && s.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) && time.test(s.start) && time.test(s.end) && minutes(s.start) < minutes(s.end);
}

/** The space whose time slot is on right now, if any. */
export function scheduledSpace(lib: Library, now: Date): Space | null {
  const day = now.getDay();
  const t = now.getHours() * 60 + now.getMinutes();
  for (const space of lib.spaces) {
    for (const slot of space.schedule ?? []) if (slot.days.includes(day) && t >= minutes(slot.start) && t < minutes(slot.end)) return space;
  }
  return null;
}

/** The focus session, if it's still running. */
export function focusOn(lib: Library, now: Date): Space | null {
  if (!lib.focus || Date.parse(lib.focus.until) <= now.getTime()) return null;
  return lib.spaces.find((s) => s.id === lib.focus?.spaceId) ?? null;
}

/**
 * The part of a library that syncs: spaces (without today's tabs), pinned tabs, folders,
 * favorites and accounts, in a stable order so the same library always writes the same text.
 */
/** Moves a space to position `to` (clamped), keeping the others in order. Returns whether anything moved. */
export function moveSpace(lib: Library, id: string, to: number): boolean {
  const from = lib.spaces.findIndex((s) => s.id === id);
  if (from < 0 || !Number.isFinite(to)) return false;
  const dest = Math.max(0, Math.min(lib.spaces.length - 1, Math.round(to)));
  if (dest === from) return false;
  const [space] = lib.spaces.splice(from, 1);
  lib.spaces.splice(dest, 0, space);
  return true;
}

export function syncedView(lib: Library): Library {
  const items: Record<string, Item> = {};
  const keep = (ids: string[], depth = 0) => {
    if (depth > 32) return;
    for (const id of ids) {
      const item = lib.items[id];
      if (!item || id in items) continue;
      items[id] = item.kind === "tab" ? { ...withoutLocal(item), lastActive: "" } : item;
      if (item.kind === "folder") keep(item.children, depth + 1);
    }
  };
  keep(lib.favorites);
  const spaces = lib.spaces.filter((s) => !s.private).map((s) => {
    keep(s.pinned);
    return { ...s, today: [] };
  });
  const sent = readSent(lib.sent);
  return { version: LIBRARY_VERSION, spaces, activeSpaceId: spaces[0]?.id ?? "", favorites: [...lib.favorites], items, archive: [], accounts: lib.accounts.map((a) => ({ ...a })), ...(sent.length ? { sent } : {}) };
}

/**
 * A library from another Mac (through iCloud) taken in: its spaces, pinned tabs, folders,
 * favorites and accounts. Today's tabs, the archive and where you are stay this Mac's own.
 */
export function mergeSynced(local: Library, remote: Library): Library {
  const items: Record<string, Item> = {};
  const keep = (ids: string[], from: Library, depth = 0) => {
    if (depth > 32) return;
    for (const id of ids) {
      const item = from.items[id];
      if (!item) continue;
      // A pinned tab keeps when you last used it on this Mac.
      const mine = local.items[id];
      items[id] = item.kind === "tab" && mine?.kind === "tab" ? { ...withoutLocal(item), lastActive: mine.lastActive, ...localOf(mine) } : item.kind === "tab" && !item.lastActive ? { ...withoutLocal(item), lastActive: new Date(0).toISOString() } : item.kind === "tab" ? withoutLocal(item) : item;
      if (item.kind === "folder") keep(item.children, from, depth + 1);
    }
  };
  keep(remote.favorites, remote);
  const spaces = remote.spaces.map((r) => {
    keep(r.pinned, remote);
    const mine = local.spaces.find((s) => s.id === r.id);
    const today = (mine?.today ?? []).filter((id) => !(id in items) && local.items[id]);
    for (const id of today) items[id] = local.items[id];
    return { ...r, today };
  });
  const privateSpaces = local.spaces.filter((s) => s.private);
  for (const s of privateSpaces) keep([...s.pinned, ...s.today], local);
  const all = [...spaces, ...privateSpaces];
  const accounts = [...remote.accounts];
  for (const a of local.accounts) if (!accounts.some((r) => r.id === a.id)) accounts.push(a);
  return {
    ...remote,
    spaces: all,
    items,
    archive: local.archive,
    accounts,
    // Sent from either Mac: both lists, newest first.
    sent: readSent([...(local.sent ?? []), ...(remote.sent ?? [])]),
    activeSpaceId: all.some((s) => s.id === local.activeSpaceId) ? local.activeSpaceId : all[0].id,
    focus: local.focus,
  };
}

export const SPACE_TINTS = ["#d4573b", "#2f6fdf", "#3aa676", "#c28a1e", "#8a5cf6", "#d0457f", "#2a9bb0", "#6b6f78"];

let counter = 0;
export function newId(prefix: string): string {
  counter = (counter + 1) % 1_000_000;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function emptyLibrary(name = "Personal"): Library {
  const space: Space = { id: newId("space"), name, icon: "", tint: SPACE_TINTS[0], pinned: [], today: [] };
  return { version: LIBRARY_VERSION, spaces: [space], activeSpaceId: space.id, favorites: [], items: {}, archive: [], accounts: [mainAccount()] };
}

export function mainAccount(name = "Main"): Account {
  return { id: MAIN_ACCOUNT, name, partition: MAIN_PARTITION };
}

/** The account a space browses as (the main one when its own is gone). */
export function accountOf(lib: Library, space: Space | undefined): Account {
  return lib.accounts.find((a) => a.id === space?.account) ?? lib.accounts[0] ?? mainAccount();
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

/** The space an item sits in: its Today, its pinned tabs, or anywhere inside its folders. Favorites have none. */
export function spaceOf(lib: Library, id: string): Space | undefined {
  const inTree = (ids: string[], depth: number): boolean =>
    depth <= 32 && ids.some((x) => {
      const item = lib.items[x];
      return x === id || (item?.kind === "folder" && inTree(item.children, depth + 1));
    });
  return lib.spaces.find((s) => s.today.includes(id) || inTree(s.pinned, 0));
}

/**
 * Moves a tab or folder to another space, for when it was opened or made in the wrong one.
 * A Today tab goes to the top of that space's Today, with the tabs opened from it; a pinned tab
 * or a folder (everything in it too) goes to the top of its pinned tabs. Returns the tabs that
 * moved, or null when nothing can (a favorite belongs to every space; the same space; unknown ids).
 */
export function moveToSpace(lib: Library, id: string, spaceId: string): string[] | null {
  const item = lib.items[id];
  const where = locate(lib, id);
  const from = spaceOf(lib, id);
  const to = lib.spaces.find((s) => s.id === spaceId);
  if (!item || !where || where.zone === "favorites" || !from || !to || from.id === to.id) return null;
  let moved: string[];
  if (where.zone === "today") {
    // The tabs opened from it (and from those) go with it, keeping their order and their tree.
    const tree = new Set([id]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const t of from.today) {
        const x = lib.items[t];
        if (!tree.has(t) && isTab(x) && x.parent && tree.has(x.parent)) {
          tree.add(t);
          grew = true;
        }
      }
    }
    moved = from.today.filter((t) => tree.has(t));
    from.today = from.today.filter((t) => !tree.has(t));
    to.today.unshift(...moved);
  } else {
    where.list.splice(where.list.indexOf(id), 1);
    to.pinned.unshift(id);
    moved = tabsIn(lib, [id]);
  }
  // It leaves the tree it was opened in; anything left behind that came from it moves up to the top.
  if (isTab(item)) delete item.parent;
  const gone = new Set(moved);
  for (const other of Object.values(lib.items)) if (isTab(other) && !gone.has(other.id) && other.parent && gone.has(other.parent)) delete other.parent;
  return moved;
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
 * Today tabs you haven't touched in `hours` move to the archive.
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
      // A tab you asked to come back to stays until it has.
      if (item.remindAt || item.remindSpace || item.snoozeUntil) continue;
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
    const kept: string[] = [];
    for (const id of space.today) {
      const item = lib.items[id];
      // Snoozed tabs (out of sight) and ones with a reminder stay until they're back.
      if (isTab(item) && !space.private && (item.snoozeUntil || item.remindAt || item.remindSpace)) {
        kept.push(id);
        continue;
      }
      if (isTab(item) && !space.private) lib.archive.unshift({ url: item.url, title: item.title, spaceName: space.name, archivedAt: now.toISOString() });
      delete lib.items[id];
      archived.push(id);
    }
    space.today = kept;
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
    .map((s): Space => {
      const space: Space = { id: s.id, name: String(s.name ?? "Space"), icon: String(s.icon ?? ""), tint: /^#[0-9a-f]{6}$/i.test(s.tint) ? s.tint : SPACE_TINTS[0], pinned: known(s.pinned), today: known(s.today), ...(typeof s.account === "string" ? { account: s.account } : {}), ...(s.isolated === true ? { isolated: true } : {}) };
      const routes = Array.isArray(s.routes) ? s.routes.map((r) => (typeof r === "string" ? cleanRoute(r) : null)).filter((r): r is string => r !== null).slice(0, 100) : [];
      if (routes.length) space.routes = routes;
      const schedule = Array.isArray(s.schedule) ? s.schedule.filter(validSlot).slice(0, 50) : [];
      if (schedule.length) space.schedule = schedule.map((x) => ({ days: [...new Set(x.days)].sort(), start: x.start, end: x.end }));
      if ((TEXT_SIZES as readonly number[]).includes(s.textSize as number) && s.textSize !== 1) space.textSize = s.textSize;
      if (s.quiet === true) space.quiet = true;
      return space;
    });
  if (spaces.length === 0) return emptyLibrary();
  const accounts = readAccounts(r.accounts);
  for (const space of spaces) {
    // A "Separate logins" space becomes an account of its own, keeping the same cookies.
    if (space.isolated) {
      if (!space.account) {
        const account: Account = { id: `acct_${space.id}`, name: space.name, partition: spacePartition(space.id) };
        accounts.push(account);
        space.account = account.id;
      }
      delete space.isolated;
    }
    if (space.account === MAIN_ACCOUNT || (space.account && !accounts.some((a) => a.id === space.account))) delete space.account;
  }
  for (const item of Object.values(items)) if (item.kind === "folder") item.children = known(item.children);
  for (const item of Object.values(items)) if (item.kind === "tab" && item.parent !== undefined && (typeof item.parent !== "string" || !(item.parent in items))) delete item.parent;
  for (const item of Object.values(items)) {
    if (item.kind !== "tab") continue;
    if (item.remindAt !== undefined && !(typeof item.remindAt === "number" && Number.isFinite(item.remindAt))) delete item.remindAt;
    if (item.snoozeUntil !== undefined && !(typeof item.snoozeUntil === "number" && Number.isFinite(item.snoozeUntil))) delete item.snoozeUntil;
    if (item.remindSpace !== undefined && item.remindSpace !== true) delete item.remindSpace;
  }
  return {
    version: LIBRARY_VERSION,
    spaces,
    activeSpaceId: spaces.some((s) => s.id === r.activeSpaceId) ? (r.activeSpaceId as string) : spaces[0].id,
    favorites: known(r.favorites),
    items,
    archive: Array.isArray(r.archive) ? r.archive.slice(0, 2000) : [],
    accounts,
    ...(r.focus && typeof r.focus.spaceId === "string" && typeof r.focus.until === "string" && !Number.isNaN(Date.parse(r.focus.until)) ? { focus: { spaceId: r.focus.spaceId, until: r.focus.until } } : {}),
    ...(Array.isArray(r.sent) && readSent(r.sent).length ? { sent: readSent(r.sent) } : {}),
  };
}

/** Accounts as stored, main first; a broken entry is dropped (its spaces fall back to main). */
function readAccounts(raw: unknown): Account[] {
  const main = mainAccount();
  const out: Account[] = [main];
  if (!Array.isArray(raw)) return out;
  for (const a of raw as Partial<Account>[]) {
    if (!a || typeof a.id !== "string" || typeof a.name !== "string") continue;
    if (a.id === MAIN_ACCOUNT) {
      main.name = a.name.slice(0, 40) || main.name;
      if (typeof a.email === "string") main.email = a.email;
      if (a.forgetOnQuit === true) main.forgetOnQuit = true;
      continue;
    }
    // Partitions are Cairn's own names; anything else in the file is ignored.
    if (typeof a.partition !== "string" || !/^persist:cairn-(space|account)-[\w-]+$/.test(a.partition) || out.some((o) => o.id === a.id)) continue;
    out.push({ id: a.id, name: a.name.slice(0, 40), partition: a.partition, ...(typeof a.email === "string" ? { email: a.email } : {}), ...(a.forgetOnQuit === true ? { forgetOnQuit: true } : {}) });
  }
  return out;
}
