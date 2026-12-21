/**
 * Built-in ad and tracker blocking (Ghostery's engine, MPL-2.0), driven by the Setup file:
 * behavior.blockAds turns it on or off, and a site rule with "ads": false lets that site
 * through. Blocking a request never sends anything anywhere; the only network use is
 * fetching the prebuilt filter lists, which are cached in the profile.
 *
 * Cosmetic filtering (hiding ad slots, and the small anti-ad scripts sites like YouTube
 * need) goes through Cairn's own preload, preload/adblock.ts, the one script Cairn lets
 * into web pages, and only while blocking is on. Ghostery's Electron helper isn't used for
 * this part: it runs those scripts from the main process once the page has already
 * started, and unwrapped, so two that declare the same name break each other (on YouTube
 * that crashed the page's own code). The preload asks for them synchronously and runs each
 * in its own block, in the frame that asked, before the page's scripts.
 */
import { ipcMain, net } from "electron";
import type { Session, WebContents, WebFrameMain } from "electron";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "tldts-experimental";
import { ElectronBlocker } from "@ghostery/adblocker-electron";
import { ruleMatches } from "../shared/setup";
import { fileGuard } from "../shared/file-guard";
import { isGoogleRejection, isGoogleSignIn, REJECTION_COOKIES, signInUserAgent } from "./user-agent";
import type { SiteRule } from "../shared/setup";

/** Cairn's cosmetic preload, built next to the UI preload. */
const PRELOAD = join(__dirname, "../preload/adblock.js");

/** The host of the page a request belongs to: the page itself for navigations, else its tab. */
export function pageHost(url: string, resourceType: string | undefined, pageUrl: string | undefined): string {
  try {
    return new URL(resourceType === "mainFrame" ? url : (pageUrl ?? url)).hostname;
  } catch {
    return "";
  }
}

/**
 * One anti-ad script, ready to run in a page. The block keeps its top-level names
 * (several declare `class JSONPath`) from colliding with the next script's, and a script
 * that throws can't stop the rest. Ghostery's browser extension wraps them the same way.
 */
export function wrapScriptlet(script: string): string {
  return `try{${script}\n}catch(e){}`;
}

/** Features of new page elements the preload reports, for hiding rules that match them. */
export type DomFeatures = { classes: string[]; hrefs: string[]; ids: string[] };

export class AdBlock {
  private blocker: ElectronBlocker | null = null;
  private loading: Promise<ElectronBlocker | null> | null = null;
  private allowSites: SiteRule[] = [];
  private wanted = false;
  /** Every session tabs use (the shared one, plus spaces with separate logins), and its registered preload while blocking. */
  private readonly sessions = new Map<Session, string | null>();

  constructor(
    session: Session,
    private readonly cachePath: string,
  ) {
    this.addSession(session);
    // The preload's questions. Both answer nothing while blocking is off for that page's session.
    // Pages can call these too (the preload runs in their process), so take only sane sizes.
    ipcMain.on("cairn:adblock:start", (e, url: unknown) => {
      e.returnValue = typeof url === "string" && url.length <= MAX_TEXT ? this.cosmetics(e.sender, url, undefined) : null;
    });
    ipcMain.handle("cairn:adblock:update", (e, url: unknown, features: unknown) => {
      const f = readFeatures(features);
      return typeof url === "string" && url.length <= MAX_TEXT && f ? (this.cosmetics(e.sender, url, f)?.styles ?? "") : "";
    });
  }

  /** Spaces with separate logins have their own session and get the same blocking. */
  addSession(session: Session): void {
    if (this.sessions.has(session)) return;
    this.sessions.set(session, null);
    // Electron keeps one onBeforeRequest listener per session, so this one stays for good: it
    // always applies the local-file guard, and hands the rest to the blocker while it's attached.
    session.webRequest.onBeforeRequest({ urls: ["<all_urls>"] }, (d, cb) => {
      if (fileGuard(d.url, d.resourceType, requester(d)) === "cancel") return cb({ cancel: true });
      const b = this.blocker;
      if (!b || !this.sessions.get(session) || this.allowed(pageHost(d.url, d.resourceType, d.webContents?.getURL()))) return cb({});
      b.onBeforeRequest(d, cb);
    });
    // Electron keeps one onBeforeSendHeaders listener per session too, so both jobs live here:
    // what a local page loads from the web goes without cookies (see file-guard.ts), and Google's
    // sign-in pages get Electron's own user agent (see user-agent.ts).
    session.webRequest.onBeforeSendHeaders({ urls: ["http://*/*", "https://*/*"] }, (d, cb) => {
      const anonymous = fileGuard(d.url, d.resourceType, requester(d)) === "anonymous";
      const signIn = isGoogleSignIn(d.url);
      if (!anonymous && !signIn) return cb({});
      let headers = d.requestHeaders;
      if (anonymous) headers = Object.fromEntries(Object.entries(headers).filter(([k]) => k.toLowerCase() !== "cookie"));
      if (signIn) {
        const key = Object.keys(headers).find((k) => k.toLowerCase() === "user-agent") ?? "User-Agent";
        headers = { ...headers, [key]: signInUserAgent(headers[key] ?? session.getUserAgent(), process.versions.electron) };
        // Refused once, Google refuses that space every time after: start the next try clean.
        if (isGoogleRejection(d.url)) for (const name of REJECTION_COOKIES) void session.cookies.remove("https://accounts.google.com/", name).catch(() => undefined);
      }
      cb({ requestHeaders: headers });
    });
    if (this.wanted && this.blocker) this.attach(session);
  }

