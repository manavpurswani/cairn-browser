import { m } from "framer-motion";
import { SPRING, SPRING_SOFT } from "../motion";
import { BellRing, Check, MoveHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import type { BrowserSource } from "../../../shared/state";
import { accountOf, activeSpace } from "../../../shared/library";
import { PRESET_IDS, PRESETS } from "../../../shared/setup";
import type { PresetId } from "../../../shared/setup";
import type { MessageKey } from "../../../shared/i18n";
import { act, useApp, useT } from "../use-cairn";
import { BrandMark } from "./BrandMark";
import { Button, Segmented } from "./Controls";
import { PresetPreview } from "./PresetPreview";
import { PresetGuide } from "./PresetGuide";
import { ImportDialog } from "./ImportDialog";
import { ArcExtensions } from "./ArcExtensions";
import { ArcPasswords } from "./ArcPasswords";
import { ArcSignIns } from "./ArcSignIns";
import { accountName } from "./Sidebar";
import { keyFor, showKey } from "../../../shared/shortcuts";

/** First run: language, a layout, bring your tabs from another browser, then which account each space uses. */
export function Onboarding() {
  const state = useApp();
  const t = useT();
  const [step, setStep] = useState(0);
  const [preset, setPreset] = useState<PresetId>(state.setup.basedOn);
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState<string | null>(null);
  // Arc's files on this computer, found before anything else: people coming from Arc start there.
  const [arc, setArc] = useState<BrowserSource | null>(null);
  const [arcImported, setArcImported] = useState(false);
  useEffect(() => {
    void window.cairn.browsers().then((list) => setArc(list.find((b) => b.id === "arc" && b.spaces && (b.counts?.spaces ?? 0) > 0) ?? null));
  }, []);

  const choose = (id: PresetId) => {
    setPreset(id);
    void act({ type: "applyPreset", id });
  };

  return (
    <div className="drag flex h-full flex-col bg-chrome">
      <div className="flex h-12 shrink-0 items-center justify-end gap-2 px-4">
        {state.prefs.onboarded && (
          <button type="button" onClick={() => void act({ type: "view", view: "settings" })} className="no-drag press rounded-[8px] px-2.5 py-1 text-[13px] text-ink-2 hover:bg-hover hover:text-ink">
            {t("onboard.cancel")}
          </button>
        )}
        <div className="no-drag">
          <Segmented label={t("settings.language")} value={state.prefs.lang} options={[{ value: "en" as const, label: "EN" }, { value: "es" as const, label: "ES" }]} onChange={(v) => void act({ type: "lang", lang: v })} />
        </div>
      </div>
      <div className={`no-drag mx-auto flex w-full flex-1 flex-col justify-center px-8 pb-12 ${step === 1 ? "max-w-5xl" : "max-w-3xl"}`}>
        <ol className="mb-8 flex gap-1.5" aria-label="Progress">
          {[0, 1, 2, 3, 4].map((i) => (
            <li key={i} className={`h-1 w-8 rounded-full ${i <= step ? "bg-accent" : "bg-line"}`} />
          ))}
        </ol>

        {step === 0 && (
          <m.div key="s0" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={SPRING_SOFT}>
            <BrandMark size={56} />
            <h1 className="mt-6 font-display text-[52px] leading-[1.02] font-semibold tracking-[-0.03em]">{t("onboard.title")}</h1>
            <p className="mt-4 max-w-lg text-[16px] leading-relaxed text-ink-2">{t("onboard.lead")}</p>
            {arc ? (
              <ArcFound
                source={arc}
                onDone={(msg) => {
                  // Arc's layout is Classic's: skip picking one and land on the spaces that came over.
                  choose("classic");
                  setImported(msg);
                  setArcImported(true);
                  setStep(2);
                }}
                onFresh={() => setStep(1)}
              />
            ) : (
              <div className="mt-8">
                <Button primary onClick={() => setStep(1)}>{t("onboard.continue")}</Button>
              </div>
            )}
          </m.div>
        )}

        {step === 1 && (
          <m.div key="s1" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={SPRING_SOFT}>
            <h1 className="font-display text-[36px] font-semibold tracking-[-0.02em]">{t("onboard.pick")}</h1>
            <p className="mt-2 max-w-2xl text-[14px] text-ink-2">{t("onboard.pickHint")}</p>
            <div className="mt-6 grid grid-cols-[minmax(0,15rem)_minmax(0,1fr)] items-start gap-5">
              <div role="radiogroup" aria-label={t("onboard.pick")} className="grid gap-1.5">
                {PRESET_IDS.map((id) => {
                  const on = preset === id;
                  return (
                    <button key={id} type="button" role="radio" aria-checked={on} onClick={() => choose(id)} className={`press flex items-center gap-3 rounded-[14px] p-2 text-left ${on ? "bg-surface ring-2 ring-accent" : "ring-1 ring-line hover:bg-hover"}`}>
                      <span className="w-20 shrink-0">
                        <PresetPreview setup={PRESETS[id]} small />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{t(`preset.${id}` as MessageKey)}</span>
                        <span className="mt-0.5 block text-[11.5px] leading-snug text-ink-3">{t(`preset.${id}.hint` as MessageKey)}</span>
                      </span>
                      {on && (
                        <span className="grid size-5 shrink-0 place-items-center rounded-full bg-accent text-on-accent">
                          <Check size={12} strokeWidth={3} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <PresetGuide id={preset} />
            </div>
            <div className="mt-8">
              <Button primary onClick={() => setStep(2)}>{t("onboard.continue")}</Button>
            </div>
          </m.div>
        )}

        {step === 2 && (
          <m.div key="s2" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={SPRING_SOFT}>
            <h1 className="font-display text-[36px] font-semibold tracking-[-0.02em]">{t(arcImported ? "onboard.arcDoneTitle" : "onboard.importTitle")}</h1>
            {!arcImported && <p className="mt-2 max-w-lg text-[14px] text-ink-2">{t("import.hint")}</p>}

            {imported ? (
              <>
                <ImportedSpaces message={imported} />
                {arcImported && arc?.signIns && <ArcSignIns />}
                {arcImported && <ArcPasswords available={Boolean(arc?.passwords)} />}
                {arcImported && <ArcExtensions list={arc?.extensions ?? []} />}
              </>
            ) : (
              <div className="mt-6">
                <Button primary onClick={() => setImporting(true)}>{t("import.title")}</Button>
              </div>
            )}
            {importing && <ImportDialog onClose={() => setImporting(false)} onImported={(msg) => setImported(msg)} />}

            <div className="mt-8 flex gap-2">
              <Button primary={Boolean(imported)} onClick={() => setStep(3)}>
                {imported ? t("onboard.continue") : t("onboard.skip")}
              </Button>
            </div>
          </m.div>
        )}

        {step === 3 && (
          <m.div key="s3" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={SPRING_SOFT}>
            <AccountsStep student={preset === "student"} />
            <div className="mt-8 flex gap-2">
              <Button primary onClick={() => setStep(4)}>{t("onboard.continue")}</Button>
            </div>
          </m.div>
        )}

        {step === 4 && (
          <m.div key="s4" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={SPRING_SOFT}>
            <KnowStep />
            <div className="mt-8 flex gap-2">
              <Button primary onClick={() => void act({ type: "finishOnboarding", preset })}>{t("onboard.start")}</Button>
            </div>
          </m.div>
        )}
      </div>
    </div>
  );
}

/** "Arc's spaces are still here": what Arc left on this computer, brought over in one click. */
function ArcFound({ source, onDone, onFresh }: { source: BrowserSource; onDone: (message: string) => void; onFresh: () => void }) {
  const t = useT();
  const { platform } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const c = source.counts;
  const go = async () => {
    setBusy(true);
    setError("");
    const r = await act({ type: "importBrowser", id: "arc", library: true, history: source.history, backup: true });
    setBusy(false);
    if (r.ok) onDone(r.message ?? "");
    else setError(r.message ?? t("onboard.arcFailed"));
  };
  const stats: [number, MessageKey, MessageKey][] = c
    ? [
        [c.spaces, "onboard.arcStat.space", "onboard.arcStat.spaces"],
        [c.pinned + c.favorites + c.today, "onboard.arcStat.tab", "onboard.arcStat.tabs"],
        [c.folders, "onboard.arcStat.folder", "onboard.arcStat.folders"],
        [c.archived ?? 0, "onboard.arcStat.archived", "onboard.arcStat.archived"],
      ]
    : [];
  return (
    <section aria-labelledby="arc-found" className="mt-8 max-w-xl rounded-[16px] bg-surface p-5 ring-1 ring-line">
      <h2 id="arc-found" className="text-[16px] font-semibold">{t(platform === "darwin" ? "onboard.arcFound" : "onboard.arcFoundPc")}</h2>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">{t("onboard.arcBody")}</p>
      {stats.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={t("onboard.arcWhat")}>
          {stats.filter(([n]) => n > 0).map(([n, one, many]) => (
            <li key={one} className="rounded-[8px] bg-hover px-2.5 py-1 text-[12.5px] text-ink-2">
              <span className="font-mono font-semibold text-ink tabular-nums">{n}</span> {t(n === 1 ? one : many)}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button primary disabled={busy} onClick={() => void go()}>{busy ? t("onboard.arcBusy") : t("onboard.arcGo")}</Button>
        <button type="button" onClick={onFresh} disabled={busy} className="press h-9 rounded-[10px] px-3 text-[13px] text-ink-2 hover:bg-hover hover:text-ink">
          {t("onboard.arcFresh")}
        </button>
      </div>
      <p className="mt-2 min-h-5 text-[12.5px] text-ink-2" role="status">{error}</p>
    </section>
  );
}

/** Two things people miss: swiping the sidebar between spaces, and letting reminders reach you. */
function KnowStep() {
  const t = useT();
  const { platform, setup } = useApp();
  const mac = platform === "darwin";
  const spaceKeys = (["prevSpace", "nextSpace"] as const).map((id) => keyFor(setup.keys, id, mac)).filter(Boolean).map((k) => showKey(k, mac));
  const [sent, setSent] = useState<boolean | null>(null);
  return (
    <>
      <h1 className="font-display text-[36px] font-semibold tracking-[-0.02em]">{t("onboard.knowTitle")}</h1>
      <div className="mt-6 grid max-w-2xl gap-3">
        <section className="flex gap-4 rounded-[14px] p-4 ring-1 ring-line">
          <MoveHorizontal size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden />
          <div>
            <h2 className="text-[15px] font-semibold">{t("onboard.swipeTitle")}</h2>
            <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">{t("onboard.swipeBody")}</p>
            {spaceKeys.length === 2 && <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">{t("onboard.swipeKeys", { keys: spaceKeys.join(" / ") })}</p>}
          </div>
        </section>
        <section className="flex gap-4 rounded-[14px] p-4 ring-1 ring-line">
          <BellRing size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden />
          <div>
            <h2 className="text-[15px] font-semibold">{t("onboard.notifyTitle")}</h2>
            <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">{t("onboard.notifyBody")}</p>
            <div className="mt-3 flex items-center gap-3">
              <Button onClick={() => void act({ type: "notifyTest" }).then((r) => setSent(r?.ok !== false))}>{t("onboard.notifyButton")}</Button>
              {sent !== null && (
                <p className="text-[12.5px] text-ink-2" role="status">
                  {sent ? t("onboard.notifySent") : t("onboard.notifyNone")}
                </p>
              )}
            </div>
          </div>
        </section>
      </div>
    </>
  );
}

/** The payoff: your imported spaces, here, each with its own tint. */
function ImportedSpaces({ message }: { message: string }) {
  const { library } = useApp();
  const current = activeSpace(library);
  return (
    <div className="mt-6 max-w-lg">
      <p className="text-[14px] leading-relaxed text-ink-2" role="status">{message}</p>
      <ul className="mt-3 grid gap-1.5">
        {library.spaces.slice(0, 8).map((s, i) => (
          <m.li
            key={s.id}
            initial={{ x: -14 }}
            animate={{ x: 0 }}
            transition={{ ...SPRING, delay: i * 0.05 }}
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

/**
 * Which account each space browses as. Spaces on one account share its logins; a space
 * on its own account opens Gmail, Docs and the rest as that account. Arc imports arrive
 * already grouped the way Arc's profiles were.
 */
function AccountsStep({ student }: { student: boolean }) {
  const { library } = useApp();
  const t = useT();
  const [name, setName] = useState(student && !library.spaces.some((s) => /school|escuela|class/i.test(s.name)) ? t("onboard.schoolName") : "");
  const add = () => {
    if (!name.trim()) return;
    void act({ type: "newSpace", name, icon: "", tint: "", account: "new" });
    setName("");
  };
  return (
    <div>
      <h1 className="font-display text-[36px] font-semibold tracking-[-0.02em]">{t("onboard.accountsTitle")}</h1>
      <p className="mt-2 max-w-xl text-[14px] leading-relaxed text-ink-2">{t("onboard.accountsLead")}</p>
      <ul className="mt-6 grid max-w-xl gap-1.5">
        {library.spaces.filter((s) => !s.private).map((s) => (
          <li key={s.id} className="flex h-12 items-center gap-3 rounded-[12px] px-3 ring-1 ring-line" style={{ background: `color-mix(in srgb, ${s.tint} 10%, var(--surface))` }}>
            <span className="grid size-6 shrink-0 place-items-center rounded-full text-[12px] font-semibold" style={{ background: `color-mix(in srgb, ${s.tint} 30%, var(--surface))` }}>{s.icon || s.name[0]}</span>
            <span className="min-w-0 flex-1 truncate font-medium">{s.name}</span>
            <select
              aria-label={t("account.label")}
              value={accountOf(library, s).id}
              onChange={(e) => void act({ type: "editSpace", id: s.id, name: s.name, icon: s.icon, tint: s.tint, account: e.target.value })}
              className="h-8 max-w-56 rounded-[8px] bg-surface px-2 text-[12.5px] ring-1 ring-line outline-none focus:ring-2 focus:ring-accent"
            >
              {library.accounts.map((a) => <option key={a.id} value={a.id}>{accountName(a, t)}</option>)}
              <option value="new">{t("account.new")}</option>
            </select>
          </li>
        ))}
      </ul>
      <form className="mt-3 flex max-w-xl gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("onboard.addSpace")} aria-label={t("onboard.addSpace")} className="h-9 min-w-0 flex-1 rounded-[10px] bg-surface px-3 ring-1 ring-line outline-none focus:ring-2 focus:ring-accent" />
        <Button onClick={add} disabled={!name.trim()}>{t("onboard.addWithAccount")}</Button>
      </form>
      <p className="mt-4 max-w-xl text-[12.5px] leading-snug text-ink-3">{t("onboard.accountsAfter")}</p>
    </div>
  );
}
