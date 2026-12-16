/**
 * The Library's files: downloads kept across restarts, and captures (screenshots taken in
 * Cairn). Pure parts here, tested without a window; the main process does the disk work.
 */

export interface DownloadRecord {
  id: number;
  name: string;
  path: string;
  total: number;
  state: "completed" | "cancelled" | "interrupted";
  /** When it finished, ms since 1970. */
  at: number;
}

const IMAGE = /\.(png|jpe?g|gif|webp|avif|heic|tiff?|bmp|svg)$/i;

export function isImageName(name: string): boolean {
  return IMAGE.test(name);
}

/** Downloads as stored on disk; anything malformed is dropped. Newest first, at most `max`. */
export function readDownloadRecords(raw: unknown, max = 100): DownloadRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: DownloadRecord[] = [];
  for (const r of raw as Partial<DownloadRecord>[]) {
    if (!r || typeof r.id !== "number" || typeof r.name !== "string" || typeof r.path !== "string" || typeof r.at !== "number") continue;
    if (r.state !== "completed" && r.state !== "cancelled" && r.state !== "interrupted") continue;
    out.push({ id: r.id, name: r.name, path: r.path, total: typeof r.total === "number" ? r.total : 0, state: r.state, at: r.at });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, max);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "Cairn capture 2026-12-16 at 14.03.22.png", the way the Mac names screenshots. */
export function captureName(d: Date, taken: (name: string) => boolean): string {
  const base = `Cairn capture ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} at ${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}`;
  let name = `${base}.png`;
  for (let i = 2; taken(name); i++) name = `${base} (${i}).png`;
  return name;
}

/** Only names Cairn itself gives captures: nothing that could step out of the folder. */
export const CAPTURE_NAME = /^Cairn capture \d{4}-\d{2}-\d{2} at \d{2}\.\d{2}\.\d{2}( \(\d{1,4}\))?\.png$/;

/**
 * What the sidebar asks for at cairn://files/…: a capture's picture by its name, or a
 * download's thumbnail by its id. Anything else is null.
 */
export function filesRequest(url: string): { kind: "capture"; name: string } | { kind: "shot"; id: string } | { kind: "download"; id: number } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "cairn:" || u.host !== "files") return null;
  let path: string;
  try {
    path = decodeURIComponent(u.pathname);
  } catch {
    return null;
  }
  const capture = /^\/capture\/([^/]+)$/.exec(path);
  if (capture && CAPTURE_NAME.test(capture[1])) return { kind: "capture", name: capture[1] };
  const shot = /^\/shot\/([a-f0-9]{16})$/.exec(path);
  if (shot) return { kind: "shot", id: shot[1] };
  const download = /^\/download\/(\d{1,9})$/.exec(path);
  if (download) return { kind: "download", id: Number(download[1]) };
  return null;
}

/** A rectangle drawn over the window, clipped to the page it was drawn on and moved into the page's own coordinates. */
export function clipToPage(r: { x: number; y: number; width: number; height: number }, page: { x: number; y: number; width: number; height: number }): { x: number; y: number; width: number; height: number } | null {
  const x1 = Math.max(r.x, page.x);
  const y1 = Math.max(r.y, page.y);
  const x2 = Math.min(r.x + r.width, page.x + page.width);
  const y2 = Math.min(r.y + r.height, page.y + page.height);
  if (x2 - x1 < 4 || y2 - y1 < 4) return null;
  return { x: Math.round(x1 - page.x), y: Math.round(y1 - page.y), width: Math.round(x2 - x1), height: Math.round(y2 - y1) };
}

/**
 * Where the Mac saves screenshots: `defaults read com.apple.screencapture location` (empty
 * or an error when never changed) falls back to the Desktop. "~" means the home folder.
 */
export function macScreenshotDir(defaultsOutput: string | null, home: string): string {
  const raw = (defaultsOutput ?? "").trim();
  if (!raw || raw.includes("does not exist")) return `${home}/Desktop`;
  if (raw === "~") return home;
  if (raw.startsWith("~/")) return `${home}/${raw.slice(2)}`;
  return raw.startsWith("/") ? raw.replace(/\/+$/, "") || "/" : `${home}/Desktop`;
}

/**
 * A screenshot's name, as the Mac, Windows and Linux desktops write it, in the languages Cairn
 * speaks and a few more. On a Mac the file's own "is a screen capture" mark is checked too.
 */
export const SCREENSHOT_NAME = /^(Screenshot|Screen Shot|Captura de pantalla|Captura de Tela|Bildschirmfoto|Capture d.écran|Schermafbeelding|Schermata|Skärmavbild)\b.*\.(png|jpe?g|heic|tiff?)$/i;
