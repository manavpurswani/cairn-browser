/** The Chrome Web Store extensions Arc had, read from its folder, so they can be added to Cairn by name. Read-only. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isExtensionId } from "./crx";
import { displayName } from "./extensions";
import { compareVersions } from "./webstore";

export interface ArcExtension {
  id: string;
  name: string;
}

/** Chromium writes this update address into extensions that came from the Chrome Web Store. */
const WEB_STORE_UPDATES = /^https:\/\/clients2\.google\.com\/service\/update2\/crx/;

/** Chromium's folders: <id>/<version>_<n>/manifest.json (Cairn's own have no _n). Newest version of each. */
function chromiumInstalled(dir: string): { id: string; path: string }[] {
  let ids: string[];
  try {
    ids = readdirSync(dir).filter(isExtensionId);
  } catch {
    return [];
  }
  return ids.flatMap((id) => {
    let versions: string[] = [];
    try {
      versions = readdirSync(join(dir, id)).filter((v) => /^\d+(\.\d+){0,3}(_\d+)?$/.test(v) && existsSync(join(dir, id, v, "manifest.json")));
    } catch {
      return [];
    }
    const newest = versions.sort((a, b) => compareVersions(b.split("_")[0], a.split("_")[0]))[0];
    return newest ? [{ id, path: join(dir, id, newest) }] : [];
  });
}

/** Web Store extensions in every Arc profile, once each, by name. Themes, apps and side-loaded ones are left out. */
export function arcExtensions(arcDir: string | null, locale?: string): ArcExtension[] {
  if (!arcDir) return [];
  const userData = join(arcDir, "User Data");
  let profiles: string[];
  try {
    profiles = readdirSync(userData).filter((n) => n === "Default" || /^Profile \d+$/.test(n));
  } catch {
    return [];
  }
  const out = new Map<string, ArcExtension>();
  for (const profile of profiles) {
    for (const ext of chromiumInstalled(join(userData, profile, "Extensions"))) {
      if (out.has(ext.id)) continue;
      let manifest: Record<string, unknown>;
      try {
        manifest = JSON.parse(readFileSync(join(ext.path, "manifest.json"), "utf8")) as Record<string, unknown>;
      } catch {
        continue;
      }
      if (typeof manifest.update_url !== "string" || !WEB_STORE_UPDATES.test(manifest.update_url)) continue;
      if (manifest.theme || manifest.app) continue;
      out.set(ext.id, { id: ext.id, name: displayName(ext.path, manifest, locale) });
    }
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}
