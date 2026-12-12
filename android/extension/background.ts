/**
 * Ad and tracker blocking on Android: Ghostery's engine (MPL-2.0), the same one and the same
 * prebuilt lists the desktop app uses. The app sends the Setup's say (blocking on or off, and
 * the sites let through) over the native port; nothing here talks to anything but the list
 * download, which is cached and refreshed weekly.
 */
import browser from "webextension-polyfill";
import type { Runtime } from "webextension-polyfill";
import { WebExtensionBlocker } from "@ghostery/adblocker-webextension";

type Details = {
  url: string;
  type: string;
  tabId: number;
  documentUrl?: string;
  originUrl?: string;
  frameAncestors?: { url: string }[];
};

let config = { block: true, allow: [] as string[] };
let blocker: WebExtensionBlocker | null = null;
let loading: Promise<void> | null = null;
/** The site each tab is showing, so a site you let through gets nothing in any of its frames. */
const tops = new Map<number, string>();

const WEEK = 7 * 24 * 3600 * 1000;

function hostOf(url: string | undefined): string {
  try {
    return url ? new URL(url).hostname.toLowerCase() : "";
  } catch {
    return "";
  }
}

/** The desktop's ruleMatches: "shop.example" and its subdomains; "*.example" only subdomains. */
function ruleMatches(rule: string, host: string): boolean {
  return rule.startsWith("*.") ? host.endsWith(rule.slice(1)) : host === rule || host.endsWith(`.${rule}`);
}

function allowed(host: string): boolean {
  return host !== "" && config.allow.some((r) => ruleMatches(r, host));
}

function pageHost(d: Details): string {
  if (d.type === "main_frame") return hostOf(d.url);
  const top = d.frameAncestors?.length ? d.frameAncestors[d.frameAncestors.length - 1].url : undefined;
  return hostOf(top) || tops.get(d.tabId) || hostOf(d.documentUrl ?? d.originUrl);
}

function load(): Promise<void> {
  loading ??= (async () => {
    const stamp = (await browser.storage.local.get("engineAt")).engineAt as number | undefined;
    if (stamp !== undefined && Date.now() - stamp > WEEK) await browser.storage.local.remove("engine");
    blocker = await WebExtensionBlocker.fromPrebuiltAdsAndTracking(fetch, {
      path: "engine",
      read: async (path: string) => {
        const v = (await browser.storage.local.get(path))[path];
        if (!(v instanceof Uint8Array)) throw new Error("no cached engine");
        return v;
      },
      write: async (path: string, buffer: Uint8Array) => {
        await browser.storage.local.set({ [path]: buffer, engineAt: Date.now() });
      },
    });
  })().catch(() => {
    // Offline the first time: try again on the next page.
    loading = null;
  });
  return loading;
}

const web = { urls: ["http://*/*", "https://*/*"] };

browser.webRequest.onBeforeRequest.addListener(
  (d) => {
    const details = d as unknown as Details;
    if (details.type === "main_frame" && details.tabId >= 0) tops.set(details.tabId, hostOf(details.url));
    if (!config.block) return {};
    if (!blocker) {
      void load();
      return {};
    }
    if (allowed(pageHost(details))) return {};
    return blocker.onBeforeRequest(browser, d);
  },
  web,
  ["blocking"],
);

browser.webRequest.onHeadersReceived.addListener(
  (d) => (blocker && config.block && !allowed(pageHost(d as unknown as Details)) ? blocker.onHeadersReceived(browser, d) : {}),
  web,
  ["blocking", "responseHeaders"],
);

// Hiding rules and anti-ad scripts, asked for by the content script in each frame.
browser.runtime.onMessage.addListener((msg: unknown, sender: Runtime.MessageSender) => {
  if ((msg as { action?: string } | null)?.action !== "getCosmeticsFilters") return undefined;
  const tabId = sender.tab?.id;
  const top = (tabId !== undefined ? tops.get(tabId) : undefined) || hostOf(sender.tab?.url);
  if (!blocker || !config.block || allowed(top) || allowed(hostOf(sender.url))) return Promise.resolve({ active: false });
  return blocker.onRuntimeMessage(browser, msg as Parameters<WebExtensionBlocker["onRuntimeMessage"]>[1], sender);
});

browser.tabs?.onRemoved?.addListener((tabId) => tops.delete(tabId));

const app = browser.runtime.connectNative("cairn");
app.onMessage.addListener((m: unknown) => {
  const msg = m as { type?: string; block?: unknown; allow?: unknown };
  if (msg.type !== "config") return;
  config = {
    block: msg.block !== false,
    allow: Array.isArray(msg.allow) ? msg.allow.filter((x): x is string => typeof x === "string").map((x) => x.toLowerCase()) : [],
  };
  if (config.block) void load();
});
app.postMessage({ type: "ready" });
