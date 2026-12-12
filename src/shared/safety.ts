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
