import { app, components, ipcMain } from "electron";
import { join } from "node:path";
import { Cairn } from "./browser";
import { buildMenu } from "./menu";
import type { Action } from "../shared/state";

app.setName("Cairn");
// Tests and screenshots can point Cairn at a throwaway profile.
if (process.env.CAIRN_USER_DATA) {
  app.setPath("userData", process.env.CAIRN_USER_DATA);
  // Test profiles download into themselves, never into the real Downloads folder.
  app.setPath("downloads", join(process.env.CAIRN_USER_DATA, "Downloads"));
}

if (!app.requestSingleInstanceLock()) app.quit();

let cairn: Cairn | null = null;
const pendingUrls: string[] = [];

app.on("open-url", (e, url) => {
  e.preventDefault();
  if (cairn) cairn.openExternalUrl(url);
  else pendingUrls.push(url);
});

app.on("second-instance", (_e, argv) => {
  if (!cairn) return;
  if (cairn.win.isMinimized()) cairn.win.restore();
  cairn.win.focus();
  for (const arg of argv.slice(1)) if (/^https?:\/\//i.test(arg)) cairn.openExternalUrl(arg);
});

// Pages never get <webview> or Node, whatever they ask for.
app.on("web-contents-created", (_e, wc) => {
  wc.on("will-attach-webview", (ev) => ev.preventDefault());
});

void app.whenReady().then(() => {
  // Widevine (castLabs ECS): Netflix, Spotify, Disney+ and most paid video need it. The first launch
  // fetches the module from Google's component updater; later launches use the installed copy.
  // Not awaited, so the window never waits on the network; [] means a failed fetch never throws.
  void components.whenReady([]).catch(() => undefined);
  const dir = app.getPath("userData");
  const instance: Cairn = new Cairn(
    { setup: join(dir, "setup.json"), library: join(dir, "library.json"), prefs: join(dir, "prefs.json") },
    () => buildMenu(instance),
  );
  cairn = instance;
  buildMenu(instance);
  // Test hooks for the audit and screenshot scripts; they only exist with a throwaway profile.
  if (process.env.CAIRN_USER_DATA) {
    const hooks = globalThis as { __cairnAct?: (a: Action) => unknown; __cairnState?: () => unknown };
    hooks.__cairnAct = (a: Action) => instance.act(a);
    hooks.__cairnState = () => instance.state();
    (globalThis as { __cairnBrowsers?: () => unknown }).__cairnBrowsers = () => instance.browsers();
    (globalThis as { __cairnInstallExtension?: (id: string) => Promise<unknown> }).__cairnInstallExtension = async (id: string) => {
      const s = instance.extensionSession;
      if (!s) return "extensions are off (CAIRN_EXTENSIONS=1)";
      const { installExtension } = await import("electron-chrome-web-store");
      const ext = await installExtension(id, { session: s });
      return { id: ext.id, name: ext.name, version: ext.version, manifest: ext.manifest.manifest_version };
    };
    (globalThis as { __cairnNotice?: (url: string) => void }).__cairnNotice = (url: string) => {
      const id = instance.state().activeTabId;
      if (id) instance.syncNotice(id, url);
    };
  }

  ipcMain.handle("cairn:state", (e) => (instance.isUi(e) ? instance.state() : null));
  ipcMain.handle("cairn:act", (e, action: Action) => (instance.isUi(e) ? instance.act(action) : { ok: false }));
  ipcMain.handle("cairn:browsers", (e) => (instance.isUi(e) ? instance.browsers() : []));

  for (const url of pendingUrls.splice(0)) instance.openExternalUrl(url);
  for (const arg of process.argv.slice(1)) if (/^https?:\/\//i.test(arg)) instance.openExternalUrl(arg);

  instance.win.on("closed", () => app.quit());
});

app.on("window-all-closed", () => app.quit());
