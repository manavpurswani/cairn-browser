/**
 * Tells Cairn's main process (and so its log, which CI reads) when electron-chrome-extensions
 * couldn't add its APIs. The library reports that with console.error in the preload's own world,
 * which no log shows. Imported first by extension-api.ts; extension-check.ts runs after the library.
 */
import { ipcRenderer } from "electron";

const kind = (process as unknown as { type?: string }).type;
const href = typeof location !== "undefined" ? location.href : "";

/** Says something about this extension in Cairn's log (src/main/extensions.ts). */
export function report(text: string): void {
  const id = /^chrome-extension:\/\/([a-p]{32})\//.exec(href)?.[1];
  if (id) void ipcRenderer.invoke("crx-msg", id, "cairn.report", `${kind === "service-worker" ? "worker" : "page"}: ${text.slice(0, 900)}`).catch(() => undefined);
}

if (kind === "service-worker" || href.startsWith("chrome-extension://")) {
  const original = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    original(...args);
    report(args.map((a) => (a instanceof Error ? `${a.name}: ${a.message} @ ${a.stack?.split("\n").slice(1, 3).join(" ").trim() ?? ""}` : String(a))).join(" "));
  };
}
