import { describe, expect, it } from "vitest";
import { dropRect, insertPane, paneRects, panes, readSplit, removePane, sideAt } from "../src/shared/split";

describe("split view", () => {
  it("splits the tab on screen to whichever side a tab is dropped", () => {
    expect(insertPane(null, "a", "b", "right")).toEqual({ dir: "row", a: { tab: "a" }, b: { tab: "b" } });
    expect(insertPane(null, "a", "b", "left")).toEqual({ dir: "row", a: { tab: "b" }, b: { tab: "a" } });
    expect(insertPane(null, "a", "b", "top")).toEqual({ dir: "column", a: { tab: "b" }, b: { tab: "a" } });
    expect(insertPane(null, "a", "b", "bottom")).toEqual({ dir: "column", a: { tab: "a" }, b: { tab: "b" } });
  });

  it("splits one pane further, up to four", () => {
    let s = insertPane(null, "a", "b", "right");
    s = insertPane(s, "b", "c", "bottom");
    expect(panes(s)).toEqual(["a", "b", "c"]);
    s = insertPane(s, "a", "d", "top");
    expect(panes(s)).toEqual(["d", "a", "b", "c"]);
    expect(insertPane(s, "a", "e", "left")).toBe(s);
  });

  it("moves a tab that's already in the split", () => {
    let s = insertPane(null, "a", "b", "right");
    s = insertPane(s, "a", "b", "bottom");
    expect(s).toEqual({ dir: "column", a: { tab: "a" }, b: { tab: "b" } });
  });

  it("ignores drops on a tab that isn't on screen, or on itself", () => {
    const s = insertPane(null, "a", "b", "right");
    expect(insertPane(s, "z", "c", "left")).toBe(s);
    expect(insertPane(s, "a", "a", "left")).toBe(s);
  });

  it("closes the gap when a tab leaves, and ends the split at one tab", () => {
    let s = insertPane(insertPane(null, "a", "b", "right"), "b", "c", "bottom");
    s = removePane(s, "b");
    expect(s).toEqual({ dir: "row", a: { tab: "a" }, b: { tab: "c" } });
    expect(removePane(s, "c")).toBeNull();
  });

  it("lays panes out with gaps", () => {
    const s = insertPane(insertPane(null, "a", "b", "right"), "b", "c", "bottom")!;
    const r = paneRects(s, { x: 0, y: 0, width: 210, height: 110 }, 10);
    expect(r.get("a")).toEqual({ x: 0, y: 0, width: 100, height: 110 });
    expect(r.get("b")).toEqual({ x: 110, y: 0, width: 100, height: 50 });
    expect(r.get("c")).toEqual({ x: 110, y: 60, width: 100, height: 50 });
  });

  it("finds the nearest side and the half it would take", () => {
    const r = { x: 0, y: 0, width: 200, height: 100 };
    expect(sideAt(r, 20, 50)).toBe("left");
    expect(sideAt(r, 190, 50)).toBe("right");
    expect(sideAt(r, 100, 5)).toBe("top");
    expect(sideAt(r, 100, 95)).toBe("bottom");
    expect(dropRect(r, "bottom", 0)).toEqual({ x: 0, y: 50, width: 200, height: 50 });
  });

  it("reads back only well-formed splits", () => {
    expect(readSplit({ dir: "row", a: { tab: "a" }, b: { tab: "b" } })).not.toBeNull();
    expect(readSplit({ tab: "a" })).toBeNull();
    expect(readSplit({ dir: "row", a: { tab: "a" }, b: { tab: "a" } })).toBeNull();
    expect(readSplit({ dir: "diagonal", a: { tab: "a" }, b: { tab: "b" } })).toBeNull();
  });
});
