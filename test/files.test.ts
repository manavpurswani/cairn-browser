import { describe, expect, it } from "vitest";
import { CAPTURE_NAME, captureName, clipToPage, filesRequest, isImageName, macScreenshotDir, readDownloadRecords, SCREENSHOT_NAME } from "../src/shared/files";

describe("captures", () => {
  it("names a capture by when it was taken, and never reuses a name", () => {
    const d = new Date(2026, 11, 16, 14, 3, 22);
    expect(captureName(d, () => false)).toBe("Cairn capture 2026-12-16 at 14.03.22.png");
    const taken = new Set(["Cairn capture 2026-12-16 at 14.03.22.png"]);
    expect(captureName(d, (n) => taken.has(n))).toBe("Cairn capture 2026-12-16 at 14.03.22 (2).png");
    expect(CAPTURE_NAME.test(captureName(d, (n) => taken.has(n)))).toBe(true);
  });
  it("accepts only its own names, so nothing steps out of the folder", () => {
    expect(CAPTURE_NAME.test("../../etc/passwd")).toBe(false);
    expect(CAPTURE_NAME.test("Cairn capture 2026-12-16 at 14.03.22.png/../x")).toBe(false);
    expect(CAPTURE_NAME.test("notes.png")).toBe(false);
  });
});

describe("filesRequest", () => {
  it("reads what the sidebar asks for", () => {
    expect(filesRequest("cairn://files/capture/Cairn%20capture%202026-12-16%20at%2014.03.22.png")).toEqual({ kind: "capture", name: "Cairn capture 2026-12-16 at 14.03.22.png" });
    expect(filesRequest("cairn://files/download/12")).toEqual({ kind: "download", id: 12 });
  });
  it("refuses anything else", () => {
    expect(filesRequest("cairn://files/capture/..%2F..%2Fsecret.png")).toBeNull();
    expect(filesRequest("cairn://files/download/x")).toBeNull();
    expect(filesRequest("cairn://app/download/1")).toBeNull();
    expect(filesRequest("https://files/download/1")).toBeNull();
    expect(filesRequest("cairn://files/capture/%E0%A4%A")).toBeNull();
  });
});

describe("downloads", () => {
  it("keeps well-formed records, newest first", () => {
    const out = readDownloadRecords([
      { id: 1, name: "a.pdf", path: "/d/a.pdf", total: 10, state: "completed", at: 1 },
      { id: 2, name: "b.png", path: "/d/b.png", total: 5, state: "interrupted", at: 3 },
      { id: 3, name: "c", path: "/d/c", state: "progressing", at: 2 },
      { id: "4", name: "d", path: "/d/d", state: "completed", at: 2 },
      null,
    ]);
    expect(out.map((r) => r.id)).toEqual([2, 1]);
    expect(readDownloadRecords("nope")).toEqual([]);
  });
  it("knows a picture by its name", () => {
    expect(isImageName("photo.JPG")).toBe(true);
    expect(isImageName("/x/y/shot.png")).toBe(true);
    expect(isImageName("report.pdf")).toBe(false);
  });
});

describe("clipToPage", () => {
  const page = { x: 288, y: 0, width: 900, height: 700 };
  it("moves the box into the page's coordinates and trims what's off it", () => {
    expect(clipToPage({ x: 300, y: 50, width: 200, height: 100 }, page)).toEqual({ x: 12, y: 50, width: 200, height: 100 });
    expect(clipToPage({ x: 200, y: -10, width: 200, height: 100 }, page)).toEqual({ x: 0, y: 0, width: 112, height: 90 });
  });
  it("gives nothing for a box drawn over the sidebar only", () => {
    expect(clipToPage({ x: 10, y: 10, width: 200, height: 100 }, page)).toBeNull();
  });
});

describe("system screenshots", () => {
  it("finds the Mac's screenshot folder", () => {
    expect(macScreenshotDir(null, "/Users/a")).toBe("/Users/a/Desktop");
    expect(macScreenshotDir("The domain/default pair of (com.apple.screencapture, location) does not exist", "/Users/a")).toBe("/Users/a/Desktop");
    expect(macScreenshotDir("~/Pictures/Shots\n", "/Users/a")).toBe("/Users/a/Pictures/Shots");
    expect(macScreenshotDir("/Volumes/X/Shots/", "/Users/a")).toBe("/Volumes/X/Shots");
    expect(macScreenshotDir("relative", "/Users/a")).toBe("/Users/a/Desktop");
  });

  it("knows a screenshot by its name", () => {
    expect(SCREENSHOT_NAME.test("Screenshot 2026-12-16 at 10.02.11.png")).toBe(true);
    expect(SCREENSHOT_NAME.test("Captura de pantalla 2026-12-16 a las 10.02.11.png")).toBe(true);
    expect(SCREENSHOT_NAME.test("Screen Shot 2020-01-01 at 1.00.00 PM.png")).toBe(true);
    expect(SCREENSHOT_NAME.test("holiday.png")).toBe(false);
    expect(SCREENSHOT_NAME.test("Screenshot notes.txt")).toBe(false);
  });

  it("serves a screenshot only by its 16-hex id", () => {
    expect(filesRequest("cairn://files/shot/0123456789abcdef")).toEqual({ kind: "shot", id: "0123456789abcdef" });
    expect(filesRequest("cairn://files/shot/..%2F..%2Fetc")).toBeNull();
    expect(filesRequest("cairn://files/shot/0123")).toBeNull();
    expect(isImageName("a.tiff")).toBe(true);
  });
});
