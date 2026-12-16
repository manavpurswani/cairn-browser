/**
 * chrome.runtime.onInstalled for background workers. Electron loads extensions rather than
 * installing them, so it never says "install" or "update", and extensions that wait for it never
 * set up: LanguageTool, for one, opens its privacy page only then and won't check text until you
 * accept it. Cairn remembers which extensions it just added (src/main/extensions.ts) and tells each
 * one once, unless Electron does after all.
 */
import { contextBridge, ipcRenderer } from "electron";

interface Details {
  reason: "install" | "update";
  previousVersion?: string;
}
interface Bridge {
  take(extensionId: string): Promise<Details | null>;
}
type Listener = (details: Details) => void;
interface ChromeEvent {
  addListener(fn: Listener): void;
  hasListener(fn: Listener): boolean;
}

/** Runs in the extension's own world: no imports or outer variables, only what's passed in globalThis. */
function addInstalled(): void {
  const g = globalThis as unknown as { chrome?: { runtime?: { id?: string; onInstalled?: ChromeEvent } }; __cairnInstalled?: Bridge };
  const bridge = g.__cairnInstalled;
  delete g.__cairnInstalled;
  const runtime = g.chrome?.runtime;
  const event = runtime?.onInstalled;
  const id = runtime?.id;
  if (!bridge || !event || !id) return;

  const native = event.addListener.bind(event);
  const theirs: Listener[] = [];
  let sentByElectron = false;
  native(() => {
    sentByElectron = true;
  });
  let asked = false;
  try {
    Object.defineProperty(event, "addListener", {
      configurable: true,
      value(fn: Listener) {
        native(fn);
        if (typeof fn !== "function") return;
        theirs.push(fn);
        if (asked) return;
        asked = true;
        // Listeners are added as the worker's script first runs; by the time Cairn answers, they're all in.
        void bridge.take(id).then((details) => {
          if (!details) return;
          setTimeout(() => {
            if (sentByElectron) return;
            for (const l of theirs) {
              if (!event.hasListener(l)) continue;
              try {
                l({ ...details });
              } catch (e) {
                setTimeout(() => {
                  throw e;
                });
              }
            }
          }, 500);
        });
      },
    });
  } catch {
    // An event that can't be wrapped: the extension simply never hears it, as before.
  }
}

if ((process as unknown as { type?: string }).type === "service-worker") {
  try {
    const bridge: Bridge = {
      take: (extensionId) => ipcRenderer.invoke("crx-msg", extensionId, "runtime.cairnInstalled").then((v: unknown) => (v && typeof v === "object" ? (v as Details) : null)),
    };
    contextBridge.exposeInMainWorld("__cairnInstalled", bridge);
    contextBridge.executeInMainWorld({ func: addInstalled });
  } catch (e) {
    console.error("Cairn: couldn't add chrome.runtime.onInstalled", e);
  }
}
