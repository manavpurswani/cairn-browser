/**
 * Small rules that keep hostile pages from fooling you or reaching other apps. Pure functions,
 * so test/safety.test.ts covers them; src/main/browser.ts applies them.
 */

/** What a pop-up's title bar says: the site's host, and "Not secure" when it isn't https. */
export function popupTitle(url: string, notSecure: string): string {
  try {
    const u = new URL(url);
    if (!u.host) return "";
    return u.protocol === "https:" ? u.host : `${notSecure}: ${u.host}`;
  } catch {
    return "";
  }
}

/**
 * Link types a web page may never hand to another app, even if you'd say yes. Chrome's own list,
 * plus the Windows handlers that have been used to run code from a link (Follina's ms-msdt,
 * search-ms, ms-officecmd, ms-appinstaller and the old help viewers).
 */
const NEVER_EXTERNAL = new Set([
  "afp", "data", "disk", "disks", "file", "hcp", "ie.http", "javascript", "ms-help", "nntp", "res", "shell", "vbscript", "view-source", "vnd.ms.radio",
  "ms-msdt", "search-ms", "search", "ms-officecmd", "ms-appinstaller", "mk", "its", "ms-its", "mhtml", "ms-cxh", "ms-cxh-full",
]);

/** Whether a page's link to another app (mailto:, zoommtg:, …) may even ask to open it. */
export function mayOpenExternally(url: string): boolean {
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url.trim())?.[1]?.toLowerCase();
  return !!scheme && !NEVER_EXTERNAL.has(scheme);
}
