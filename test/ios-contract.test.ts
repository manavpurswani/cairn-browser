/**
 * The iPhone app reads the two files this Mac app writes to iCloud Drive/Cairn. This test
 * writes, from the real code, the fixtures its Swift tests (ios/CairnKit) read, and fails
 * when they're out of date, so a change to either format can't slip past the phone.
 *
 * Out of date after a deliberate format change? Regenerate, then run the Swift tests:
 *   UPDATE_FIXTURES=1 npx vitest run test/ios-contract.test.ts
 *   cd ios/CairnKit && swift test
 * and add a note to docs/mobile.md.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LIBRARY_VERSION, readLibrary, routeFor, scheduledSpace, syncedView, type Library } from "../src/shared/library";
import { citeApa, citeMla, type PageMeta } from "../src/shared/cite";
import { PAGE_META } from "../src/main/page-scripts";
import { createRequire } from "node:module";
import { PRESETS, readSetup, resolveInput, serializeSetup, SETUP_VERSION, type Setup } from "../src/shared/setup";

const DIR = join(__dirname, "..", "ios", "CairnKit", "Tests", "CairnKitTests", "Fixtures");
/** Scripts the phone runs in pages, the same text the Mac runs. */
const SCRIPTS = join(__dirname, "..", "ios", "Cairn", "Scripts");
const update = process.env.UPDATE_FIXTURES === "1";

function fixture(name: string, text: string, dir = DIR): void {
  const path = join(dir, name);
  if (update) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(path, text);
    return;
  }
  expect(existsSync(path), `${name} is missing: run with UPDATE_FIXTURES=1`).toBe(true);
  expect(readFileSync(path, "utf8"), `${name} is out of date: run with UPDATE_FIXTURES=1, then swift test in ios/CairnKit`).toBe(text);
}

const json = (v: unknown) => `${JSON.stringify(v, null, 1)}\n`;

/** A library with everything the phone cares about: emoji and letter icons, an account, a nested folder, a private space. */
function richLibrary(): Library {
  const tab = (id: string, url: string, title: string, extra: object = {}) => ({ id, kind: "tab" as const, url, title, lastActive: "2026-12-01T10:00:00.000Z", ...extra });
  return {
    version: LIBRARY_VERSION,
    activeSpaceId: "space_school",
    favorites: ["fav_mail", "fav_cal"],
    archive: [{ url: "https://old.example", title: "Old", spaceName: "Personal", archivedAt: "2026-11-30T00:00:00.000Z" }],
    accounts: [
      { id: "main", name: "Me", partition: "persist:cairn", email: "me@example.com" },
      { id: "acct_school", name: "School", partition: "persist:cairn-account-school", email: "student@school.example", forgetOnQuit: true },
    ],
    spaces: [
      { id: "space_personal", name: "Personal", icon: "", tint: "#d4573b", pinned: ["pin_news", "folder_read"], today: ["today_a"], routes: ["news.example.org/world"], schedule: [{ days: [0, 6], start: "10:00", end: "12:00" }] },
      { id: "space_school", name: "School", icon: "📚", tint: "#2f6fdf", pinned: ["pin_canvas"], today: [], account: "acct_school", routes: ["canvas.school.example", "docs.example.com/a/school"], schedule: [{ days: [1, 2, 3, 4, 5], start: "08:30", end: "15:00" }, { days: [3], start: "18:00", end: "19:30" }], textSize: 1.1 },
      { id: "space_secret", name: "Private", icon: "🕶️", tint: "#6b6f78", pinned: ["pin_secret"], today: [], private: true },
    ],
    items: {
      fav_mail: tab("fav_mail", "https://mail.example.com/", "Mail", { favicon: "https://mail.example.com/favicon.ico" }),
      fav_cal: tab("fav_cal", "https://calendar.example.com/", "Calendar"),
      pin_news: tab("pin_news", "https://news.example.org/", "News front page", { rename: "News" }),
      folder_read: { id: "folder_read", kind: "folder", name: "Reading", children: ["read_1", "folder_deep"], open: true },
      read_1: tab("read_1", "https://blog.example.net/post", "A long post"),
      folder_deep: { id: "folder_deep", kind: "folder", name: "Later", children: ["read_2"], open: false },
      read_2: tab("read_2", "https://example.com/ünïcode?q=a b", "Ünïcode"),
      pin_canvas: tab("pin_canvas", "https://canvas.school.example/courses", "Canvas"),
      today_a: tab("today_a", "https://today.example/", "Today only"),
      pin_secret: tab("pin_secret", "https://secret.example/", "Secret"),
    },
  };
}

