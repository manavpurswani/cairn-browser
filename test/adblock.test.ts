import { expect, it, vi } from "vitest";
vi.mock("electron", () => ({ net: { fetch: vi.fn() } }));
const { pageHost } = await import("../src/main/adblock");

it("judges a request by the page it belongs to", () => {
  expect(pageHost("https://ads.example/x.js", "script", "https://news.site/article")).toBe("news.site");
  expect(pageHost("https://news.site/", "mainFrame", "https://old.page/")).toBe("news.site");
  expect(pageHost("https://ads.example/x.js", "script", undefined)).toBe("ads.example");
  expect(pageHost("not a url", "script", undefined)).toBe("");
});
