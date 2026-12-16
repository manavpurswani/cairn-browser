/**
 * Says, in the extension's own console (which Cairn's CI reads), when electron-chrome-extensions
 * couldn't add its APIs: the library reports that with console.error in the preload's world,
 * which nobody sees. Imported first by extension-api.ts; extension-check.ts runs after the library.
 */
import { contextBridge } from "electron";

const kind = (process as unknown as { type?: string }).type;
if (kind === "service-worker" || (typeof location !== "undefined" && location.href.startsWith("chrome-extension://"))) {
  const original = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    original(...args);
    const text = args.map((a) => (a instanceof Error ? `${a.name}: ${a.message} ${a.stack?.split("\n")[1]?.trim() ?? ""}` : String(a))).join(" ");
    try {
      contextBridge.executeInMainWorld({ func: (m: string) => console.warn(`cairn-preload: ${m}`), args: [text.slice(0, 600)] });
    } catch {
      // Nowhere else to say it.
    }
  };
}
