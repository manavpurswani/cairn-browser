import { createCipheriv, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it } from "vitest";
import { applyArcRouting, parseArcArchive } from "../src/shared/arc";
import type { ImportedSpace } from "../src/shared/arc";
import { ARC_BACKUP } from "../src/main/arc-files";
import { arcKey, decryptMac, decryptWin, exportArcPasswords, loginsCsv, macKey, mergeLogins, readLoginData } from "../src/main/arc-passwords";
import { importArcCookies } from "../src/main/arc-cookies";
import type { CookieToSet } from "../src/main/arc-cookies";
import { cookieDb, hashed, macEncrypt as macEncryptBytes, winEncrypt as winEncryptBytes } from "./fixtures/arc-cookies-db";

const space = (arcId: string, name: string): ImportedSpace => ({ name, icon: "", tint: "#888888", pinned: [], today: [], arcId });

describe("Arc's Air Traffic Control", () => {
  it("turns rules for one space into that space's routes, and skips the rest", () => {
    const spaces = [space("S-WORK", "Work"), space("S-HOME", "Home")];
    const file = {
      version: 1,
      rules: [
        { id: "1", destination: { space: { _0: { specific: { _0: "S-WORK" } } } }, sourceComponents: [{ id: "a", componentType: { urlMatch: { _0: { contains: {} }, _1: "https://Docs.Example.com/" } } }] },
        { id: "2", destination: { space: { _0: { mostRecent: {} } } }, sourceComponents: [{ id: "b", componentType: { urlMatch: { _0: { contains: {} }, _1: "news.example.com" } } }] },
        { id: "3", destination: { space: { _0: "S-HOME" } }, sourceComponents: [{ id: "c", componentType: { urlMatch: { _0: { contains: {} }, _1: "notion" } } }] },
        { id: "4", destination: { space: { _0: "S-HOME" } }, sourceComponents: [{ id: "d", componentType: { sourceApp: { _0: "com.example.chat" } } }, { id: "e", componentType: { urlMatch: { _0: { contains: {} }, _1: "chat.example.com" } } }] },
        { id: "5", destination: { space: { _0: "S-HOME" } }, sourceComponents: [{ id: "f", componentType: { urlMatch: { _0: { contains: {} }, _1: "shop.example.com/cart" } } }] },
      ],
    };
    expect(applyArcRouting(file, spaces)).toEqual({ added: 2, skipped: 3 });
    expect(spaces[0].routes).toEqual(["docs.example.com"]);
    expect(spaces[1].routes).toEqual(["shop.example.com/cart"]);
  });

  it("reads nothing from a file that isn't one", () => {
    expect(applyArcRouting(null, [])).toEqual({ added: 0, skipped: 0 });
    expect(applyArcRouting({ rules: "x" }, [])).toEqual({ added: 0, skipped: 0 });
  });
});

describe("Arc's archive", () => {
  it("keeps web tabs, newest first, with the space they came from", () => {
    const tab = (url: string, title: string | null, at: number, src: unknown) => ({ reason: "auto", archivedAt: at, source: src, sidebarItem: { id: url, title, data: { tab: { savedURL: url, savedTitle: "Saved " + url } } } });
    const file = {
      version: 1,
      items: [
        "a", tab("https://old.example.com/", null, 100, { space: { _0: "S-WORK" } }),
        "b", tab("https://new.example.com/", "Renamed", 800000000, { littleArc: {} }),
        "c", tab("javascript:alert(1)", null, 5, { space: { _0: "S-WORK" } }),
        "d", { reason: "manual", archivedAt: 9, sidebarItem: { data: { list: {} } } },
      ],
    };
    const out = parseArcArchive(file, [space("S-WORK", "Work")]);
    expect(out.map((x) => x.url)).toEqual(["https://new.example.com/", "https://old.example.com/"]);
    expect(out[0]).toMatchObject({ title: "Renamed", spaceName: "Arc", archivedAt: new Date(Date.UTC(2001, 0, 1) + 800000000 * 1000).toISOString() });
    expect(out[1]).toMatchObject({ title: "Saved https://old.example.com/", spaceName: "Work" });
    expect(parseArcArchive(file, [], 1)).toHaveLength(1);
  });
});

describe("the Arc backup", () => {
  it("copies sidebar files and never sign-in or key files", () => {
    for (const ok of ["StorableSidebar.json", "StorableArchiveItems.json", "StorableLinkRouting.json", "StorableWindows.2026-12-15-08-12-26-450.json", "StorableBoosts.json"]) expect(ARC_BACKUP.test(ok)).toBe(true);
    for (const no of ["StorableAuthState.json", "StorableFirebaseEncryptionKey.json", "StorableMembershipCard.json", "StorableLiveData.json", "StorablePreviewsDataClient.json", "Login Data"]) expect(ARC_BACKUP.test(no)).toBe(false);
  });
});

