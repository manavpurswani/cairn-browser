import { describe, expect, it } from "vitest";
import { accountOf, archiveStale, archiveTabs, emptyLibrary, LIBRARY_VERSION, MAIN_ACCOUNT, persistable, readLibrary, removeItem, spacePartition } from "../src/shared/library";
import type { Library } from "../src/shared/library";

function lib(): Library {
  const l = emptyLibrary();
  const s = l.spaces[0];
  l.items = {
    old: { id: "old", kind: "tab", url: "https://a.com", title: "A", lastActive: "2026-11-28T00:00:00.000Z" },
    fresh: { id: "fresh", kind: "tab", url: "https://b.com", title: "B", lastActive: "2026-11-29T11:00:00.000Z" },
    pin: { id: "pin", kind: "tab", url: "https://c.com", title: "C", lastActive: "2026-01-01T00:00:00.000Z" },
    folder: { id: "folder", kind: "folder", name: "F", children: ["inner"], open: true },
    inner: { id: "inner", kind: "tab", url: "https://d.com", title: "D", lastActive: "2026-01-01T00:00:00.000Z" },
  };
  s.today = ["old", "fresh"];
  s.pinned = ["pin", "folder"];
  return l;
}

describe("archiveStale", () => {
  it("archives only untouched today tabs, never pinned ones or the one on screen", () => {
    const l = lib();
    const now = new Date("2026-11-29T12:00:00.000Z");
    expect(archiveStale(l, 12, now, new Set(["fresh"]))).toEqual(["old"]);
    expect(l.spaces[0].today).toEqual(["fresh"]);
    expect(l.archive[0]).toMatchObject({ url: "https://a.com", spaceName: "Personal" });
    expect(l.items.pin).toBeDefined();
    expect(archiveStale(l, 0, now)).toEqual([]);
  });
});

describe("removeItem", () => {
  it("removes a folder with its contents", () => {
    const l = lib();
    removeItem(l, "folder");
    expect(l.spaces[0].pinned).toEqual(["pin"]);
    expect(l.items.inner).toBeUndefined();
  });
});

describe("readLibrary", () => {
  it("drops dangling ids and survives garbage", () => {
    const l = lib();
    l.spaces[0].today.push("ghost");
    expect(readLibrary(JSON.parse(JSON.stringify(l))).spaces[0].today).toEqual(["old", "fresh"]);
    expect(readLibrary("nope").spaces).toHaveLength(1);
  });
});

describe("accounts", () => {
  const raw = (extra: object) => ({ version: LIBRARY_VERSION, activeSpaceId: "a", items: {}, favorites: [], archive: [], ...extra });

  it("turns a space with separate logins into an account that keeps its cookies", () => {
    const lib = readLibrary(raw({ spaces: [{ id: "a", name: "Work", isolated: true, pinned: [], today: [] }, { id: "b", name: "Home", isolated: "yes", pinned: [], today: [] }] }));
    const work = lib.spaces.find((s) => s.id === "a")!;
    expect(work).not.toHaveProperty("isolated");
    expect(accountOf(lib, work)).toMatchObject({ name: "Work", partition: spacePartition("a") });
    expect(accountOf(lib, lib.spaces.find((s) => s.id === "b")).id).toBe(MAIN_ACCOUNT);
  });

  it("always has the main account first, and lets several spaces share one", () => {
    const accounts = [{ id: "acct_s", name: "School", partition: "persist:cairn-account-x1", email: "me@school.edu" }];
    const lib = readLibrary(raw({ accounts, spaces: [{ id: "a", name: "Maths", account: "acct_s", pinned: [], today: [] }, { id: "b", name: "History", account: "acct_s", pinned: [], today: [] }] }));
    expect(lib.accounts.map((a) => a.id)).toEqual([MAIN_ACCOUNT, "acct_s"]);
    expect(lib.spaces.map((s) => accountOf(lib, s).email)).toEqual(["me@school.edu", "me@school.edu"]);
  });

  it("ignores accounts pointing at partitions Cairn didn't make, and spaces fall back to main", () => {
    const accounts = [{ id: "evil", name: "X", partition: "persist:other-app" }];
    const lib = readLibrary(raw({ accounts, spaces: [{ id: "a", name: "A", account: "evil", pinned: [], today: [] }] }));
    expect(lib.accounts).toHaveLength(1);
    expect(lib.spaces[0]).not.toHaveProperty("account");
  });
});

describe("private spaces", () => {
  it("are never written to disk, with everything in them", () => {
    const lib = emptyLibrary();
    lib.items.t1 = { id: "t1", kind: "tab", url: "https://a.site/", title: "A", lastActive: new Date().toISOString() };
    lib.items.t2 = { id: "t2", kind: "tab", url: "https://secret.site/", title: "S", lastActive: new Date().toISOString() };
    lib.items.f1 = { id: "f1", kind: "folder", name: "F", children: ["t3"], open: true };
    lib.items.t3 = { id: "t3", kind: "tab", url: "https://inner.site/", title: "I", lastActive: new Date().toISOString() };
    lib.spaces[0].today.push("t1");
    lib.spaces.push({ id: "p", name: "Private", icon: "", tint: "#4a4744", pinned: ["f1"], today: ["t2"], private: true });
    lib.activeSpaceId = "p";
    const saved = persistable(lib);
    expect(saved.spaces.map((s) => s.id)).toEqual([lib.spaces[0].id]);
    expect(Object.keys(saved.items)).toEqual(["t1"]);
    expect(saved.activeSpaceId).toBe(lib.spaces[0].id);
    expect(readLibrary(JSON.parse(JSON.stringify({ ...lib, version: LIBRARY_VERSION }))).spaces.some((s) => s.private)).toBe(false);
  });
  it("are never archived", () => {
    const lib = emptyLibrary();
    lib.items.t2 = { id: "t2", kind: "tab", url: "https://secret.site/", title: "S", lastActive: new Date(0).toISOString() };
    lib.spaces.push({ id: "p", name: "Private", icon: "", tint: "#4a4744", pinned: [], today: ["t2"], private: true });
    expect(archiveStale(lib, 1, new Date())).toEqual([]);
    archiveTabs(lib, new Date(), "p");
    expect(lib.archive).toEqual([]);
  });
});
