import { describe, expect, it } from "vitest";
import { archiveIn, descendants, fading, slotEnd, stackLabel, stackTabs, tabTree, unreadCount } from "../src/shared/sidebar";
import type { Item, Library, Space } from "../src/shared/library";

const tab = (id: string, url: string, title = id, parent?: string): Item => ({ id, kind: "tab", url, title, lastActive: "2026-12-16T10:00:00.000Z", ...(parent ? { parent } : {}) });

function lib(items: Item[], space: Partial<Space>): { library: Library; space: Space } {
  const s: Space = { id: "s1", name: "School", icon: "", tint: "#2f6fdf", pinned: [], today: [], ...space };
  const library = { version: 1, activeSpaceId: "s1", favorites: [], items: Object.fromEntries(items.map((i) => [i.id, i])), archive: [], accounts: [], spaces: [s] } as unknown as Library;
  return { library, space: s };
}

describe("tabTree", () => {
  it("puts a link's tab under the tab it came from, pinned or today", () => {
    const { library, space } = lib(
      [tab("pin", "https://app.schoology.com"), tab("a", "https://docs.google.com/1", "a", "pin"), tab("b", "https://x.org", "b", "a"), tab("c", "https://y.org")],
      { pinned: ["pin"], today: ["b", "a", "c"] },
    );
    const { top, children } = tabTree(library, space);
    expect(top).toEqual(["c"]);
    expect(children.get("pin")).toEqual(["a"]);
    expect(children.get("a")).toEqual(["b"]);
    expect(descendants(children, "pin")).toEqual(["a", "b"]);
  });
  it("finds parents inside pinned folders", () => {
    const folder: Item = { id: "f", kind: "folder", name: "Class", children: ["pin"], open: true };
    const { library, space } = lib([folder, tab("pin", "https://a.com"), tab("a", "https://b.com", "a", "pin")], { pinned: ["f"], today: ["a"] });
    expect(tabTree(library, space).children.get("pin")).toEqual(["a"]);
  });
  it("leaves a tab at the top when its parent is gone or loops back to it", () => {
    const { library, space } = lib([tab("a", "https://a.com", "a", "gone"), tab("b", "https://b.com", "b", "c"), tab("c", "https://c.com", "c", "b"), tab("d", "https://d.com", "d", "d")], { today: ["a", "b", "c", "d"] });
    expect(tabTree(library, space).top).toEqual(["a", "b", "c", "d"]);
  });
});

describe("stackTabs", () => {
  const items = Object.fromEntries(
    [tab("d1", "https://docs.google.com/1", "Essay - Google Docs"), tab("x", "https://news.example.org"), tab("d2", "https://docs.google.com/2", "Notes - Google Docs"), tab("d3", "https://docs.google.com/3", "Lab - Google Docs"), tab("y", "https://www.example.com"), tab("z", "https://example.com/b")].map((i) => [i.id, i]),
  );
  const title = (id: string) => (items[id] as { title: string }).title;
  const url = (id: string) => (items[id] as { url: string }).url;
  it("gathers three or more tabs from one site where the first one was", () => {
    const out = stackTabs(["d1", "x", "d2", "d3", "y", "z"], items, title, url, () => false);
    expect(out).toEqual([
      { kind: "stack", key: "stack:docs.google.com", ids: ["d1", "d2", "d3"], label: "Google Docs" },
      { kind: "tab", id: "x" },
      { kind: "tab", id: "y" },
      { kind: "tab", id: "z" },
    ]);
  });
  it("keeps tabs with children out of stacks", () => {
    const out = stackTabs(["d1", "d2", "d3"], items, title, url, (id) => id === "d2");
    expect(out.map((e) => e.kind)).toEqual(["tab", "tab", "tab"]);
  });
  it("names a stack by its titles' shared ending, or its address", () => {
    expect(stackLabel(["Inbox (3) - Gmail", "Draft - Gmail"], "mail.google.com")).toBe("Gmail");
    expect(stackLabel(["Report", "Other thing"], "docs.example.com")).toBe("docs.example.com");
    expect(stackLabel(["Gmail", "Gmail"], "mail.google.com")).toBe("mail.google.com");
  });
});

describe("unreadCount", () => {
  it("reads the count sites put in their titles", () => {
    expect(unreadCount("Inbox (3) - me@school.edu - Gmail")).toBe(3);
    expect(unreadCount("(12) Discord | #general")).toBe(12);
    expect(unreadCount("(99+) Messages")).toBe(99);
    expect(unreadCount("Inbox - Gmail")).toBeNull();
    expect(unreadCount("(0) Nothing")).toBeNull();
    expect(unreadCount(undefined)).toBeNull();
  });
});

describe("archive timing", () => {
  const last = "2026-12-16T00:00:00.000Z";
  const at = (h: number) => Date.parse(last) + h * 3_600_000;
  it("counts down to the archive and fades near the end", () => {
    expect(archiveIn(last, 12, at(10))).toBe(2 * 3_600_000);
    expect(fading(archiveIn(last, 12, at(9)), 12)).toBe(false);
    expect(fading(archiveIn(last, 12, at(10)), 12)).toBe(true);
    expect(fading(archiveIn(last, 6, at(4)), 6)).toBe(false);
    expect(fading(archiveIn(last, 6, at(4.6)), 6)).toBe(true);
  });
  it("never fades when nothing is archived", () => {
    expect(archiveIn(last, 0, at(100))).toBeNull();
    expect(fading(null, 0)).toBe(false);
  });
});

describe("slotEnd", () => {
  const space = { id: "s", name: "School", icon: "", tint: "#000000", pinned: [], today: [], schedule: [{ days: [1, 2, 3, 4, 5], start: "08:30", end: "15:00" }] } as Space;
  it("says when the slot that's on ends", () => {
    expect(slotEnd(space, new Date(2026, 11, 16, 10, 0))).toBe("15:00");
    expect(slotEnd(space, new Date(2026, 11, 16, 15, 0))).toBeNull();
    expect(slotEnd(space, new Date(2026, 11, 19, 10, 0))).toBeNull();
  });
});
