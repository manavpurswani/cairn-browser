/** Chrome extensions: what the UI and the main process both need to know. */

export interface ExtensionInfo {
  id: string;
  name: string;
  version: string;
  /** Loaded from a folder on this computer (Settings → Load unpacked), not the Chrome Web Store. */
  unpacked: boolean;
}

const WEB_STORE_HOSTS = new Set(["chromewebstore.google.com", "chrome.google.com"]);

/**
 * The extension a Chrome Web Store page is about, or null:
 * chromewebstore.google.com/detail/<name>/<id> (and the old chrome.google.com/webstore/detail/…).
 */
export function webStoreId(url: string | undefined): string | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || !WEB_STORE_HOSTS.has(u.hostname)) return null;
  const parts = u.pathname.split("/").filter(Boolean);
  const at = parts.indexOf("detail");
  if (at < 0) return null;
  const id = parts.slice(at + 1).find((p) => /^[a-p]{32}$/.test(p));
  return id ?? null;
}

/**
 * Whether a message really comes from the extension it names: its page or service worker must live at
 * chrome-extension://<id>/. Without this, one extension could call Cairn as another and borrow its permissions.
 */
export function fromExtension(senderUrl: string | undefined, id: unknown): boolean {
  if (typeof id !== "string" || !/^[a-p]{32}$/.test(id) || !senderUrl) return false;
  try {
    const u = new URL(senderUrl);
    return u.protocol === "chrome-extension:" && u.hostname === id;
  } catch {
    return false;
  }
}

/** Permissions worth naming before you add an extension, in plain words. Others are shown as Chrome names them. */
export function describePermissions(manifest: Record<string, unknown>): string[] {
  const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const scripts = Array.isArray(manifest.content_scripts) ? (manifest.content_scripts as { matches?: unknown }[]).flatMap((c) => list(c.matches)) : [];
  const hosts = [...list(manifest.host_permissions), ...scripts];
  const out = new Set<string>();
  if (hosts.some((h) => h === "<all_urls>" || /^\*:\/\/\*\/?\*?$/.test(h) || /^https?:\/\/\*\/\*$/.test(h))) out.add("allSites");
  else if (hosts.length) out.add("someSites");
  for (const p of list(manifest.permissions)) {
    if (["cookies", "history", "tabs", "downloads", "clipboardRead", "clipboardWrite", "nativeMessaging", "webRequest", "debugger", "management", "privacy", "proxy"].includes(p)) out.add(p);
  }
  return [...out];
}
