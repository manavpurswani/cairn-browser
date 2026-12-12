import { describe, expect, it } from "vitest";
import { bitmapIsDark, svgIsDark } from "../src/shared/icon-tone";

const px = (...colours: [number, number, number, number][]) => Uint8Array.from(colours.flatMap(([r, g, b, a]) => [b, g, r, a]));

describe("icon tone", () => {
  it("plates an all-black icon", () => expect(bitmapIsDark(px([0, 0, 0, 255], [20, 20, 20, 255], [0, 0, 0, 0]))).toBe(true));
  it("leaves colourful and light icons alone", () => {
    expect(bitmapIsDark(px([255, 0, 0, 255], [255, 0, 0, 255]))).toBe(false);
    expect(bitmapIsDark(px([255, 255, 255, 255], [240, 240, 240, 255]))).toBe(false);
  });
  it("leaves a dark square with a light glyph alone", () => {
    const glyph = Array.from({ length: 10 }, (_, i) => (i < 2 ? [255, 255, 255, 255] : [0, 0, 0, 255]) as [number, number, number, number]);
    expect(bitmapIsDark(px(...glyph))).toBe(false);
  });
  it("ignores transparent pixels", () => expect(bitmapIsDark(px([255, 255, 255, 0]))).toBe(false));
  it("reads SVG colours", () => {
    expect(svgIsDark('<svg><path d="M0 0"/></svg>')).toBe(true);
    expect(svgIsDark('<svg><path fill="#24292f"/></svg>')).toBe(true);
    expect(svgIsDark('<svg><path fill="#e34c26"/><path fill="#000"/></svg>')).toBe(false);
    expect(svgIsDark('<svg><path fill="#b00"/></svg>')).toBe(false);
    expect(svgIsDark('<svg><style>@media (prefers-color-scheme: dark){path{fill:#fff}}</style><path fill="#000"/></svg>')).toBe(false);
  });
});
