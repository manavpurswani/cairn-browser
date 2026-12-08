import { expect, it } from "vitest";
import { uniqueName } from "../src/main/downloads";

it("never reuses a taken download name", () => {
  const taken = new Set(["report.pdf", "report (1).pdf", "notes"]);
  const has = (n: string) => taken.has(n);
  expect(uniqueName("fresh.zip", has)).toBe("fresh.zip");
  expect(uniqueName("report.pdf", has)).toBe("report (2).pdf");
  expect(uniqueName("notes", has)).toBe("notes (1)");
  expect(uniqueName("../../etc/passwd", has)).toBe("_.._etc_passwd");
  expect(uniqueName("", has)).toBe("download");
});
