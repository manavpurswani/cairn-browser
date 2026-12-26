import { describe, expect, it } from "vitest";
import { diffSetup, PRESETS, readSetup, resolveInput, ruleMatches, serializeSetup } from "../src/shared/setup";

describe("readSetup", () => {
  it("round-trips every preset unchanged", () => {
    for (const preset of Object.values(PRESETS)) {
      const { setup, problems } = readSetup(JSON.parse(serializeSetup(preset)));
      expect(problems).toEqual([]);
      expect(setup).toEqual(preset);
      expect(diffSetup(setup)).toEqual([]);
    }
  });

  it("keeps good fields, replaces bad ones with the preset's, and says why", () => {
    const { setup, problems } = readSetup({
      setup: 1,
      basedOn: "minimal",
      layout: { sidebar: "right", favorites: "sideways" },
      theme: { accent: "red" },
      behavior: { archiveAfterHours: 3, restoreSession: "yes" },
    });
    expect(setup.layout.sidebar).toBe("right");
    expect(setup.layout.favorites).toBe(PRESETS.minimal.layout.favorites);
    expect(setup.theme.accent).toBe(PRESETS.minimal.theme.accent);
    expect(problems.map((p) => p.path).sort()).toEqual(["behavior.archiveAfterHours", "behavior.restoreSession", "layout.favorites", "theme.accent"]);
  });

  it("never throws on garbage", () => {
    for (const raw of [null, 7, "x", [], { setup: 99, basedOn: "nope" }]) expect(() => readSetup(raw)).not.toThrow();
  });

  it("only accepts https custom search with %s", () => {
    expect(readSetup({ setup: 1, search: { engine: "custom", customUrl: "http://x.com/?q=%s" } }).setup.search.engine).toBe("duckduckgo");
    expect(readSetup({ setup: 1, search: { engine: "custom", customUrl: "https://x.com/?q=%s" } }).setup.search).toEqual({ engine: "custom", customUrl: "https://x.com/?q=%s" });
  });

  it("validates site rules", () => {
    const { setup, problems } = readSetup({ setup: 1, sites: [{ match: "YouTube.com", css: "a{}" }, { match: "bad host!", css: "a{}" }, { match: "x.com" }, { match: "*.example.com", zoom: 1.234 }] });
    expect(setup.sites).toEqual([{ match: "youtube.com", css: "a{}" }, { match: "*.example.com", zoom: 1.23 }]);
    expect(problems.map((p) => p.path)).toEqual(["sites.1", "sites.2"]);
  });
});

describe("diffSetup", () => {
  it("lists exactly what changed from the base preset", () => {
    const { setup } = readSetup({ ...PRESETS.classic, theme: { ...PRESETS.classic.theme, accent: "#123456" }, sites: [{ match: "a.com", css: "x" }] });
    expect(diffSetup(setup)).toEqual([
      { path: "theme.accent", from: "#d4573b", to: "#123456" },
      { path: "sites", from: 0, to: 1 },
    ]);
  });
});

describe("ruleMatches", () => {
  it("matches a domain and its subdomains, or only subdomains with *.", () => {
    expect(ruleMatches({ match: "youtube.com" }, "www.youtube.com")).toBe(true);
    expect(ruleMatches({ match: "youtube.com" }, "youtube.com")).toBe(true);
    expect(ruleMatches({ match: "youtube.com" }, "notyoutube.com")).toBe(false);
    expect(ruleMatches({ match: "*.example.com" }, "example.com")).toBe(false);
    expect(ruleMatches({ match: "*.example.com" }, "a.example.com")).toBe(true);
  });
});

describe("resolveInput", () => {
  const ddg = { engine: "duckduckgo" as const };
  it("tells addresses from searches", () => {
    expect(resolveInput("github.com/x", ddg)).toBe("https://github.com/x");
    expect(resolveInput("localhost:3000", ddg)).toBe("http://localhost:3000");
    expect(resolveInput("myapp.localhost:5173", ddg)).toBe("http://myapp.localhost:5173");
    expect(resolveInput("printer.local", ddg)).toBe("http://printer.local");
    expect(resolveInput("nas.home.arpa/admin", ddg)).toBe("http://nas.home.arpa/admin");
    expect(resolveInput("localhost.example.com", ddg)).toBe("https://localhost.example.com");
    expect(resolveInput("test", ddg)).toContain("duckduckgo.com");
    expect(resolveInput("https://a.b", ddg)).toBe("https://a.b");
    expect(resolveInput("how tall is everest", ddg)).toBe("https://duckduckgo.com/?q=how%20tall%20is%20everest");
    expect(resolveInput("javascript:alert(1)", ddg)).toContain("duckduckgo.com");
    expect(resolveInput("   ", ddg)).toBe("");
  });
});

describe("ad blocking in the Setup file", () => {
  it("is on by default and can be turned off", () => {
    expect(readSetup({ setup: 1 }).setup.behavior.blockAds).toBe(true);
    expect(readSetup({ setup: 1, behavior: { blockAds: false } }).setup.behavior.blockAds).toBe(false);
    expect(readSetup({ setup: 1, behavior: { blockAds: "no" } }).problems.map((p) => p.path)).toContain("behavior.blockAds");
  });
  it("accepts a site rule that only lets ads through", () => {
    const { setup, problems } = readSetup({ setup: 1, sites: [{ match: "example.com", ads: false }, { match: "bad.com", ads: true }] });
    expect(setup.sites).toEqual([{ match: "example.com", ads: false }]);
    expect(problems.map((p) => p.path)).toEqual(["sites.1"]);
  });
});

describe("presets from earlier previews", () => {
  it("reads the old arc-like preset id as Classic, silently", () => {
    const { setup, problems } = readSetup({ setup: 1, name: "Arc-like", basedOn: "arc-like" });
    expect(setup.basedOn).toBe("classic");
    expect(setup.name).toBe("Classic");
    expect(problems).toEqual([]);
  });
  it("keeps a name the person chose", () => {
    expect(readSetup({ setup: 1, name: "Mine", basedOn: "arc-like" }).setup.name).toBe("Mine");
  });
});

describe("site CSS can't load anything", () => {
  it("drops CSS that fetches, keeps the rest of the rule", () => {
    const { setup, problems } = readSetup({
      setup: 1,
      sites: [
        { match: "a.com", css: 'input[value^="a"] { background: url(https://evil.example/a) }' },
        { match: "b.com", css: "@import 'https://evil.example/x.css';", zoom: 1.2 },
        { match: "c.com", css: "body { background: image-set('x.png' 1x) }" },
        { match: "d.com", css: "body { background: u\\72l(x) }" },
        { match: "e.com", css: "#related { display: none; }" },
        { match: "f.com", css: "input[value^=a] { background: u\\rl(https://evil.example/a) }" },
      ],
    });
    expect(setup.sites).toEqual([{ match: "b.com", zoom: 1.2 }, { match: "e.com", css: "#related { display: none; }" }]);
    expect(problems.map((p) => p.path)).toEqual(["sites.0.css", "sites.1.css", "sites.2.css", "sites.3.css", "sites.5.css"]);
  });
});
