import { describe, expect, it } from "vitest";
import { archiveStale, emptyLibrary, LIBRARY_VERSION, readLibrary, removeItem } from "../src/shared/library";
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

describe("spaces with separate logins", () => {
  it("keeps isolated only when it is exactly true", () => {
    const raw = { version: LIBRARY_VERSION, spaces: [{ id: "a", name: "Work", isolated: true, pinned: [], today: [] }, { id: "b", name: "Home", isolated: "yes", pinned: [], today: [] }], activeSpaceId: "a", items: {}, favorites: [], archive: [] };
    const lib = readLibrary(raw);
    expect(lib.spaces.find((s) => s.id === "a")?.isolated).toBe(true);
    expect(lib.spaces.find((s) => s.id === "b")).not.toHaveProperty("isolated");
  });
});
