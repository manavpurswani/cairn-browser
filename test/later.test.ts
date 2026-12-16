import { describe, expect, it } from "vitest";
import { clock, pageKey, textFragmentUrl, videoAt } from "../src/shared/pages";
import { presetTime, validLater } from "../src/shared/later";
import { blankNotebook, isEmpty, readNotebook, readNotes, searchNotes, toMarkdown } from "../src/shared/notes";
import { DRAFT_LIMITS, fieldAllowed, readDrafts, worthKeeping } from "../src/shared/drafts";
import { fnv, FNV_JS, newBlocks, worthTelling } from "../src/shared/news";
import { nextDue, normalizeWatched, readWatches, whatChanged } from "../src/shared/watch";
import { citeChicago } from "../src/shared/cite";

describe("pages", () => {
  it("keys a page however you reached it", () => {
    expect(pageKey("https://www.Example.com/a/b/?utm_source=x&b=2&a=1#top")).toBe("example.com/a/b?a=1&b=2");
    expect(pageKey("http://example.com/a/b?a=1&b=2")).toBe("example.com/a/b?a=1&b=2");
    expect(pageKey("https://www.youtube.com/watch?v=abc&t=95s")).toBe("youtube.com/watch?v=abc");
    expect(pageKey("https://localhost:5173/")).toBe("localhost:5173/");
    expect(pageKey("file:///etc/passwd")).toBeNull();
    expect(pageKey("nonsense")).toBeNull();
  });

  it("links to a passage", () => {
    expect(textFragmentUrl("https://en.wikipedia.org/wiki/Mitosis#Phases", "  the cell  divides ")).toBe("https://en.wikipedia.org/wiki/Mitosis#:~:text=the%20cell%20divides");
    expect(textFragmentUrl("https://a.com/", "well-known, fine")).toBe("https://a.com/#:~:text=well%2Dknown%2C%20fine");
    const long = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen";
    expect(textFragmentUrl("https://a.com/x", long)).toBe("https://a.com/x#:~:text=one%20two%20three%20four%20five,fifteen%20sixteen%20seventeen%20eighteen%20nineteen");
    expect(textFragmentUrl("https://a.com/", "   ")).toBeNull();
    expect(textFragmentUrl("chrome://settings", "x")).toBeNull();
  });

  it("says and links points in a video", () => {
    expect(clock(0)).toBe("0:00");
    expect(clock(249.7)).toBe("4:09");
    expect(clock(3725)).toBe("1:02:05");
    expect(videoAt("https://www.youtube.com/watch?v=abc", 95)).toBe("https://www.youtube.com/watch?v=abc&t=95s");
    expect(videoAt("https://vimeo.com/123", 30)).toBe("https://vimeo.com/123#t=30s");
    expect(videoAt("https://a.com/video", 30)).toBe("https://a.com/video");
  });
});

describe("later", () => {
  it("knows when each preset is", () => {
    const tue = new Date(2026, 11, 15, 10, 30); // a Tuesday morning
    expect(presetTime("hour", tue)).toBe(tue.getTime() + 3_600_000);
    expect(new Date(presetTime("evening", tue)).getHours()).toBe(18);
    expect(new Date(presetTime("evening", tue)).getDate()).toBe(15);
    const late = new Date(2026, 11, 15, 17, 30);
    expect(new Date(presetTime("evening", late)).getDate()).toBe(16);
    expect(new Date(presetTime("tomorrow", tue)).getDate()).toBe(16);
    expect(new Date(presetTime("tomorrow", tue)).getHours()).toBe(9);
    const week = new Date(presetTime("week", tue));
    expect(week.getDay()).toBe(1);
    expect(week.getDate()).toBe(21);
    const monday = new Date(2026, 11, 21, 8, 0);
    expect(new Date(presetTime("week", monday)).getDate()).toBe(28);
  });

  it("takes only times ahead", () => {
    const now = Date.now();
    expect(validLater(now + 60_000, now)).toBe(true);
    expect(validLater(now - 1, now)).toBe(false);
    expect(validLater(now + 400 * 86_400_000, now)).toBe(false);
    expect(validLater("soon", now)).toBe(false);
  });
});

