import { join, sep } from "node:path";
import { expect, it } from "vitest";
import { rendererFile } from "../src/main/ui-protocol";

it("serves only files inside the UI folder", () => {
  const dir = join(sep, "app", "out", "renderer");
  expect(rendererFile("cairn://app/index.html?surface=chrome", dir)).toBe(join(dir, "index.html"));
  expect(rendererFile("cairn://app/assets/a.js", dir)).toBe(join(dir, "assets", "a.js"));
  // Whatever the spelling, a path never resolves outside the UI folder.
  const inside = (r: string | null) => r === null || r.startsWith(dir + sep);
  for (const evil of ["cairn://app/../../etc/passwd", "cairn://app/%2e%2e/%2e%2e/etc/passwd", "cairn://app/..%2f..%2fmain/index.js", "cairn://app/%2F..%2F..%2Fetc", "cairn://app/assets/..%5c..%5cx"]) {
    expect(inside(rendererFile(evil, dir))).toBe(true);
  }
  expect(rendererFile("cairn://app/..%2f..%2fmain/index.js", dir)).toBe(null);
  expect(rendererFile("cairn://evil/index.html", dir)).toBe(null);
  expect(rendererFile("https://app/index.html", dir)).toBe(null);
  expect(rendererFile("cairn://app/a%00.html", dir)).toBe(null);
});
