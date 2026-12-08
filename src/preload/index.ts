/** The only bridge between the browser's UI and its main process. Web pages never get this. */
import { contextBridge, ipcRenderer } from "electron";
import type { Action, AppState, CairnBridge } from "../shared/state";

const surface = new URLSearchParams(location.search).get("surface") === "overlay" ? "overlay" : "chrome";

const bridge: CairnBridge = {
  surface,
  getState: () => ipcRenderer.invoke("cairn:state"),
  act: (action: Action) => ipcRenderer.invoke("cairn:act", action),
  browsers: () => ipcRenderer.invoke("cairn:browsers"),
  onState(listener) {
    const handler = (_e: unknown, state: AppState) => listener(state);
    ipcRenderer.on("cairn:state", handler);
    return () => ipcRenderer.removeListener("cairn:state", handler);
  },
};

contextBridge.exposeInMainWorld("cairn", bridge);