describe("notes", () => {
  const book = {
    id: "b1",
    title: "Mitosis",
    scope: { kind: "page", key: "en.wikipedia.org/wiki/Mitosis", url: "https://en.wikipedia.org/wiki/Mitosis" },
    created: 1,
    updated: 2,
    pages: [
      {
        id: "p1",
        title: "Phases",
        blocks: [
          { id: "a", type: "h", text: "Prophase" },
          { id: "b", type: "text", text: "Chromosomes condense." },
          { id: "c", type: "todo", text: "Draw it", done: true },
          { id: "d", type: "quote", text: "The nuclear envelope breaks down", url: "https://en.wikipedia.org/wiki/Mitosis#:~:text=x" },
          { id: "e", type: "image", capture: "Cairn capture 2026.png" },
          { id: "f", type: "time", t: 95, url: "https://www.youtube.com/watch?v=abc", text: "spindle" },
          { id: "g", type: "quote", text: "bad", url: "javascript:alert(1)" },
          { id: "h", type: "image", capture: "../../etc/passwd" },
          { id: "i", type: "nope" },
        ],
      },
    ],
  };

  it("keeps only well-formed blocks", () => {
    const read = readNotebook(book);
    expect(read?.pages[0].blocks.map((b) => b.id)).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(readNotebook({ ...book, scope: { kind: "page", key: "x", url: "file:///x" } })).toBeNull();
    expect(readNotebook({ ...book, pages: [] })).toBeNull();
    expect(readNotes({ books: [book, book, null] })).toHaveLength(1);
    expect(readNotes("junk")).toEqual([]);
  });

  it("finds notes by their words", () => {
    const books = readNotes({ books: [book] });
    expect(searchNotes(books, "chromosomes")[0]).toMatchObject({ bookId: "b1", pageId: "p1", url: "https://en.wikipedia.org/wiki/Mitosis" });
    expect(searchNotes(books, "chromosomes giraffe")).toEqual([]);
    expect(searchNotes(books, "  ")).toEqual([]);
  });

  it("writes Markdown", () => {
    const md = toMarkdown(readNotebook(book)!);
    expect(md).toContain("# Mitosis");
    expect(md).toContain("### Prophase");
    expect(md).toContain("- [x] Draw it");
    expect(md).toContain("> The nuclear envelope breaks down\n> [Source](https://en.wikipedia.org/wiki/Mitosis#:~:text=x)");
    expect(md).toContain("- [1:35](https://www.youtube.com/watch?v=abc) spindle");
  });

  it("knows an untouched notebook", () => {
    const fresh = blankNotebook({ kind: "free" }, "");
    expect(isEmpty(fresh)).toBe(true);
    fresh.pages[0].blocks.push({ id: "q", type: "quote", text: "x", url: "https://a.com" });
    expect(isEmpty(fresh)).toBe(false);
  });
});

describe("drafts", () => {
  it("keeps free text, never secrets", () => {
    expect(fieldAllowed({ tag: "TEXTAREA" })).toBe(true);
    expect(fieldAllowed({ tag: "input", type: "text", name: "subject" })).toBe(true);
    expect(fieldAllowed({ tag: "input", type: "password" })).toBe(false);
    expect(fieldAllowed({ tag: "input", type: "email" })).toBe(false);
    expect(fieldAllowed({ tag: "input", type: "text", autocomplete: "cc-number" })).toBe(false);
    expect(fieldAllowed({ tag: "input", type: "text", name: "otp_code" })).toBe(false);
    expect(fieldAllowed({ tag: "textarea", label: "Recovery passphrase" })).toBe(false);
    expect(fieldAllowed({ tag: "div", editable: true })).toBe(true);
    expect(fieldAllowed({ tag: "div" })).toBe(false);
  });

  it("keeps a few words, not a stray letter", () => {
    expect(worthKeeping("hi")).toBe(false);
    expect(worthKeeping("I think that mitosis")).toBe(true);
    expect(worthKeeping("supercalifragilistic!!")).toBe(true);
  });

  it("forgets drafts after a week", () => {
    const now = Date.now();
    const d = (at: number) => ({ key: "a.com/", url: "https://a.com/", field: "#x", label: "", text: "some words here now", at });
    expect(readDrafts([d(now - 1000), d(now - (DRAFT_LIMITS.days + 1) * 86_400_000), { junk: 1 }], now)).toHaveLength(1);
  });
});

