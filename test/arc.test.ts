import { describe, expect, it } from "vitest";
import { parseArcMarkdown, parseArcSidebar } from "../src/shared/arc";

/** Synthetic file in Arc's shape: flat [key, value] arrays, tagged keys, a split view, a folder, a cycle. */
function fixture() {
  const items = [
    "pinRoot", { id: "pinRoot", childrenIds: ["t1", "f1"], data: { itemContainer: {} } },
    "t1", { id: "t1", title: null, parentID: "pinRoot", childrenIds: [], data: { tab: { savedURL: "https://mail.example.com/", savedTitle: "Mail" } } },
    "f1", { id: "f1", title: "Reading", parentID: "pinRoot", childrenIds: ["t2", "bad"], data: { list: {} } },
    "t2", { id: "t2", title: "My docs", parentID: "f1", childrenIds: [], data: { tab: { savedURL: "https://docs.example.com/", savedTitle: "Docs home" } } },
    "bad", { id: "bad", title: null, parentID: "f1", childrenIds: [], data: { tab: { savedURL: "javascript:alert(1)", savedTitle: "x" } } },
    "todayRoot", { id: "todayRoot", childrenIds: [], data: { itemContainer: {} } },
    // No childrenIds: children are found by parentID.
    "split", { id: "split", parentID: "todayRoot", data: { splitView: {} } },
    "s1", { id: "s1", parentID: "split", data: { tab: { savedURL: "https://a.example.com/", savedTitle: "A" } } },
    "s2", { id: "s2", parentID: "split", data: { tab: { savedURL: "https://b.example.com/", savedTitle: "B" } } },
    "loop", { id: "loop", parentID: "todayRoot", childrenIds: ["loop"], data: { list: {} } },
    "favRoot", { id: "favRoot", childrenIds: ["fa", "fb"], data: { itemContainer: {} } },
    "fa", { id: "fa", data: { tab: { savedURL: "https://cal.example.com/", savedTitle: "Calendar" } } },
    "fb", { id: "fb", data: { tab: { savedURL: "https://cal.example.com/", savedTitle: "Calendar again" } } },
    "space2Pinned", { id: "space2Pinned", childrenIds: ["w1"], data: { itemContainer: {} } },
    "w1", { id: "w1", data: { tab: { savedURL: "https://work.example.com/", savedTitle: "Work tool" } } },
  ];
  const spaces = [
    "sp1",
    {
      id: "sp1",
      title: "",
      containerIDs: [{ pinned: {} }, "pinRoot", { unpinned: {} }, "todayRoot"],
      customInfo: { iconType: { emoji_v2: "🔥" }, windowTheme: { primaryColorPalette: { midTone: { red: 1.2, green: 0.5, blue: -0.1 } } } },
      profile: { default: {} },
    },
    "sp2",
    { id: "sp2", title: "Work", newContainerIDs: ["pinned", "space2Pinned"], profile: { custom: { _0: { directoryBasename: "Profile 1" } } } },
  ];
  return {
    sidebar: {
      containers: [
        { littleBrowser: {} }, { spaces: [], items: [] },
        { global: {} }, { spaces, items, topAppsContainerIDs: [{ default: {} }, "favRoot"] },
      ],
    },
  };
}

describe("parseArcSidebar", () => {
  it("reads spaces, pinned folders, today tabs and favorites", () => {
    const r = parseArcSidebar(fixture());
    expect(r.spaces.map((s) => s.name)).toEqual(["Personal", "Work"]);
    const [first, work] = r.spaces;
    expect(first.icon).toBe("🔥");
    expect(first.tint).toBe("#ff8000");

    const pinned = first.pinned.map((id) => r.items[id]);
    expect(pinned[0]).toMatchObject({ kind: "tab", url: "https://mail.example.com/", title: "Mail" });
    expect(pinned[1]).toMatchObject({ kind: "folder", name: "Reading" });
    const folder = pinned[1];
    if (folder.kind !== "folder") throw new Error("expected folder");
    // javascript: URLs are dropped; renamed tabs keep the custom name.
    expect(folder.children.map((id) => r.items[id])).toEqual([expect.objectContaining({ url: "https://docs.example.com/", title: "My docs", rename: "My docs" })]);

    // The split view flattens into its two tabs; the self-referencing folder doesn't hang.
    const today = first.today.map((id) => r.items[id]);
    expect(today.filter((i) => i.kind === "tab").map((i) => (i.kind === "tab" ? i.url : ""))).toEqual(["https://a.example.com/", "https://b.example.com/"]);

    expect(work.pinned.map((id) => r.items[id])).toEqual([expect.objectContaining({ url: "https://work.example.com/" })]);
    // Duplicate favorites collapse to one.
    expect(r.favorites.map((id) => r.items[id])).toEqual([expect.objectContaining({ url: "https://cal.example.com/" })]);
    expect(r.counts).toMatchObject({ spaces: 2, favorites: 1, pinned: 3, today: 2 });
  });

  it("rejects files that aren't Arc's sidebar", () => {
    expect(() => parseArcSidebar({ hello: 1 })).toThrow();
    expect(() => parseArcSidebar(null)).toThrow();
  });
});

describe("parseArcMarkdown", () => {
  it("reads Arc's Markdown export into one space per heading", () => {
    const md = "# Arc Data Export\n\n## Personal\n- [Mail](https://mail.example.com/)\n  - [Docs](https://docs.example.com/)\n\n## Work\n- [Tool](https://work.example.com/) and [bad](javascript:x)\n";
    const r = parseArcMarkdown(md);
    expect(r.spaces.map((s) => [s.name, s.pinned.length])).toEqual([["Personal", 2], ["Work", 1]]);
  });
  it("reads a plain list of addresses, like Arc Search's exported open tabs", () => {
    const r = parseArcMarkdown("https://news.example.com/a\nhttps://shop.example.com/b, \nnot a link\njavascript:alert(1)\n");
    expect(r.spaces).toHaveLength(1);
    expect(r.spaces[0].pinned.map((id) => r.items[id])).toEqual([expect.objectContaining({ url: "https://news.example.com/a" }), expect.objectContaining({ url: "https://shop.example.com/b" })]);
  });
  it("fails clearly on a file with no links", () => {
    expect(() => parseArcMarkdown("just text")).toThrow(/No links/);
  });
});

describe("Arc profiles", () => {
  it("reads which profile a space used", async () => {
    const { profileOf } = await import("../src/shared/arc");
    expect(profileOf({ profile: { default: true } })).toBe("default");
    expect(profileOf({ profile: { custom: { _0: { directoryBasename: "Profile 1", machineID: "x" } } } })).toBe("Profile 1");
    expect(profileOf({})).toBe("default");
  });
});
