import { net } from "electron";

/**
 * Asks GitHub which Cairn release is the latest. Preview builds aren't signed, so they can't update
 * themselves; this only tells the user a newer version exists and where to download it.
 *
 * The request carries nothing about the user: it is an anonymous GET of a public URL. It can be
 * turned off with behavior.checkUpdates in the Setup.
 */
const LATEST = "https://api.github.com/repos/manavpurswani/cairn-browser/releases/latest";

export interface UpdateInfo {
  version: string;
  url: string;
}

/** Compares dotted versions numerically ("0.1.10" > "0.1.9"). Pre-release suffixes are ignored. */
export function isNewer(candidate: string, current: string): boolean {
  const parts = (v: string) => v.replace(/^v/, "").split(/[-+]/)[0].split(".").map((n) => Number.parseInt(n, 10) || 0);
  const a = parts(candidate);
  const b = parts(current);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d > 0;
  }
  return false;
}

/** The latest release if it is newer than `current`, otherwise null. Never throws. */
export async function checkForUpdate(current: string): Promise<UpdateInfo | null> {
  try {
    const res = await net.fetch(LATEST, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "Cairn" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const rel = (await res.json()) as { tag_name?: unknown; html_url?: unknown; draft?: unknown; prerelease?: unknown };
    if (typeof rel.tag_name !== "string" || typeof rel.html_url !== "string" || rel.draft || rel.prerelease) return null;
    if (!rel.html_url.startsWith("https://github.com/manavpurswani/cairn-browser/releases/")) return null;
    const version = rel.tag_name.replace(/^v/, "");
    return isNewer(version, current) ? { version, url: rel.html_url } : null;
  } catch {
    return null;
  }
}
