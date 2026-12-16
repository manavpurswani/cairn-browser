/**
 * After electron-chrome-extensions has run: if its APIs are missing, say which, and how Electron
 * defined the ones it would have replaced, in the extension's own console (see extension-report.ts).
 */
import { contextBridge } from "electron";

/** Runs in the extension's own world. */
function check(): void {
  const chrome = (globalThis as unknown as { chrome?: Record<string, { create?: unknown } | undefined> }).chrome;
  if (!chrome) return;
  const missing = ["commands", "contextMenus", "windows", "webNavigation"].filter((k) => !chrome[k]);
  if (typeof chrome.tabs?.create !== "function") missing.push("tabs.create");
  if (!missing.length) return;
  const how = ["action", "commands", "contextMenus", "cookies", "downloads", "extension", "notifications", "permissions", "privacy", "runtime", "storage", "tabs", "topSites", "webNavigation", "webRequest", "windows"].map((k) => {
    const d = Object.getOwnPropertyDescriptor(chrome, k);
    return d ? `${k}:${d.get ? "get" : "value"}${d.configurable ? "" : "!conf"}${d.writable === false ? "!w" : ""}` : `${k}:-`;
  });
  console.warn(`cairn-preload: missing ${missing.join(" ")}; frozen ${Object.isFrozen(chrome)}; ${how.join(" ")}`);
}

const kind = (process as unknown as { type?: string }).type;
if (kind === "service-worker" || (typeof location !== "undefined" && location.href.startsWith("chrome-extension://"))) {
  try {
    contextBridge.executeInMainWorld({ func: check });
  } catch {
    // Diagnostics only.
  }
}
