import { expect, it } from "vitest";
import { downloadSource, uniqueName, zoneIdentifier } from "../src/main/downloads";

it("never reuses a taken download name", () => {
  const taken = new Set(["report.pdf", "report (1).pdf", "notes"]);
  const has = (n: string) => taken.has(n);
  expect(uniqueName("fresh.zip", has)).toBe("fresh.zip");
  expect(uniqueName("report.pdf", has)).toBe("report (2).pdf");
  expect(uniqueName("notes", has)).toBe("notes (1)");
  expect(uniqueName("../../etc/passwd", has)).toBe("_.._etc_passwd");
  expect(uniqueName("", has)).toBe("download");
});

it("records where a download came from without leaking passwords or contents", () => {
  expect(downloadSource("https://me:secret@files.example.com/a.zip?x=1")).toBe("https://files.example.com/a.zip?x=1");
  expect(downloadSource("data:text/plain,hello")).toBe("about:internet");
  expect(downloadSource("blob:https://example.com/123")).toBe("about:internet");
  expect(downloadSource("not a url")).toBe("about:internet");
});

it("writes the Windows internet-zone mark", () => {
  expect(zoneIdentifier("https://example.com/setup.exe")).toBe("[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=https://example.com/setup.exe\r\n");
});