/** A Login Data file in Chromium's schema, with passwords encrypted the way Arc did. */
function loginDb(path: string, rows: { url: string; user: string; value: Buffer; never?: boolean }[]) {
  const db = new DatabaseSync(path);
  db.exec("CREATE TABLE logins (origin_url VARCHAR NOT NULL, username_value VARCHAR, password_value BLOB, signon_realm VARCHAR, blacklisted_by_user INTEGER NOT NULL DEFAULT 0)");
  const ins = db.prepare("INSERT INTO logins (origin_url, username_value, password_value, signon_realm, blacklisted_by_user) VALUES (?, ?, ?, ?, ?)");
  for (const r of rows) ins.run(r.url, r.user, r.value, r.url, r.never ? 1 : 0);
  db.close();
}
const macEncrypt = (text: string, key: Buffer) => {
  const c = createCipheriv("aes-128-cbc", key, Buffer.alloc(16, 0x20));
  return Buffer.concat([Buffer.from("v10"), c.update(text, "utf8"), c.final()]);
};
const winEncrypt = (text: string, key: Buffer, tag = "v10") => {
  const nonce = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, nonce);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return Buffer.concat([Buffer.from(tag), nonce, body, c.getAuthTag()]);
};

const temp = mkdtempSync(join(tmpdir(), "cairn-arcpw-test-"));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

describe("Arc's passwords", () => {
  it("decrypts the macOS and Windows formats, and refuses what it can't read", () => {
    const mk = macKey("example-secret");
    expect(mk).toHaveLength(16);
    expect(decryptMac(macEncrypt("hunter2, with \"quotes\"", mk), mk)).toBe('hunter2, with "quotes"');
    expect(decryptMac(macEncrypt("x", mk), macKey("wrong"))).toBeNull();
    expect(decryptMac(Buffer.from("plain"), mk)).toBeNull();
    const wk = randomBytes(32);
    expect(decryptWin(winEncrypt("ñandú-pass", wk), wk)).toBe("ñandú-pass");
    expect(decryptWin(winEncrypt("app-bound", wk, "v20"), wk)).toBeNull();
    expect(decryptWin(winEncrypt("x", wk), randomBytes(32))).toBeNull();
  });

  it("reads Login Data from a copy, skips never-save sites, and counts what it couldn't read", () => {
    const key = macKey("example-secret");
    const file = join(temp, "Login Data");
    loginDb(file, [
      { url: "https://mail.example.com/", user: "you@example.com", value: macEncrypt("one", key) },
      { url: "https://never.example.com/", user: "x", value: macEncrypt("two", key), never: true },
      { url: "https://broken.example.com/", user: "y", value: Buffer.from("v10garbage-garbage") },
    ]);
    const r = readLoginData(file, (v) => decryptMac(v, key));
    expect(r.logins).toEqual([{ url: "https://mail.example.com/", username: "you@example.com", password: "one" }]);
    expect(r.unreadable).toBe(1);
    const merged = mergeLogins([r, r]);
    expect(merged.logins).toHaveLength(1);
    expect(merged.unreadable).toBe(2);
  });

  it("writes Chrome's CSV, quoting what needs it", () => {
    const csv = loginsCsv([{ url: "https://www.example.com/login", username: "a,b", password: 'p"q\nr' }]);
    expect(csv).toBe('name,url,username,password,note\nexample.com,https://www.example.com/login,"a,b","p""q\nr",\n');
  });

  // The whole path on a real runner: the key from the system (keychain or DPAPI), a file only you can read.
  // Only in CI: on someone's own computer this would touch their real keychain.
  const ci = process.env.GITHUB_ACTIONS === "true";
  it.runIf(ci && (process.platform === "darwin" || process.platform === "win32"))("exports passwords and brings sign-ins over with the key from the system", async () => {
    const arc = join(temp, "Arc");
    mkdirSync(join(arc, "User Data", "Default", "Network"), { recursive: true });
    let value: Buffer;
    let cookie: Buffer;
    if (process.platform === "darwin") {
      execFileSync("security", ["add-generic-password", "-U", "-A", "-s", "Arc Safe Storage", "-a", "Arc", "-w", "ci-secret"]);
      value = macEncrypt("ci-password", macKey("ci-secret"));
      cookie = macEncryptBytes(hashed(".ci.example.com", "ci-token"), macKey("ci-secret"));
    } else {
      const key = randomBytes(32);
      const script = "Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect($b,$null,'CurrentUser'))";
      const wrapped = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { input: key.toString("base64"), encoding: "utf8" }).trim();
      const blob = Buffer.concat([Buffer.from("DPAPI"), Buffer.from(wrapped, "base64")]).toString("base64");
      writeFileSync(join(arc, "User Data", "Local State"), JSON.stringify({ os_crypt: { encrypted_key: blob } }));
      value = winEncrypt("ci-password", key);
      cookie = winEncryptBytes(hashed(".ci.example.com", "ci-token"), key);
    }
    cookieDb(join(arc, "User Data", "Default", process.platform === "win32" ? join("Network", "Cookies") : "Cookies"), 24, [{ host: ".ci.example.com", name: "ci", encrypted: cookie }]);
    loginDb(join(arc, "User Data", "Default", "Login Data"), [{ url: "https://ci.example.com/", user: "ci", value }]);
    const out = join(temp, "Arc passwords.csv");
    try {
      expect(exportArcPasswords(arc, out)).toEqual({ written: 1, unreadable: 0 });
      expect(readFileSync(out, "utf8")).toContain("ci.example.com,https://ci.example.com/,ci,ci-password,");
      if (process.platform === "darwin") expect(statSync(out).mode & 0o077).toBe(0);
      const set: CookieToSet[] = [];
      const store = { get: async () => [], set: async (c: CookieToSet) => void set.push(c), flushStore: async () => undefined };
      const r = await importArcCookies(arc, () => store, () => arcKey(arc));
      expect(r).toMatchObject({ added: 1, unreadable: 0 });
      expect(set[0]).toMatchObject({ url: "https://ci.example.com/", domain: ".ci.example.com", name: "ci", value: "ci-token" });
    } finally {
      if (process.platform === "darwin") execFileSync("security", ["delete-generic-password", "-s", "Arc Safe Storage", "-a", "Arc"], { stdio: "ignore" });
    }
    // PowerShell takes seconds to start on a Windows runner, and this starts it three times.
  }, 60_000);
});