/** The library the store screenshots show (ios/CairnUITests, android/app/src/androidTest): real, public pages. */
function storeLibrary(): Library {
  const tab = (id: string, url: string, title: string, extra: object = {}) => ({ id, kind: "tab" as const, url, title, lastActive: "2026-12-01T10:00:00.000Z", ...extra });
  return {
    version: LIBRARY_VERSION,
    activeSpaceId: "space_personal",
    favorites: ["fav_wiki", "fav_map", "fav_books"],
    archive: [],
    accounts: [
      { id: "main", name: "Personal", partition: "persist:cairn" },
      { id: "acct_school", name: "School", partition: "persist:cairn-account-school", email: "alex@example.edu" },
    ],
    spaces: [
      { id: "space_personal", name: "Personal", icon: "🏔️", tint: "#d4573b", pinned: ["pin_cairn", "folder_trip"], today: [] },
      { id: "space_school", name: "School", icon: "📚", tint: "#2f6fdf", pinned: ["pin_photo", "pin_cell", "folder_essay"], today: [], account: "acct_school", routes: ["openlibrary.org"] },
      { id: "space_reading", name: "Reading", icon: "📖", tint: "#3aa676", pinned: ["pin_gutenberg", "pin_featured"], today: [] },
    ],
    items: {
      fav_wiki: tab("fav_wiki", "https://en.wikipedia.org/", "Wikipedia"),
      fav_map: tab("fav_map", "https://www.openstreetmap.org/", "OpenStreetMap"),
      fav_books: tab("fav_books", "https://openlibrary.org/", "Open Library"),
      pin_cairn: tab("pin_cairn", "https://en.wikipedia.org/wiki/Cairn", "Cairn - Wikipedia", { rename: "Cairn" }),
      folder_trip: { id: "folder_trip", kind: "folder", name: "Lake District trip", children: ["trip_1", "trip_2"], open: true },
      trip_1: tab("trip_1", "https://en.wikipedia.org/wiki/Scafell_Pike", "Scafell Pike - Wikipedia", { rename: "Scafell Pike" }),
      trip_2: tab("trip_2", "https://www.openstreetmap.org/#map=12/54.4542/-3.2116", "OpenStreetMap", { rename: "Route map" }),
      pin_photo: tab("pin_photo", "https://en.wikipedia.org/wiki/Photosynthesis", "Photosynthesis - Wikipedia", { rename: "Photosynthesis" }),
      pin_cell: tab("pin_cell", "https://en.wikipedia.org/wiki/Cell_(biology)", "Cell (biology) - Wikipedia", { rename: "Cells" }),
      folder_essay: { id: "folder_essay", kind: "folder", name: "Essay sources", children: ["essay_1"], open: true },
      essay_1: tab("essay_1", "https://openlibrary.org/works/OL45804W", "Open Library", { rename: "On the Origin of Species" }),
      pin_gutenberg: tab("pin_gutenberg", "https://www.gutenberg.org/", "Project Gutenberg"),
      pin_featured: tab("pin_featured", "https://en.wikipedia.org/wiki/Wikipedia:Featured_articles", "Featured articles", { rename: "Featured articles" }),
    },
  };
}

/** What a hand-edited or older library.json can look like; readLibrary decides what survives. */
const MESSY_LIBRARY = {
  version: LIBRARY_VERSION,
  activeSpaceId: "nope",
  favorites: ["t1", "missing", 7],
  futureField: { kept: "by the phone, ignored" },
  accounts: [
    { id: "main", name: "Main account with a name far longer than forty characters in it", email: "a@b.c" },
    { id: "acct_ok", name: "Work", partition: "persist:cairn-account-work" },
    { id: "acct_bad", name: "Bad", partition: "persist:somewhere-else" },
    { id: "acct_ok", name: "Duplicate", partition: "persist:cairn-account-dup" },
    { name: "No id", partition: "persist:cairn-account-x" },
  ],
  spaces: [
    { id: "s1", name: "One", icon: "🎯", tint: "red", pinned: ["t2", "f1", "ghost"], today: ["t3"], account: "acct_bad", unknownKey: 1 },
    { id: "s2", name: "Two", tint: "#3AA676", pinned: [], today: [], isolated: true },
    { id: "s3", name: "Three", icon: "", tint: "#8a5cf6", pinned: "not a list", account: "main", textSize: 1.25 },
    { id: "s4", name: "Hidden", icon: "", tint: "#8a5cf6", pinned: [], today: [], private: true },
    { name: "No id" },
    null,
  ],
  items: {
    t1: { id: "t1", kind: "tab", url: "https://one.example/", title: "One", lastActive: "" },
    t2: { id: "t2", kind: "tab", url: "https://two.example/", title: "Two", rename: "2", lastActive: "" },
    t3: { id: "t3", kind: "tab", url: "https://three.example/", title: "Three", lastActive: "" },
    f1: { id: "f1", kind: "folder", name: "F", children: ["t1", "gone"], open: false },
    broken: { id: "broken", kind: "tab", title: "No url" },
    weird: { id: "weird", kind: "widget" },
  },
};

