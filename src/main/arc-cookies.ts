/**
 * Arc's sign-ins: its cookies, brought into Cairn's own cookie store, so pinned Gmail, Notion and
 * the rest open signed in. Only when the person asks (a button of its own), never with the import.
 *
 * Arc's cookies are in each profile's Chromium "Cookies" file, encrypted with the same key as its
 * passwords ("Arc Safe Storage" on a Mac, a DPAPI-protected key on Windows). They are decrypted in
 * memory and handed straight to the account's Electron session, which keeps them encrypted with
 * Cairn's own key. Nothing is written anywhere else, logged, or sent. Values are never returned
 * from here: only how many went in.
 */
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

/** What Electron's session.cookies.set takes. */
export interface CookieToSet {
  url: string;
  name: string;
  value: string;
  domain?: string;
  path: string;
  secure: boolean;
  httpOnly: boolean;
  expirationDate?: number;
  sameSite: "unspecified" | "no_restriction" | "lax" | "strict";
}

export interface CookiesRead {
  cookies: CookieToSet[];
  /** Couldn't be decrypted, or the domain hash in front of the value didn't match. */
  unreadable: number;
  /** Expired, or kept for one site inside another (partitioned): left behind on purpose. */
  skipped: number;
}

/** One profile's cookie files: "Cookies" (Mac), or "Network/Cookies" (Windows). */
export function cookieFiles(arcDir: string): { profile: string; path: string }[] {
  const userData = join(arcDir, "User Data");
  let profiles: string[] = [];
  try {
    profiles = readdirSync(userData).filter((n) => n === "Default" || /^Profile \d+$/.test(n));
  } catch {
    return [];
  }
  return profiles.flatMap((p) => [join(userData, p, "Network", "Cookies"), join(userData, p, "Cookies")].filter((f) => existsSync(f)).slice(0, 1).map((path) => ({ profile: p === "Default" ? "default" : p, path })));
}

/**
 * The plaintext Chromium decrypted. Since cookie database version 24 it starts with the SHA-256
 * of the cookie's domain (host_key), which Chromium checks and strips: so does this. A value whose
 * hash doesn't match is refused, as Chromium refuses it.
 */
export function cookieValue(plain: Buffer, hostKey: string, version: number): string | null {
  if (version < 24) return plain.toString("utf8");
  const hash = createHash("sha256").update(hostKey, "utf8").digest();
  if (plain.length < 32 || !plain.subarray(0, 32).equals(hash)) return null;
  return plain.subarray(32).toString("utf8");
}

const SAME_SITE: Record<number, CookieToSet["sameSite"]> = { [-1]: "unspecified", 0: "no_restriction", 1: "lax", 2: "strict" };

interface Row {
  host: string;
  name: string;
  value: string;
  encrypted: Uint8Array;
  path: string;
  expires: number;
  secure: number;
  httpOnly: number;
  persistent: number;
  sameSite: number;
  partition: string;
}

