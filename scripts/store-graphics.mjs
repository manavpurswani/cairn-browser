/**
 * Renders the store graphics in docs/store/ with a headless browser (no window opens):
 * - feature-graphic.png: Google Play's 1024 x 500 banner, from feature-graphic.html.
 * - play-icon.png: Play's 512 x 512 icon, the iPhone's full-bleed icon scaled down (Play rounds it).
 * Run: node scripts/store-graphics.mjs (uses the website's Playwright: cd web && npm install first).
 */
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "docs", "store");
const { chromium } = createRequire(join(ROOT, "web", "package.json"))("playwright");

// Headless (no window). Playwright's own browser if it's installed, else the installed Google Chrome.
const browser = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }));
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(join(OUT, "feature-graphic.html")).href);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0));
  // Play wants no transparency in the feature graphic: a JPEG-safe, fully opaque PNG.
  await page.screenshot({ path: join(OUT, "feature-graphic.png"), omitBackground: false });

  const icon = readFileSync(join(ROOT, "ios", "Cairn", "Assets.xcassets", "AppIcon.appiconset", "icon-1024.png")).toString("base64");
  // Play asks for a 32-bit PNG (with an alpha channel); a canvas export always has one.
  const square = await browser.newPage();
  const png = await square.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const canvas = Object.assign(document.createElement("canvas"), { width: 512, height: 512 });
    const g = canvas.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.drawImage(img, 0, 0, 512, 512);
    return canvas.toDataURL("image/png").split(",")[1];
  }, `data:image/png;base64,${icon}`);
  writeFileSync(join(OUT, "play-icon.png"), Buffer.from(png, "base64"));
} finally {
  await browser.close();
}
console.log(`rendered into ${OUT}`);
