import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Served from https://<user>.github.io/cairn-browser/, so assets are relative.
export default defineConfig({ base: "./", plugins: [react(), tailwindcss()] });
