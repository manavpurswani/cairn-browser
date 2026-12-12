import { describe, expect, it } from "vitest";
import { fileReadBlocked } from "../src/shared/file-guard";

describe("local file guard", () => {
  it("lets a local file open and show its own assets", () => {
    for (const t of ["mainFrame", "image", "stylesheet", "script", "font", "media"]) expect(fileReadBlocked("file:///Users/me/page.html", t)).toBe(false);
  });
  it("stops a local page reading other files", () => {
    for (const t of ["xhr", "subFrame", "object", "other", "webSocket", "ping"]) expect(fileReadBlocked("file:///etc/hosts", t)).toBe(true);
    expect(fileReadBlocked("FILE:///etc/hosts", "xhr")).toBe(true);
  });
  it("leaves the web alone", () => {
    expect(fileReadBlocked("https://example.com/a.json", "xhr")).toBe(false);
    expect(fileReadBlocked("https://example.com/", "subFrame")).toBe(false);
  });
});