const MESSY_SETUPS: Record<string, unknown> = {
  "not-an-object": [1, 2],
  "developer-bad-accent": { setup: 1, basedOn: "developer", theme: { accent: "green", mode: "sepia" }, search: { engine: "kagi" } },
  "custom-search": { setup: 1, basedOn: "student", name: "  Mine  ", theme: { mode: "light", accent: "#ABCDEF" }, search: { engine: "custom", customUrl: "https://search.example/?s=%s&x=1" }, behavior: { blockAds: false } },
  "custom-search-bad": { setup: 1, basedOn: "minimal", search: { engine: "custom", customUrl: "http://insecure.example/?q=%s" } },
  "arc-like": { setup: 1, basedOn: "arc-like", name: "Arc-like" },
  "future-version": { setup: 2, basedOn: "keyboard", theme: { mode: "dark" }, newThing: true },
  "site-rules": {
    setup: 1,
    sites: [
      { match: " Shop.Example.com ", ads: false },
      { match: "*.news.example", ads: false, css: "body{background:url(x)}" },
      { match: "zoomed.example", zoom: 1.5 },
      { match: "bad host!", ads: false },
      { match: "noop.example" },
      { match: "styled.example", ads: true, css: ".x{color:red}" },
      "not a rule",
      { match: "video.example", ads: false, zoom: 9 },
      { match: "read.example", zoom: 1.256, css: "p { line-height: 1.7 }" },
      { match: "leak.example", css: "a[href^=x] { background: u\\72l(https://x) }" },
      { match: "*.wide.example", zoom: 0.4 },
    ],
    theme: { contrast: "high", density: "large", font: "rounded", radius: "round" },
    behavior: { archiveAfterHours: 168, history: false, searchSuggestions: true },
  },
  "sites-not-a-list": { setup: 1, sites: { match: "x.com", ads: false } },
};

/** What the phone reads from a Setup. Anything else in the file is the Mac's business. */
const phoneView = (s: Setup) => ({
  name: s.name,
  basedOn: s.basedOn,
  theme: s.theme,
  search: s.search,
  blockAds: s.behavior.blockAds,
  allowAds: s.sites.filter((r) => r.ads === false).map((r) => r.match),
  sites: s.sites,
  archiveAfterHours: s.behavior.archiveAfterHours,
  history: s.behavior.history,
  searchSuggestions: s.behavior.searchSuggestions,
});

const INPUTS = [
  "",
  "   ",
  "github.com",
  "github.com/anthropics/x?y=1",
  "https://Example.com/A",
  "http://example.com",
  "file:///etc/hosts",
  "about:blank",
  "ABOUT:BLANK",
  "localhost",
  "localhost:3000/path",
  "192.168.1.1:8080",
  "myapp.localhost:5173/x",
  "printer.local",
  "nas.lan:5000",
  "api.internal",
  "site.test",
  "router.home.arpa",
  "localhost.example.com",
  "test",
  "10.0.0.1",
  "sub.domain.co.uk",
  "how to tie a tie",
  "what is 2+2?",
  "café",
  "naïve.example",
  "foo",
  "a.b",
  "example.c",
  "x.io:99999",
  "100% & more/that",
  "日本語 テスト",
  "emoji 🚀 here",
  "  padded.example  ",
  "javascript:alert(1)",
  "user@example.com",
];

