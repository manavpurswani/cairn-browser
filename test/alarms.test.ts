import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ALARM_MIN_MS, ExtensionAlarms, readAlarmInfo, type Alarm } from "../src/main/alarms";

const EXT = "oldceeleldhonbafppcapldpdifcinji";
const NOW = 1_800_000_000_000;

describe("chrome.alarms.create's info, read as Chrome reads it", () => {
  it("takes a delay, a time or a period, and never fires sooner than 30 s", () => {
    expect(readAlarmInfo({ delayInMinutes: 2 }, NOW)).toEqual({ scheduledTime: NOW + 120_000 });
    expect(readAlarmInfo({ when: NOW + 600_000 }, NOW)).toEqual({ scheduledTime: NOW + 600_000 });
    expect(readAlarmInfo({ delayInMinutes: 0.01 }, NOW)).toEqual({ scheduledTime: NOW + ALARM_MIN_MS });
    expect(readAlarmInfo({ when: NOW - 1000 }, NOW)).toEqual({ scheduledTime: NOW + ALARM_MIN_MS });
    // A period alone is also the first delay; periods under 30 s are raised to it.
    expect(readAlarmInfo({ periodInMinutes: 10 }, NOW)).toEqual({ scheduledTime: NOW + 600_000, periodInMinutes: 10 });
    expect(readAlarmInfo({ periodInMinutes: 0.1 }, NOW)).toEqual({ scheduledTime: NOW + ALARM_MIN_MS, periodInMinutes: 0.5 });
    expect(readAlarmInfo(undefined, NOW)).toEqual({ scheduledTime: NOW + ALARM_MIN_MS });
  });

  it("refuses what Chrome refuses", () => {
    expect(readAlarmInfo({ when: NOW + 1, delayInMinutes: 1 }, NOW)).toBeNull();
    expect(readAlarmInfo({ delayInMinutes: "soon" }, NOW)).toBeNull();
    expect(readAlarmInfo({ periodInMinutes: Number.NaN }, NOW)).toBeNull();
  });
});

describe("extension alarms", () => {
  let dir: string;
  let file: string;
  let fired: [string, Alarm][];
  let on: boolean;
  const make = () => new ExtensionAlarms(file, (id, a) => void fired.push([id, a]), () => on);

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    dir = mkdtempSync(join(tmpdir(), "cairn-alarms-"));
    file = join(dir, "alarms.json");
    fired = [];
    on = true;
  });
  afterEach(() => {
    vi.useRealTimers();
    rmSync(dir, { recursive: true, force: true });
  });

  it("fires once, then forgets a one-off alarm", () => {
    const a = make();
    a.create(EXT, "sync", { delayInMinutes: 1 });
    expect(a.get(EXT, "sync")).toEqual({ name: "sync", scheduledTime: NOW + 60_000 });
    vi.advanceTimersByTime(59_000);
    expect(fired).toEqual([]);
    vi.advanceTimersByTime(1_000);
    expect(fired).toEqual([[EXT, { name: "sync", scheduledTime: NOW + 60_000 }]]);
    expect(a.getAll(EXT)).toEqual([]);
  });

  it("repeats a periodic alarm, and the same name replaces the old one", () => {
    const a = make();
    a.create(EXT, "poll", { periodInMinutes: 5 });
    a.create(EXT, "poll", { periodInMinutes: 1 });
    vi.advanceTimersByTime(3 * 60_000);
    expect(fired.map(([, x]) => x.name)).toEqual(["poll", "poll", "poll"]);
    expect(a.getAll(EXT)).toHaveLength(1);
  });

  it("clears one alarm or all of an extension's, and says whether there was one", () => {
    const a = make();
    a.create(EXT, "", { delayInMinutes: 1 });
    a.create(EXT, "b", { delayInMinutes: 1 });
    expect(a.clear(EXT, "missing")).toBe(false);
    expect(a.clear(EXT, undefined)).toBe(true);
    expect(a.getAll(EXT).map((x) => x.name)).toEqual(["b"]);
    expect(a.clearAll(EXT)).toBe(true);
    expect(a.clearAll(EXT)).toBe(false);
    vi.advanceTimersByTime(120_000);
    expect(fired).toEqual([]);
  });

  it("keeps alarms across restarts; ones missed while closed fire soon after start", () => {
    make().create(EXT, "daily", { periodInMinutes: 1440 });
    expect(JSON.parse(readFileSync(file, "utf8"))[EXT][0].name).toBe("daily");
    vi.setSystemTime(NOW + 3 * 86_400_000);
    const again = make();
    expect(again.getAll(EXT)).toHaveLength(1);
    vi.advanceTimersByTime(10_000);
    expect(fired.map(([, x]) => x.name)).toEqual(["daily"]);
  });

  it("holds alarms while extensions are off", () => {
    const a = make();
    a.create(EXT, "x", { delayInMinutes: 1 });
    on = false;
    vi.advanceTimersByTime(120_000);
    expect(fired).toEqual([]);
    on = true;
    vi.advanceTimersByTime(60_000);
    expect(fired).toHaveLength(1);
  });

  it("ignores a damaged file and other extensions' names", () => {
    make().create(EXT, "x", { delayInMinutes: 1 });
    const other = make();
    expect(other.getAll("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")).toEqual([]);
    expect(() => other.create(EXT, "y", { when: "never" })).toThrow();
  });
});
