import { app, components, ipcMain, net, protocol, session } from "electron";
import { ElectronChromeExtensions } from "electron-chrome-extensions";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Cairn } from "./browser";
import { buildMenu } from "./menu";
import { rendererFile } from "./ui-protocol";
import type { Action } from "../shared/state";

// A shipped Cairn never runs with Chromium's remote debugging on: anyone who could
// start it that way could read every tab. (Node's --inspect is switched off by a fuse.)
if (app.isPackaged && (app.commandLine.hasSwitch("remote-debugging-port") || app.commandLine.hasSwitch("remote-debugging-pipe"))) {
  process.exit(1);
}

/**
 * CAIRN_SMOKE_TEST: start-up checks for CI and packaged-build tests. Any uncaught error exits with
 * code 2 instead of opening an error window (which would look like a healthy, running app).
 * "ui" also prints CAIRN_READY once the window's UI has loaded, then quits.
 */
const smoke = process.env.CAIRN_SMOKE_TEST;
if (smoke) {
  const fail = (e: unknown) => {
    console.error("CAIRN_SMOKE_FAIL", e);
    app.exit(2);
  };
  process.on("uncaughtException", fail);
  process.on("unhandledRejection", fail);
}

app.setName("Cairn");
/** Development only: tests and screenshots point Cairn at a throwaway profile. Ignored in shipped builds. */
const testProfile = !app.isPackaged ? process.env.CAIRN_USER_DATA : undefined;
if (testProfile) {
  app.setPath("userData", testProfile);
  // Test profiles download into themselves, never into the real Downloads folder.
  app.setPath("downloads", join(testProfile, "Downloads"));
}

// Cairn's own UI is served from cairn://app/. Local pages are kept from reading other local files by src/shared/file-guard.ts.
// crx:// carries extensions' toolbar icons into that UI (electron-chrome-extensions); it has to count as
// secure too, or the secure cairn:// page blocks the icons as mixed content.
// Every renderer sandboxed, the ones Cairn doesn't make too: extensions' background workers run in
// processes of their own, and their preload (chrome.tabs.create, windows, commands from
// electron-chrome-extensions) only works in a sandboxed one. Cairn's own pages already were.
app.enableSandbox();

protocol.registerSchemesAsPrivileged([
  { scheme: "cairn", privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: "crx", privileges: { secure: true, supportFetchAPI: true } },
]);
const RENDERER_DIR = join(__dirname, "../renderer");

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

/**
 * Once Cairn is quitting, nothing is left to recover or show: a page or timer that throws on its
 * way out goes to the log, not to an error dialog (there used to be a pile of them at every quit).
 */
let quitting = false;
function quietQuit(): void {
  if (quitting) return;
  quitting = true;
  const log = (e: unknown) => console.error("Cairn: error while quitting:", (e instanceof Error ? (e.stack ?? e.message) : String(e)).replace(/\s*\n\s*/g, " | "));
  process.on("uncaughtException", log);
  process.on("unhandledRejection", log);
}
app.on("before-quit", quietQuit);
// Test runs say each step of quitting, so a quit that stalls says where.
if (testProfile) for (const step of ["before-quit", "window-all-closed", "will-quit", "quit"] as const) app.on(step as "quit", () => console.error(`Cairn: quit step ${step}`));

// Accounts set to "sign out when Cairn quits" are cleared before the app exits.
let forgotten = false;
app.on("will-quit", (e) => {
  if (forgotten || !cairn) return;
  forgotten = true;
  if (!cairn.forgetsOnQuit()) return;
  e.preventDefault();
  // Electron ignores app.quit() once quitting has come this far: Cairn used to stay running after
  // its window closed, with no window, until the system ended it. Exit once the sign-out is done.
  void cairn.forgetAccounts().finally(() => app.exit(0));
});

