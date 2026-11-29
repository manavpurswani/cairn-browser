/** Finds Arc's files on this computer, reads them, and backs them up. Read-only on Arc's folder. */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArcMarkdown, parseArcSidebar } from "../shared/arc";
import type { ImportResult } from "../shared/arc";
import type { ArcStatus } from "../shared/state";

/** The Arc folder that holds StorableSidebar.json, on macOS or Windows. */
export function arcFolder(): string | null {
  if (process.platform === "darwin") {
    const dir = join(homedir(), "Library", "Application Support", "Arc");
    return existsSync(join(dir, "StorableSidebar.json")) ? dir : null;
  }
  if (process.platform === "win32" && process.env.LOCALAPPDATA) {
    const packages = join(process.env.LOCALAPPDATA, "Packages");
    try {
      const pkg = readdirSync(packages).find((n) => n.startsWith("TheBrowserCompany.Arc_"));
      if (pkg) {
        const dir = join(packages, pkg, "LocalCache", "Local", "Arc");
        if (existsSync(join(dir, "StorableSidebar.json"))) return dir;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function readArc(): ImportResult {
  const dir = arcFolder();
  if (!dir) throw new Error("Arc's sidebar file wasn't found.");
  return parseArcSidebar(JSON.parse(readFileSync(join(dir, "StorableSidebar.json"), "utf8")));
}

export function readArcMarkdown(path: string): ImportResult {
  return parseArcMarkdown(readFileSync(path, "utf8"));
}

export function arcStatus(): ArcStatus {
  const dir = arcFolder();
  if (!dir) return { found: false };
  try {
    return { found: true, path: join(dir, "StorableSidebar.json"), counts: readArc().counts };
  } catch (e) {
    return { found: true, path: join(dir, "StorableSidebar.json"), error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Copies Arc's small sidebar, archive, Air Traffic Control and Boost files
 * (not browsing data, cookies or passwords) into Documents. Returns the folder.
 */
export function backupArc(): string {
  const dir = arcFolder();
  if (!dir) throw new Error("Arc's sidebar file wasn't found.");
  const stamp = new Date().toISOString().slice(0, 10);
  const target = join(homedir(), "Documents", `Arc backup ${stamp}`);
  mkdirSync(target, { recursive: true });
  for (const name of readdirSync(dir)) {
    if (/^Storable.*\.json$/.test(name)) copyFileSync(join(dir, name), join(target, name));
  }
  return target;
}
