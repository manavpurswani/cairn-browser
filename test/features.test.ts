import { describe, expect, it } from "vitest";
import { cleanRoute, emptyLibrary, focusOn, mergeSynced, readLibrary, routeFor, routeMatches, scheduledSpace } from "../src/shared/library";
import type { Library, Space } from "../src/shared/library";
import { citeApa, citeMla } from "../src/shared/cite";
import { acceleratorFrom, ACCELERATOR, keyFor, showKey } from "../src/shared/shortcuts";
import { PRESETS, readSetup } from "../src/shared/setup";

const space = (id: string, extra: Partial<Space> = {}): Space => ({ id, name: id, icon: "", tint: "#d4573b", pinned: [], today: [], ...extra });

describe("link routes", () => {
  it("tidies what people type", () => {
    expect(cleanRoute("https://www.Docs.Google.com/")).toBe("docs.google.com");
    expect(cleanRoute("canvas.school.edu/courses/")).toBe("canvas.school.edu/courses");
    expect(cleanRoute("not a site")).toBeNull();
    expect(cleanRoute("localhost")).toBeNull();
  });
  it("matches subdomains and path prefixes, nothing else", () => {
    expect(routeMatches("google.com", "https://docs.google.com/x")).toBe(true);
    expect(routeMatches("google.com", "https://notgoogle.com/")).toBe(false);
    expect(routeMatches("canvas.edu/courses", "https://canvas.edu/courses/12")).toBe(true);
    expect(routeMatches("canvas.edu/courses", "https://canvas.edu/coursesx")).toBe(false);
    expect(routeMatches("canvas.edu/courses", "https://canvas.edu/")).toBe(false);
    expect(routeMatches("x.com", "mailto:a@x.com")).toBe(false);
  });
  it("picks the most specific route", () => {
    const lib = emptyLibrary();
    lib.spaces = [space("a", { routes: ["google.com"] }), space("b", { routes: ["docs.google.com"] })];
    expect(routeFor(lib, "https://docs.google.com/d/1")?.id).toBe("b");
    expect(routeFor(lib, "https://mail.google.com/")?.id).toBe("a");
    expect(routeFor(lib, "https://example.com/")).toBeNull();
  });
});

describe("timetable and focus", () => {
  const lib = emptyLibrary();
  lib.spaces = [space("bio", { schedule: [{ days: [1, 3], start: "09:00", end: "10:30" }] }), space("home")];
  it("finds the space whose slot is on", () => {
    expect(scheduledSpace(lib, new Date(2026, 11, 14, 9, 30))?.id).toBe("bio"); // Monday
    expect(scheduledSpace(lib, new Date(2026, 11, 14, 10, 30))).toBeNull();
    expect(scheduledSpace(lib, new Date(2026, 11, 15, 9, 30))).toBeNull(); // Tuesday
  });
  it("drops broken slots, routes and sizes when reading", () => {
    const read = readLibrary({ ...lib, spaces: [space("x", { schedule: [{ days: [9], start: "9", end: "10" } as never, { days: [2], start: "10:00", end: "09:00" }], routes: ["ok.com", "bad route"], textSize: 7 })] });
    expect(read.spaces[0].schedule).toBeUndefined();
    expect(read.spaces[0].routes).toEqual(["ok.com"]);
    expect(read.spaces[0].textSize).toBeUndefined();
  });
  it("focus ends on time", () => {
    const l: Library = { ...lib, focus: { spaceId: "bio", until: "2026-12-14T10:00:00Z" } };
    expect(focusOn(l, new Date("2026-12-14T09:59:00Z"))?.id).toBe("bio");
    expect(focusOn(l, new Date("2026-12-14T10:00:00Z"))).toBeNull();
  });
});

describe("sync", () => {
  it("takes spaces and pinned tabs from the other Mac, keeps this Mac's today tabs", () => {
    const local = emptyLibrary();
    local.spaces = [space("s1", { today: ["t1"] })];
    local.activeSpaceId = "s1";
    local.items = { t1: { id: "t1", kind: "tab", url: "https://a", title: "a", lastActive: "" } };
    const remote = emptyLibrary();
    remote.spaces = [space("s1", { name: "Renamed", pinned: ["p1"] }), space("s2")];
    remote.items = { p1: { id: "p1", kind: "tab", url: "https://p", title: "p", lastActive: "" } };
    const merged = mergeSynced(local, remote);
    expect(merged.spaces.map((s) => s.name)).toEqual(["Renamed", "s2"]);
    expect(merged.spaces[0].today).toEqual(["t1"]);
    expect(Object.keys(merged.items).sort()).toEqual(["p1", "t1"]);
    expect(merged.activeSpaceId).toBe("s1");
  });
});