describe("iPhone contract fixtures", () => {
  it("library.json as the Mac writes it to iCloud", () => {
    fixture("library.json", JSON.stringify(syncedView(readLibrary(richLibrary())), null, 1));
  });

  it("the library the store screenshots use", () => {
    fixture("library-store.json", JSON.stringify(syncedView(readLibrary(storeLibrary())), null, 1));
  });

  it("a messy library.json and what readLibrary keeps of it", () => {
    fixture("library-messy.json", json(MESSY_LIBRARY));
    fixture("library-messy.expected.json", json(readLibrary(structuredClone(MESSY_LIBRARY))));
  });

  it("setup.json for every preset, as the Mac writes it", () => {
    for (const [id, preset] of Object.entries(PRESETS)) fixture(`setup-${id}.json`, serializeSetup(preset));
  });

  it("messy Setups and what the phone should read from them", () => {
    const expected: Record<string, unknown> = {};
    for (const [name, raw] of Object.entries(MESSY_SETUPS)) {
      fixture(`setup-messy-${name}.json`, json(raw));
      expected[name] = phoneView(readSetup(structuredClone(raw)).setup);
    }
    fixture("setup-messy.expected.json", json(expected));
    expect(SETUP_VERSION).toBe(1);
  });

  it("which space a site opens in, and which space a timetable brings forward", () => {
    const lib = readLibrary(JSON.parse(JSON.stringify(syncedView(readLibrary(richLibrary())))));
    const urls = ["https://canvas.school.example/courses/1", "https://www.canvas.school.example/", "http://sub.canvas.school.example", "https://docs.example.com/a/school/doc", "https://docs.example.com/a/schoolwork", "https://docs.example.com/a/school", "https://news.example.org/world/europe", "https://news.example.org/sport", "https://elsewhere.example/", "ftp://canvas.school.example/", "not a url"];
    fixture("routes.json", json(urls.map((url) => ({ url, space: routeFor(lib, url)?.id ?? null }))));
    const cases = [];
    for (let day = 0; day < 7; day++) {
      for (const time of ["00:00", "08:29", "08:30", "10:00", "11:59", "12:00", "14:59", "15:00", "18:00", "19:29", "19:30", "23:59"]) {
        const [h, m] = time.split(":").map(Number);
        // 2026-12-13 is a Sunday; local time, as the Mac reads it.
        const when = new Date(2026, 11, 13 + day, h, m);
        cases.push({ day, time, space: scheduledSpace(lib, when)?.id ?? null });
      }
    }
    fixture("schedule.json", json(cases));
  });

  it("citations, from what pages say about themselves", () => {
    const metas: PageMeta[] = [
      { title: "How cairns are built", site: "Trail Notes", url: "https://trail.example/cairns", author: "Jane Q. Doe", published: "2024-03-05T10:00:00Z" },
      { title: "Two authors", site: "Journal", url: "https://j.example/a", author: "Ann Lee, Bo Chen", published: "2023-11-30" },
      { title: "Many hands", site: "Lab", url: "https://lab.example/x", author: "Ann Lee; Bo Chen; Cy Diaz", published: "" },
      { title: "Group work", site: "BBC News", url: "https://bbc.example/n", author: "BBC News Staff", published: "2025-01-01T00:00:00+00:00" },
      { title: "", site: "", url: "https://untitled.example/", author: "", published: "" },
      { title: "Ends with a question?", site: "Q", url: "https://q.example/", author: "Madonna", published: "2020-02-29" },
      { title: "Linked author", site: "S", url: "https://s.example/", author: "https://s.example/people/x", published: "nonsense" },
      { title: "Same as site", site: "Ann Lee", url: "https://ann.example/", author: "Ann Lee", published: "2021-07-04T23:30:00Z" },
    ];
    const accessed = new Date(2026, 11, 12);
    fixture("citations.json", json(metas.map((meta) => ({ meta, apa: citeApa(meta), mla: citeMla(meta, accessed) }))));
  });

  it("the scripts the phone runs in pages are the Mac's", () => {
    fixture("page-meta.js", `${PAGE_META}\n`, SCRIPTS);
    const readability = readFileSync(createRequire(__filename).resolve("@mozilla/readability/Readability.js"), "utf8");
    fixture("Readability.js", readability, SCRIPTS);
  });

  it("what the address bar makes of typed text", () => {
    const engines = [PRESETS.classic.search, { engine: "google" as const }, { engine: "custom" as const, customUrl: "https://s.example/find?q=%s&lang=en" }];
    const cases = engines.flatMap((search) => INPUTS.map((input) => ({ search, input, url: resolveInput(input, search) })));
    fixture("resolve-input.json", json(cases));
  });
});
