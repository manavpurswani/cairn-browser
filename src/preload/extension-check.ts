/**
 * After electron-chrome-extensions has run: if its APIs are missing, says which, and how Electron
 * defined the ones it would have replaced, in Cairn's log (see extension-report.ts). It looks as the
 * preload ends and again 3 seconds later, once the extension's own script has run.
 */
import { contextBridge } from "electron";
import { report } from "./extension-report";

/**
 * Runs in the extension's own world: no imports or outer variables. With a delay, it looks later
 * and tells Cairn through the bridge (a worker's preload has no timers; the extension's world does).
 */
function check(delay: number): string {
  const g = globalThis as unknown as { chrome?: Record<string, { create?: unknown } | undefined>; __cairnReport?: (text: string) => void };
  const tell = g.__cairnReport;
  delete g.__cairnReport;
  const look = (): string => {
    const chrome = g.chrome;
    if (!chrome) return "no chrome";
    const missing = ["commands", "contextMenus", "windows", "webNavigation"].filter((k) => !chrome[k]);
    if (typeof chrome.tabs?.create !== "function") missing.push("tabs.create");
    const browser = (globalThis as unknown as { browser?: { tabs?: { create?: unknown } } }).browser;
    if (browser && typeof browser.tabs?.create !== "function") missing.push("browser.tabs.create");
    if (!missing.length) return "";
    const how = ["action", "commands", "contextMenus", "runtime", "storage", "tabs", "windows"].map((k) => {
      const d = Object.getOwnPropertyDescriptor(chrome, k);
      return d ? `${k}:${d.get ? "get" : "value"}${d.configurable ? "" : "!conf"}${d.writable === false ? "!w" : ""}` : `${k}:-`;
    });
    return `missing ${missing.join(" ")}; frozen ${Object.isFrozen(chrome)}; ${how.join(" ")}`;
  };
  if (!delay) return look();
  if (typeof tell === "function") {
    setTimeout(() => {
      try {
        const found = look();
        if (found) tell(`${delay / 1000} s later: ${found}`);
      } catch (e) {
        tell(`${delay / 1000} s later: check failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }, delay);
  }
  return "";
}

const kind = (process as unknown as { type?: string }).type;
if (kind === "service-worker" || (typeof location !== "undefined" && location.href.startsWith("chrome-extension://"))) {
  try {
    const found = contextBridge.executeInMainWorld({ func: check, args: [0] }) as unknown;
    if (found) report(`as it starts: ${String(found)}`);
    contextBridge.exposeInMainWorld("__cairnReport", (text: string) => report(String(text)));
    contextBridge.executeInMainWorld({ func: check, args: [3000] });
  } catch (e) {
    report(`check failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}
