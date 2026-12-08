import { describe, expect, it, vi } from "vitest";

const fetchMock = vi.fn();
vi.mock("electron", () => ({ net: { fetch: (...args: unknown[]) => fetchMock(...args) } }));

const { checkForUpdate, isNewer } = await import("../src/main/updates");

const release = (body: object, ok = true) => ({ ok, json: async () => body });
const REL = "https://github.com/manavpurswani/cairn-browser/releases/tag/";

describe("isNewer", () => {
  it("compares each part as a number", () => {
    expect(isNewer("0.1.10", "0.1.9")).toBe(true);
    expect(isNewer("0.2.0", "0.1.99")).toBe(true);
    expect(isNewer("1.0", "0.9.9")).toBe(true);
  });
  it("treats equal and older versions as not newer", () => {
    expect(isNewer("0.1.0", "0.1.0")).toBe(false);
    expect(isNewer("v0.1.0", "0.1.0")).toBe(false);
    expect(isNewer("0.1.0", "0.1.1")).toBe(false);
  });
});

describe("checkForUpdate", () => {
  it("reports a newer release with its page", async () => {
    fetchMock.mockResolvedValueOnce(release({ tag_name: "v0.1.1", html_url: REL + "v0.1.1" }));
    expect(await checkForUpdate("0.1.0")).toEqual({ version: "0.1.1", url: REL + "v0.1.1" });
  });
  it("stays quiet for the same version, drafts, pre-releases, foreign links and errors", async () => {
    fetchMock.mockResolvedValueOnce(release({ tag_name: "v0.1.0", html_url: REL + "v0.1.0" }));
    expect(await checkForUpdate("0.1.0")).toBeNull();
    fetchMock.mockResolvedValueOnce(release({ tag_name: "v0.2.0", html_url: REL + "v0.2.0", prerelease: true }));
    expect(await checkForUpdate("0.1.0")).toBeNull();
    fetchMock.mockResolvedValueOnce(release({ tag_name: "v0.2.0", html_url: "https://evil.example/download" }));
    expect(await checkForUpdate("0.1.0")).toBeNull();
    fetchMock.mockResolvedValueOnce(release({}, false));
    expect(await checkForUpdate("0.1.0")).toBeNull();
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    expect(await checkForUpdate("0.1.0")).toBeNull();
  });
});
