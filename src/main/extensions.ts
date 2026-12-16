/**
 * Chrome extensions, from the Chrome Web Store or a folder on this computer.
 *
 * Each account's logins live in their own session, so every extension loads into each of them; the
 * private space's in-memory session never gets extensions (as in Chrome's incognito). The
 * chrome.* APIs Electron lacks (toolbar buttons, popups, tabs, menus, notifications) come from
 * electron-chrome-extensions (MIT), with one check added: a message must come from the extension it names.
 * chrome.alarms, which the library lacks too, is Cairn's own (src/main/alarms.ts), and so is
 * chrome.runtime.onInstalled, which Electron never sends.
 */
import { app, BrowserWindow, Menu, MenuItem, type ContextMenuParams, type Session, type WebContents } from "electron";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join, normalize, sep } from "node:path";
import { ElectronChromeExtensions } from "electron-chrome-extensions";
import { fromExtension, type ExtensionInfo } from "../shared/extensions";
import { ExtensionAlarms } from "./alarms";
import { isExtensionId } from "./crx";
import { checkForUpdate, compareVersions, fetchExtension, isVersion, type Unpacked } from "./webstore";

export interface ExtensionHost {
  readonly win: BrowserWindow;
  /** Opens a tab for an extension and returns its page, or null. */
  openTab(url: string, active: boolean): WebContents | null;
  selectTab(wc: WebContents): void;
  closeTab(wc: WebContents): void;
  /** The list or a toolbar button changed: tell the UI. */
  changed(): void;
  /** Asks you, then removes the extension (its button's right-click menu). */
  remove(id: string): void;
  /** Labels in the UI's language. */
  label(key: "ext.options" | "ext.removeMenu"): string;
}

/** The library's toolbar-button API, the parts Cairn replaces. */
interface ActionApi {
  activateContextMenu(details: { extensionId: string; anchorRect: { x: number; y: number; width: number; height: number } }): void;
  ctx: { store: { buildMenuItems(extensionId: string, menuType: string): MenuItem[] } };
}

/** What chrome.windows.create passes (the parts Cairn uses). */
type WindowDetails = { url?: string | string[]; width?: number; height?: number; left?: number; top?: number; focused?: boolean };

const UPDATE_EVERY = 5 * 60 * 60 * 1000;
const FIRST_UPDATE_CHECK = 2 * 60 * 1000;

type SenderEvent = { type: string; sender?: WebContents; senderFrame?: { url: string } | null; serviceWorker?: { scope: string } };
type Listener = { type: string; host?: WebContents };
export interface Router {
  onExtensionMessage(event: SenderEvent, id: string | undefined, ...rest: unknown[]): Promise<unknown>;
  addListener(listener: Listener, id: string, name: string): void;
  /** Starts the extension's worker if it has to, then delivers the event. */
  sendEvent(id: string, name: string, ...args: unknown[]): void;
  handle(name: string, callback: (event: { extension: { id: string } }, ...args: unknown[]) => unknown, opts?: { permission?: string }): void;
}

/** Extension pages' and workers' preload: the library's, with chrome.alarms added first (src/preload/extension-api.ts). */
const EXTENSION_PRELOAD = join(__dirname, "../preload/extension-api.js");

/** Where a message to the extension system came from: the page's address, or the service worker's scope. */
export function senderUrl(event: SenderEvent): string | undefined {
  if (event.type === "service-worker") return event.serviceWorker?.scope;
  return event.senderFrame?.url || event.sender?.getURL();
}

/**
 * The library takes the extension ID a page sends at its word. This makes it check: a call or an
 * event listener must come from chrome-extension://<that id>/, so one extension can't act as another.
 */
export function harden(router: Pick<Router, "onExtensionMessage" | "addListener">): void {
  const call = router.onExtensionMessage.bind(router);
  router.onExtensionMessage = (event, id, ...rest) => {
    if (id !== undefined && !fromExtension(senderUrl(event), id)) return Promise.reject(new Error("Cairn: message from outside the extension it names"));
    return call(event, id, ...rest);
  };
  const listen = router.addListener.bind(router);
  router.addListener = (listener, id, name) => {
    if (listener.type === "frame" && !fromExtension(listener.host?.getURL(), id)) return;
    listen(listener, id, name);
  };
}

