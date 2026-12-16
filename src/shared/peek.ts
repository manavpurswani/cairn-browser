/**
 * When a link a page opens "in a new tab" shows in a Peek card instead. Pure, so it's tested
 * without a window.
 */

/** Second-level labels under a two-letter country code that act as one (example.co.uk, example.com.au). */
const SHARED_SECOND = new Set(["co", "com", "net", "org", "ac", "edu", "gov", "gob", "ne", "or"]);

/** The part of a host a site owns: mail.google.com and docs.google.com are both google.com. */
export function siteOf(url: string): string | null {
  let host: string;
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return null;
    host = u.hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return null;
  }
  // An IP address or a one-word host (localhost) is its own site.
  if (/^[\d.]+$/.test(host) || host.includes(":") || !host.includes(".")) return host;
  const labels = host.split(".");
  const tld = labels[labels.length - 1] ?? "";
  const second = labels[labels.length - 2] ?? "";
  const keep = tld.length === 2 && SHARED_SECOND.has(second) && labels.length > 2 ? 3 : 2;
  return labels.slice(-keep).join(".");
}

export type PeekLinks = "pinned" | "always" | "off";

/**
 * pinned: links from favorites and pinned tabs (the tabs you keep) to another site, as Arc does.
 * always: from any tab. Only links that would open a new tab in front; a ⌘-click (a background
 * tab) is someone asking for a tab, and links within the same site stay tabs too.
 */
export function shouldPeek(mode: PeekLinks, zone: "favorites" | "pinned" | "today" | "folder" | null, from: string, to: string, disposition: string): boolean {
  if (mode === "off" || disposition !== "foreground-tab") return false;
  if (mode === "pinned" && zone !== "favorites" && zone !== "pinned" && zone !== "folder") return false;
  const a = siteOf(from);
  const b = siteOf(to);
  return b !== null && a !== b;
}