  private attach(s: Session): void {
    const b = this.blocker;
    if (!b || this.sessions.get(s)) return;
    this.sessions.set(s, s.registerPreloadScript({ type: "frame", filePath: PRELOAD }));
    s.webRequest.onHeadersReceived({ urls: ["<all_urls>"] }, (d, cb) =>
      this.allowed(pageHost(d.url, d.resourceType, d.webContents?.getURL())) ? cb({}) : b.onHeadersReceived(d, cb),
    );
  }

  private detach(s: Session): void {
    const id = this.sessions.get(s);
    if (!id) return;
    s.webRequest.onHeadersReceived(null);
    s.unregisterPreloadScript(id);
    this.sessions.set(s, null);
  }

  /** Applies the Setup: on/off, and which sites are let through. Safe to call on every Setup change. */
  async apply(enabled: boolean, allowSites: SiteRule[]): Promise<void> {
    this.wanted = enabled;
    this.allowSites = allowSites;
    if (!enabled) {
      for (const s of this.sessions.keys()) this.detach(s);
      return;
    }
    const blocker = await this.load();
    if (!blocker || !this.wanted) return;
    for (const s of this.sessions.keys()) this.attach(s);
  }

  private allowed(host: string): boolean {
    return host !== "" && this.allowSites.some((r) => ruleMatches(r, host));
  }

  /**
   * Hiding rules and anti-ad scripts for one frame. With no features it's the frame's first
   * ask (rules for its address, plus scripts); with features, only the hiding rules that
   * match those new elements. A site you let through gets nothing, in all of its frames.
   */
  private cosmetics(sender: WebContents, url: string, features: DomFeatures | undefined): { styles: string; scripts: string[] } | null {
    const b = this.blocker;
    if (!b || !this.wanted || !this.sessions.get(sender.session)) return null;
    if (!/^https?:/i.test(url) || this.allowed(pageHost(url, "mainFrame", undefined)) || this.allowed(pageHost(sender.getURL(), "mainFrame", undefined))) return null;
    const { hostname, domain } = parse(url);
    const first = features === undefined;
    const { active, styles, scripts } = b.getCosmeticsFilters({
      url,
      hostname: hostname ?? "",
      domain: domain ?? "",
      classes: features?.classes,
      hrefs: features?.hrefs,
      ids: features?.ids,
      getBaseRules: first,
      getInjectionRules: first,
      getExtendedRules: false,
      getRulesFromHostname: first,
      getRulesFromDOM: !first,
    });
    if (active === false) return null;
    return { styles, scripts: scripts.map(wrapScriptlet) };
  }

  private load(): Promise<ElectronBlocker | null> {
    if (this.blocker) return Promise.resolve(this.blocker);
    this.loading ??= ElectronBlocker.fromPrebuiltAdsAndTracking((url: string) => net.fetch(url), {
      path: this.cachePath,
      read: (path: string) => readFile(path),
      write: (path: string, data: Uint8Array) => writeFile(path, data),
    })
      .then((b) => (this.blocker = b))
      .catch(() => {
        // Offline on first launch with no cache: browse unblocked, retry on the next Setup change.
        this.loading = null;
        return null;
      });
    return this.loading;
  }
}

/** The URL of the frame that made a request: the tab's page when the frame has gone. */
function requester(d: { frame?: WebFrameMain | null; webContents?: WebContents }): string | undefined {
  try {
    return d.frame?.url || d.webContents?.getURL();
  } catch {
    return d.webContents?.getURL();
  }
}

const MAX_TEXT = 2048;
const MAX_FEATURES = 5000;

/**
 * The class names, links and ids a page reported, checked and capped: a hostile page could send
 * millions of them, or huge strings, to slow the whole browser down.
 */
export function readFeatures(x: unknown): DomFeatures | null {
  if (typeof x !== "object" || x === null) return null;
  const f = x as Record<string, unknown>;
  const list = (v: unknown): string[] | null =>
    Array.isArray(v) ? v.slice(0, MAX_FEATURES).filter((s): s is string => typeof s === "string" && s.length <= MAX_TEXT) : null;
  const classes = list(f.classes);
  const hrefs = list(f.hrefs);
  const ids = list(f.ids);
  return classes && hrefs && ids ? { classes, hrefs, ids } : null;
}
