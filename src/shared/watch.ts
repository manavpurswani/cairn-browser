/**
 * Watching part of a page: Cairn opens it in the background every so often, signed in as the
 * space you watched it from, and tells you when that part says something new.
 */

export interface Watch {
  id: string;
  url: string;
  /** The account to check it as (its sign-ins). */
  account: string;
  /** The element watched, or null for the whole page. */
  selector: string | null;
  /** What you'd call it: the page's title, or the start of the part watched. */
  label: string;
  /** What it said last time (normalised, shortened). */
  text: string;
  /** Minutes between checks. */
  every: number;
  checkedAt: number;
  /** When it last changed, and whether you've looked since. */
  changedAt: number | null;
  seen: boolean;
  /** What changed last time, in a few words. */
  change: string;
  /** The last check couldn't read it (signed out, gone, the part moved). */
  error: string | null;
}

export const WATCH_LIMITS = { count: 30, text: 4000 } as const;
/** How often a page can be checked, in minutes; a new watch starts at WATCH_DEFAULT. */
export const WATCH_EVERY = [5, 15, 30, 60, 180, 720] as const;
export const WATCH_DEFAULT = 15;

/** Text as compared: spaces collapsed, and the clock-like bits pages update on their own dropped. */
export function normalizeWatched(text: string): string {
  return text
    .replace(/\b(\d+|an?|one)\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?)\s+ago\b/gi, "")
    .replace(/\b(just now|moments? ago|hace \d+ \w+)\b/gi, "")
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\s*(am|pm)?\b/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, WATCH_LIMITS.text);
}

/** What's different, in a few words: the first stretch of the new text that wasn't there before. */
export function whatChanged(before: string, after: string): string {
  const a = before.split(" ");
  const b = after.split(" ");
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  const added = b.slice(i, b.length - j).join(" ");
  const text = added || b.slice(Math.max(0, i - 4), i + 8).join(" ");
  return text.length > 120 ? `${text.slice(0, 117)}…` : text;
}

export function readWatches(raw: unknown): Watch[] {
  if (!Array.isArray(raw)) return [];
  const out: Watch[] = [];
  for (const w of raw as Partial<Watch>[]) {
    if (!w || typeof w.id !== "string" || typeof w.url !== "string" || !/^https?:\/\//i.test(w.url) || typeof w.account !== "string") continue;
    out.push({
      id: w.id,
      url: w.url,
      account: w.account,
      selector: typeof w.selector === "string" && w.selector.length < 1000 ? w.selector : null,
      label: typeof w.label === "string" ? w.label.slice(0, 160) : "",
      text: typeof w.text === "string" ? w.text.slice(0, WATCH_LIMITS.text) : "",
      every: (WATCH_EVERY as readonly number[]).includes(w.every as number) ? (w.every as number) : 60,
      checkedAt: typeof w.checkedAt === "number" ? w.checkedAt : 0,
      changedAt: typeof w.changedAt === "number" ? w.changedAt : null,
      seen: w.seen !== false,
      change: typeof w.change === "string" ? w.change.slice(0, 160) : "",
      error: typeof w.error === "string" ? w.error.slice(0, 200) : null,
    });
    if (out.length >= WATCH_LIMITS.count) break;
  }
  return out;
}

/** The watch to check next, if any is due. */
export function nextDue(watches: readonly Watch[], now: number): Watch | null {
  let best: Watch | null = null;
  for (const w of watches) {
    if (now - w.checkedAt < w.every * 60_000) continue;
    if (!best || w.checkedAt < best.checkedAt) best = w;
  }
  return best;
}