describe("what's new", () => {
  it("hashes the same inside pages as here", () => {
    const inPage = new Function(`return ${FNV_JS}`)() as (s: string) => string;
    for (const s of ["", "a", "Chromosomes condense.", "ñandú 🐦"]) expect(inPage(s)).toBe(fnv(s));
  });

  it("tells you only about a few new things", () => {
    expect(newBlocks(["a", "b", "c"], ["a", "x", "b", "y"])).toEqual(["x", "y"]);
    expect(worthTelling(1, 20)).toBe(true);
    expect(worthTelling(0, 20)).toBe(false);
    expect(worthTelling(15, 20)).toBe(false);
    expect(worthTelling(2, 3)).toBe(false);
  });
});

describe("watching", () => {
  it("ignores the parts that change on their own", () => {
    expect(normalizeWatched("Grade: A  (updated 3 minutes ago)  at 10:42 PM")).toBe(normalizeWatched("Grade: A (updated 5 minutes ago) at 11:01 PM"));
    expect(normalizeWatched("Grade: A")).not.toBe(normalizeWatched("Grade: B"));
  });

  it("says what changed", () => {
    expect(whatChanged("Biology quiz grade pending", "Biology quiz grade 94 out of 100")).toBe("94 out of 100");
    expect(whatChanged("In stock: no", "In stock: yes")).toBe("yes");
  });

  it("reads watches and picks the next one due", () => {
    const now = Date.now();
    const list = readWatches([
      { id: "a", url: "https://a.com", account: "main", selector: null, every: 30, checkedAt: now - 40 * 60_000 },
      { id: "b", url: "https://b.com", account: "main", every: 30, checkedAt: now - 60 * 60_000 },
      { id: "c", url: "https://c.com", account: "main", every: 60, checkedAt: now - 10 * 60_000 },
      { id: "d", url: "ftp://d.com", account: "main" },
    ]);
    expect(list.map((w) => w.id)).toEqual(["a", "b", "c"]);
    expect(nextDue(list, now)?.id).toBe("b");
    expect(nextDue(list.slice(2), now)).toBeNull();
  });
});

describe("Chicago", () => {
  it("cites a page", () => {
    const meta = { title: "Mitosis", site: "Wikipedia", url: "https://en.wikipedia.org/wiki/Mitosis", author: "Jane Doe", published: "2024-03-05" };
    expect(citeChicago(meta, new Date(2026, 11, 16))).toBe('Doe, Jane. "Mitosis." Wikipedia. March 5, 2024. https://en.wikipedia.org/wiki/Mitosis.');
    expect(citeChicago({ ...meta, author: "", published: "" }, new Date(2026, 11, 16))).toBe('"Mitosis." Wikipedia. Accessed December 16, 2026. https://en.wikipedia.org/wiki/Mitosis.');
  });
});

