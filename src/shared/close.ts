/**
 * Which tab to show when the tab on screen closes (⌘W, its ✕, or the page closing itself).
 *
 * 1. The tab it came from: the tab whose link opened it, or its parent in the tree (a subtab),
 *    while that tab is still open in this space. As Chrome and Safari do for a tab a link opened.
 * 2. Otherwise the tab you were on before it, walking back past tabs that have closed, as Arc
 *    does. After a restart, the order you last used them in.
 * 3. Only if there's none of those, the tab next to it in its list (the one below, else above).
 *
 * Never simply the top or bottom of the space.
 */
export interface CloseContext {
  /** The tab closing. */
  closed: string;
  /** Its parent or opener, if it had one. */
  parent?: string;
  /** The space it closed in. */
  space: string;
  /** The space a tab is in, null for a favorite (it shows in every space), undefined once it's gone. */
  spaceOf: (id: string) => string | null | undefined;
  /** Still open and on show (not snoozed away). */
  usable: (id: string) => boolean;
  /** Tabs you went to this session, most recent first. */
  recent: readonly string[];
  /** Tabs last used before this session started (a restored window), most recent first. */
  earlier: readonly string[];
  /** The list it sat in, in order, from before it closed. */
  list: readonly string[];
}

export function nextAfterClose(c: CloseContext): string | null {
  const ok = (id: string | undefined): id is string => {
    if (!id || id === c.closed || !c.usable(id)) return false;
    const where = c.spaceOf(id);
    return where === null || where === c.space;
  };
  if (ok(c.parent)) return c.parent;
  for (const id of c.recent) if (ok(id)) return id;
  for (const id of c.earlier) if (ok(id)) return id;
  const at = c.list.indexOf(c.closed);
  if (at >= 0) {
    for (let i = at + 1; i < c.list.length; i++) if (ok(c.list[i])) return c.list[i];
    for (let i = at - 1; i >= 0; i--) if (ok(c.list[i])) return c.list[i];
  }
  return null;
}

/** Moves a tab to the front of the recent list (most recent first), keeping it short. */
export function touchRecent(recent: string[], id: string, max = 200): void {
  const i = recent.indexOf(id);
  if (i >= 0) recent.splice(i, 1);
  recent.unshift(id);
  if (recent.length > max) recent.length = max;
}
