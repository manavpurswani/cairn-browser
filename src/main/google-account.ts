/** Which Google account a session is signed in to, from what Google itself shows. */

/**
 * Bounded as addresses are (64 before the @, labels of 63): unbounded, a long run of letters with
 * no @ in a page's title took seconds to scan, and froze all of Cairn while it did.
 */
export function googleEmail(text: string): string | undefined {
  return /[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,8}/.exec(text)?.[0];
}

/** Cookies Google sets on .google.com only while someone is signed in. */
export const GOOGLE_SIGNED_IN: ReadonlySet<string> = new Set(["SID", "__Secure-1PSID", "__Secure-3PSID", "SAPISID", "__Secure-1PAPISID", "__Secure-3PAPISID"]);

/** The account a Gmail tab is signed in as, read from its title; only Gmail's own pages count. */
export function gmailAccount(url: string, title: string): string | undefined {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.hostname !== "mail.google.com") return undefined;
  } catch {
    return undefined;
  }
  return googleEmail(title);
}
