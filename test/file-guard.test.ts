import { describe, expect, it } from "vitest";
import { fileGuard } from "../src/shared/file-guard";

const PAGE = "file:///Users/me/Downloads/report/page.html";

describe("local file guard", () => {
  it("lets a local file open and show its own folder's assets", () => {
    expect(fileGuard(PAGE, "mainFrame", undefined)).toBe("allow");
    for (const t of ["image", "stylesheet", "script", "font", "media"]) {
      expect(fileGuard("file:///Users/me/Downloads/report/img/a.png", t, PAGE)).toBe("allow");
      expect(fileGuard("file:///Users/me/Downloads/report/b.css", t, PAGE)).toBe("allow");
    }
  });
  it("stops a local page reading files outside its folder", () => {
    for (const t of ["image", "media", "script"]) {
      expect(fileGuard("file:///Users/me/Pictures/private.png", t, PAGE)).toBe("cancel");
      expect(fileGuard("file:///Users/me/Downloads/report/../../Pictures/p.png", t, PAGE)).toBe("cancel");
      expect(fileGuard("file:///Users/me/Downloads/report%2F..%2F..%2Fp.png", t, PAGE)).toBe("cancel");
    }
  });
  it("stops a local page reading other files at all with fetch, frames or plugins", () => {
    for (const t of ["xhr", "subFrame", "object", "other", "webSocket", "ping"]) expect(fileGuard("file:///etc/hosts", t, PAGE)).toBe("cancel");
    expect(fileGuard("FILE:///etc/hosts", "xhr", undefined)).toBe("cancel");
  });
  it("keeps a local page from reading websites past their rules", () => {
    for (const t of ["xhr", "subFrame", "webSocket", "object", "ping", "other"]) expect(fileGuard("https://mail.example.com/inbox", t, PAGE)).toBe("cancel");
    for (const t of ["image", "script", "stylesheet", "font", "media"]) expect(fileGuard("https://cdn.example.com/x", t, PAGE)).toBe("anonymous");
    expect(fileGuard("https://example.com/", "mainFrame", PAGE)).toBe("allow");
  });
  it("leaves the web alone", () => {
    expect(fileGuard("https://example.com/a.json", "xhr", "https://example.com/")).toBe("allow");
    expect(fileGuard("https://example.com/", "subFrame", undefined)).toBe("allow");
  });
});
