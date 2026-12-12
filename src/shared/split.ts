/**
 * Split view as a small tree: each node is a tab, or two nodes side by side ("row") or
 * stacked ("column"). Dropping a tab on a side of a pane splits that pane in two, so up
 * to four tabs can share the window in any arrangement. Every pane gets an equal share.
 */

export type SplitNode = { tab: string } | { dir: "row" | "column"; a: SplitNode; b: SplitNode };
export type Side = "left" | "right" | "top" | "bottom";
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const MAX_PANES = 4;

/** The tabs in a split, left to right and top to bottom. */
export function panes(node: SplitNode | null): string[] {
  if (!node) return [];
  return "tab" in node ? [node.tab] : [...panes(node.a), ...panes(node.b)];
}

/** The split without that tab; null once fewer than two tabs remain. */
export function removePane(node: SplitNode | null, tab: string): SplitNode | null {
  const next = remove(node, tab);
  return next && !("tab" in next) ? next : null;
}

function remove(node: SplitNode | null, tab: string): SplitNode | null {
  if (!node) return null;
  if ("tab" in node) return node.tab === tab ? null : node;
  const a = remove(node.a, tab);
  const b = remove(node.b, tab);
  if (!a) return b;
  if (!b) return a;
  return { dir: node.dir, a, b };
}

/**
 * Puts `tab` on one side of `target`. Without a split yet, `target` is the tab on screen.
 * A tab that was already in the split moves. Returns the split unchanged when it's full,
 * when target isn't on screen, or when tab and target are the same.
 */
export function insertPane(node: SplitNode | null, target: string, tab: string, side: Side): SplitNode | null {
  if (tab === target) return node;
  const base = node ? remove(node, tab) : { tab: target };
  if (!base || !panes(base).includes(target) || panes(base).length >= MAX_PANES) return node;
  const dir = side === "left" || side === "right" ? "row" : "column";
  const first = side === "left" || side === "top";
  const place = (n: SplitNode): SplitNode => {
    if ("tab" in n) {
      if (n.tab !== target) return n;
      return first ? { dir, a: { tab }, b: n } : { dir, a: n, b: { tab } };
    }
    return { dir: n.dir, a: place(n.a), b: place(n.b) };
  };
  return place(base);
}

/** Where each tab goes inside `bounds`, with `gap` between panes. */
export function paneRects(node: SplitNode, bounds: Rect, gap: number): Map<string, Rect> {
  const out = new Map<string, Rect>();
  const walk = (n: SplitNode, r: Rect) => {
    if ("tab" in n) {
      out.set(n.tab, r);
      return;
    }
    if (n.dir === "row") {
      const w = Math.floor((r.width - gap) / 2);
      walk(n.a, { ...r, width: w });
      walk(n.b, { ...r, x: r.x + w + gap, width: r.width - w - gap });
    } else {
      const h = Math.floor((r.height - gap) / 2);
      walk(n.a, { ...r, height: h });
      walk(n.b, { ...r, y: r.y + h + gap, height: r.height - h - gap });
    }
  };
  walk(node, bounds);
  return out;
}

/** Which side of a pane a point is nearest to, for the drop highlight. */
export function sideAt(rect: Rect, x: number, y: number): Side {
  const fx = (x - rect.x) / rect.width;
  const fy = (y - rect.y) / rect.height;
  const d = { left: fx, right: 1 - fx, top: fy, bottom: 1 - fy };
  return (Object.keys(d) as Side[]).reduce((best, s) => (d[s] < d[best] ? s : best), "left");
}

/** The half of a pane a drop on that side would take. */
export function dropRect(rect: Rect, side: Side, gap: number): Rect {
  const w = Math.floor((rect.width - gap) / 2);
  const h = Math.floor((rect.height - gap) / 2);
  if (side === "left") return { ...rect, width: w };
  if (side === "right") return { ...rect, x: rect.x + rect.width - w, width: w };
  if (side === "top") return { ...rect, height: h };
  return { ...rect, y: rect.y + rect.height - h, height: h };
}

/** Reads a stored split back, dropping anything malformed. */
export function readSplit(x: unknown): SplitNode | null {
  const node = parse(x, 0);
  return node && !("tab" in node) && panes(node).length <= MAX_PANES && new Set(panes(node)).size === panes(node).length ? node : null;
}

function parse(x: unknown, depth: number): SplitNode | null {
  if (typeof x !== "object" || x === null || depth > 3) return null;
  const o = x as Record<string, unknown>;
  if (typeof o.tab === "string") return { tab: o.tab };
  if (o.dir !== "row" && o.dir !== "column") return null;
  const a = parse(o.a, depth + 1);
  const b = parse(o.b, depth + 1);
  return a && b ? { dir: o.dir, a, b } : null;
}
