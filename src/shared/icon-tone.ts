/**
 * Whether a site icon is dark all over, so it would vanish on dark chrome. Only those icons are
 * flipped light; colourful and light icons sit on the sidebar as they are.
 */

const lum = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

/** Pixels in BGRA order (what Electron's toBitmap gives on macOS and Linux). */
export function bitmapIsDark(px: Uint8Array | Buffer): boolean {
  let seen = 0;
  let light = 0;
  let total = 0;
  for (let i = 0; i + 3 < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    const [r, g, b] = [px[i + 2], px[i + 1], px[i]];
    const l = lum(r, g, b);
    seen++;
    total += l;
    // Bright, or strongly coloured (a red or a blue reads on dark chrome even when its luminance is low).
    if (l > 0.42 || (Math.max(r, g, b) - Math.min(r, g, b)) / 255 > 0.4) light++;
  }
  if (seen === 0) return false;
  // A dark square with a light glyph (X, Threads) still reads fine: only flip the ones with almost nothing light in them.
  return light / seen < 0.06 && total / seen < 0.3;
}

const hex = (h: string): [number, number, number] => {
  const s = h.length <= 4 ? [...h.slice(1)].map((c) => c + c).join("") : h.slice(1, 7);
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)) as [number, number, number];
};

/** SVG icons can't be rasterised in the main process, so read their colours instead. */
export function svgIsDark(svg: string): boolean {
  // Icons that switch colour with the system theme handle dark chrome themselves.
  if (/prefers-color-scheme/i.test(svg)) return false;
  const colours: number[] = [];
  const seen = (r: number, g: number, b: number) => colours.push((Math.max(r, g, b) - Math.min(r, g, b)) / 255 > 0.4 ? 1 : lum(r, g, b));
  for (const m of svg.matchAll(/(?:fill|stroke|stop-color|color)\s*[:=]\s*["']?\s*(#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|white|black)/gi)) {
    const v = m[1].toLowerCase();
    if (v === "white") colours.push(1);
    else if (v === "black") colours.push(0);
    else if (v.startsWith("#")) seen(...hex(v));
    else {
      const [r, g, b] = v.replace(/[^\d.,]/g, "").split(",").map(Number);
      seen(r, g, b);
    }
  }
  // No colour at all means SVG's default fill, which is black.
  if (colours.length === 0) return true;
  return colours.every((l) => l < 0.3);
}