describe("counts of one", () => {
  it("use the singular form when a key has one", async () => {
    const { translate } = await import("../src/shared/i18n");
    expect(translate("en", "import.arcRoutes", { n: 1 })).toBe("1 site keeps opening in the space Air Traffic Control sent it to.");
    expect(translate("en", "import.arcRoutes", { n: 3 })).toBe("3 sites keep opening in the space Air Traffic Control sent them to.");
    expect(translate("es", "arcpw.saved", { n: 1, file: "x.csv" })).toBe("Se guardó 1 contraseña en x.csv.");
  });
});

describe("Arc's own Bookmarks file", () => {
  it("brings what isn't already in the sidebar as one more space", async () => {
    const { addArcBookmarks, chromiumBookmarkRoots } = await import("../src/shared/bookmarks");
    const result = { spaces: [{ name: "Home", icon: "", tint: "#888888", pinned: ["t1"], today: [] }], favorites: [], items: { t1: { id: "t1", kind: "tab" as const, url: "https://in-sidebar.example/", title: "x", lastActive: "" } }, counts: { spaces: 1, pinned: 1, today: 0, favorites: 0, folders: 0 } };
    const file = { roots: { bookmark_bar: { type: "folder", children: [
      { type: "url", name: "Sidebar copy", url: "https://in-sidebar.example/" },
      { type: "url", name: "Recipes", url: "https://recipes.example/" },
      { type: "folder", name: "Work", children: [{ type: "url", name: "Wiki", url: "https://wiki.example/" }] },
    ] }, other: { type: "folder", children: [] }, synced: { type: "folder", children: [] } } };
    expect(addArcBookmarks(result, chromiumBookmarkRoots(file, { other: "Other", mobile: "Mobile" }), "Arc bookmarks")).toBe(2);
    expect(result.spaces.map((s) => s.name)).toEqual(["Home", "Arc bookmarks"]);
    expect(result.counts).toMatchObject({ spaces: 2, bookmarks: 2, folders: 1 });
    const urls = Object.values(result.items).flatMap((i) => (i.kind === "tab" ? [i.url] : []));
    expect(urls.sort()).toEqual(["https://in-sidebar.example/", "https://recipes.example/", "https://wiki.example/"]);
    const empty = { ...result, spaces: [], items: {}, counts: { ...result.counts } };
    expect(addArcBookmarks(empty, [], "Arc bookmarks")).toBe(0);
    expect(empty.spaces).toEqual([]);
  });
});

describe("the passwords file", () => {
  it("keeps every value exactly as saved, even ones a spreadsheet would run, so password managers import them as they are", () => {
    const csv = loginsCsv([
      { url: "https://a.example/", username: "=HYPERLINK(\"x\")", password: "+1-2,3\"4" },
      { url: "https://b.example/", username: "@me", password: "-5" },
    ]);
    expect(csv.split("\n")[1]).toBe('a.example,https://a.example/,"=HYPERLINK(""x"")","+1-2,3""4",');
    expect(csv.split("\n")[2]).toBe("b.example,https://b.example/,@me,-5,");
  });
  it("says in the save dialog, and under the button, to open it only in a password manager", async () => {
    const { translate } = await import("../src/shared/i18n");
    const { passwordSaveOptions } = await import("../src/main/arc-passwords");
    const note = translate("en", "arcpw.fileNote");
    expect(note).toBe("Open this file only to import it into a password manager, not in a spreadsheet.");
    expect(translate("es", "arcpw.fileNote")).toBe("Abre este archivo solo para importarlo en un gestor de contraseñas, no en una hoja de cálculo.");
    const options = passwordSaveOptions("/Users/you/Documents", note);
    expect(options.message).toBe(note);
    expect(options.defaultPath).toBe(join("/Users/you/Documents", "Arc passwords.csv"));
    const panel = readFileSync(join(__dirname, "../src/renderer/src/components/ArcPasswords.tsx"), "utf8");
    expect(panel).toContain('t("arcpw.fileNote")');
  });
});
