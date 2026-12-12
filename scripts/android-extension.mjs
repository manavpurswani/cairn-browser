/**
 * Builds the Android app's built-in extension (android/extension) into the app's assets.
 * The output is committed so the Android build needs no Node; test/android-extension.test.ts
 * fails when it's out of date. Run: node scripts/android-extension.mjs
 */
import { build } from "esbuild";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const SRC = join(ROOT, "android", "extension");
export const OUT = join(ROOT, "android", "app", "src", "main", "assets", "extension");

/** Reads a source as LF, so a Windows checkout builds the same bytes as everyone else's. */
const read = (path) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

/** The desktop's page-meta script (src/main/page-scripts.ts), as a function the content script calls. */
const pageMeta = {
  name: "page-meta",
  setup(b) {
    b.onResolve({ filter: /^cairn:page-meta$/ }, () => ({ path: "page-meta", namespace: "cairn" }));
    b.onLoad({ filter: /.*/, namespace: "cairn" }, () => {
      const src = read(join(ROOT, "src", "main", "page-scripts.ts"));
      const m = /export const PAGE_META = `([\s\S]*?)`;/.exec(src);
      if (!m || m[1].includes("${")) throw new Error("PAGE_META not found, or it interpolates");
      return { contents: `export default () => ${m[1]};`, loader: "js" };
    });
  },
};

/** Every file of the built extension, by name. */
export async function bundle() {
  const files = { "manifest.json": read(join(SRC, "manifest.json")) };
  for (const name of ["background", "content"]) {
    const r = await build({
      entryPoints: [join(SRC, `${name}.ts`)],
      bundle: true,
      write: false,
      format: "iife",
      target: "firefox128",
      platform: "browser",
      legalComments: "inline",
      charset: "utf8",
      plugins: [pageMeta],
      logLevel: "silent",
    });
    files[`${name}.js`] = r.outputFiles[0].text;
  }
  return files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(OUT, { recursive: true });
  for (const [name, text] of Object.entries(await bundle())) writeFileSync(join(OUT, name), text);
  console.log(`built ${OUT}`);
}
