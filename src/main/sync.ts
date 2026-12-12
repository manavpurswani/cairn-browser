/**
 * Sync through iCloud Drive: the Setup and the shape of your library (spaces, pinned tabs,
 * folders, favorites, accounts) as two files in iCloud Drive/Cairn. No Cairn server, no
 * account: iCloud moves the files between your Macs. Today's tabs stay on each Mac.
 */
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const ICLOUD = join(homedir(), "Library", "Mobile Documents", "com~apple~CloudDocs");

export function icloudAvailable(): boolean {
  return process.platform === "darwin" && existsSync(ICLOUD);
}

export const syncPaths = () => ({ setup: join(ICLOUD, "Cairn", "setup.json"), library: join(ICLOUD, "Cairn", "library.json") });
