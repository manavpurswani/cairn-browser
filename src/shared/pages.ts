/**
 * Pages as Cairn remembers them: one key per page however you reached it, and links that
 * point at a passage inside one.
 */

/** Parameters that say where you came from, not which page you're on. */
const TRACKING = /^(utm_[a-z_]+|fbclid|gclid|dclid|gbraid|wbraid|msclkid|mc_cid|mc_eid|igshid|ref_src|_hsenc|_hsmi|yclid|si)$/i;

/**
 * The same page, however you got there: no scheme, no "www.", no #fragment, no tracking
 * parameters, the rest sorted. null for anything that isn't a web page.
 */
export function pageKey(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
  // A video's start time doesn't make it another video.
  if (/(^|\.)youtube\.com$/i.test(u.hostname)) u.searchParams.delete("t");
  u.searchParams.sort();
  const path = u.pathname.replace(/\/+$/, "") || "/";
  const query = u.searchParams.toString();
  return `${u.hostname.toLowerCase().replace(/^www\./, "")}${u.port ? `:${u.port}` : ""}${path}${query ? `?${query}` : ""}`;
}

/** Characters a text fragment can't hold as they are. */
const enc = (s: string) => encodeURIComponent(s).replace(/-/g, "%2D");

/**
 * A link that opens `url` scrolled to `selection`, highlighted (a text fragment, which every
 * Chromium browser and Safari follow). A long passage is named by its first and last words.
 */
export function textFragmentUrl(url: string, selection: string): string | null {
  const text = selection.replace(/\s+/g, " ").trim();
  if (!text) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  const words = text.split(" ");
  const directive = text.length <= 90 || words.length <= 10 ? enc(text) : `${enc(words.slice(0, 5).join(" "))},${enc(words.slice(-5).join(" "))}`;
  return `${u.origin}${u.pathname}${u.search}#:~:text=${directive}`;
}

/** "1:02:05" or "4:09": a point in a video. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** The address that opens a video at `seconds`: YouTube and Vimeo read it from the address. */
export function videoAt(url: string, seconds: number): string {
  try {
    const u = new URL(url);
    const t = Math.max(0, Math.floor(seconds));
    if (/(^|\.)youtube\.com$|(^|\.)youtu\.be$/i.test(u.hostname)) {
      u.searchParams.set("t", `${t}s`);
      return u.toString();
    }
    if (/(^|\.)vimeo\.com$/i.test(u.hostname)) {
      u.hash = `t=${t}s`;
      return u.toString();
    }
    return url;
  } catch {
    return url;
  }
}
