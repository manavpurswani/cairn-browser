import { PRESETS } from "../../../shared/setup";
import type { PresetId, Setup } from "../../../shared/setup";
import type { MessageKey } from "../../../shared/i18n";
import { keyFor, showKey } from "../../../shared/shortcuts";
import type { ShortcutId } from "../../../shared/shortcuts";
import { useApp, useT } from "../use-cairn";
import { PresetPreview } from "./PresetPreview";

/** The settings that actually differ between layouts, in the order people notice them. */
const ROWS: { path: string; value: (s: Setup) => string | number | boolean }[] = [
  { path: "layout.compact", value: (s) => s.layout.compact },
  { path: "layout.favorites", value: (s) => s.layout.favorites },
  { path: "layout.address", value: (s) => s.layout.address },
  { path: "layout.spaceSwitcher", value: (s) => s.layout.spaceSwitcher },
  { path: "behavior.newTab", value: (s) => s.behavior.newTab },
  { path: "behavior.archiveAfterHours", value: (s) => s.behavior.archiveAfterHours },
  { path: "theme.mode", value: (s) => s.theme.mode },
  { path: "theme.font", value: (s) => s.theme.font },
  { path: "theme.density", value: (s) => s.theme.density },
];

/** Keys worth learning first in the keyboard-only layout: each as this computer shows it, and as the Setup sets it. */
const KEYS: [ShortcutId[], MessageKey][] = [
  [["newTab"], "keys.newTab"],
  [["openLocation"], "keys.address"],
  [["toggleSidebar"], "keys.sidebar"],
  [[], "keys.favorites"],
  [["nextTab", "prevTab"], "keys.cycle"],
  [["nextSpace", "prevSpace"], "keys.spaces"],
];

/**
 * What a layout is, laid out against Classic: every row it changes is marked, so five
 * layouts that look alike in a thumbnail read as five different ways to browse.
 */
export function PresetGuide({ id }: { id: PresetId }) {
  const t = useT();
  const mac = useApp().platform === "darwin";
  const setup = PRESETS[id];
  const base = PRESETS.classic;
  const label = (path: string, v: string | number | boolean) =>
    path === "layout.compact" ? t(v ? "opt.layout.compact.on" : "opt.layout.compact.off") : t(`opt.${path}.${v}` as MessageKey);
  const changed = ROWS.filter((r) => r.value(setup) !== r.value(base)).length;
  return (
    <div className="rounded-[18px] bg-surface p-5 ring-1 ring-line">
      <div className="flex items-start gap-4">
        <div className="w-40 shrink-0">
          <PresetPreview setup={setup} />
        </div>
        <div className="min-w-0">
          <p className="font-display text-[22px] font-semibold tracking-[-0.01em]">{t(`preset.${id}` as MessageKey)}</p>
          <p className="mt-1 text-[13px] leading-snug text-ink-2">{t(`preset.${id}.for` as MessageKey)}</p>
          <p className="mt-2 text-[12px] text-ink-3">{id === "classic" ? t("onboard.classicBase") : t("onboard.changes", { n: changed })}</p>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 text-[13px]">
        {ROWS.map((r) => {
          const differs = id !== "classic" && r.value(setup) !== r.value(base);
          return (
            <div key={r.path} className="contents">
              <dt className="border-t border-line py-2 text-ink-3">{t(`opt.${r.path}` as MessageKey)}</dt>
              <dd className={`flex items-center gap-2 border-t border-line py-2 ${differs ? "font-semibold text-ink" : "text-ink-2"}`}>
                {differs && <span className="size-1.5 shrink-0 rounded-full bg-accent" aria-label={t("onboard.differs")} />}
                {label(r.path, r.value(setup))}
              </dd>
            </div>
          );
        })}
      </dl>
      {id === "keyboard" && (
        <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1.5 text-[12.5px]">
          {KEYS.map(([ids, label]) => (
            <p key={label} className="flex items-center gap-2 text-ink-2">
              <kbd className="min-w-12 rounded-[6px] bg-hover px-1.5 py-0.5 text-center font-mono text-[11.5px] text-ink">{ids.length ? ids.map((i) => showKey(keyFor(setup.keys, i, mac), mac)).join(" ") : mac ? "⌘1–9" : "Ctrl+1–9"}</kbd>
              {t(label)}
            </p>
          ))}
        </div>
      )}
      <p className="mt-4 text-[12px] leading-snug text-ink-3">{t("onboard.sameEverywhere")}</p>
    </div>
  );
}
