/**
 * Google's passkey and security-key sign-in steps. Passkeys need a signed app
 * (session.configureWebAuthn wants a Team ID), so until Cairn is signed these
 * steps hang; a notice points people to "Try another way".
 */
export function isPasskeyStep(url: string): boolean {
  try {
    const u = new URL(url);
    return u.hostname === "accounts.google.com" && /\/challenge\/(pk|sk)(\/|$)/.test(u.pathname);
  } catch {
    return false;
  }
}
