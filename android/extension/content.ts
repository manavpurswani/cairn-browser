/**
 * Cairn's page side on Android, in every frame: Ghostery's hiding rules (asked of the
 * background). In the top frame only, it also takes the Setup's CSS and text size for the
 * site from the app, and answers the app's two questions: what the page says about itself
 * (for a citation) and its article (for reader view). Pages can't reach any of this.
 */
import browser from "webextension-polyfill";
import { injectCosmetics } from "@ghostery/adblocker-webextension-cosmetics";
import { Readability } from "@mozilla/readability";
import pageMeta from "cairn:page-meta";

if (/^https?:/.test(location.href)) injectCosmetics(window, true);

if (window === window.top && /^https?:/.test(location.href)) {
  const sheet = document.createElement("style");
  let css = "";
  let zoom = 1;
  const paint = () => {
    sheet.textContent = (zoom !== 1 ? `html{zoom:${zoom} !important}\n` : "") + css;
    if (!sheet.isConnected && sheet.textContent) (document.head ?? document.documentElement).append(sheet);
  };
  // The head arrives after document_start: move the sheet there so it lands after the page's own.
  document.addEventListener("DOMContentLoaded", () => sheet.isConnected && document.head?.append(sheet), { once: true });

  const port = browser.runtime.connectNative("cairn");
  port.onMessage.addListener((m: unknown) => {
    const msg = m as { type?: string; id?: number; css?: unknown; zoom?: unknown };
    switch (msg.type) {
      case "style":
        css = typeof msg.css === "string" ? msg.css : "";
        zoom = typeof msg.zoom === "number" && msg.zoom >= 0.5 && msg.zoom <= 3 ? msg.zoom : 1;
        paint();
        break;
      case "meta":
        port.postMessage({ type: "meta", id: msg.id, meta: { ...pageMeta(), url: location.href } });
        break;
      case "article": {
        let a: ReturnType<Readability["parse"]> = null;
        try {
          a = new Readability(document.cloneNode(true) as Document).parse();
        } catch {
          a = null;
        }
        const ok = a && (a.length ?? 0) >= 500 && a.content;
        port.postMessage({
          type: "article",
          id: msg.id,
          article: ok ? { title: a!.title ?? document.title, byline: a!.byline ?? "", site: a!.siteName ?? "", content: a!.content, url: location.href } : null,
        });
        break;
      }
    }
  });
  port.postMessage({ type: "hello", url: location.href });
}
