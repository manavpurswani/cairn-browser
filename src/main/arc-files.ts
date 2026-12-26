/** Finds Arc's files on this computer, reads them, and backs them up. Read-only on Arc's folder. */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { applyArcRouting, parseArcArchive, parseArcMarkdown, parseArcSidebar } from "../shared/arc";
import type { ImportResult } from "../shared/arc";
import type { ArcStatus } from "../shared/state";

/** Arc's data folder on macOS or Windows, if it's still there (Arc itself no longer opens, but its files stay). */
export function arcRoot(): string | null {
  const has = (dir: string) => existsSync(join(dir, "StorableSidebar.json")) || existsSync(join(dir, "User Data"));
  if (process.platform === "darwin") {
    const dir = join(homedir(), "Library", "Application Support", "Arc");
    return has(dir) ? dir : null;
  }
  if (process.platform === "win32" && process.env.LOCALAPPDATA) {
    const packages = join(process.env.LOCALAPPDATA, "Packages");
    try {
      const pkg = readdirSync(packages).find((n) => n.startsWith("TheBrowserCompany.Arc_"));
      if (pkg) {
        const dir = join(packages, pkg, "LocalCache", "Local", "Arc");
        if (has(dir)) return dir;
      }
    } catch {
      return null;
    }
  }
  return null;
}

/** The Arc folder that holds StorableSidebar.json (spaces and tabs), on macOS or Windows. */
export function arcFolder(): string | null {
  const dir = arcRoot();
  return dir && existsSync(join(dir, "StorableSidebar.json")) ? dir : null;
}

/** What Arc left here, counted without the site icons (quick enough for the first screen). */
export function arcCounts(): ImportResult["counts"] | undefined {
  try {
    return readArcFiles().counts;
  } catch {
    return undefined;
  }
}

export function readArc(): ImportResult {
  const result = readArcFiles();
  const dir = arcFolder() as string;
  const tabs = Object.values(result.items).filter((i) => i.kind === "tab");
  const icons = arcFavicons(dir, tabs.map((t) => t.url));
  for (const tab of tabs) {
    const icon = icons.get(tab.url);
    if (icon) tab.favicon = icon;
  }
  return result;
}

function readArcFiles(): ImportResult {
  const dir = arcFolder();
  if (!dir) throw new Error("Arc's sidebar file wasn't found.");
  const result = parseArcSidebar(JSON.parse(readFileSync(join(dir, "StorableSidebar.json"), "utf8")));
  // Air Traffic Control and the archive are extras: a missing or unreadable file just means none.
  const routing = readJson(join(dir, "StorableLinkRouting.json"));
  if (routing !== undefined) result.counts.routes = applyArcRouting(routing, result.spaces).added;
  const archive = readJson(join(dir, "StorableArchiveItems.json"));
  if (archive !== undefined) {
    result.archive = parseArcArchive(archive, result.spaces);
    result.counts.archived = result.archive.length;
  }
  return result;
}

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
}

/**
 * Site icons from Arc's own Favicons database (standard Chromium schema), so
 * imported tabs look right before they're ever loaded. Read from a copy, since
 * Arc may hold the file open. Best effort: any failure just means letters.
 */
function arcFavicons(dir: string, urls: string[]): Map<string, string> {
  const found = new Map<string, string>();
  const userData = join(dir, "User Data");
  let profiles: string[] = [];
  try {
    profiles = readdirSync(userData).filter((n) => n === "Default" || n.startsWith("Profile "));
  } catch {
    return found;
  }
  for (const profile of profiles) {
    const src = join(userData, profile, "Favicons");
    if (!existsSync(src)) continue;
    const copy = join(tmpdir(), `cairn-favicons-${process.pid}-${profile.replace(/\W/g, "")}`);
    try {
      copyFileSync(src, copy);
      const db = new DatabaseSync(copy, { readOnly: true });
      const exact = db.prepare("SELECT fb.image_data AS data FROM icon_mapping im JOIN favicon_bitmaps fb ON fb.icon_id = im.icon_id WHERE im.page_url = ? AND fb.width > 0 ORDER BY (fb.width = 32) DESC, fb.width DESC LIMIT 1");
      const byHost = db.prepare("SELECT fb.image_data AS data FROM icon_mapping im JOIN favicon_bitmaps fb ON fb.icon_id = im.icon_id WHERE im.page_url LIKE ? AND fb.width > 0 ORDER BY (fb.width = 32) DESC, fb.width DESC LIMIT 1");
      for (const url of urls) {
        if (found.has(url)) continue;
        let row = exact.get(url) as { data?: Uint8Array } | undefined;
        if (!row?.data) {
          try {
            const u = new URL(url);
            row = byHost.get(`${u.protocol}//${u.host}/%`) as { data?: Uint8Array } | undefined;
          } catch {
            row = undefined;
          }
        }
        if (row?.data && row.data.length < 64_000) found.set(url, `data:image/png;base64,${Buffer.from(row.data).toString("base64")}`);
      }
      db.close();
    } catch {
      // Locked, corrupt or a newer schema: fall back to letters.
    } finally {
      try {
        unlinkSync(copy);
      } catch {
        /* already gone */
      }
    }
  }
  return found;
}

export function readArcMarkdown(path: string): ImportResult {
  return parseArcMarkdown(readFileSync(path, "utf8"));
}

export function arcStatus(): ArcStatus {
  const dir = arcFolder();
  if (!dir) return { found: false };
  try {
    return { found: true, path: join(dir, "StorableSidebar.json"), counts: readArcFiles().counts };
  } catch (e) {
    return { found: true, path: join(dir, "StorableSidebar.json"), error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * The files the backup keeps: spaces and tabs, the archive, Air Traffic Control, Boosts,
 * windows and key bindings. Never Arc's sign-in, encryption-key or membership files
 * (StorableAuthState, StorableFirebaseEncryptionKey, StorableMembershipCard and the like),
 * and never browsing data, cookies or passwords.
 */
export const ARC_BACKUP = /^Storable(Sidebar|ArchiveItems|Archive|LinkRouting|Boosts?|Windows|KeyBindings)(\.[\d-]+)?\.json$/;

/** Copies Arc's sidebar files (see ARC_BACKUP) into Documents. Returns the folder. */
export function backupArc(): string {
  const dir = arcFolder();
  if (!dir) throw new Error("Arc's sidebar file wasn't found.");
  const stamp = new Date().toISOString().slice(0, 10);
  const target = join(homedir(), "Documents", `Arc backup ${stamp}`);
  mkdirSync(target, { recursive: true });
  for (const name of readdirSync(dir)) {
    if (ARC_BACKUP.test(name)) copyFileSync(join(dir, name), join(target, name));
  }
  return target;
}
