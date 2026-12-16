/**
 * Chromium now gives extensions `browser` (Firefox's name) beside `chrome`, as a separate object.
 * electron-chrome-extensions adds its APIs (tabs.create, windows, commands, contextMenus...) to
 * `chrome` only, so extensions that prefer `browser` when it exists (uBlock Origin Lite, Proton
 * Pass, LanguageTool, LastPass) got the bare one and failed as they started. Runs after the library:
 * `browser` becomes the finished `chrome`.
 */
import { contextBridge } from "electron";
import { report } from "./extension-report";

/** Runs in the extension's own world. Returns a problem, or "". */
function unify(): string {
  const g = globalThis as unknown as { chrome?: Record<string, unknown>; browser?: Record<string, unknown> };
  const { chrome, browser } = g;
  if (!chrome || !browser || browser === chrome) return "";
  try {
    Object.defineProperty(globalThis, "browser", { value: chrome, configurable: true, writable: true, enumerable: true });
  } catch {
    // Can't replace it: give it chrome's APIs instead, one by one.
  }
  if (g.browser === chrome) return "";
  const failed: string[] = [];
  for (const key of Object.keys(chrome)) {
    if (browser[key] === chrome[key]) continue;
    try {
      Object.defineProperty(browser, key, { value: chrome[key], configurable: true, writable: true, enumerable: true });
    } catch {
      failed.push(key);
    }
  }
  return failed.length ? `browser kept its own ${failed.join(" ")}` : "";
}

const kind = (process as unknown as { type?: string }).type;
if (kind === "service-worker" || (typeof location !== "undefined" && location.href.startsWith("chrome-extension://"))) {
  try {
    const problem = contextBridge.executeInMainWorld({ func: unify }) as unknown;
    if (problem) report(String(problem));
  } catch (e) {
    report(`browser: ${e instanceof Error ? e.message : String(e)}`);
  }
}