/** The name an extension shows, with Chrome's __MSG_key__ placeholders filled from its _locales. */
export function displayName(path: string, manifest: Record<string, unknown>, locale = app.getLocale()): string {
  const raw = typeof manifest.name === "string" ? manifest.name : "";
  const key = /^__MSG_(\w+)__$/.exec(raw)?.[1];
  if (!key) return raw || "Extension";
  const fallback = typeof manifest.default_locale === "string" ? manifest.default_locale : "en";
  for (const loc of [locale.replace("-", "_"), locale.split("-")[0], fallback, "en"]) {
    try {
      const messages = JSON.parse(readFileSync(join(path, "_locales", loc, "messages.json"), "utf8")) as Record<string, { message?: string }>;
      const hit = Object.entries(messages).find(([k]) => k.toLowerCase() === key.toLowerCase())?.[1]?.message;
      if (hit) return hit;
    } catch {
      // try the next locale
    }
  }
  return raw;
}

/** Installed Web Store extensions in dir: <id>/<version>/manifest.json, newest version of each. */
export function installedIn(dir: string): { id: string; version: string; path: string }[] {
  if (!existsSync(dir)) return [];
  const out: { id: string; version: string; path: string }[] = [];
  for (const id of readdirSync(dir)) {
    if (!isExtensionId(id)) continue;
    const versions = readdirSync(join(dir, id))
      .filter((v) => isVersion(v) && existsSync(join(dir, id, v, "manifest.json")))
      .sort((a, b) => compareVersions(b, a));
    if (versions[0]) out.push({ id, version: versions[0], path: join(dir, id, versions[0]) });
  }
  return out;
}

export class Extensions {
  readonly dir = join(app.getPath("userData"), "Extensions");
  private readonly apis = new Map<Session, ElectronChromeExtensions>();
  private readonly alarms = new Map<Session, ExtensionAlarms>();
  /** The page Cairn is telling the library about, while it does (see removeTab). */
  private forgetting: WebContents | null = null;
  private on = false;
  private timer: NodeJS.Timeout | null = null;
  /** Updates that ask for more than the version you added; they wait until you add the extension again. */
  private readonly held = new Set<string>();
  /**
   * Extensions just added or updated, waiting to hear chrome.runtime.onInstalled, which Electron
   * never sends (src/preload/extension-installed.ts). Each hears it once, in the first space that asks.
   */
  private readonly introductions = new Map<string, { reason: "install" | "update"; previousVersion?: string }>();

  constructor(
    private readonly host: ExtensionHost,
    /** Folders loaded with "Load unpacked", kept in prefs. */
    private unpacked: string[],
  ) {}

  get enabled(): boolean {
    return this.on;
  }

  /** Turns extensions on for these sessions and the tabs already open. */
  async start(sessions: Session[], tabs: WebContents[], active: WebContents | null): Promise<void> {
    this.on = true;
    for (const s of sessions) await this.attach(s);
    for (const wc of tabs) this.addTab(wc);
    if (active) this.selectTab(active);
    if (!this.timer && !process.env.CAIRN_SMOKE_TEST) {
      setTimeout(() => void this.updateAll(), FIRST_UPDATE_CHECK).unref?.();
      this.timer = setInterval(() => void this.updateAll(), UPDATE_EVERY);
      this.timer.unref?.();
    }
    this.host.changed();
  }