describe("citations", () => {
  const meta = { title: "Night trains are back", site: "The Slow Line", url: "https://slow.example/trains", author: "Jane Q. Doe", published: "2026-03-04T10:00:00Z" };
  it("APA", () => {
    expect(citeApa(meta)).toBe("Doe, J. Q. (2026, March 4). Night trains are back. The Slow Line. https://slow.example/trains");
    expect(citeApa({ ...meta, author: "", published: "" })).toBe("Night trains are back. (n.d.). The Slow Line. https://slow.example/trains");
  });
  it("MLA", () => {
    expect(citeMla(meta, new Date(2026, 11, 12))).toBe('Doe, Jane Q. "Night trains are back." The Slow Line, 4 Mar. 2026, slow.example/trains. Accessed 12 Dec. 2026.');
    expect(citeMla({ ...meta, author: "https://x.com/jane" }, new Date(2026, 11, 12))).toMatch(/^"Night/);
  });
});

describe("shortcuts", () => {
  it("accepts real accelerators only", () => {
    expect(ACCELERATOR.test("CmdOrCtrl+Shift+J")).toBe(true);
    expect(ACCELERATOR.test("J")).toBe(false);
    expect(ACCELERATOR.test("F5")).toBe(true);
    expect(ACCELERATOR.test("Cmd+Alt+Down")).toBe(true);
  });
  it("records a key press, keeping the physical key under Option", () => {
    expect(acceleratorFrom({ key: "∆", code: "KeyJ", metaKey: true, ctrlKey: false, altKey: true, shiftKey: false }, true)).toBe("CmdOrCtrl+Alt+J");
    expect(acceleratorFrom({ key: "Shift", code: "ShiftLeft", metaKey: false, ctrlKey: false, altKey: false, shiftKey: true }, true)).toBeNull();
    expect(acceleratorFrom({ key: "j", code: "KeyJ", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false }, true)).toBeNull();
  });
  it("shows keys the Mac way", () => {
    expect(showKey("CmdOrCtrl+Shift+T", true)).toBe("⇧⌘T");
    expect(showKey("CmdOrCtrl+Shift+T", false)).toBe("Ctrl+Shift+T");
    expect(keyFor({ linkHints: "" }, "linkHints", true)).toBe("");
    expect(keyFor({}, "nextTab", true)).toBe("Cmd+Alt+Down");
  });
  it("Setup keeps valid keys, reports the rest", () => {
    const { setup, problems } = readSetup({ ...PRESETS.classic, keys: { linkHints: "CmdOrCtrl+K", nope: "CmdOrCtrl+P", find: "Q", reload: "CmdOrCtrl+K" } });
    expect(setup.keys).toEqual({ linkHints: "CmdOrCtrl+K" });
    expect(problems.map((p) => p.path).sort()).toEqual(["keys.find", "keys.nope", "keys.reload"]);
  });
});

describe("sync view", () => {
  it("is stable: what one Mac writes, the other writes back unchanged", async () => {
    const { syncedView } = await import("../src/shared/library");
    const a = emptyLibrary();
    a.spaces = [space("s1", { pinned: ["p1"], today: ["t1"] })];
    a.activeSpaceId = "s1";
    a.items = { p1: { id: "p1", kind: "tab", url: "https://p", title: "p", lastActive: "2026-01-01T00:00:00Z" }, t1: { id: "t1", kind: "tab", url: "https://t", title: "t", lastActive: "2026-01-02T00:00:00Z" } };
    const sent = JSON.stringify(syncedView(a));
    const b = emptyLibrary();
    const merged = mergeSynced(b, JSON.parse(sent));
    expect(JSON.stringify(syncedView(merged))).toBe(sent);
    expect(Object.keys(JSON.parse(sent).items)).toEqual(["p1"]);
  });
});

describe("citations by groups", () => {
  it("writes a group author as is", () => {
    const meta = { title: "Cairn", site: "Wikipedia", url: "https://en.wikipedia.org/wiki/Cairn", author: "Contributors to Wikimedia projects", published: "" };
    expect(citeApa(meta)).toBe("Contributors to Wikimedia projects. (n.d.). Cairn. Wikipedia. https://en.wikipedia.org/wiki/Cairn");
    expect(citeMla(meta, new Date(2026, 11, 12))).toMatch(/^Contributors to Wikimedia projects\. "Cairn\."/);
  });
});

import { moveSpace as moveSpaceFn } from "../src/shared/library";
describe("reordering spaces", () => {
  const lib = () => ({ spaces: [{ id: "p" }, { id: "s" }, { id: "w" }] }) as unknown as Parameters<typeof moveSpaceFn>[0];
  it("moves a space before or after others", () => {
    const a = lib(); expect(moveSpaceFn(a, "s", 0)).toBe(true); expect(a.spaces.map((x) => x.id)).toEqual(["s", "p", "w"]);
    const b = lib(); moveSpaceFn(b, "p", 2); expect(b.spaces.map((x) => x.id)).toEqual(["s", "w", "p"]);
  });
  it("clamps and ignores no-ops and unknown ids", () => {
    const a = lib(); expect(moveSpaceFn(a, "p", -1)).toBe(false); expect(moveSpaceFn(a, "x", 1)).toBe(false);
    moveSpaceFn(a, "w", 99); expect(a.spaces.map((x) => x.id)).toEqual(["p", "s", "w"]);
  });
});

describe("a window too narrow for the whole sidebar", () => {
  it("keeps only the rail below 800 points, and needs 840 to bring the sidebar back", async () => {
    const { narrowWindow } = await import("../src/shared/sidebar");
    expect(narrowWindow(1440, false)).toBe(false);
    expect(narrowWindow(720, false)).toBe(true); // a 1440-point screen at 200% display zoom
    expect(narrowWindow(360, false)).toBe(true); // and at 400%
    expect(narrowWindow(820, true)).toBe(true); // no flicker while dragging near the line
    expect(narrowWindow(820, false)).toBe(false);
    expect(narrowWindow(840, true)).toBe(false);
  });
});
