/**
 * chrome.alarms for extensions, which neither Electron nor electron-chrome-extensions has.
 * Without it, an extension whose background worker sets an alarm as it starts (LanguageTool,
 * Grammarly, LastPass) throws on that line and never finishes starting: no popup, no icon
 * state, nothing on pages.
 *
 * The timers live here, in the main process, so they outlast the worker: Chromium stops an
 * idle worker, and the library's router starts it again to deliver onAlarm. Alarms are kept on
 * disk per session (each account has its own copy of every extension), as Chrome keeps them.
 */
import { readFileSync, writeFileSync } from "node:fs";

export interface Alarm {
  name: string;
  /** ms since 1970. */
  scheduledTime: number;
  periodInMinutes?: number;
}

/** Chrome's floor for a packed extension: no alarm sooner, or more often, than every 30 s. */
export const ALARM_MIN_MS = 30_000;
export const ALARMS_PER_EXTENSION = 500;
/** A timer can't wait longer than this; a later alarm checks in and waits again. */
const LONGEST_WAIT = 2 ** 31 - 1;
/** After Cairn starts, alarms that came due while it was closed wait for their workers to be up. */
const STARTUP_GRACE = 10_000;

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** What chrome.alarms.create accepts, read the way Chrome reads it; null when it would throw. */
export function readAlarmInfo(raw: unknown, now: number): { scheduledTime: number; periodInMinutes?: number } | null {
  const info = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const { when, delayInMinutes, periodInMinutes } = info;
  if ((when !== undefined && !finite(when)) || (delayInMinutes !== undefined && !finite(delayInMinutes)) || (periodInMinutes !== undefined && !finite(periodInMinutes))) return null;
  if (when !== undefined && delayInMinutes !== undefined) return null;
  const period = periodInMinutes !== undefined ? Math.max(periodInMinutes, ALARM_MIN_MS / 60_000) : undefined;
  // No time given: the period is the first delay, as in Chrome.
  const delay = when !== undefined ? when - now : (delayInMinutes ?? period ?? 0) * 60_000;
  const scheduledTime = now + Math.max(delay, ALARM_MIN_MS);
  return period !== undefined ? { scheduledTime, periodInMinutes: period } : { scheduledTime };
}

function readStored(raw: unknown): Map<string, Map<string, Alarm>> {
  const out = new Map<string, Map<string, Alarm>>();
  if (!raw || typeof raw !== "object") return out;
  for (const [ext, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[a-p]{32}$/.test(ext) || !Array.isArray(list)) continue;
    const mine = new Map<string, Alarm>();
    for (const a of list.slice(0, ALARMS_PER_EXTENSION) as Partial<Alarm>[]) {
      if (!a || typeof a.name !== "string" || !finite(a.scheduledTime)) continue;
      mine.set(a.name.slice(0, 500), { name: a.name.slice(0, 500), scheduledTime: a.scheduledTime, ...(finite(a.periodInMinutes) && a.periodInMinutes > 0 ? { periodInMinutes: a.periodInMinutes } : {}) });
    }
    if (mine.size) out.set(ext, mine);
  }
  return out;
}

export class ExtensionAlarms {
  private readonly alarms: Map<string, Map<string, Alarm>>;
  private readonly timers = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly file: string,
    /** Delivers onAlarm to the extension (waking its worker). */
    private readonly fire: (extensionId: string, alarm: Alarm) => void,
    /** Whether extensions are on right now; alarms that come due while off wait. */
    private readonly active: () => boolean,
  ) {
    let raw: unknown = null;
    try {
      raw = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      // No alarms yet.
    }
    this.alarms = readStored(raw);
    const soon = Date.now() + STARTUP_GRACE;
    for (const [ext, mine] of this.alarms) {
      for (const a of mine.values()) {
        a.scheduledTime = Math.max(a.scheduledTime, soon);
        this.schedule(ext, a);
      }
    }
  }

  create(ext: string, name: unknown, info: unknown): void {
    const n = typeof name === "string" ? name.slice(0, 500) : "";
    const when = readAlarmInfo(info, Date.now());
    if (!when) throw new Error("Invalid alarm info");
    let mine = this.alarms.get(ext);
    if (!mine) this.alarms.set(ext, (mine = new Map()));
    if (!mine.has(n) && mine.size >= ALARMS_PER_EXTENSION) throw new Error("Too many alarms");
    const alarm: Alarm = { name: n, ...when };
    mine.set(n, alarm);
    this.schedule(ext, alarm);
    this.save();
  }

  get(ext: string, name: unknown): Alarm | undefined {
    const a = this.alarms.get(ext)?.get(typeof name === "string" ? name : "");
    return a ? { ...a } : undefined;
  }

  getAll(ext: string): Alarm[] {
    return [...(this.alarms.get(ext)?.values() ?? [])].map((a) => ({ ...a }));
  }

  clear(ext: string, name: unknown): boolean {
    const n = typeof name === "string" ? name : "";
    const mine = this.alarms.get(ext);
    if (!mine?.delete(n)) return false;
    this.unschedule(ext, n);
    if (!mine.size) this.alarms.delete(ext);
    this.save();
    return true;
  }

  clearAll(ext: string): boolean {
    const mine = this.alarms.get(ext);
    if (!mine) return false;
    for (const n of mine.keys()) this.unschedule(ext, n);
    this.alarms.delete(ext);
    this.save();
    return true;
  }

  private key(ext: string, name: string): string {
    return `${ext}\n${name}`;
  }

  private unschedule(ext: string, name: string): void {
    const k = this.key(ext, name);
    const t = this.timers.get(k);
    if (t) clearTimeout(t);
    this.timers.delete(k);
  }

  private schedule(ext: string, alarm: Alarm): void {
    this.unschedule(ext, alarm.name);
    const wait = Math.min(Math.max(0, alarm.scheduledTime - Date.now()), LONGEST_WAIT);
    const t = setTimeout(() => this.due(ext, alarm.name), wait);
    t.unref?.();
    this.timers.set(this.key(ext, alarm.name), t);
  }

  private due(ext: string, name: string): void {
    this.timers.delete(this.key(ext, name));
    const a = this.alarms.get(ext)?.get(name);
    if (!a) return;
    const now = Date.now();
    if (a.scheduledTime > now + 1000 || !this.active()) {
      if (a.scheduledTime <= now) a.scheduledTime = now + 60_000;
      return this.schedule(ext, a);
    }
    this.fire(ext, { ...a });
    if (a.periodInMinutes) {
      a.scheduledTime = now + a.periodInMinutes * 60_000;
      this.schedule(ext, a);
    } else {
      this.alarms.get(ext)?.delete(name);
      if (!this.alarms.get(ext)?.size) this.alarms.delete(ext);
    }
    this.save();
  }

  private save(): void {
    const out: Record<string, Alarm[]> = {};
    for (const [ext, mine] of this.alarms) out[ext] = [...mine.values()];
    try {
      writeFileSync(this.file, JSON.stringify(out));
    } catch (e) {
      console.error("Cairn: couldn't save extension alarms:", e instanceof Error ? e.message : e);
    }
  }
}
