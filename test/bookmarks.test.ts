import { describe, expect, it } from "vitest";
import { bookmarksToImport, chromiumBookmarkRoots, MAX_BOOKMARKS, safariBookmarkRoots } from "../src/shared/bookmarks";

const labels = { other: "Other bookmarks", mobile: "Mobile bookmarks" };

describe("bookmarks from other browsers", () => {
  it("reads a Chrome-family Bookmarks file: bar on top, other and mobile as folders", () => {
    const file = {
      roots: {
        bookmark_bar: { children: [{ type: "url", name: "News", url: "https://news.site/" }, { type: "folder", name: "Work", children: [{ type: "url", name: "Docs", url: "https://docs.site/" }] }] },
        other: { children: [{ type: "url", name: "Later", url: "https://later.site/" }] },
        synced: { children: [] },
      },
    };
    const roots = chromiumBookmarkRoots(file, labels);
    expect(roots.map((r) => r.title)).toEqual(["News", "Work", "Other bookmarks"]);
    const r = bookmarksToImport("Chrome", roots);
    expect(r.counts).toEqual({ spaces: 1, pinned: 3, today: 0, favorites: 0, folders: 2 });
    expect(r.spaces[0].name).toBe("Chrome");
    const folder = r.items[r.spaces[0].pinned[1]];
    expect(folder).toMatchObject({ kind: "folder", name: "Work", open: false });
  });

  it("skips anything that isn't a web page, and empty folders", () => {
    const r = bookmarksToImport("X", [{ title: "js", url: "javascript:alert(1)" }, { title: "file", url: "file:///etc/hosts" }, { title: "Empty", children: [] }, { title: "ok", url: "http://ok.site/" }]);
    expect(Object.values(r.items).map((i) => (i.kind === "tab" ? i.url : i.name))).toEqual(["http://ok.site/"]);
  });

  it("stops at the bookmark cap", () => {
    const many = Array.from({ length: MAX_BOOKMARKS + 50 }, (_, i) => ({ title: `b${i}`, url: `https://b${i}.site/` }));
    expect(bookmarksToImport("X", many).counts.pinned).toBe(MAX_BOOKMARKS);
  });

  it("reads Safari's bookmarks: favorites bar on top, Reading List left out", () => {
    const leaf = (title: string, url: string) => ({ WebBookmarkType: "WebBookmarkTypeLeaf", URLString: url, URIDictionary: { title } });
    const list = (title: string, children: unknown[]) => ({ WebBookmarkType: "WebBookmarkTypeList", Title: title, Children: children });
    const plist = list("", [list("BookmarksBar", [leaf("Bar", "https://bar.site/")]), list("BookmarksMenu", [leaf("Menu", "https://menu.site/")]), list("com.apple.ReadingList", [leaf("Read", "https://read.site/")]), list("Trips", [leaf("Trip", "https://trip.site/")])]);
    expect(safariBookmarkRoots(plist).map((n) => n.title)).toEqual(["Bar", "Menu", "Trips"]);
  });
});

describe("bookmarks from several profiles", () => {
  it("brings each address over once, and drops folders left empty", () => {
    const profile = [{ title: "Work", children: [{ title: "Docs", url: "https://docs.site/" }] }, { title: "News", url: "https://news.site/" }];
    const r = bookmarksToImport("Vivaldi", [...profile, ...profile]);
    expect(r.counts).toMatchObject({ pinned: 2, folders: 1 });
    expect(r.spaces[0].pinned).toHaveLength(2);
  });
});
