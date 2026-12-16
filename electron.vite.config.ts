import { resolve } from "node:path";
import { defineConfig } from "electron-vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import type { Plugin } from "vite";

/** The dev server's hot reload needs localhost in the UI's CSP; a built app never should. */
const buildCsp: Plugin = {
  name: "cairn-build-csp",
  apply: "build",
  transformIndexHtml: (html) => html.replace(" ws://localhost:* http://localhost:*", ""),
};

export default defineConfig({
  main: { build: { rollupOptions: { input: resolve(__dirname, "src/main/index.ts") } } },
  // Five preloads: the UI's bridge (with the extension buttons' element), swipe navigation for tabs, ad blocking's page side, what Cairn remembers about a page (typed text, reading position), and extensions' APIs (the library's, plus chrome.alarms). Sandboxed preloads can't require packages, so those are bundled in.
  preload: {
    build: {
      externalizeDeps: { exclude: ["@ghostery/adblocker-content", "electron-chrome-extensions"] },
      rollupOptions: { input: { index: resolve(__dirname, "src/preload/index.ts"), adblock: resolve(__dirname, "src/preload/adblock.ts"), gestures: resolve(__dirname, "src/preload/gestures.ts"), memory: resolve(__dirname, "src/preload/memory.ts"), "extension-api": resolve(__dirname, "src/preload/extension-api.ts") } },
    },
  },
  renderer: {
    root: resolve(__dirname, "src/renderer"),
    build: { rollupOptions: { input: resolve(__dirname, "src/renderer/index.html") } },
    plugins: [react(), tailwindcss(), buildCsp],
  },
});