describe("what syncs and what stays on this computer", () => {
  it("keeps reminders and snoozes out of the synced file, and keeps this computer's own on merge", async () => {
    const { emptyLibrary, mergeSynced, syncedView } = await import("../src/shared/library");
    const a = emptyLibrary();
    a.spaces[0].pinned = ["p1"];
    a.items = { p1: { id: "p1", kind: "tab", url: "https://p.example", title: "p", lastActive: "2026-01-01T00:00:00Z", remindAt: 1_900_000_000_000, snoozeUntil: 1_900_000_000_000 } };
    const out = syncedView(a);
    expect(out.items.p1).not.toHaveProperty("remindAt");
    expect(out.items.p1).not.toHaveProperty("snoozeUntil");
    // The other computer's copy has no reminder; this one keeps its own.
    const merged = mergeSynced(a, JSON.parse(JSON.stringify(out)));
    expect(merged.items.p1).toMatchObject({ remindAt: 1_900_000_000_000, snoozeUntil: 1_900_000_000_000 });
    // A remote that somehow carries one doesn't set it here.
    const b = emptyLibrary();
    const merged2 = mergeSynced(b, { ...out, items: { p1: { ...out.items.p1, remindSpace: true } as never } });
    expect(merged2.items.p1).not.toHaveProperty("remindSpace");
  });

  it("syncs tabs sent to the phone, from both sides, newest first, and drops old or unsafe ones", async () => {
    const { emptyLibrary, mergeSynced, readSent, syncedView } = await import("../src/shared/library");
    const now = Date.now();
    expect(readSent([{ url: "javascript:alert(1)", title: "x", at: now }, { url: "https://old.example", title: "", at: now - 8 * 86_400_000 }, { url: "https://a.example", title: "A", at: now }, "nope"], now)).toEqual([{ url: "https://a.example", title: "A", at: now }]);
    const local = emptyLibrary();
    local.sent = [{ url: "https://mine.example", title: "mine", at: now - 1000 }];
    const remote = syncedView(emptyLibrary());
    remote.sent = [{ url: "https://theirs.example", title: "theirs", at: now }];
    expect(mergeSynced(local, remote).sent?.map((s) => s.url)).toEqual(["https://theirs.example", "https://mine.example"]);
    expect(syncedView(local).sent?.[0].url).toBe("https://mine.example");
  });
});

describe("notes as a printable page", () => {
  it("escapes everything and only takes PNG data for pictures", async () => {
    const { notesHtml } = await import("../src/shared/notes");
    const book = {
      id: "n1",
      title: "<script>alert(1)</script>",
      scope: { kind: "page" as const, key: "x", url: "javascript:alert(1)" },
      created: 0,
      updated: 0,
      pages: [
        {
          id: "p1",
          title: "",
          blocks: [
            { id: "b1", type: "text" as const, text: '<img src=x onerror="alert(1)">' },
            { id: "b2", type: "quote" as const, text: "q", url: "javascript:alert(1)" },
            { id: "b3", type: "image" as const, capture: "a.png" },
            { id: "b4", type: "image" as const, capture: "b.png" },
          ],
        },
      ],
    };
    const html = notesHtml(book, (n) => (n === "a.png" ? "data:image/png;base64,AAAA" : "https://evil.example/x.png"));
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain('href="javascript');
    expect(html).toContain('<img src="data:image/png;base64,AAAA"');
    expect(html).not.toContain("evil.example");
    expect(html).toContain("default-src 'none'");
  });
});

describe("Clear", () => {
  it("leaves snoozed tabs and tabs with a reminder in Today", async () => {
    const { archiveTabs, emptyLibrary } = await import("../src/shared/library");
    const lib = emptyLibrary();
    const s = lib.spaces[0];
    s.today = ["a", "b", "c"];
    const tab = (id: string, extra = {}) => ({ id, kind: "tab" as const, url: `https://${id}.example`, title: id, lastActive: "2026-01-01T00:00:00Z", ...extra });
    lib.items = { a: tab("a"), b: tab("b", { snoozeUntil: 1_900_000_000_000 }), c: tab("c", { remindAt: 1_900_000_000_000 }) };
    expect(archiveTabs(lib, new Date(), s.id)).toEqual(["a"]);
    expect(s.today).toEqual(["b", "c"]);
    expect(lib.archive.map((x) => x.title)).toEqual(["a"]);
  });
});
