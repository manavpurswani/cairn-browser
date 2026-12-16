/**
 * After electron-chrome-extensions has run: if its APIs are missing, says which, and how Electron
 * defined the ones it would have replaced, in Cairn's log (see extension-report.ts).
 */
import { contextBridge } from "electron";
import { report } from "./extension-report";

/** Runs in the extension's own world. */
function check(): string {
  const chrome = (globalThis as unknown as { chrome?: Record<string, { create?: unknown } | undefined> }).chrome;
  if (!chrome) return "no chrome";
  const missing = ["commands", "contextMenus", "windows", "webNavigation"].filter((k) => !chrome[k]);
  if (typeof chrome.tabs?.create !== "function") missing.push("tabs.create");
  if (!missing.length) return "";
  const how = ["action", "commands", "contextMenus", "runtime", "storage", "tabs", "windows"].map((k) => {
    const d = Object.getOwnPropertyDescriptor(chrome, k);
    return d ? `${k}:${d.get ? "get" : "value"}${d.configurable ? "" : "!conf"}${d.writable === false ? "!w" : ""}` : `${k}:-`;
  });
  return `missing ${missing.join(" ")}; frozen ${Object.isFrozen(chrome)}; electron ${typeof (globalThis as { electron?: unknown }).electron}; ${how.join(" ")}`;
}

const kind = (process as unknown as { type?: string }).type;
if (kind === "service-worker" || (typeof location !== "undefined" && location.href.startsWith("chrome-extension://"))) {
  const look = (when: string) => {
    try {
      const found = contextBridge.executeInMainWorld({ func: check }) as unknown;
      if (found) report(`${when}: ${String(found)}`);
    } catch (e) {
      report(`${when}: check failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  look("as it starts");
  // Once the extension's own script has run too: APIs the library added can still be lost after.
  // A worker's preload has no timers; pages do.
  if (typeof globalThis.setTimeout === "function") globalThis.setTimeout(() => look("3 s later"), 3000);
}
