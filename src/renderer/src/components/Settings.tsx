import { m } from "framer-motion";
import { SPRING } from "../motion";
import { ArrowLeft, FileJson, FolderOpen, Plus, RotateCcw, Upload, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { PRESET_IDS, PRESETS } from "../../../shared/setup";
import { acceleratorFrom, keyFor, SHORTCUTS, showKey } from "../../../shared/shortcuts";
import type { ShortcutId } from "../../../shared/shortcuts";
import type { Setup, SiteRule } from "../../../shared/setup";
import type { MessageKey } from "../../../shared/i18n";
import { act, hostOf, useApp, useT } from "../use-cairn";
import { ImportDialog } from "./ImportDialog";
import { accountName } from "./Sidebar";
import { Button, Field, Segmented, Toggle } from "./Controls";
import { PresetPreview } from "./PresetPreview";

const ACCENTS = ["#d4573b", "#2f6fdf", "#3aa676", "#c28a1e", "#8a5cf6", "#d0457f", "#3c3a36"];
const ENGINES: Setup["search"]["engine"][] = ["duckduckgo", "startpage", "brave", "google", "kagi", "ecosia"];
const ENGINE_LABEL: Record<string, string> = { duckduckgo: "DuckDuckGo", startpage: "Startpage", brave: "Brave", google: "Google", kagi: "Kagi", ecosia: "Ecosia" };

function Section({ title, hint, children, id }: { title: string; hint?: string; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="mt-10 first:mt-0">
      <h2 className="font-display text-[20px] font-semibold tracking-[-0.01em]">{title}</h2>
      {hint && <p className="mt-1 max-w-xl text-[13px] text-ink-2">{hint}</p>}
      <div className="mt-3 rounded-c bg-chrome/50 px-4 ring-1 ring-line">{children}</div>
    </section>
  );
}

export function Settings() {
  const state = useApp();
  const t = useT();
  const { setup } = state;
  const set = (path: string, value: unknown) => void act({ type: "setSetup", path, value });
  const opt = <K extends string | number>(path: string, values: readonly K[]) =>
    values.map((v) => ({ value: v, label: t(`opt.${path}.${v}` as MessageKey) }));
  const presetName = t(`preset.${setup.basedOn}` as MessageKey);

  return (
    <div className="h-full overflow-y-auto">
      <div className="drag sticky top-0 z-10 flex h-12 items-center bg-surface/90 px-6 backdrop-blur">
        <button type="button" onClick={() => void act({ type: "view", view: "browser" })} className="no-drag press flex items-center gap-1.5 rounded-[8px] px-2 py-1 text-ink-2 hover:bg-hover hover:text-ink">
          <ArrowLeft size={15} /> {t("settings.back")}
        </button>
      </div>
      <div className="mx-auto max-w-2xl px-6 pt-2 pb-16 select-text">
        <h1 className="font-display text-[32px] font-semibold tracking-[-0.02em]">{t("settings.title")}</h1>

        <SetupFileCard />

        <Section title={t("settings.presets")}>
          <Field label={t("settings.rerun")} hint={t("settings.rerun.hint")}>
            <Button onClick={() => void act({ type: "rerunSetup" })}>{t("settings.rerun.button")}</Button>
          </Field>
          <div className="grid grid-cols-2 gap-3 py-4 sm:grid-cols-3">
            {PRESET_IDS.map((id) => {
              const on = setup.basedOn === id;
              return (
                <button key={id} type="button" onClick={() => void act({ type: "applyPreset", id })} aria-pressed={on} className={`press rounded-[14px] p-2 text-left ${on ? "bg-surface ring-2 ring-accent" : "hover:bg-hover"}`}>
                  <PresetPreview setup={PRESETS[id]} />
                  <p className="mt-2 px-0.5 font-semibold">{t(`preset.${id}` as MessageKey)}</p>
                  <p className="px-0.5 text-[12px] leading-snug text-ink-3">{t(`preset.${id}.hint` as MessageKey)}</p>
                </button>
              );
            })}
          </div>
        </Section>

        <Section title={t("settings.layout")}>
          <Field label={t("opt.layout.sidebar")}>
            <Segmented label={t("opt.layout.sidebar")} value={setup.layout.sidebar} options={opt("layout.sidebar", ["left", "right"] as const)} onChange={(v) => set("layout.sidebar", v)} />
          </Field>
          <Field label={t("opt.layout.compact")} hint={t("opt.layout.compact.hint")}>
            <Toggle label={t("opt.layout.compact")} checked={setup.layout.compact} onChange={(v) => set("layout.compact", v)} />
          </Field>
          <Field label={t("opt.layout.favorites")}>
            <Segmented label={t("opt.layout.favorites")} value={setup.layout.favorites} options={opt("layout.favorites", ["grid", "list", "off"] as const)} onChange={(v) => set("layout.favorites", v)} />
          </Field>
          <Field label={t("opt.layout.address")}>
            <Segmented label={t("opt.layout.address")} value={setup.layout.address} options={opt("layout.address", ["sidebar", "hidden"] as const)} onChange={(v) => set("layout.address", v)} />
          </Field>
          <Field label={t("opt.layout.spaceSwitcher")}>
            <Segmented label={t("opt.layout.spaceSwitcher")} value={setup.layout.spaceSwitcher} options={opt("layout.spaceSwitcher", ["icons", "names"] as const)} onChange={(v) => set("layout.spaceSwitcher", v)} />
          </Field>
        </Section>

        <Section title={t("settings.behavior")}>
          <Field label={t("opt.behavior.archiveAfterHours")}>
            <Segmented label={t("opt.behavior.archiveAfterHours")} value={setup.behavior.archiveAfterHours} options={opt("behavior.archiveAfterHours", [6, 12, 24, 168, 0] as const)} onChange={(v) => set("behavior.archiveAfterHours", v)} />
          </Field>
          <Field label={t("opt.behavior.newTab")}>
            <Segmented label={t("opt.behavior.newTab")} value={setup.behavior.newTab} options={opt("behavior.newTab", ["command-bar", "start-page"] as const)} onChange={(v) => set("behavior.newTab", v)} />
          </Field>
          <Field label={t("opt.behavior.restoreSession")}>
            <Toggle label={t("opt.behavior.restoreSession")} checked={setup.behavior.restoreSession} onChange={(v) => set("behavior.restoreSession", v)} />
          </Field>
          <Field label={t("opt.behavior.searchSuggestions")} hint={t("opt.behavior.searchSuggestions.hint")}>
            <Toggle label={t("opt.behavior.searchSuggestions")} checked={setup.behavior.searchSuggestions} onChange={(v) => set("behavior.searchSuggestions", v)} />
          </Field>
          <Field label={t("opt.behavior.autoPip")} hint={t("opt.behavior.autoPip.hint")}>
            <Toggle label={t("opt.behavior.autoPip")} checked={setup.behavior.autoPip} onChange={(v) => set("behavior.autoPip", v)} />
          </Field>
          <Field label={t("opt.behavior.peekLinks")} hint={t("opt.behavior.peekLinks.hint")}>
            <Segmented label={t("opt.behavior.peekLinks")} value={setup.behavior.peekLinks} options={opt("behavior.peekLinks", ["pinned", "always", "off"] as const)} onChange={(v) => set("behavior.peekLinks", v)} />
          </Field>
          <Field label={t("opt.behavior.checkUpdates")} hint={t("opt.behavior.checkUpdates.hint")}>
            <Toggle label={t("opt.behavior.checkUpdates")} checked={setup.behavior.checkUpdates} onChange={(v) => set("behavior.checkUpdates", v)} />
          </Field>
          <Field label={t("opt.behavior.history")} hint={t("opt.behavior.history.hint")}>
            <Toggle label={t("opt.behavior.history")} checked={setup.behavior.history} onChange={(v) => set("behavior.history", v)} />
          </Field>
          <Field label={t("opt.behavior.blockAds")} hint={t("opt.behavior.blockAds.hint")}>
            <Toggle label={t("opt.behavior.blockAds")} checked={setup.behavior.blockAds} onChange={(v) => set("behavior.blockAds", v)} />
          </Field>
        </Section>

        <Section title={t("settings.theme")}>
          <Field label={t("opt.theme.mode")}>
            <Segmented label={t("opt.theme.mode")} value={setup.theme.mode} options={opt("theme.mode", ["system", "light", "dark"] as const)} onChange={(v) => set("theme.mode", v)} />
          </Field>
          <Field label={t("opt.theme.accent")}>
            <div className="flex items-center gap-1.5" role="radiogroup" aria-label={t("opt.theme.accent")}>
              {ACCENTS.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={setup.theme.accent === c} aria-label={c} onClick={() => set("theme.accent", c)} className={`press size-6 rounded-full ${setup.theme.accent === c ? "ring-2 ring-ink ring-offset-2 ring-offset-[var(--chrome)]" : ""}`} style={{ background: c }} />
              ))}
              <label className="press relative size-6 cursor-pointer overflow-hidden rounded-full ring-1 ring-line" title={setup.theme.accent} style={{ background: ACCENTS.includes(setup.theme.accent) ? "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)" : setup.theme.accent }}>
                <input type="color" value={setup.theme.accent} onChange={(e) => set("theme.accent", e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label={t("opt.theme.accent")} />
              </label>
            </div>
          </Field>
          <Field label={t("opt.theme.radius")}>
            <Segmented label={t("opt.theme.radius")} value={setup.theme.radius} options={opt("theme.radius", ["square", "soft", "round"] as const)} onChange={(v) => set("theme.radius", v)} />
          </Field>
          <Field label={t("opt.theme.density")}>
            <Segmented label={t("opt.theme.density")} value={setup.theme.density} options={opt("theme.density", ["compact", "comfortable", "large"] as const)} onChange={(v) => set("theme.density", v)} />
          </Field>
          <Field label={t("opt.theme.contrast")} hint={t("opt.theme.contrast.hint")}>
            <Segmented label={t("opt.theme.contrast")} value={setup.theme.contrast} options={opt("theme.contrast", ["normal", "high"] as const)} onChange={(v) => set("theme.contrast", v)} />
          </Field>
          <Field label={t("opt.theme.font")}>
            <Segmented label={t("opt.theme.font")} value={setup.theme.font} options={opt("theme.font", ["system", "rounded", "mono"] as const)} onChange={(v) => set("theme.font", v)} />
          </Field>
        </Section>

        <Section title={t("settings.search")}>
          <Field label={t("opt.search.engine")}>
            <Segmented label={t("opt.search.engine")} value={setup.search.engine} options={ENGINES.map((e) => ({ value: e, label: ENGINE_LABEL[e] }))} onChange={(v) => set("search.engine", v)} />
          </Field>
        </Section>

        <ShortcutsSection />
        <SitesSection />
        <PermissionsSection />
        <AccountsSection />
        <SyncSection />
        <ExtensionsSection />
        <ImportSection />
        <DefaultBrowserSection />
        <HistorySection />
        <ArchiveSection />

        <Section title={t("settings.language")}>
          <Field label={t("settings.language")}>
            <Segmented label={t("settings.language")} value={state.prefs.lang} options={[{ value: "en" as const, label: "English" }, { value: "es" as const, label: "Español" }]} onChange={(v) => void act({ type: "lang", lang: v })} />
          </Field>
        </Section>

        <section className="mt-10">
          <h2 className="font-display text-[20px] font-semibold">{t("settings.privacy")}</h2>
          <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-ink-2">{t("settings.privacyBody")}</p>
          <ul className="mt-2 max-w-xl list-disc space-y-1 pl-5 text-[13px] leading-relaxed text-ink-2">
            {(["settings.sends1", "settings.sends2", "settings.sends3", "settings.sends4", "settings.sends5", "settings.sends6"] as const).map((k) => (
              <li key={k}>{t(k)}</li>
            ))}
          </ul>
          <p className="mt-4 font-mono text-[11px] text-ink-3">Cairn {state.version} · {presetName}</p>
        </section>
      </div>
    </div>
  );
}

function SetupFileCard() {
  const { setup, setupPath, changes, problems } = useApp();
  const t = useT();
  const presetName = t(`preset.${setup.basedOn}` as MessageKey);
  const fileName = setupPath.split(/[\\/]/).pop();
  return (
    <section className="mt-6 overflow-hidden rounded-c bg-tint-ground ring-1 ring-line">
      <div className="flex items-start gap-3 p-4">
        <FileJson size={20} className="mt-0.5 shrink-0 text-tint-ink" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-display text-[18px] font-semibold">{t("settings.setup")}: {setup.name}</p>
          <p className="mt-0.5 text-[12.5px] text-ink-2">{t("settings.setupHint")}</p>
          <p className="mt-1 truncate font-mono text-[11px] text-ink-3" title={setupPath}>{fileName}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 px-4 pb-4">
        <Button onClick={() => void act({ type: "revealSetup" })}><span className="flex items-center gap-1.5"><FolderOpen size={14} /> {t("settings.reveal")}</span></Button>
        <Button onClick={() => void act({ type: "exportSetup" })}><span className="flex items-center gap-1.5"><Upload size={14} /> {t("settings.export")}</span></Button>
        <Button onClick={() => void act({ type: "importSetup" })}>{t("settings.import")}</Button>
      </div>
      {problems.length > 0 && (
        <div className="border-t border-line bg-surface/60 px-4 py-3" role="status">
          <p className="text-[12.5px] font-semibold">{t("settings.problems")}</p>
          <ul className="mt-1 space-y-0.5 font-mono text-[11.5px] text-ink-2">
            {problems.slice(0, 6).map((p, i) => <li key={i}>{p.path || "file"}: {p.message}</li>)}
          </ul>
        </div>
      )}
      <div className="border-t border-line bg-surface/60 px-4 py-3">
        <div className="flex items-center justify-between">
          <p className="text-[12.5px] font-semibold">{t("settings.changes")} <span className="font-normal text-ink-3">· {t("settings.basedOn", { preset: presetName })}</span></p>
          {changes.length > 0 && (
            <button type="button" onClick={() => void act({ type: "resetSetup" })} className="press flex items-center gap-1 rounded-[6px] px-1.5 text-[12px] text-ink-2 hover:bg-hover">
              <RotateCcw size={12} /> {t("settings.reset", { preset: presetName })}
            </button>
          )}
        </div>
        {changes.length === 0 ? (
          <p className="mt-1 text-[12.5px] text-ink-3">{t("settings.noChanges", { preset: presetName })}</p>
        ) : (
          <ul className="mt-1.5 space-y-0.5 font-mono text-[11.5px]">
            {changes.map((c) => (
              <m.li key={c.path} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={SPRING} className="flex gap-2">
                <span className="text-ink-2">{c.path}</span>
                <span className="text-ink-3 line-through">{String(c.from)}</span>
                <span className="text-tint-ink">{String(c.to)}</span>
              </m.li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function SitesSection() {
  const { setup } = useApp();
  const t = useT();
  const [draft, setDraft] = useState<SiteRule[]>(setup.sites);
  useEffect(() => setDraft(setup.sites), [setup.sites]);
  const commit = (sites: SiteRule[]) => void act({ type: "setSites", sites });
  return (
    <Section title={t("settings.sites")} hint={t("settings.sitesHint")}>
      <div className="divide-y divide-line">
        {draft.map((rule, i) => (
          <div key={i} className="grid gap-2 py-3">
            <div className="flex items-center gap-2">
              <input aria-label={t("settings.siteMatch")} value={rule.match} placeholder="youtube.com" onChange={(e) => setDraft(draft.map((r, j) => (j === i ? { ...r, match: e.target.value } : r)))} onBlur={() => commit(draft)} className="h-8 min-w-0 flex-1 rounded-[8px] bg-surface px-2 font-mono text-[12px] outline-none focus:ring-2 focus:ring-accent" />
              <label className="flex items-center gap-1 text-[12px] text-ink-2">
                {t("settings.siteZoom")}
                <input type="number" min={0.5} max={3} step={0.1} value={rule.zoom ?? ""} placeholder="1" onChange={(e) => setDraft(draft.map((r, j) => (j === i ? { ...r, zoom: e.target.value ? Number(e.target.value) : undefined } : r)))} onBlur={() => commit(draft)} className="h-8 w-16 rounded-[8px] bg-surface px-2 font-mono text-[12px] outline-none focus:ring-2 focus:ring-accent" />
              </label>
              <button type="button" aria-label={t("settings.remove")} onClick={() => commit(draft.filter((_, j) => j !== i))} className="press grid size-8 place-items-center rounded-[8px] text-ink-2 hover:bg-hover">
                <X size={14} />
              </button>
            </div>
            <textarea aria-label={t("settings.siteCss")} value={rule.css ?? ""} rows={3} placeholder={"#secondary { display: none; }"} spellCheck={false} onChange={(e) => setDraft(draft.map((r, j) => (j === i ? { ...r, css: e.target.value } : r)))} onBlur={() => commit(draft)} className="w-full resize-y rounded-[8px] bg-surface px-2 py-1.5 font-mono text-[12px] outline-none focus:ring-2 focus:ring-accent" />
          </div>
        ))}
      </div>
      <div className="py-3">
        <Button onClick={() => setDraft([...draft, { match: "", css: "" }])}><span className="flex items-center gap-1.5"><Plus size={14} /> {t("settings.addSite")}</span></Button>
      </div>
    </Section>
  );
}

function ImportSection() {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <Section title={t("settings.import.title")} hint={t("import.hint")}>
      <div className="py-3">
        <Button primary onClick={() => setOpen(true)}>{t("import.title")}</Button>
      </div>
      {open && <ImportDialog onClose={() => setOpen(false)} />}
    </Section>
  );
}

function DefaultBrowserSection() {
  const t = useT();
  const [message, setMessage] = useState("");
  return (
    <Section title={t("default.title")} hint={t("default.hint")}>
      <div className="py-3">
        <Button onClick={() => void act({ type: "makeDefault" }).then((r) => setMessage(r.message ?? ""))}>{t("default.button")}</Button>
        <p className="mt-2 min-h-5 text-[12.5px] text-ink-2" role="status">{message}</p>
      </div>
    </Section>
  );
}

function HistorySection() {
  const t = useT();
  const [message, setMessage] = useState("");
  const clear = (since: "hour" | "day" | "all") => void act({ type: "clearHistory", since }).then((r) => setMessage(r.message ?? ""));
  return (
    <Section title={t("settings.history")} hint={t("opt.behavior.history.hint")}>
      <div className="py-3">
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => clear("hour")}>{t("history.clearHour")}</Button>
          <Button onClick={() => clear("day")}>{t("history.clearDay")}</Button>
          <Button onClick={() => clear("all")}>{t("history.clearAll")}</Button>
        </div>
        <p className="mt-2 min-h-5 text-[12.5px] text-ink-2" role="status">{message}</p>
      </div>
    </Section>
  );
}

function ArchiveSection() {
  const { library, prefs } = useApp();
  const t = useT();
  const fmt = new Intl.DateTimeFormat(prefs.lang === "es" ? "es-419" : "en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <Section title={t("settings.archive")}>
      {library.archive.length === 0 ? (
        <p className="py-3 text-[13px] text-ink-3">{t("settings.archiveEmpty")}</p>
      ) : (
        <>
          <ul className="max-h-72 divide-y divide-line overflow-y-auto">
            {library.archive.slice(0, 100).map((a, i) => (
              <li key={`${a.archivedAt}-${i}`}>
                <button type="button" onClick={() => void act({ type: "reopenArchived", index: i })} className="flex w-full items-center gap-3 py-2 text-left hover:text-accent">
                  <span className="min-w-0 flex-1 truncate">{a.title || a.url}</span>
                  <span className="shrink-0 text-[12px] text-ink-3">{hostOf(a.url)}</span>
                  <span className="w-28 shrink-0 text-right font-mono text-[11px] tabular-nums text-ink-3">{fmt.format(new Date(a.archivedAt))}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="py-3">
            <Button onClick={() => void act({ type: "clearArchive" })}>{t("settings.archiveClear")}</Button>
          </div>
        </>
      )}
    </Section>
  );
}

/** Every account, the Google address it's signed in to, which spaces use it, and a way out. */
function AccountsSection() {
  const { library } = useApp();
  const t = useT();
  const [removing, setRemoving] = useState<string | null>(null);
  const [inspecting, setInspecting] = useState<string | null>(null);
  return (
    <Section title={t("account.title")} hint={t("account.settingsHint")}>
      <ul className="divide-y divide-line">
        {library.accounts.map((a) => {
          const spaces = library.spaces.filter((s) => !s.private && (s.account ?? "main") === a.id).map((s) => s.name);
          const name = accountName(a, t);
          return (
            <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
              <div className="min-w-0 flex-1">
                <input
                  aria-label={t("account.label")}
                  defaultValue={name}
                  onBlur={(e) => e.target.value.trim() && e.target.value !== name && void act({ type: "account", op: "rename", id: a.id, name: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                  className="w-full max-w-64 rounded-[6px] bg-transparent px-1 -mx-1 font-semibold outline-none hover:bg-hover focus:bg-hover focus:ring-2 focus:ring-accent"
                />
                <p className="truncate text-[12.5px] text-ink-2">{a.email ?? t("account.notSignedIn")}</p>
                <p className="truncate text-[12px] text-ink-3">{spaces.length ? t("account.spaces", { names: spaces.join(", ") }) : t("account.unused")}</p>
              </div>
              {spaces.length > 0 && <Button onClick={() => void act({ type: "account", op: "signIn", id: a.id })}>{a.email ? t("account.switchGoogle") : t("account.signIn")}</Button>}
              <div className="flex basis-full items-center gap-3">
                <label className="flex flex-1 cursor-pointer items-center gap-2 text-[12.5px] text-ink-2">
                  <Toggle label={t("account.forget")} checked={a.forgetOnQuit === true} onChange={(on) => void act({ type: "account", op: "forget", id: a.id, on })} />
                  {t("account.forget")}
                </label>
                <Button onClick={() => setInspecting(inspecting === a.id ? null : a.id)}>{t("account.siteData")}</Button>
              </div>
              {inspecting === a.id && <SiteData account={a.id} />}
              {a.id !== "main" &&
                (removing === a.id ? (
                  <div className="flex basis-full items-center gap-2 text-[12.5px] text-ink-2">
                    <span className="flex-1">{t("account.removeConfirm", { name })}</span>
                    <Button onClick={() => setRemoving(null)}>{t("common.cancel")}</Button>
                    <Button onClick={() => void act({ type: "account", op: "remove", id: a.id }).then(() => setRemoving(null))}>{t("account.remove")}</Button>
                  </div>
                ) : (
                  <Button onClick={() => setRemoving(a.id)}>{t("account.remove")}</Button>
                ))}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

/** One account's cookies by site: how many each site keeps, and a way to clear any of them. */
function SiteData({ account }: { account: string }) {
  const t = useT();
  const [sites, setSites] = useState<{ domain: string; cookies: number }[] | null>(null);
  const [filter, setFilter] = useState("");
  const run = (op: "list" | "clear", domain?: string) => void act({ type: "siteData", account, op, domain }).then((r) => setSites(r.sites ?? []));
  useEffect(() => run("list"), [account]);
  const shown = (sites ?? []).filter((s) => s.domain.includes(filter.trim().toLowerCase()));
  return (
    <div className="basis-full rounded-[10px] bg-surface p-2 ring-1 ring-line">
      <div className="flex items-center gap-2 p-1">
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t("siteData.filter")} aria-label={t("siteData.filter")} className="h-8 min-w-0 flex-1 rounded-[8px] bg-chrome px-2.5 outline-none focus:ring-2 focus:ring-accent" />
        {sites && sites.length > 0 && <Button onClick={() => run("clear", "")}>{t("siteData.clearAll")}</Button>}
      </div>
      {sites === null ? (
        <p className="p-2 text-[12.5px] text-ink-3">…</p>
      ) : shown.length === 0 ? (
        <p className="p-2 text-[12.5px] text-ink-3">{t("siteData.none")}</p>
      ) : (
        <ul className="max-h-64 overflow-y-auto">
          {shown.map((s) => (
            <li key={s.domain} className="group flex h-9 items-center gap-3 rounded-[8px] px-2 hover:bg-hover">
              <span className="min-w-0 flex-1 truncate">{s.domain}</span>
              <span className="text-[12px] text-ink-3">{t("siteData.cookies", { n: s.cookies })}</span>
              <button type="button" onClick={() => run("clear", s.domain)} aria-label={t("siteData.clear", { site: s.domain })} className="press grid size-7 place-items-center rounded-[6px] text-ink-3 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-hover hover:text-ink">
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Every site you've allowed or blocked something for, in one place. */
function PermissionsSection() {
  const { prefs } = useApp();
  const t = useT();
  const entries = Object.entries(prefs.permissions)
    .map(([key, allow]) => {
      const i = key.lastIndexOf(" ");
      return { key, origin: key.slice(0, i), permission: key.slice(i + 1), allow };
    })
    .sort((a, b) => a.origin.localeCompare(b.origin));
  return (
    <Section title={t("perms.title")} hint={t("perms.hint")}>
      {entries.length === 0 ? (
        <p className="py-4 text-[13px] text-ink-3">{t("perms.none")}</p>
      ) : (
        <ul className="divide-y divide-line">
          {entries.map((e) => (
            <li key={e.key} className="flex h-11 items-center gap-3">
              <span className="min-w-0 flex-1 truncate">{hostOf(e.origin)}</span>
              <span className="text-[12.5px] text-ink-2">{["media", "geolocation", "notifications", "clipboard-read", "midi"].includes(e.permission) ? t(`site.perm.${e.permission}` as MessageKey) : e.permission}</span>
              <span className={`w-20 text-right text-[12.5px] font-semibold ${e.allow ? "text-ink" : "text-ink-3"}`}>{e.allow ? t("perms.allowed") : t("perms.blocked")}</span>
              <Button onClick={() => void act({ type: "resetPermission", key: e.key })}>{t("perms.forget")}</Button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** Every shortcut, and a way to change it: click, press the new keys. */
function ShortcutsSection() {
  const { setup, platform } = useApp();
  const t = useT();
  const mac = platform === "darwin";
  const [recording, setRecording] = useState<ShortcutId | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!recording) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") return setRecording(null);
      if ((e.key === "Backspace" || e.key === "Delete") && !e.metaKey && !e.ctrlKey && !e.altKey) {
        void act({ type: "setSetup", path: `keys.${recording}`, value: "" });
        return setRecording(null);
      }
      const accel = acceleratorFrom(e, mac);
      if (!accel) return;
      const taken = SHORTCUTS.find((s) => s.id !== recording && keyFor(setup.keys, s.id, mac) === accel);
      if (taken) return setError(t("keys.taken", { key: showKey(accel, mac), name: t(`keys.cmd.${taken.id}` as MessageKey) }));
      setError(null);
      void act({ type: "setSetup", path: `keys.${recording}`, value: accel }).then((r) => (r.ok ? setRecording(null) : setError(r.message ?? null)));
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [recording, setup.keys, mac, t]);
  return (
    <Section title={t("keys.title")} hint={t("keys.hint")}>
      <ul className="divide-y divide-line">
        {SHORTCUTS.map((s) => {
          const key = keyFor(setup.keys, s.id, mac);
          const changed = s.id in setup.keys;
          const on = recording === s.id;
          return (
            <li key={s.id} className="flex h-10 items-center gap-3">
              <span className="min-w-0 flex-1 truncate">{t(`keys.cmd.${s.id}` as MessageKey)}</span>
              {changed && (
                <button type="button" onClick={() => void act({ type: "setSetup", path: "keys", value: Object.fromEntries(Object.entries(setup.keys).filter(([k]) => k !== s.id)) })} className="text-[12px] text-ink-3 hover:text-ink">
                  {t("keys.reset")}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setRecording(on ? null : s.id);
                }}
                aria-label={t("keys.change", { name: t(`keys.cmd.${s.id}` as MessageKey) })}
                className={`press min-w-24 rounded-[7px] px-2 py-1 text-center font-mono text-[12px] ${on ? "bg-accent text-on-accent" : "bg-surface ring-1 ring-line hover:bg-hover"}`}
              >
                {on ? t("keys.press") : key ? showKey(key, mac) : t("keys.off")}
              </button>
            </li>
          );
        })}
      </ul>
      {error && <p className="pb-3 text-[12.5px] text-ink-2" role="alert">{error}</p>}
    </Section>
  );
}

/** Sync: the Setup and your spaces on your other computers and your phone, through iCloud Drive (Macs) or Google Drive. */
function SyncSection() {
  const { prefs, icloud, drive, platform } = useApp();
  const t = useT();
  const [message, setMessage] = useState<string | null>(null);
  const driveHint = [
    t("sync.drive.what"),
    drive.busy ? t("sync.drive.waiting") : null,
    prefs.drive?.email ? t("sync.drive.signedIn", { email: prefs.drive.email }) : null,
    prefs.drive && drive.at ? t("sync.drive.lastSync", { time: new Date(drive.at).toLocaleTimeString(prefs.lang, { hour: "numeric", minute: "2-digit" }) }) : null,
    drive.available ? null : t("sync.drive.unavailable"),
    drive.available && drive.memoryOnly ? t("sync.drive.noKeyring") : null,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <Section title={t("sync.title")} hint={t("sync.hint")}>
      {platform === "darwin" && (
        <Field label={t("sync.label")} hint={icloud ? t("sync.what") : t("sync.noIcloud")}>
          <Toggle label={t("sync.label")} checked={prefs.sync === true} onChange={(on) => void act({ type: "sync", on }).then((r) => setMessage(r.ok ? null : (r.message ?? null)))} />
        </Field>
      )}
      <Field label={t("sync.drive.label")} hint={driveHint}>
        <Toggle
          label={t("sync.drive.label")}
          checked={prefs.drive !== undefined || drive.busy}
          disabled={!drive.available || drive.busy}
          onChange={(on) => {
            setMessage(null);
            void act({ type: "drive", on }).then((r) => setMessage(r.ok ? null : (r.message ?? null)));
          }}
        />
      </Field>
      {(message ?? drive.error) && (
        <p className="pb-3 text-[12.5px] text-ink-2" role="alert">
          {message ?? drive.error}
        </p>
      )}
    </Section>
  );
}

/** Chrome extensions: on or off, what's installed, and where to find more. */
function ExtensionsSection() {
  const { extensions } = useApp();
  const t = useT();
  const [message, setMessage] = useState<string | null>(null);
  const report = (r: { ok: boolean; message?: string }) => setMessage(r.ok ? null : (r.message ?? null));
  return (
    <Section id="extensions" title={t("ext.title")} hint={t("ext.hint")}>
      <Field label={t("ext.label")} hint={t("ext.labelHint")}>
        <Toggle label={t("ext.label")} checked={extensions.on} onChange={(on) => void act({ type: "extensions", on }).then(report)} />
      </Field>
      {extensions.on && (
        <>
          {extensions.list.length === 0 ? (
            <p className="border-b border-line py-3 text-[13px] text-ink-3">{t("ext.none")}</p>
          ) : (
            <ul className="divide-y divide-line border-b border-line">
              {extensions.list.map((e) => (
                <li key={e.id} className="flex h-11 items-center gap-3">
                  <span className="min-w-0 flex-1 truncate">
                    {e.name}
                    <span className="ml-2 font-mono text-[11px] text-ink-3">
                      {e.version}
                      {e.unpacked ? ` · ${t("ext.unpacked")}` : ""}
                    </span>
                  </span>
                  <Button onClick={() => void act({ type: "removeExtension", id: e.id }).then(report)}>{t("ext.remove")}</Button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2 py-3">
            <Button onClick={() => void act({ type: "open", input: "https://chromewebstore.google.com/", where: "new" })}>{t("ext.find")}</Button>
            <Button onClick={() => void act({ type: "loadUnpacked" }).then(report)}>{t("ext.loadUnpacked")}</Button>
          </div>
        </>
      )}
      {message && (
        <p className="pb-3 text-[12.5px] text-ink-2" role="alert">
          {message}
        </p>
      )}
    </Section>
  );
}
