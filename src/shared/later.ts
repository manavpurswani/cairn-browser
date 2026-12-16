/**
 * Coming back to a tab later: a reminder (a notification at a time, or the next time you
 * open its space), or a snooze (the tab leaves the sidebar until then).
 */

export type LaterPreset = "hour" | "evening" | "tomorrow" | "week";
export const LATER_PRESETS: readonly LaterPreset[] = ["hour", "evening", "tomorrow", "week"];

const at = (base: Date, days: number, hour: number) => {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d.getTime();
};

/**
 * When a preset means, from `now`: in an hour; this evening (6 pm, or tomorrow's once it's
 * past 5); tomorrow at 9; next Monday at 9.
 */
export function presetTime(preset: LaterPreset, now: Date): number {
  if (preset === "hour") return now.getTime() + 3_600_000;
  if (preset === "evening") return at(now, now.getHours() >= 17 ? 1 : 0, 18);
  if (preset === "tomorrow") return at(now, 1, 9);
  const toMonday = ((8 - now.getDay()) % 7) || 7;
  return at(now, toMonday, 9);
}

/** A time someone typed (a datetime-local value): only in the future, at most a year out. */
export function validLater(ms: unknown, now: number): ms is number {
  return typeof ms === "number" && Number.isFinite(ms) && ms > now && ms < now + 366 * 86_400_000;
}

/** A reminder that fires late because Cairn wasn't running: said as missed, not as due. */
export const MISSED_AFTER = 5 * 60_000;
