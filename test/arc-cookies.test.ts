import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cookieDb, hashed, macEncrypt, winEncrypt } from "./fixtures/arc-cookies-db";
import { afterAll, describe, expect, it } from "vitest";
import { addCookies, cookieFiles, cookieValue, importArcCookies, readCookies, siteOf } from "../src/main/arc-cookies";
import type { CookieJar, CookieToSet } from "../src/main/arc-cookies";
import { decryptMacBytes, decryptWinBytes, macKey } from "../src/main/arc-passwords";

// Invented sites and values only. Real Arc cookies are never read by these tests.
const temp = mkdtempSync(join(tmpdir(), "cairn-arccookies-test-"));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

/** A cookie store like Electron's, in memory. */
function jar(existing: { name: string; domain: string; path: string; hostOnly: boolean }[] = []): CookieJar & { set_: CookieToSet[]; flushed: number } {
  const j = {
    set_: [] as CookieToSet[],
    flushed: 0,
    get: async () => existing,
    set: async (c: CookieToSet) => {
      if (c.name === "refuse-me") throw new Error("Failed to set cookie");
      j.set_.push(c);
    },
    flushStore: async () => void (j.flushed += 1),
  };
  return j;
}

describe("Arc's sign-ins (cookies)", () => {
  it("strips and checks the SHA-256 of the domain that Chromium puts in front since version 24", () => {
    expect(cookieValue(hashed(".example.com", "token-1"), ".example.com", 24)).toBe("token-1");
    // The hash of another domain: refused, as Chromium refuses it.
    expect(cookieValue(hashed(".other.example", "token-1"), ".example.com", 24)).toBeNull();
    expect(cookieValue(Buffer.from("short"), ".example.com", 24)).toBeNull();
    // Older files have no hash.
    expect(cookieValue(Buffer.from("plain-old"), ".example.com", 23)).toBe("plain-old");
  });

  it("reads a Mac file: domain and host-only cookies, session cookies, SameSite, and skips expired and partitioned ones", () => {
    const key = macKey("example-secret");
    const file = join(temp, "Cookies-mac");
    cookieDb(file, 24, [
      { host: ".mail.example.com", name: "SID", encrypted: macEncrypt(hashed(".mail.example.com", "abc=123"), key), httpOnly: true, sameSite: 0 },
      { host: "notes.example.org", name: "__Host-session", encrypted: macEncrypt(hashed("notes.example.org", "s1"), key), path: "/", sameSite: 1, persistent: false },
      { host: "old.example.net", name: "gone", encrypted: macEncrypt(hashed("old.example.net", "x"), key), expires: Date.now() / 1000 - 60 },
      { host: "embed.example.net", name: "chips", encrypted: macEncrypt(hashed("embed.example.net", "x"), key), partition: "https://top.example" },
      { host: ".mail.example.com", name: "bad-hash", encrypted: macEncrypt(hashed(".evil.example", "x"), key) },
      { host: ".mail.example.com", name: "wrong-key", encrypted: macEncrypt(hashed(".mail.example.com", "x"), macKey("other")) },
      { host: "plain.example.com", name: "lang", value: "es", secure: false, sameSite: 2 },
    ]);
    const r = readCookies(file, (v) => decryptMacBytes(v, key));
    expect(r.skipped).toBe(2);
    expect(r.unreadable).toBe(2);
    const by = Object.fromEntries(r.cookies.map((c) => [c.name, c]));
    expect(Object.keys(by).sort()).toEqual(["SID", "__Host-session", "lang"]);
    expect(by.SID).toMatchObject({ url: "https://mail.example.com/", domain: ".mail.example.com", value: "abc=123", secure: true, httpOnly: true, sameSite: "no_restriction" });
    expect(by.SID.expirationDate).toBeGreaterThan(Date.now() / 1000 + 86400 * 29);
    expect(by.SID.expirationDate).toBeLessThan(Date.now() / 1000 + 86400 * 31);
    expect(by["__Host-session"]).toMatchObject({ url: "https://notes.example.org/", value: "s1", sameSite: "lax" });
    expect(by["__Host-session"].domain).toBeUndefined();
    expect(by["__Host-session"].expirationDate).toBeUndefined();
    expect(by.lang).toMatchObject({ url: "http://plain.example.com/", value: "es", secure: false, sameSite: "strict" });
  });

  it("reads a Windows file (AES-256-GCM), and counts app-bound v20 values as unreadable", () => {
    const key = randomBytes(32);
    const file = join(temp, "Cookies-win");
    cookieDb(file, 24, [
      { host: ".example.com", name: "a", encrypted: winEncrypt(hashed(".example.com", "ñandú"), key) },
      { host: ".example.com", name: "b", encrypted: winEncrypt(hashed(".example.com", "x"), key, "v20") },
    ]);
    const r = readCookies(file, (v) => decryptWinBytes(v, key));
    expect(r.cookies.map((c) => [c.name, c.value])).toEqual([["a", "ñandú"]]);
    expect(r.unreadable).toBe(1);
  });

  it("keeps a sign-in Cairn already has, counts what the store refuses, and flushes once", async () => {
    const j = jar([{ name: "SID", domain: ".mail.example.com", path: "/", hostOnly: false }]);
    const base = { path: "/", secure: true, httpOnly: false, sameSite: "lax" as const, value: "v" };
    const r = await addCookies(j, [
      { ...base, url: "https://mail.example.com/", domain: ".mail.example.com", name: "SID" },
      { ...base, url: "https://mail.example.com/", name: "SID" },
      { ...base, url: "https://docs.example.co.uk/", name: "refuse-me" },
      { ...base, url: "https://docs.example.co.uk/", name: "pref" },
    ]);
    expect(r).toMatchObject({ added: 2, kept: 1, refused: 1 });
    expect([...r.sites]).toEqual(["mail.example.com".split(".").slice(-2).join("."), "example.co.uk"]);
    expect(j.flushed).toBe(1);
  });

  it("counts sites roughly by their last labels", () => {
    const c = (url: string, domain?: string): CookieToSet => ({ url, domain, name: "n", value: "", path: "/", secure: true, httpOnly: false, sameSite: "lax" });
    expect(siteOf(c("https://mail.google.com/"))).toBe("google.com");
    expect(siteOf(c("https://x.example.com/", ".accounts.example.com"))).toBe("example.com");
    expect(siteOf(c("https://www.bbc.co.uk/"))).toBe("bbc.co.uk");
  });

  it("puts each profile's cookies in the account its spaces use, and leaves profiles no space used", async () => {
    const arc = join(temp, "Arc");
    const key = macKey("fixture");
    for (const [profile, value] of [["Default", "main-token"], ["Profile 1", "school-token"], ["Profile 2", "unused"]] as const) {
      mkdirSync(join(arc, "User Data", profile), { recursive: true });
      cookieDb(join(arc, "User Data", profile, "Cookies"), 24, [{ host: ".example.com", name: "s", encrypted: macEncrypt(hashed(".example.com", value), key) }]);
    }
    expect(cookieFiles(arc).map((f) => f.profile).sort()).toEqual(["Profile 1", "Profile 2", "default"]);
    const main = jar();
    const school = jar();
    let asked = 0;
    const r = await importArcCookies(arc, (p) => (p === "default" ? main : p === "Profile 1" ? school : null), () => {
      asked += 1;
      return { decryptBytes: (v) => decryptMacBytes(v, key) };
    });
    expect(asked).toBe(1);
    expect(main.set_.map((c) => c.value)).toEqual(["main-token"]);
    expect(school.set_.map((c) => c.value)).toEqual(["school-token"]);
    expect(r).toMatchObject({ added: 2, sites: 1, kept: 0, unreadable: 0, profilesLeft: 1 });
    // No account to go to: the system isn't even asked for the key.
    const none = await importArcCookies(arc, () => null, () => {
      throw new Error("should not ask");
    });
    expect(none.added).toBe(0);
  });

  it("never writes a file of its own: the values only go to the cookie store", () => {
    const src = readFileSync(new URL("../src/main/arc-cookies.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/writeFile|appendFile|createWriteStream|console\./);
  });
  // The same with the system's key (keychain or DPAPI) runs in arc-extras.test.ts, beside the
  // passwords one, so the two never race over the same keychain item.
});
