import { describe, expect, it } from "vitest";
import { shouldPeek, siteOf } from "../src/shared/peek";

describe("siteOf", () => {
  it("takes the part of the host a site owns", () => {
    expect(siteOf("https://mail.google.com/mail/u/0")).toBe("google.com");
    expect(siteOf("https://ael.schoology.com/home")).toBe("schoology.com");
    expect(siteOf("https://www.bbc.co.uk/news")).toBe("bbc.co.uk");
    expect(siteOf("https://example.com.au")).toBe("example.com.au");
    expect(siteOf("http://localhost:3000/")).toBe("localhost");
    expect(siteOf("http://192.168.1.4/")).toBe("192.168.1.4");
  });
  it("has no site for other schemes or junk", () => {
    expect(siteOf("file:///etc/hosts")).toBeNull();
    expect(siteOf("about:blank")).toBeNull();
    expect(siteOf("not a url")).toBeNull();
  });
});

describe("shouldPeek", () => {
  const gmail = "https://mail.google.com/mail/u/0";
  it("peeks at a pinned tab's or favorite's link to another site", () => {
    expect(shouldPeek("pinned", "pinned", gmail, "https://news.example.org/a", "foreground-tab")).toBe(true);
    expect(shouldPeek("pinned", "favorites", gmail, "https://news.example.org/a", "foreground-tab")).toBe(true);
    expect(shouldPeek("pinned", "folder", gmail, "https://news.example.org/a", "foreground-tab")).toBe(true);
  });
  it("leaves today tabs alone unless set to any tab", () => {
    expect(shouldPeek("pinned", "today", gmail, "https://news.example.org/a", "foreground-tab")).toBe(false);
    expect(shouldPeek("always", "today", gmail, "https://news.example.org/a", "foreground-tab")).toBe(true);
  });
  it("keeps same-site links, background tabs and the off setting as tabs", () => {
    expect(shouldPeek("always", "pinned", gmail, "https://docs.google.com/x", "foreground-tab")).toBe(false);
    expect(shouldPeek("always", "pinned", gmail, "https://news.example.org/a", "background-tab")).toBe(false);
    expect(shouldPeek("always", "pinned", gmail, "https://news.example.org/a", "new-window")).toBe(false);
    expect(shouldPeek("off", "pinned", gmail, "https://news.example.org/a", "foreground-tab")).toBe(false);
    expect(shouldPeek("always", "pinned", gmail, "about:blank", "foreground-tab")).toBe(false);
  });
});
