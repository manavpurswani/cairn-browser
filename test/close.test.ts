import { describe, expect, it } from "vitest";
import { nextAfterClose, touchRecent } from "../src/shared/close";
import type { CloseContext } from "../src/shared/close";

// A space "s1" with Today tabs a..e (a on top), a favorite "fav", and a tab "x" in another space.
const where: Record<string, string | null> = { a: "s1", b: "s1", c: "s1", d: "s1", e: "s1", fav: null, x: "s2" };
const ctx = (over: Partial<CloseContext>): CloseContext => ({
  closed: "c",
  space: "s1",
  spaceOf: (id) => where[id],
  usable: (id) => id in where,
  recent: [],
  earlier: [],
  list: ["a", "b", "c", "d", "e"],
  ...over,
});

describe("closing the tab on screen", () => {
  it("goes back to the tab whose link opened it (a link, window.open, target=_blank), even after you looked elsewhere", () => {
    // Opened from e, then you went to a and back to c: c closes, e shows.
    expect(nextAfterClose(ctx({ parent: "e", recent: ["c", "a", "e"] }))).toBe("e");
  });

  it("goes back to a subtab's parent", () => {
    expect(nextAfterClose(ctx({ parent: "b", recent: ["c", "d"] }))).toBe("b");
  });

  it("a fresh tab (⌘T) goes back to the tab you were on, not the top or bottom of the space", () => {
    // You were on e and opened c with ⌘T. Its neighbours are b and d, and the top of the space is a.
    expect(nextAfterClose(ctx({ recent: ["c", "e"] }))).toBe("e");
  });

  it("walks back past tabs that have closed", () => {
    // Recent: c, then b (already closed), then d.
    const usable = (id: string) => id in where && id !== "b";
    expect(nextAfterClose(ctx({ recent: ["c", "b", "d"], usable }))).toBe("d");
  });

  it("skips an opener that moved to another space, and uses the tab you were on", () => {
    expect(nextAfterClose(ctx({ parent: "x", recent: ["c", "x", "a"] }))).toBe("a");
  });

  it("skips an opener that's gone or snoozed", () => {
    const usable = (id: string) => id in where && id !== "e";
    expect(nextAfterClose(ctx({ parent: "e", recent: ["c", "d"], usable }))).toBe("d");
    expect(nextAfterClose(ctx({ parent: "gone", recent: ["c", "d"] }))).toBe("d");
  });

  it("after a restart (nothing used yet this session), goes to the tab used last before it", () => {
    expect(nextAfterClose(ctx({ recent: ["c"], earlier: ["c", "a", "e"] }))).toBe("a");
  });

  it("a favorite counts as being in every space, as opener and as the tab you were on", () => {
    expect(nextAfterClose(ctx({ parent: "fav" }))).toBe("fav");
    expect(nextAfterClose(ctx({ recent: ["c", "x", "fav", "a"] }))).toBe("fav");
  });

  it("with nothing to go back to, takes the tab below it, then the one above", () => {
    expect(nextAfterClose(ctx({}))).toBe("d");
    expect(nextAfterClose(ctx({ closed: "e" }))).toBe("d");
    const usable = (id: string) => id === "a" || id === "c";
    expect(nextAfterClose(ctx({ usable }))).toBe("a");
  });

  it("shows nothing only when no other tab is left in the space", () => {
    expect(nextAfterClose(ctx({ list: ["c"], usable: (id) => id === "c" || id === "x", recent: ["c", "x"] }))).toBeNull();
  });
});

describe("the recent list", () => {
  it("puts the tab you go to first, once, and stays short", () => {
    const r: string[] = [];
    for (const id of ["a", "b", "a", "c"]) touchRecent(r, id, 3);
    expect(r).toEqual(["c", "a", "b"]);
    touchRecent(r, "d", 3);
    expect(r).toEqual(["d", "c", "a"]);
  });
});
