/**
 * Ad blocking's page side: runs in every frame of every tab while blocking is on (see
 * main/adblock.ts). It asks for the frame's rules synchronously, so the anti-ad scripts run
 * before the page's own scripts (YouTube checks on load). Then it watches the page and asks
 * for hiding rules that match elements as they appear. Pages can't reach any of this.
 */
import { ipcRenderer, webFrame } from "electron";
import { DOMMonitor } from "@ghostery/adblocker-content";

type First = { styles: string; scripts: string[] } | null;

if (/^https?:/.test(location.href)) {
  const first = ipcRenderer.sendSync("cairn:adblock:start", location.href) as First;
  if (first) {
    for (const script of first.scripts) void webFrame.executeJavaScript(script).catch(() => undefined);
    if (first.styles) webFrame.insertCSS(first.styles, { cssOrigin: "user" });
    window.addEventListener(
      "DOMContentLoaded",
      () => {
        const monitor = new DOMMonitor((update) => {
          if (update.type !== "features") return;
          const features = { classes: update.classes, hrefs: update.hrefs, ids: update.ids };
          void ipcRenderer.invoke("cairn:adblock:update", location.href, features).then(
            (css: unknown) => {
              if (typeof css === "string" && css) webFrame.insertCSS(css, { cssOrigin: "user" });
            },
            () => undefined,
          );
        });
        monitor.queryAll(window);
        monitor.start(window);
        window.addEventListener("pagehide", () => monitor.stop(), { once: true });
      },
      { once: true, passive: true },
    );
  }
}
