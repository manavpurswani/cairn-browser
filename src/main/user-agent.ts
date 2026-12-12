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
