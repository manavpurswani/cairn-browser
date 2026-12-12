import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error: a plain .mjs build script, no types
import { bundle, OUT } from "../scripts/android-extension.mjs";

describe("the Android app's built-in extension", () => {
  it("is built from the current sources (run node scripts/android-extension.mjs)", async () => {
    const files = (await bundle()) as Record<string, string>;
    for (const [name, text] of Object.entries(files)) {
      expect(readFileSync(join(OUT as string, name), "utf8") === text, `${name} is out of date`).toBe(true);
    }
  }, 60_000);

  it("runs the desktop's page-meta script, not a copy of it", () => {
    const content = readFileSync(join(OUT as string, "content.js"), "utf8");
    expect(content).toContain('meta[name="');
    expect(content).toContain("citation_publication_date");
  });
});