// Pages never get <webview> or Node, whatever they ask for.
app.on("web-contents-created", (_e, wc) => {
  wc.on("will-attach-webview", (ev) => ev.preventDefault());
});

void app.whenReady().then(() => {
  // The dock and menu bar say Cairn; the About window gives the full name.
  app.setAboutPanelOptions({ applicationName: "Cairn Browser", applicationVersion: app.getVersion(), website: "https://cairnbrowser.com" });
  // Handled before the UI loads, even with extensions off: a page can only ever load the schemes that
  // were handled when it loaded, so a handler added when extensions start left every icon a letter.
  // It finds the extensions when asked, and answers 404 while they're off.
  ElectronChromeExtensions.handleCRXProtocol(session.defaultSession);
  protocol.handle("cairn", (request) => {
    // Library thumbnails (downloads, captures) for the sidebar; only Cairn's own UI has this scheme.
    if (request.url.startsWith("cairn://files/")) return cairn ? cairn.filesResponse(request.url) : new Response("Not found", { status: 404 });
    const file = rendererFile(request.url, RENDERER_DIR);
    return file ? net.fetch(pathToFileURL(file).toString()) : new Response("Not found", { status: 404 });
  });
  // Widevine (castLabs ECS): Spotify and most paid video need it. The first launch
  // fetches the module from Google's component updater; later launches use the installed copy.
  // Not awaited, so the window never waits on the network; [] means a failed fetch never throws.
  void components.whenReady([]).catch(() => undefined);
  const dir = app.getPath("userData");
  let built = false;
  const instance: Cairn = new Cairn(
    { setup: join(dir, "setup.json"), library: join(dir, "library.json"), prefs: join(dir, "prefs.json") },
    // The Setup can change while the window is still being made (iCloud sync): the menu follows once it exists.
    () => built && buildMenu(instance),
  );
  built = true;
  cairn = instance;
  buildMenu(instance);
  if (smoke === "ui") {
    instance.win.webContents.once("did-finish-load", () => {
      console.log(`CAIRN_READY ${instance.win.webContents.getURL()}`);
      setTimeout(() => app.exit(0), 300);
    });
    instance.win.webContents.once("did-fail-load", (_e, code, desc, url) => {
      console.error("CAIRN_SMOKE_FAIL load", code, desc, url);
      app.exit(3);
    });
  }
  // Test hooks for the audit and screenshot scripts: development builds with a throwaway profile only.
  if (testProfile) {
    const hooks = globalThis as Record<string, unknown>;
    hooks.__cairnAct = (a: Action) => instance.act(a);
    hooks.__cairnState = () => instance.state();
    hooks.__cairnWin = () => instance.win;
    hooks.__cairnOpens = [];
    hooks.__cairnNotified = [];
    hooks.__cairnZoom = [];
    hooks.__cairnBrowsers = () => instance.browsers();
    hooks.__cairnExtensions = instance.extensionTestHooks();
    hooks.__cairnNotice = (url: string) => {
      const id = instance.state().activeTabId;
      if (id) instance.syncNotice(id, url);
    };
  }

  ipcMain.handle("cairn:state", (e) => (instance.isUi(e) ? instance.state() : null));
  ipcMain.handle("cairn:act", (e, action: Action) => (instance.isUi(e) ? instance.act(action) : { ok: false }));
  ipcMain.handle("cairn:browsers", (e) => (instance.isUi(e) ? instance.browsers() : []));

  for (const url of pendingUrls.splice(0)) instance.openExternalUrl(url);
  for (const arg of process.argv.slice(1)) if (/^https?:\/\//i.test(arg)) instance.openExternalUrl(arg);

  instance.win.on("close", quietQuit);
  if (testProfile) {
    instance.win.on("close", () => console.error("Cairn: quit step window close"));
    instance.win.on("closed", () => console.error("Cairn: quit step window closed"));
  }
  instance.win.on("closed", () => app.quit());
});

app.on("window-all-closed", () => app.quit());
