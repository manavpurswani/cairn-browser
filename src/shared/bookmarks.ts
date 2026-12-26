/**
 * Bookmarks from other browsers, as one Cairn space: top-level bookmarks become pinned
 * tabs, folders stay folders (closed, so a big collection doesn't flood the sidebar).
 * Each browser's reader turns its own format into BNode trees; this does the rest.
 */
import { newId, SPACE_TINTS } from "./library";
import type { FolderItem, Item, TabItem } from "./library";
import type { ImportResult } from "./arc";

export interface BNode {
  title: string;
  url?: string;
  children?: BNode[];
}

const WEB = /^https?:/i;
const MAX_DEPTH = 32;
/** Beyond this, bookmarks are left out rather than making the sidebar unusable. */
export const MAX_BOOKMARKS = 5000;

export function bookmarksToImport(spaceName: string, roots: BNode[], tint = SPACE_TINTS[1], skip: Iterable<string> = []): ImportResult {
  const items: Record<string, Item> = {};
  const now = new Date().toISOString();
  let tabs = 0;
  let folders = 0;
  // Several profiles often hold the same bookmarks: each address comes over once.
  const seen = new Set<string>(skip);
  const walk = (nodes: BNode[], depth: number): string[] => {
    const ids: string[] = [];
    if (depth > MAX_DEPTH) return ids;
    for (const n of nodes) {
      if (tabs >= MAX_BOOKMARKS) break;
      if (n.children) {
        const children = walk(n.children, depth + 1);
        if (!children.length) continue;
        const folder: FolderItem = { id: newId("folder"), kind: "folder", name: (n.title || "Folder").slice(0, 80), children, open: false };
        items[folder.id] = folder;
        folders++;
        ids.push(folder.id);
      } else if (n.url && WEB.test(n.url) && n.url.length <= 2048 && !seen.has(n.url)) {
        seen.add(n.url);
        const tab: TabItem = { id: newId("tab"), kind: "tab", url: n.url, title: (n.title || n.url).slice(0, 300), lastActive: now };
        items[tab.id] = tab;
        tabs++;
        ids.push(tab.id);
      }
    }
    return ids;
  };
  const pinned = walk(roots, 0);
  return {
    spaces: pinned.length ? [{ name: spaceName, icon: "", tint, pinned, today: [] }] : [],
    favorites: [],
    items,
    counts: { spaces: pinned.length ? 1 : 0, pinned: tabs, today: 0, favorites: 0, folders },
  };
}

/**
 * Arc kept a Chrome-style Bookmarks file apart from its sidebar (often what it once imported
 * from Chrome). Whatever isn't already in the sidebar import comes over as one more space.
 * Returns how many bookmarks were added.
 */
export function addArcBookmarks(result: ImportResult, roots: BNode[], spaceName: string): number {
  const known = Object.values(result.items).flatMap((i) => (i.kind === "tab" ? [i.url] : []));
  const extra = bookmarksToImport(spaceName, roots, SPACE_TINTS[result.spaces.length % SPACE_TINTS.length], known);
  if (!extra.spaces.length) return 0;
  result.spaces.push(...extra.spaces);
  Object.assign(result.items, extra.items);
  result.counts.spaces += 1;
  result.counts.folders += extra.counts.folders;
  result.counts.bookmarks = extra.counts.pinned;
  return extra.counts.pinned;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** Chrome-family Bookmarks file: the bookmarks bar at the top, other and mobile bookmarks as folders. */
export function chromiumBookmarkRoots(file: unknown, labels: { other: string; mobile: string }): BNode[] {
  const roots = isObj(file) && isObj(file.roots) ? file.roots : {};
  const conv = (n: unknown): BNode | null => {
    if (!isObj(n)) return null;
    const title = typeof n.name === "string" ? n.name : "";
    if (n.type === "url" && typeof n.url === "string") return { title, url: n.url };
    if (n.type === "folder" && Array.isArray(n.children)) return { title, children: n.children.map(conv).filter((x): x is BNode => x !== null) };
    return null;
  };
  const kids = (key: string) => (isObj(roots[key]) && Array.isArray((roots[key] as Obj).children) ? ((roots[key] as Obj).children as unknown[]).map(conv).filter((x): x is BNode => x !== null) : []);
  const out = kids("bookmark_bar");
  const other = kids("other");
  const mobile = kids("synced");
  if (other.length) out.push({ title: labels.other, children: other });
  if (mobile.length) out.push({ title: labels.mobile, children: mobile });
  return out;
}

/** Safari's Bookmarks.plist (as JSON via plutil): the Favorites bar at the top, everything else as folders. */
export function safariBookmarkRoots(plist: unknown): BNode[] {
  const conv = (n: unknown): BNode | null => {
    if (!isObj(n)) return null;
    if (n.WebBookmarkType === "WebBookmarkTypeLeaf" && typeof n.URLString === "string") {
      const title = isObj(n.URIDictionary) && typeof n.URIDictionary.title === "string" ? n.URIDictionary.title : "";
      return { title, url: n.URLString };
    }
    if (n.WebBookmarkType === "WebBookmarkTypeList" && Array.isArray(n.Children)) {
      return { title: typeof n.Title === "string" ? n.Title : "", children: n.Children.map(conv).filter((x): x is BNode => x !== null) };
    }
    return null;
  };
  const top = isObj(plist) && Array.isArray(plist.Children) ? plist.Children : [];
  const out: BNode[] = [];
  for (const c of top) {
    const node = conv(c);
    if (!node?.children) continue;
    // Reading List is saved pages, not bookmarks; the bar's contents go on top.
    if (isObj(c) && c.Title === "com.apple.ReadingList") continue;
    if (isObj(c) && c.Title === "BookmarksBar") out.unshift(...node.children);
    else if (isObj(c) && c.Title === "BookmarksMenu") out.push(...node.children);
    else out.push(node);
  }
  return out;
}
