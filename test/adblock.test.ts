import { expect, it, vi } from "vitest";
vi.mock("electron", () => ({ net: { fetch: vi.fn() } }));
const { pageHost, wrapScriptlet } = await import("../src/main/adblock");
const { runInNewContext } = await import("node:vm");

it("judges a request by the page it belongs to", () => {
  expect(pageHost("https://ads.example/x.js", "script", "https://news.site/article")).toBe("news.site");
  expect(pageHost("https://news.site/", "mainFrame", "https://old.page/")).toBe("news.site");
  expect(pageHost("https://ads.example/x.js", "script", undefined)).toBe("ads.example");
  expect(pageHost("not a url", "script", undefined)).toBe("");
});

it("runs each anti-ad script in its own block, so two can't collide", () => {
  // Several of YouTube's declare the same class at top level; unwrapped, the second one threw.
  const a = "class JSONPath {}; globalThis.ran = (globalThis.ran ?? 0) + 1;";
  const page: Record<string, unknown> = {};
  runInNewContext(wrapScriptlet(a), page);
  runInNewContext(wrapScriptlet(a), page);
  expect(page.ran).toBe(2);
  // A script that ends in a line comment still closes its block.
  expect(() => runInNewContext(wrapScriptlet("globalThis.x = 1 // done"), page)).not.toThrow();
});
