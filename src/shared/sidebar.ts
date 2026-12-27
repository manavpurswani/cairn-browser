/**
 * How the sidebar arranges a space's tabs, kept pure so it's tested without a window: links
 * nested under the tab they came from, same-site tabs gathered into stacks, unread counts read
 * from titles, and how long a today tab has before it's archived.
 */
import type { Item, Library, Space } from "./library";

/** Tabs in a folder, at any depth. */
function inFolders(lib: Library, ids: string[], out: Set<string>): void {
  for (const id of ids) {
    const item = lib.items[id];
    if (!item) continue;
    out.add(id);
    if (item.kind === "folder") inFolders(lib, item.children, out);
  }
}

/**
 * Today tabs opened from another tab of this space sit under it. `children` maps a tab to the
 * today tabs opened from it, in today order; `top` is the today tabs that aren't anyone's child.
 * A parent that's gone (closed, archived, in another space) leaves its children at the top.
 */
export function tabTree(lib: Library, space: Space): { top: string[]; children: Map<string, string[]> } {
  const here = new Set<string>();
  inFolders(lib, space.pinned, here);
  for (const id of space.today) here.add(id);
  const parentOf = (id: string): string | undefined => {
    const item = lib.items[id];
    return item?.kind === "tab" && item.parent && item.parent !== id && here.has(item.parent) ? item.parent : undefined;
  };
  // A loop (a is b's parent and b is a's) can't come from opening links, but a hand-edited file
  // could have one: anything whose chain of parents comes back to itself stays at the top.
  const rooted = (id: string): boolean => {
    const seen = new Set([id]);
    for (let p = parentOf(id); p; p = parentOf(p)) {
      if (seen.has(p)) return false;
      seen.add(p);
    }
    return true;
  };
  const top: string[] = [];
  const children = new Map<string, string[]>();
  for (const id of space.today) {
    const parent = parentOf(id);
    if (parent && rooted(id)) children.set(parent, [...(children.get(parent) ?? []), id]);
    else top.push(id);
  }
  return { top, children };
}

/** Every tab under `id`, at any depth: what collapsing it hides. */
export function descendants(children: Map<string, string[]>, id: string): string[] {
  const out: string[] = [];
  const walk = (p: string) => {
    for (const c of children.get(p) ?? []) {
      if (out.includes(c)) continue;
      out.push(c);
      walk(c);
    }
  };
  walk(id);
  return out;
}

export function hostKey(url: string): string | null {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, "").toLowerCase() : null;
  } catch {
    return null;
  }
}

/**
 * What to call a stack: the part every title ends with ("Report - Google Docs" and "Notes -
 * Google Docs" make "Google Docs"), or else the site's address.
 */
export function stackLabel(titles: string[], host: string): string {
  const tails = titles.map((t) => t.split(/\s[-–—|·]\s/).pop()?.trim() ?? "");
  const first = tails[0];
  if (first && first.length <= 40 && titles.every((t, i) => tails[i] === first && t.trim() !== first)) return first;
  return host;
}

export type Entry = { kind: "tab"; id: string } | { kind: "stack"; key: string; ids: string[]; label: string };

/**
 * Today's top-level tabs with three or more from one site gathered into a stack, placed where
 * the first of them was. Tabs with tabs under them stay out of stacks, so the tree stays whole.
 */
export function stackTabs(ids: string[], items: Record<string, Item>, title: (id: string) => string, url: (id: string) => string, keepOut: (id: string) => boolean, min = 3): Entry[] {
  const byHost = new Map<string, string[]>();
  for (const id of ids) {
    if (keepOut(id)) continue;
    const host = hostKey(url(id));
    if (host && items[id]?.kind === "tab") byHost.set(host, [...(byHost.get(host) ?? []), id]);
  }
  const placed = new Set<string>();
  const out: Entry[] = [];
  for (const id of ids) {
    if (placed.has(id)) continue;
    const host = keepOut(id) ? null : hostKey(url(id));
    const group = host ? byHost.get(host) : undefined;
    if (host && group && group.length >= min) {
      for (const g of group) placed.add(g);
      out.push({ kind: "stack", key: `stack:${host}`, ids: group, label: stackLabel(group.map(title), host) });
    } else {
      placed.add(id);
      out.push({ kind: "tab", id });
    }
  }
  return out;
}

/** The unread count a site puts in its title: "Inbox (3) - Gmail", "(12) Discord". */
export function unreadCount(title: string | undefined): number | null {
  const m = title?.match(/\((\d{1,5})\+?\)/);
  if (!m) return null;
  const n = Number(m[1]);
  return n > 0 ? n : null;
}

/** Milliseconds until a today tab goes to the archive, or null when nothing is archived. */
export function archiveIn(lastActive: string, hours: number, now: number): number | null {
  if (hours <= 0) return null;
  const at = Date.parse(lastActive);
  if (Number.isNaN(at)) return null;
  return Math.max(0, at + hours * 3_600_000 - now);
}

/** A tab fades once it's in the last quarter of its time, or its last two hours, whichever is shorter. */
export function fading(left: number | null, hours: number): boolean {
  return left !== null && left <= Math.min(2 * 3_600_000, hours * 3_600_000 * 0.25);
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** When the space's schedule slot that's on right now ends ("15:00"), or null when none is on. */
export function slotEnd(space: Space, now: Date): string | null {
  const day = now.getDay();
  const t = now.getHours() * 60 + now.getMinutes();
  for (const slot of space.schedule ?? []) if (slot.days.includes(day) && t >= minutes(slot.start) && t < minutes(slot.end)) return slot.end;
  return null;
}

/** Below this window width (in the system's points, so display zoom counts) only the rail of spaces shows. */
export const NARROW_BELOW = 800;
/** Back to the whole sidebar only past this, so a window dragged around the line doesn't flicker. */
export const WIDE_FROM = 840;

/** Whether the window is too narrow for the whole sidebar, given whether it was last time. */
export function narrowWindow(width: number, was: boolean): boolean {
  return was ? width < WIDE_FROM : width < NARROW_BELOW;
}
