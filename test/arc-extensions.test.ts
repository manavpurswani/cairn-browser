import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ app: { getPath: () => tmpdir(), getLocale: () => "en-US" }, BrowserWindow: class {} }));
vi.mock("electron-chrome-extensions", () => ({ ElectronChromeExtensions: class {} }));

const { arcExtensions } = await import("../src/main/arc-extensions");

const temp = mkdtempSync(join(tmpdir(), "cairn-arcext-"));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

const STORE = "https://clients2.google.com/service/update2/crx";
function ext(profile: string, id: string, version: string, manifest: Record<string, unknown>, locales?: Record<string, Record<string, { message: string }>>) {
  const dir = join(temp, "Arc", "User Data", profile, "Extensions", id, version);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "manifest.json"), JSON.stringify({ manifest_version: 3, version, ...manifest }));
  for (const [loc, messages] of Object.entries(locales ?? {})) {
    mkdirSync(join(dir, "_locales", loc), { recursive: true });
    writeFileSync(join(dir, "_locales", loc, "messages.json"), JSON.stringify(messages));
  }
}

describe("Arc's extensions", () => {
  it("lists Web Store extensions from every profile once, by name, and leaves out themes, apps and side-loaded ones", () => {
    ext("Default", "a".repeat(32), "1.0.7_0", { name: "Zeta Notes", update_url: STORE });
    ext("Default", "a".repeat(32), "1.0.10_0", { name: "Zeta Notes", update_url: STORE });
    ext("Default", "b".repeat(32), "2.1_0", { name: "__MSG_appName__", default_locale: "en", update_url: STORE }, { en: { appName: { message: "Alpha Vault" } } });
    ext("Default", "c".repeat(32), "1.0", { name: "A theme", theme: { colors: {} }, update_url: STORE });
    ext("Default", "d".repeat(32), "1.0", { name: "Loaded from a folder" });
    ext("Profile 1", "a".repeat(32), "1.0", { name: "Zeta Notes", update_url: STORE });
    ext("Profile 1", "e".repeat(32), "3.0", { name: "Mid Reader", update_url: STORE + "?x=1" });
    ext("Profile 1", "f".repeat(32), "1.0", { name: "Elsewhere", update_url: "https://updates.example.com/crx" });
    expect(arcExtensions(join(temp, "Arc"), "en-US")).toEqual([
      { id: "b".repeat(32), name: "Alpha Vault" },
      { id: "e".repeat(32), name: "Mid Reader" },
      { id: "a".repeat(32), name: "Zeta Notes" },
    ]);
  });
  it("is empty when Arc left no profiles", () => {
    expect(arcExtensions(join(temp, "nothing"))).toEqual([]);
    expect(arcExtensions(null)).toEqual([]);
  });
});