  /** Unloads every extension. Installed ones stay on disk for when you turn extensions on again. */
  stop(): void {
    this.on = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const s of this.apis.keys()) for (const e of s.extensions.getAllExtensions()) s.extensions.removeExtension(e.id);
    this.host.changed();
  }

  /** A session (an account's logins) gets the extension APIs and every installed extension. */
  async attach(s: Session): Promise<void> {
    if (!this.on || !s.isPersistent()) return;
    if (!this.apis.has(s)) {
      const api = new ElectronChromeExtensions({
        session: s,
        createTab: async (details) => {
          const wc = this.host.openTab(details.url ?? "about:blank", details.active !== false);
          if (!wc) throw new Error("Cairn couldn't open a tab");
          return [wc, this.host.win];
        },
        selectTab: (wc) => this.host.selectTab(wc),
        // chrome.tabs.remove. The library also calls this when Cairn says a page is gone (removeTab
        // below), and that page's tab must stay: a sleeping or snoozed tab only lost its page.
        removeTab: (wc) => {
          if (wc !== this.forgetting) this.host.closeTab(wc);
        },
        createWindow: async (details) => this.extensionWindow(s, details),
        removeWindow: (win) => {
          if (win !== this.host.win && !win.isDestroyed()) win.close();
        },
      });
      const router = (api as unknown as { ctx: { router: Router } }).ctx.router;
      // The button's right-click menu, with Remove: the library offers that only in development builds.
      const action = (api as unknown as { api: { browserAction: ActionApi } }).api.browserAction;
      action.activateContextMenu = (details) => this.actionMenu(s, action, details);
      harden(router);
      // The library's own preload, swapped for one that adds chrome.alarms before the library freezes chrome.
      s.unregisterPreloadScript("crx-mv2-preload");
      s.unregisterPreloadScript("crx-mv3-preload");
      s.registerPreloadScript({ id: "cairn-crx-frame", type: "frame", filePath: EXTENSION_PRELOAD });
      s.registerPreloadScript({ id: "cairn-crx-worker", type: "service-worker", filePath: EXTENSION_PRELOAD });
      const alarms = new ExtensionAlarms(join(s.storagePath ?? app.getPath("userData"), "Cairn Extension Alarms.json"), (id, alarm) => router.sendEvent(id, "alarms.onAlarm", alarm), () => this.on);
      const opts = { permission: "alarms" };
      router.handle("alarms.create", (e, name, info) => alarms.create(e.extension.id, name, info), opts);
      router.handle("alarms.get", (e, name) => alarms.get(e.extension.id, name), opts);
      router.handle("alarms.getAll", (e) => alarms.getAll(e.extension.id), opts);
      router.handle("alarms.clear", (e, name) => alarms.clear(e.extension.id, name), opts);
      router.handle("alarms.clearAll", (e) => alarms.clearAll(e.extension.id), opts);
      this.alarms.set(s, alarms);
      // Cairn's preload saying the library's APIs didn't make it into an extension (src/preload/extension-report.ts).
      router.handle("cairn.report", (e, text) => void console.warn(`Cairn: extension ${e.extension.id} ${String(text).slice(0, 1000)}`));
      router.handle("runtime.cairnInstalled", (e) => {
        const details = this.introductions.get(e.extension.id);
        this.introductions.delete(e.extension.id);
        return details ?? null;
      });
      this.apis.set(s, api);
      s.extensions.on("extension-loaded", () => this.host.changed());
      s.extensions.on("extension-unloaded", () => this.host.changed());
    }
    for (const e of installedIn(this.dir)) await this.load(s, e.path, e.id);
    for (const path of this.unpacked) await this.load(s, path);
  }

  /** An extension button's right-click menu: its name (its page), its own items, Options and Remove. */
  private actionMenu(s: Session, action: ActionApi, { extensionId, anchorRect }: Parameters<ActionApi["activateContextMenu"]>[0]): void {
    const ext = s.extensions.getExtension(extensionId);
    if (!ext) return;
    const manifest = ext.manifest as { homepage_url?: unknown; options_page?: unknown; options_ui?: { page?: unknown } };
    const home = typeof manifest.homepage_url === "string" && /^https:\/\//i.test(manifest.homepage_url) ? manifest.homepage_url : `https://chromewebstore.google.com/detail/${ext.id}`;
    const options = typeof manifest.options_page === "string" ? manifest.options_page : typeof manifest.options_ui?.page === "string" ? manifest.options_ui.page : undefined;
    const menu = new Menu();
    menu.append(new MenuItem({ label: ext.name, click: () => void this.host.openTab(home, true) }));
    const own = action.ctx.store.buildMenuItems(extensionId, "browser_action");
    if (own.length) {
      menu.append(new MenuItem({ type: "separator" }));
      for (const item of own) menu.append(item);
    }
    menu.append(new MenuItem({ type: "separator" }));
    menu.append(new MenuItem({ label: this.host.label("ext.options"), enabled: !!options, click: () => void (options && this.host.openTab(`chrome-extension://${ext.id}/${options.replace(/^\//, "")}`, true)) }));
    menu.append(new MenuItem({ label: this.host.label("ext.removeMenu"), click: () => this.host.remove(ext.id) }));
    menu.popup({ window: this.host.win, x: Math.floor(anchorRect.x), y: Math.floor(anchorRect.y + anchorRect.height) });
  }

  /** Pop-out windows (chrome.windows.create) show the extension's own pages only; web addresses become tabs. */
  private async extensionWindow(s: Session, details: WindowDetails): Promise<BrowserWindow> {
    const url = Array.isArray(details.url) ? details.url[0] : details.url;
    if (!url || !url.startsWith("chrome-extension://") || !s.extensions.getExtension(new URL(url).hostname)) {
      if (url && /^https?:/i.test(url)) this.host.openTab(url, details.focused !== false);
      return this.host.win;
    }
    const win = new BrowserWindow({
      width: Math.min(Math.max(details.width ?? 420, 240), 1600),
      height: Math.min(Math.max(details.height ?? 640, 240), 1200),
      ...(typeof details.left === "number" && typeof details.top === "number" ? { x: details.left, y: details.top } : {}),
      title: "Cairn",
      webPreferences: { session: s, sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    win.webContents.setWindowOpenHandler((d) => {
      if (/^https?:/i.test(d.url)) this.host.openTab(d.url, true);
      return { action: "deny" };
    });
    win.webContents.on("will-navigate", (e) => {
      if (!e.url.startsWith(url.slice(0, url.indexOf("/", "chrome-extension://".length) + 1))) e.preventDefault();
    });
    void win.loadURL(url);
    return win;
  }

  private async load(s: Session, path: string, id?: string): Promise<void> {
    if (id && s.extensions.getExtension(id)) return;
    try {
      const ext = await s.extensions.loadExtension(path);
      const manifest = ext.manifest as { manifest_version?: number; background?: { service_worker?: string } };
      if (manifest.manifest_version === 3 && manifest.background?.service_worker) {
        // A worker that won't start leaves the extension with no popup, icon state or page scripts: say why.
        await s.serviceWorkers.startWorkerForScope(`chrome-extension://${ext.id}/`).catch((e: unknown) => console.error(`Cairn: the extension ${ext.id}'s background worker didn't start:`, e instanceof Error ? e.message : e));
      }
    } catch (e) {
      console.error(`Cairn: couldn't load the extension in ${path}:`, e instanceof Error ? e.message : e);
    }
  }

  private get sessions(): Session[] {
    return [...this.apis.keys()];
  }

  /** Names by folder: the UI asks for the list on every change, and names come from files. */
  private readonly names = new Map<string, string>();

  list(): ExtensionInfo[] {
    const s = this.sessions[0];
    if (!s) return [];
    const store = normalize(this.dir) + sep;
    const nameOf = (path: string, manifest: Record<string, unknown>) => {
      let name = this.names.get(path);
      if (name === undefined) this.names.set(path, (name = displayName(path, manifest)));
      return name;
    };
    return s.extensions
      .getAllExtensions()
      .map((e) => ({ id: e.id, name: nameOf(e.path, e.manifest as Record<string, unknown>), version: e.version, unpacked: !normalize(e.path).startsWith(store) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  has(id: string): boolean {
    return this.sessions.some((s) => !!s.extensions.getExtension(id));
  }

  /** Downloads and checks an extension, without loading it: the caller asks you first. */
  download(id: string): Promise<Unpacked> {
    return fetchExtension(id, this.dir);
  }

  /** Loads a downloaded extension everywhere and drops its older versions. */
  async add(u: Unpacked): Promise<void> {
    this.held.delete(u.id);
    const before = this.sessions.map((s) => s.extensions.getExtension(u.id)?.version).find(Boolean);
    this.introductions.set(u.id, before ? { reason: "update", previousVersion: before } : { reason: "install" });
    for (const s of this.sessions) {
      if (s.extensions.getExtension(u.id)) s.extensions.removeExtension(u.id);
      await this.load(s, u.path, u.id);
    }
    await this.dropOldVersions(u.id, u.version);
  }

  /** A downloaded extension you said no to. */
  async discard(u: Unpacked): Promise<void> {
    if (!installedIn(this.dir).some((e) => e.id === u.id && e.version === u.version && e.path !== u.path)) {
      await rm(join(this.dir, u.id), { recursive: true, force: true });
    }
  }

  private async dropOldVersions(id: string, keep: string): Promise<void> {
    const dir = join(this.dir, id);
    if (!existsSync(dir)) return;
    for (const v of readdirSync(dir)) if (v !== keep) await rm(join(dir, v), { recursive: true, force: true }).catch(() => undefined);
  }

  /** Loads an extension from a folder (for developers). Returns its ID, or throws. */
  async addUnpacked(path: string): Promise<{ id: string; paths: string[] }> {
    const s = this.sessions[0];
    if (!s) throw new Error("Extensions are off");
    const ext = await s.extensions.loadExtension(path);
    if (!this.unpacked.includes(path)) this.introductions.set(ext.id, { reason: "install" });
    for (const other of this.sessions.slice(1)) await this.load(other, path, ext.id);
    if (!this.unpacked.includes(path)) this.unpacked = [...this.unpacked, path];
    return { id: ext.id, paths: this.unpacked };
  }

  /** Removes an extension from every space and deletes it. Returns the unpacked folders still loaded. */
  async remove(id: string): Promise<string[]> {
    let path: string | undefined;
    for (const s of this.sessions) {
      const e = s.extensions.getExtension(id);
      if (e) {
        path = e.path;
        s.extensions.removeExtension(id);
      }
    }
    for (const alarms of this.alarms.values()) alarms.clearAll(id);
    if (path && this.unpacked.includes(path)) this.unpacked = this.unpacked.filter((p) => p !== path);
    else if (isExtensionId(id)) await rm(join(this.dir, id), { recursive: true, force: true });
    this.host.changed();
    return this.unpacked;
  }

  /** Keeps Web Store extensions current, as Chrome does. Updates that want new permissions wait for you. */
  async updateAll(): Promise<void> {
    if (!this.on) return;
    for (const e of installedIn(this.dir)) {
      if (this.held.has(e.id)) continue;
      try {
        const offer = await checkForUpdate(e.id, e.version);
        if (!offer) continue;
        const before = JSON.parse(readFileSync(join(e.path, "manifest.json"), "utf8")) as Record<string, unknown>;
        const next = await fetchExtension(e.id, this.dir, offer.url);
        if (asksForMore(before, next.manifest)) {
          this.held.add(e.id);
          await rm(next.path, { recursive: true, force: true });
          continue;
        }
        await this.add(next);
      } catch (err) {
        console.error(`Cairn: update check for ${e.id} failed:`, err instanceof Error ? err.message : err);
      }
    }
  }

  private api(wc: WebContents): ElectronChromeExtensions | undefined {
    return this.on ? this.apis.get(wc.session) : undefined;
  }

  addTab(wc: WebContents): void {
    try {
      this.api(wc)?.addTab(wc, this.host.win);
    } catch {
      // a tab in a session without extensions (the private space)
    }
  }

  /** A tab's page is gone (closed, asleep or snoozed): extensions stop seeing it. The tab itself is Cairn's business. */
  removeTab(wc: WebContents): void {
    this.forgetting = wc;
    try {
      this.api(wc)?.removeTab(wc);
    } catch {
      // not tracked
    } finally {
      this.forgetting = null;
    }
  }

  selectTab(wc: WebContents): void {
    try {
      this.api(wc)?.selectTab(wc);
    } catch {
      // not tracked
    }
  }

  /** Items extensions added to the right-click menu for this page. */
  menuItems(wc: WebContents, params: ContextMenuParams): MenuItem[] {
    try {
      return this.api(wc)?.getContextMenuItems(wc, params) ?? [];
    } catch {
      return [];
    }
  }
}

const permissionSet = (m: Record<string, unknown>): Set<string> => {
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const scripts = Array.isArray(m.content_scripts) ? (m.content_scripts as { matches?: unknown }[]).flatMap((c) => list(c.matches)) : [];
  return new Set([...list(m.permissions), ...list(m.host_permissions), ...scripts]);
};

/** Whether a new version asks for permissions or sites the installed one didn't. */
export function asksForMore(before: Record<string, unknown>, after: Record<string, unknown>): boolean {
  const had = permissionSet(before);
  return [...permissionSet(after)].some((p) => !had.has(p));
}
