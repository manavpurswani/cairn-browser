import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { History, rememberable } from "../src/main/history";

const fresh = () => new History(join(mkdtempSync(join(tmpdir(), "cairn-hist-")), "history.sqlite"));

describe("history", () => {
  it("remembers web pages only, without credentials", () => {
    expect(rememberable("https://example.com/a")).toBe(true);
    expect(rememberable("about:blank")).toBe(false);
    expect(rememberable("file:///etc/passwd")).toBe(false);
    expect(rememberable("https://user:pw@example.com/")).toBe(false);
  });

  it("counts visits, keeps titles and finds by title or address", () => {
    const h = fresh();
    h.visit("https://news.site/a", "", 1000);
    h.title("https://news.site/a", "Big story");
    h.visit("https://news.site/a", "", 2000);
    h.visit("https://other.site/", "Other", 1500);
    expect(h.search("big", 5, 3000).map((r) => [r.url, r.title, r.visits])).toEqual([["https://news.site/a", "Big story", 2]]);
    expect(h.search("other.site", 5, 3000)).toHaveLength(1);
    expect(h.search("100%", 5, 3000)).toHaveLength(0);
  });

  it("clears a time range, or everything", () => {
    const h = fresh();
    h.visit("https://old.site/", "Old", 1000);
    h.visit("https://new.site/", "New", 5000);
    expect(h.clear(4000)).toBe(1);
    expect(h.list().map((r) => r.url)).toEqual(["https://old.site/"]);
    expect(h.clear()).toBe(1);
    expect(h.count()).toBe(0);
  });

  it("imports a Chromium History database", () => {
    const dir = mkdtempSync(join(tmpdir(), "cairn-chromium-"));
    const file = join(dir, "History");
    const src = new DatabaseSync(file);
    src.exec("CREATE TABLE urls (id INTEGER PRIMARY KEY, url TEXT, title TEXT, visit_count INTEGER, typed_count INTEGER, last_visit_time INTEGER, hidden INTEGER)");
    // Real Chromium timestamps: microseconds since 1601, beyond Number.MAX_SAFE_INTEGER.
    const t = (ms: number) => (BigInt(ms) + 11_644_473_600_000n) * 1000n;
    src.prepare("INSERT INTO urls (url, title, visit_count, last_visit_time, hidden) VALUES (?, ?, ?, ?, ?)").run("https://other.site/", "From another browser", 7, t(1_700_000_000_000), 0);
    src.prepare("INSERT INTO urls (url, title, visit_count, last_visit_time, hidden) VALUES (?, ?, ?, ?, ?)").run("chrome://settings", "Hidden", 1, t(1_700_000_000_000), 0);
    src.close();
    const h = fresh();
    expect(h.importChromium([file])).toBe(1);
    expect(h.list()[0]).toMatchObject({ url: "https://other.site/", title: "From another browser", visits: 7, lastVisit: 1_700_000_000_000 });
  });
});
