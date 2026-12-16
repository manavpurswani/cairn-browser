/**
 * chrome.alarms in extension pages and background workers, which neither Electron nor
 * electron-chrome-extensions has (src/main/alarms.ts keeps the timers). Imported first by
 * extension-api.ts: the library freezes `chrome` once it's done.
 */
import { contextBridge, ipcRenderer } from "electron";

type Listener = (alarm: unknown) => void;
interface Bridge {
  call(extensionId: string, name: string, args: unknown[]): Promise<unknown>;
  listen(extensionId: string, fn: Listener): void;
}

/** Runs in the extension's own world: no imports or outer variables, only what's passed in globalThis. */
function addAlarms(): void {
  const g = globalThis as unknown as { chrome?: Record<string, unknown> & { runtime?: { id?: string; getManifest?: () => { permissions?: unknown[] } } }; __cairnAlarms?: Bridge };
  const bridge = g.__cairnAlarms;
  delete g.__cairnAlarms;
  const chrome = g.chrome;
  if (!bridge || !chrome || chrome.alarms) return;
  const id = chrome.runtime?.id;
  const permissions = chrome.runtime?.getManifest?.()?.permissions ?? [];
  if (!id || !permissions.includes("alarms")) return;

  /** Callback style or promise style, as the caller likes. */
  const call = (name: string, args: unknown[], fallback?: unknown) => {
    const done = typeof args[args.length - 1] === "function" ? (args.pop() as (v: unknown) => void) : undefined;
    const p = bridge.call(id, name, args).then(
      (v) => (v === null ? fallback : v),
      (e: unknown) => {
        if (done) return fallback;
        throw e;
      },
    );
    if (!done) return p;
    void p.then((v) => done(v));
    return undefined;
  };
  const optionalName = (args: unknown[]) => (typeof args[0] === "string" ? args : ["", ...args]);

  const listeners = new Set<Listener>();
  let listening = false;
  const onAlarm = {
    addListener(fn: Listener) {
      if (typeof fn !== "function") return;
      listeners.add(fn);
      if (listening) return;
      listening = true;
      bridge.listen(id, (alarm) => {
        for (const l of [...listeners]) {
          try {
            l(alarm);
          } catch (e) {
            setTimeout(() => {
              throw e;
            });
          }
        }
      });
    },
    removeListener: (fn: Listener) => void listeners.delete(fn),
    hasListener: (fn: Listener) => listeners.has(fn),
    hasListeners: () => listeners.size > 0,
  };

  Object.defineProperty(chrome, "alarms", {
    enumerable: true,
    configurable: true,
    value: {
      create: (...args: unknown[]) => {
        const done = typeof args[args.length - 1] === "function" ? [args.pop()] : [];
        // create(alarmInfo) or create(name, alarmInfo)
        const [name, info] = typeof args[0] === "string" ? [args[0], args[1]] : ["", args[0]];
        return call("create", [name, info, ...done]);
      },
      get: (...args: unknown[]) => call("get", optionalName(args)),
      getAll: (...args: unknown[]) => call("getAll", args, []),
      clear: (...args: unknown[]) => call("clear", optionalName(args), false),
      clearAll: (...args: unknown[]) => call("clearAll", args, false),
      onAlarm,
    },
  });
}

const kind = (process as unknown as { type?: string }).type;
if (kind === "service-worker" || (typeof location !== "undefined" && location.href.startsWith("chrome-extension://"))) {
  try {
    const bridge: Bridge = {
      call: (extensionId, name, args) => ipcRenderer.invoke("crx-msg", extensionId, `alarms.${name}`, ...args).then((v: unknown) => (v === undefined ? null : v)),
      listen: (extensionId, fn) => {
        ipcRenderer.on("crx-alarms.onAlarm", (_e, alarm: unknown) => fn(alarm));
        ipcRenderer.send("crx-add-listener", extensionId, "alarms.onAlarm");
      },
    };
    contextBridge.exposeInMainWorld("__cairnAlarms", bridge);
    contextBridge.executeInMainWorld({ func: addAlarms });
  } catch (e) {
    console.error("Cairn: couldn't add chrome.alarms", e);
  }
}
