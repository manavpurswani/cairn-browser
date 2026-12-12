import { resolve } from "node:path";
import { defineConfig } from "electron-vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  main: { build: { rollupOptions: { input: resolve(__dirname, "src/main/index.ts") } } },
  // Three preloads: the UI's bridge, swipe navigation for tabs, and ad blocking's page side (bundles Ghostery's DOM watcher, since sandboxed preloads can't require packages).
  preload: {
    build: {
      externalizeDeps: { exclude: ["@ghostery/adblocker-content"] },
      rollupOptions: { input: { index: resolve(__dirname, "src/preload/index.ts"), adblock: resolve(__dirname, "src/preload/adblock.ts"), gestures: resolve(__dirname, "src/preload/gestures.ts") } },
    },
  },
  renderer: {
    root: resolve(__dirname, "src/renderer"),
    build: { rollupOptions: { input: resolve(__dirname, "src/renderer/index.html") } },
    plugins: [react(), tailwindcss()],
  },
});
