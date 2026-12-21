/**
 * The user agent tabs send: Chrome's, with Electron's additions taken out.
 *
 * Cairn used to say "Cairn/x Electron/y" in it. Sites read "Electron" as another app's
 * built-in browser (Slack's, Discord's) and push you out to their own app: Spotify opened
 * the same song in a new tab every time you pressed play. Arc and Brave send plain Chrome
 * for the same reason.
 */
export function browserUserAgent(fallback: string): string {
  return fallback.replace(/\s(?:Electron|Cairn)\/\S+/gi, "");
}

/**
 * Google's sign-in pages are the exception: there Cairn says what it is, Chrome inside Electron.
 *
 * A browser that claims to be Chrome while its client hints and scripts say Chromium gets
 * Google's full check (GlifWebSignIn), which an embedded browser fails: "Couldn't sign you in.
 * This browser or app may not be secure." Electron's own user agent gets Google's sign-in for
 * embedded browsers (WebLiteSignIn), which lets you in. Other Electron browsers measured the
 * same (Orca, t3code, Mise, late 2026). Every other site still sees plain Chrome.
 */
const SIGN_IN_HOSTS = new Set(["accounts.google.com", "accounts.youtube.com"]);

export function isGoogleSignIn(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && SIGN_IN_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

/** Chrome's user agent with Electron's token put back (without Cairn's). */
export function signInUserAgent(chrome: string, electronVersion: string): string {
  const clean = browserUserAgent(chrome);
  const version = electronVersion.split("+")[0];
  return clean.replace(/ Safari\//, ` Electron/${version} Safari/`);
}

/** Google's page after it refuses a browser. It leaves cookies that refuse every later try, too. */
export function isGoogleRejection(url: string): boolean {
  return isGoogleSignIn(url) && /\/signin\/rejected\b/.test(new URL(url).pathname);
}

/** The cookies Google's refusal leaves behind (Mise Browser found these). Signing in doesn't use them. */
export const REJECTION_COOKIES = ["__Host-GAPS", "OTZ"];
