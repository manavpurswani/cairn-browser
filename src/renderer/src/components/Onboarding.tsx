import { m } from "framer-motion";
import { Check } from "lucide-react";
import { useState } from "react";
import { activeSpace } from "../../../shared/library";
import { PRESET_IDS, PRESETS } from "../../../shared/setup";
import type { PresetId } from "../../../shared/setup";
import type { MessageKey } from "../../../shared/i18n";
import { act, useApp, useT } from "../use-cairn";
import { BrandMark } from "./BrandMark";
import { Button, Segmented } from "./Controls";
import { PresetPreview } from "./PresetPreview";
import { ImportDialog } from "./ImportDialog";

/** First run: language, a starting Setup, then bring bookmarks, history and tabs from another browser. */
export function Onboarding() {
  const state = useApp();
  const t = useT();
  const [step, setStep] = useState(0);
  const [preset, setPreset] = useState<PresetId>(state.setup.basedOn);
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState<string | null>(null);

  const choose = (id: PresetId) => {
    setPreset(id);
    void act({ type: "applyPreset", id });
  };

  return (
    <div className="drag flex h-full flex-col bg-chrome">
      <div className="flex h-12 shrink-0 items-center justify-end px-4">
        <div className="no-drag">
          <Segmented label={t("settings.language")} value={state.prefs.lang} options={[{ value: "en" as const, label: "EN" }, { value: "es" as const, label: "ES" }]} onChange={(v) => void act({ type: "lang", lang: v })} />
        </div>
      </div>
      <div className="no-drag mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-8 pb-12">
        <ol className="mb-8 flex gap-1.5" aria-label="Progress">
          {[0, 1, 2].map((i) => (
            <li key={i} className={`h-1 w-8 rounded-full ${i <= step ? "bg-accent" : "bg-line"}`} />
          ))}
        </ol>

        {step === 0 && (
          <m.div key="s0" initial={{ y: 10 }} animate={{ y: 0 }} transition={{ duration: 0.22, ease: "easeOut" }}>
            <BrandMark size={56} />
            <h1 className="mt-6 font-display text-[52px] leading-[1.02] font-semibold tracking-[-0.03em]">{t("onboard.title")}</h1>
            <p className="mt-4 max-w-lg text-[16px] leading-relaxed text-ink-2">{t("onboard.lead")}</p>
            <div className="mt-8">
              <Button primary onClick={() => setStep(1)}>{t("onboard.continue")}</Button>
            </div>
          </m.div>
        )}

        {step === 1 && (
          <m.div key="s1" initial={{ y: 10 }} animate={{ y: 0 }} transition={{ duration: 0.22, ease: "easeOut" }}>
            <h1 className="font-display text-[36px] font-semibold tracking-[-0.02em]">{t("onboard.pick")}</h1>
            <p className="mt-2 text-[14px] text-ink-2">{t("onboard.pickHint")}</p>
            <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3">
              {PRESET_IDS.map((id) => {
                const on = preset === id;
                return (
                  <button key={id} type="button" aria-pressed={on} onClick={() => choose(id)} className={`press relative rounded-[16px] bg-surface p-2.5 text-left ${on ? "ring-2 ring-accent" : "ring-1 ring-line hover:ring-ink-3"}`}>
                    <PresetPreview setup={PRESETS[id]} />
                    <p className="mt-2.5 px-0.5 font-semibold">{t(`preset.${id}` as MessageKey)}</p>
                    <p className="mt-0.5 px-0.5 text-[12px] leading-snug text-ink-3">{t(`preset.${id}.hint` as MessageKey)}</p>
                    {on && (
                      <span className="absolute top-4 right-4 grid size-5 place-items-center rounded-full bg-accent text-on-accent">
                        <Check size={12} strokeWidth={3} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="mt-8">
              <Button primary onClick={() => setStep(2)}>{t("onboard.continue")}</Button>
            </div>
          </m.div>
        )}

        {step === 2 && (
          <m.div key="s2" initial={{ y: 10 }} animate={{ y: 0 }} transition={{ duration: 0.22, ease: "easeOut" }}>
            <h1 className="font-display text-[36px] font-semibold tracking-[-0.02em]">{t("onboard.importTitle")}</h1>
            <p className="mt-2 max-w-lg text-[14px] text-ink-2">{t("import.hint")}</p>

            {imported ? (
              <ImportedSpaces message={imported} />
            ) : (
              <div className="mt-6">
                <Button primary onClick={() => setImporting(true)}>{t("import.title")}</Button>
              </div>
            )}
            {importing && <ImportDialog onClose={() => setImporting(false)} onImported={(msg) => setImported(msg)} />}

            <div className="mt-8 flex gap-2">
              <Button primary={Boolean(imported)} onClick={() => void act({ type: "finishOnboarding", preset })}>
                {imported ? t("onboard.start") : t("onboard.skip")}
              </Button>
            </div>
          </m.div>
        )}
      </div>
    </div>
  );
}

/** The payoff: your imported spaces, here, each with its own tint. */
function ImportedSpaces({ message }: { message: string }) {
  const { library } = useApp();
  const current = activeSpace(library);
  return (
    <div className="mt-6 max-w-lg">
      <p className="text-[14px] font-semibold" role="status">{message}</p>
      <ul className="mt-3 grid gap-1.5">
        {library.spaces.slice(0, 8).map((s, i) => (
          <m.li
            key={s.id}
            initial={{ x: -14 }}
            animate={{ x: 0 }}
            transition={{ duration: 0.2, delay: i * 0.06, ease: "easeOut" }}
            className="flex h-11 items-center gap-3 rounded-[12px] px-3 ring-1 ring-line"
            style={{ background: `color-mix(in srgb, ${s.tint} 14%, var(--surface))` }}
          >
            <span className="grid size-6 place-items-center rounded-full text-[13px]" style={{ background: `color-mix(in srgb, ${s.tint} 30%, var(--surface))` }}>{s.icon || s.name[0]}</span>
            <span className="flex-1 truncate font-medium">{s.name}</span>
            <span className="font-mono text-[12px] tabular-nums text-ink-2">{s.pinned.length + s.today.length}</span>
            {s.id === current.id && <Check size={14} className="text-ink-2" />}
          </m.li>
        ))}
      </ul>
    </div>
  );
}
