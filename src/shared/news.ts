/**
 * What's new on a page since you last looked: the page's blocks of text (paragraphs, list
 * items, table cells) are remembered as short hashes, never as text, and compared next time.
 */

/** FNV-1a, 32-bit, in base 36: the same as FNV_JS, which runs inside pages. */
export function fnv(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

/** fnv, as source for page scripts. Kept identical to the function above (tested). */
export const FNV_JS = "function (s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); }";

export const SEEN_LIMITS = { pages: 400, blocks: 2500 } as const;

/** Hashes in `now` that weren't in `before`, in page order. */
export function newBlocks(before: readonly string[], now: readonly string[]): string[] {
  const old = new Set(before);
  return now.filter((h) => !old.has(h));
}

/**
 * Whether to tell you: something is new, but not so much that the page simply changed
 * all over (a feed, a redesign), which would make "new" meaningless.
 */
export function worthTelling(fresh: number, total: number): boolean {
  return fresh >= 1 && total >= 5 && fresh <= Math.max(3, Math.floor(total * 0.3));
}

/** Pages are only compared once you've been away a while. */
export const AWAY_MS = 30 * 60_000;
