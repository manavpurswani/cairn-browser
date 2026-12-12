import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Served from https://cairnbrowser.com/ (and the old github.io path redirects there); relative assets work for both.
export default defineConfig({ base: "./", plugins: [react(), tailwindcss()] });