/** Reads one Cookies file, from a copy (the file may be locked). `now` is in seconds since 1970. */
export function readCookies(path: string, decrypt: (v: Uint8Array) => Buffer | null, now = Date.now() / 1000): CookiesRead {
  const dir = mkdtempSync(join(tmpdir(), "cairn-cookies-"));
  const copy = join(dir, "Cookies");
  const out: CookiesRead = { cookies: [], unreadable: 0, skipped: 0 };
  try {
    copyFileSync(path, copy);
    const db = new DatabaseSync(copy, { readOnly: true });
    try {
      const meta = db.prepare("SELECT value FROM meta WHERE key = 'version'").get() as { value?: unknown } | undefined;
      const version = Number(meta?.value) || 0;
      // Chromium's times are microseconds since 1601; turned into seconds since 1970 in SQL, since
      // the raw numbers are past what a JavaScript number holds exactly.
      const rows = db
        .prepare(
          "SELECT host_key AS host, name, value, encrypted_value AS encrypted, path, (expires_utc / 1000000 - 11644473600) AS expires, is_secure AS secure, is_httponly AS httpOnly, is_persistent AS persistent, samesite AS sameSite, top_frame_site_key AS partition FROM cookies",
        )
        .all() as unknown as Row[];
      for (const row of rows) {
        if (typeof row.host !== "string" || typeof row.name !== "string" || !row.host) continue;
        if (row.partition || (row.persistent && row.expires <= now)) {
          out.skipped += 1;
          continue;
        }
        let value: string | null = typeof row.value === "string" ? row.value : "";
        if (row.encrypted instanceof Uint8Array && row.encrypted.length > 0) {
          const plain = decrypt(row.encrypted);
          value = plain ? cookieValue(plain, row.host, version) : null;
        }
        if (value === null) {
          out.unreadable += 1;
          continue;
        }
        const domainCookie = row.host.startsWith(".");
        const host = row.host.replace(/^\./, "");
        const secure = row.secure === 1;
        out.cookies.push({
          url: `${secure ? "https" : "http"}://${host}${row.path || "/"}`,
          name: row.name,
          value,
          ...(domainCookie ? { domain: row.host } : {}),
          path: row.path || "/",
          secure,
          httpOnly: row.httpOnly === 1,
          ...(row.persistent ? { expirationDate: Math.floor(row.expires) } : {}),
          sameSite: SAME_SITE[row.sameSite] ?? "unspecified",
        });
      }
    } finally {
      db.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return out;
}

/** The part of Electron's Cookies that this needs. */
export interface CookieJar {
  get(filter: Record<string, never>): Promise<{ name: string; domain?: string; path?: string; hostOnly?: boolean }[]>;
  set(details: CookieToSet): Promise<void>;
  flushStore(): Promise<void>;
}

const keyOf = (domain: string | undefined, hostOnly: boolean, path: string | undefined, name: string) => `${hostOnly ? "" : "."}${(domain ?? "").replace(/^\./, "")}|${path ?? "/"}|${name}`;

/**
 * Puts cookies into a session. One Cairn already has (the same name, domain and path) stays: a
 * sign-in made in Cairn is newer than Arc's. Returns how many went in and how many the session
 * refused (Electron checks each one, as a site setting it would be checked).
 */
export async function addCookies(jar: CookieJar, cookies: CookieToSet[]): Promise<{ added: number; kept: number; refused: number; sites: Set<string> }> {
  const have = new Set((await jar.get({})).map((c) => keyOf(c.domain, c.hostOnly !== false && !c.domain?.startsWith("."), c.path, c.name)));
  let added = 0;
  let kept = 0;
  let refused = 0;
  const sites = new Set<string>();
  for (const c of cookies) {
    if (have.has(keyOf(c.domain ?? new URL(c.url).hostname, !c.domain, c.path, c.name))) {
      kept += 1;
      continue;
    }
    try {
      await jar.set(c);
      added += 1;
      sites.add(siteOf(c));
    } catch {
      refused += 1;
    }
  }
  await jar.flushStore();
  return { added, kept, refused, sites };
}

/** The site a cookie belongs to, for counting: "mail.google.com" and ".google.com" are both google.com (roughly: the last two labels). */
export function siteOf(c: CookieToSet): string {
  const host = (c.domain ?? new URL(c.url).hostname).replace(/^\./, "").toLowerCase();
  const labels = host.split(".");
  const short = labels.length > 2 && labels[labels.length - 2].length <= 3 && labels[labels.length - 1].length === 2;
  return labels.slice(short ? -3 : -2).join(".");
}

export interface SignInsResult {
  added: number;
  /** Sites (roughly) that got at least one sign-in cookie. */
  sites: number;
  /** Already signed in here, so Cairn's own stayed. */
  kept: number;
  /** Couldn't be read, or the session refused them. */
  unreadable: number;
  /** Profiles with no Cairn account to go to (no space used them). */
  profilesLeft: number;
}

/**
 * Every profile's cookies into the account its spaces use. `jarFor` gives that account's cookie
 * store, or null when no space came from the profile. `decrypt` is Arc's key (arcKey, which may
 * ask the system first and throws "NO_KEY" if it can't have it).
 */
export async function importArcCookies(arcDir: string, jarFor: (profile: string) => CookieJar | null, key: () => { decryptBytes: (v: Uint8Array) => Buffer | null }): Promise<SignInsResult> {
  const files = cookieFiles(arcDir);
  const result: SignInsResult = { added: 0, sites: 0, kept: 0, unreadable: 0, profilesLeft: 0 };
  const sites = new Set<string>();
  const wanted = files.map((f) => ({ ...f, jar: jarFor(f.profile) }));
  result.profilesLeft = wanted.filter((f) => !f.jar).length;
  if (!wanted.some((f) => f.jar)) return result;
  const { decryptBytes } = key();
  for (const f of wanted) {
    if (!f.jar) continue;
    const read = readCookies(f.path, decryptBytes);
    const r = await addCookies(f.jar, read.cookies);
    result.added += r.added;
    result.kept += r.kept;
    result.unreadable += read.unreadable + r.refused;
    r.sites.forEach((s) => sites.add(s));
  }
  result.sites = sites.size;
  return result;
}
