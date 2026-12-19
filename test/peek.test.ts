import { describe, expect, it } from "vitest";
import { shouldPeek, siteOf, unwrapRedirect } from "../src/shared/peek";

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

describe("links Google sends through its redirect", () => {
  const gmail = "https://mail.google.com/mail/u/0/#inbox";
  const wrapped = "https://www.google.com/url?q=https://admissions.example.edu/apply&sa=D&source=gmail";

  it("peeks at where the link really goes", () => {
    expect(shouldPeek("pinned", "pinned", gmail, wrapped, "foreground-tab")).toBe(true);
    expect(shouldPeek("pinned", "folder", "https://docs.google.com/document/d/1", "https://www.google.com/url?url=https://news.example/a", "foreground-tab")).toBe(true);
  });

  it("opens the real address, skipping the redirect", () => {
    expect(unwrapRedirect(wrapped)).toBe("https://admissions.example.edu/apply");
  });

  it("keeps a link within Google a tab, and leaves anything else alone", () => {
    expect(shouldPeek("pinned", "pinned", gmail, "https://www.google.com/url?q=https://drive.google.com/file/1", "foreground-tab")).toBe(false);
    expect(unwrapRedirect("https://www.google.com/url?q=javascript:alert(1)")).toBe("https://www.google.com/url?q=javascript:alert(1)");
    expect(unwrapRedirect("https://evil.example/url?q=https://bank.example")).toBe("https://evil.example/url?q=https://bank.example");
    expect(unwrapRedirect("https://www.google.com/search?q=https://x.example")).toBe("https://www.google.com/search?q=https://x.example");
  });
});
