/**
 * Built-in ad and tracker blocking (Ghostery's engine, MPL-2.0), driven by the Setup file:
 * behavior.blockAds turns it on or off, and a site rule with "ads": false lets that site
 * through. Blocking a request never sends anything anywhere; the only network use is
 * fetching the prebuilt filter lists, which are cached in the profile.
 *
 * Cosmetic filtering (hiding ad slots, YouTube's in-video ads) needs Ghostery's small
 * preload in pages. It's the one script Cairn lets into web pages, and only while
 * blocking is on.
 */
import { net } from "electron";
import type { Session } from "electron";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { ElectronBlocker } from "@ghostery/adblocker-electron";
import { ruleMatches } from "../shared/setup";
import type { SiteRule } from "../shared/setup";

/** Ghostery's cosmetic preload, resolved the same way the library does (it isn't exported). */
function preloadPath(): string {
  return createRequire(__filename).resolve("@ghostery/adblocker-electron-preload");
}

/** The host of the page a request belongs to: the page itself for navigations, else its tab. */
export function pageHost(url: string, resourceType: string | undefined, pageUrl: string | undefined): string {
  try {
    return new URL(resourceType === "mainFrame" ? url : (pageUrl ?? url)).hostname;
  } catch {
    return "";
  }
}

export class AdBlock {
  private blocker: ElectronBlocker | null = null;
  private loading: Promise<ElectronBlocker | null> | null = null;
  private allowSites: SiteRule[] = [];
  private wanted = false;
  /** Sessions of spaces with separate logins, and their registered cosmetic preload. */
  private readonly extra = new Map<Session, string | null>();

  constructor(
    private readonly session: Session,
    private readonly cachePath: string,
  ) {}

  /**
   * Spaces with separate logins have their own session and get the same blocking.
   * Ghostery's enableBlockingInSession registers global IPC handlers, so it can only run for
   * one session; extra sessions attach the per-session parts (requests, headers, the cosmetic
   * preload) and share those handlers.
   */
  addSession(session: Session): void {
    if (session === this.session || this.extra.has(session)) return;
    this.extra.set(session, null);
    if (this.wanted && this.blocker?.isBlockingEnabled(this.session)) this.attach(session);
  }

  private attach(s: Session): void {
    const b = this.blocker;
    if (!b || this.extra.get(s)) return;
    if (b.config.loadCosmeticFilters) this.extra.set(s, s.registerPreloadScript({ type: "frame", filePath: preloadPath() }));
    else this.extra.set(s, "");
    s.webRequest.onHeadersReceived({ urls: ["<all_urls>"] }, (d, cb) => b.onHeadersReceived(d, cb));
    s.webRequest.onBeforeRequest({ urls: ["<all_urls>"] }, (d, cb) => b.onBeforeRequest(d, cb));
  }

  private detach(s: Session): void {
    const id = this.extra.get(s);
    if (id === null || id === undefined) return;
    s.webRequest.onHeadersReceived(null);
    s.webRequest.onBeforeRequest(null);
    if (id) s.unregisterPreloadScript(id);
    this.extra.set(s, null);
  }

  /** Applies the Setup: on/off, and which sites are let through. Safe to call on every Setup change. */
  async apply(enabled: boolean, allowSites: SiteRule[]): Promise<void> {
    this.wanted = enabled;
    this.allowSites = allowSites;
    if (!enabled) {
      for (const s of this.extra.keys()) this.detach(s);
      if (this.blocker?.isBlockingEnabled(this.session)) this.blocker.disableBlockingInSession(this.session);
      return;
    }
    const blocker = await this.load();
    if (!blocker || !this.wanted) return;
    if (!blocker.isBlockingEnabled(this.session)) blocker.enableBlockingInSession(this.session);
    for (const s of this.extra.keys()) this.attach(s);
  }

  private allowed(host: string): boolean {
    return host !== "" && this.allowSites.some((r) => ruleMatches(r, host));
  }

  /** Ghostery's session handlers call these methods on every request, so wrapping them adds the site exceptions. */
  private wrap(b: ElectronBlocker): ElectronBlocker {
    const { onBeforeRequest, onHeadersReceived, onInjectCosmeticFilters } = b;
    b.onBeforeRequest = (details, callback) =>
      this.allowed(pageHost(details.url, details.resourceType, details.webContents?.getURL())) ? callback({}) : onBeforeRequest(details, callback);
    b.onHeadersReceived = (details, callback) =>
      this.allowed(pageHost(details.url, details.resourceType, details.webContents?.getURL())) ? callback({}) : onHeadersReceived(details, callback);
    b.onInjectCosmeticFilters = async (event, url, msg) => (this.allowed(pageHost(url, "mainFrame", undefined)) ? undefined : onInjectCosmeticFilters(event, url, msg));
    return b;
  }

  private load(): Promise<ElectronBlocker | null> {
    if (this.blocker) return Promise.resolve(this.blocker);
    this.loading ??= ElectronBlocker.fromPrebuiltAdsAndTracking((url: string) => net.fetch(url), {
      path: this.cachePath,
      read: (path: string) => readFile(path),
      write: (path: string, data: Uint8Array) => writeFile(path, data),
    })
      .then((b) => (this.blocker = this.wrap(b)))
      .catch(() => {
        // Offline on first launch with no cache: browse unblocked, retry on the next Setup change.
        this.loading = null;
        return null;
      });
    return this.loading;
  }
}
