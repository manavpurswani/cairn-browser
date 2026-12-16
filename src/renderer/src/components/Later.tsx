/**
 * Coming back to things: the tab menu's "Remind me" and "Snooze" choices, and the Library's
 * Later tab, which lists reminders, snoozed tabs, watched pages and text you typed.
 */
import { useState } from "react";
import type { ReactNode } from "react";
import { ArrowLeft, Bell, BellOff, Clock, Copy, Eye, EyeOff, RefreshCw, Smartphone, Trash2, Undo2 } from "lucide-react";
import { act, hostOf, useApp, useT } from "../use-cairn";
import { activeSpace, isTab, locate } from "../../../shared/library";
import type { TabItem } from "../../../shared/library";
import { LATER_PRESETS, presetTime } from "../../../shared/later";
import { WATCH_EVERY } from "../../../shared/watch";
import type { LaterPreset } from "../../../shared/later";
import { Favicon } from "./Favicon";

/** How a time ahead reads: "6:00 PM" today, "Tue 9:00 AM" this week, "Dec 28, 9:00 AM" further out. */
export function useWhen(): (ms: number) => string {
  const { prefs } = useApp();
  const lang = prefs.lang === "es" ? "es-419" : "en-US";
  return (ms: number) => {
    const d = new Date(ms);
    const now = new Date();
    const time = d.toLocaleTimeString(lang, { hour: "numeric", minute: "2-digit" });
    if (d.toDateString() === now.toDateString()) return time;
    if (Math.abs(ms - now.getTime()) < 6 * 86_400_000) return `${d.toLocaleDateString(lang, { weekday: "short" })} ${time}`;
    return `${d.toLocaleDateString(lang, { month: "short", day: "numeric" })}, ${time}`;
  };
}

/** A datetime-local value for `ms`, in local time. */
function localInput(ms: number): string {
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 16);
}

function Choice({ onClick, children, hint, danger }: { onClick: () => void; children: ReactNode; hint?: string; danger?: boolean }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className={`flex h-8 w-full items-center gap-2 rounded-[8px] px-2.5 text-left hover:bg-hover ${danger ? "text-[#c0392b]" : ""}`}>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint && <span className="shrink-0 text-[11.5px] text-ink-3 tabular-nums">{hint}</span>}
    </button>
  );
}

/** The choices for a reminder or a snooze, inside the tab menu. */
export function LaterChoices({ id, op, onBack, onDone }: { id: string; op: "remind" | "snooze"; onBack: () => void; onDone: () => void }) {
  const { library } = useApp();
  const t = useT();
  const when = useWhen();
  const [picking, setPicking] = useState(false);
  const [value, setValue] = useState(() => localInput(presetTime("tomorrow", new Date())));
  const item = library.items[id];
  if (!isTab(item)) return null;
  const space = locate(library, id)?.space;
  const now = new Date();
  const set = (at: number | LaterPreset | "space" | null) => {
    void act({ type: "later", id, op, at });
    onDone();
  };
  const label = (p: LaterPreset) => {
    if (p !== "evening") return t(`later.${p}`);
    return new Date(presetTime("evening", now)).getDate() === now.getDate() ? t("later.evening") : t("later.tomorrowEvening");
  };
  return (
    <div>
      <div className="flex items-center gap-1 px-1 pb-1">
        <button type="button" aria-label={t("library.close")} onClick={onBack} className="press grid size-7 place-items-center rounded-[7px] text-ink-2 hover:bg-hover hover:text-ink">
          <ArrowLeft size={14} />
        </button>
        <span className="text-[12px] font-semibold text-ink-2">{op === "remind" ? t("later.remind") : t("later.snooze")}</span>
      </div>
      {LATER_PRESETS.map((p) => (
        <Choice key={p} onClick={() => set(p)} hint={when(presetTime(p, now))}>
          {label(p)}
        </Choice>
      ))}
      {op === "remind" && space && <Choice onClick={() => set("space")}>{t("later.space", { space: space.name })}</Choice>}
      {picking ? (
        <form
          className="flex gap-1 px-1 py-1"
          onSubmit={(e) => {
            e.preventDefault();
            const ms = new Date(value).getTime();
            if (Number.isFinite(ms) && ms > Date.now()) set(ms);
          }}
        >
          <input
            type="datetime-local"
            autoFocus
            value={value}
            min={localInput(Date.now())}
            onChange={(e) => setValue(e.target.value)}
            aria-label={t("later.pick")}
            className="h-8 min-w-0 flex-1 rounded-[8px] bg-hover px-2 text-[12px] outline-none focus:ring-2 focus:ring-accent"
          />
          <button type="submit" className="press h-8 rounded-[8px] bg-accent px-2.5 text-[12px] font-semibold text-on-accent">
            {t("later.set")}
          </button>
        </form>
      ) : (
        <Choice onClick={() => setPicking(true)}>{t("later.pick")}…</Choice>
      )}
      {op === "remind" && (item.remindAt || item.remindSpace) && (
        <Choice danger onClick={() => set(null)}>
          {t("later.cancelReminder")}
        </Choice>
      )}
    </div>
  );
}

/** The bell on a tab with a reminder, with when it is on hover. */
export function ReminderMark({ item }: { item: TabItem }) {
  const t = useT();
  const when = useWhen();
  if (!item.remindAt && !item.remindSpace) return null;
  const label = item.remindAt ? t("later.reminderAt", { when: when(item.remindAt) }) : t("later.reminderSpace");
  return (
    <span title={label} aria-label={label} className="flex shrink-0 items-center gap-0.5 text-[10.5px] text-ink-3 tabular-nums">
      <Bell size={12} aria-hidden />
      {item.remindAt && item.remindAt - Date.now() < 18 * 3_600_000 ? when(item.remindAt) : null}
    </span>
  );
}

/** Tab ids snoozed right now, in the space you're in. */
export function snoozedIn(library: ReturnType<typeof useApp>["library"]): string[] {
  const space = activeSpace(library);
  return [...space.today, ...space.pinned].filter((id) => {
    const item = library.items[id];
    return isTab(item) && !!item.snoozeUntil;
  });
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-3">
      <h3 className="px-1.5 pb-1 text-[11.5px] font-semibold text-ink-3">{title}</h3>
      <ul>{children}</ul>
    </section>
  );
}

function Row({ icon, title, sub, onOpen, children, below }: { icon: ReactNode; title: string; sub: string; onOpen?: () => void; children?: ReactNode; below?: ReactNode }) {
  const row = (
    <li className="group flex items-center gap-2.5 rounded-c px-1.5 py-1.5 hover:bg-hover">
      <span className="grid size-5 shrink-0 place-items-center">{icon}</span>
      <button type="button" onClick={onOpen} disabled={!onOpen} className="min-w-0 flex-1 text-left disabled:cursor-default">
        <span className="block truncate text-[13px]">{title}</span>
        <span className="block truncate text-[11.5px] text-ink-3">{sub}</span>
      </button>
      {children && <span className="flex shrink-0 gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100">{children}</span>}
    </li>
  );
  if (!below) return row;
  return (
    <>
      {row}
      <li>{below}</li>
    </>
  );
}

export function Tiny({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="press grid size-6 place-items-center rounded-[5px] text-ink-2 hover:bg-active hover:text-ink">
      {children}
    </button>
  );
}

/** The Library's Later tab. */
export function LaterTab() {
  const state = useApp();
  const { library } = state;
  const t = useT();
  const when = useWhen();
  /** The watched page whose "how often" choices are showing. */
  const [picking, setPicking] = useState<string | null>(null);
  const every = (m: number) => (m < 60 ? t("watch.minutes", { n: m }) : t("watch.hours", { n: m / 60 }));
  const nextCheck = (checkedAt: number, m: number) => {
    const next = checkedAt + m * 60_000;
    return next - Date.now() < 60_000 ? t("watch.soon") : t("watch.next", { when: when(next) });
  };
  const tabs = Object.values(library.items).filter(isTab);
  const reminders = tabs.filter((i) => i.remindAt || i.remindSpace).sort((a, b) => (a.remindAt ?? Infinity) - (b.remindAt ?? Infinity));
  const snoozed = tabs.filter((i) => i.snoozeUntil).sort((a, b) => (a.snoozeUntil ?? 0) - (b.snoozeUntil ?? 0));
  const title = (i: TabItem) => i.rename || i.title || hostOf(i.url);
  const spaceOf = (id: string) => locate(library, id)?.space?.name ?? "";
  const watches = state.watches;
  const drafts = state.drafts;
  const sent = state.sent;
  if (!reminders.length && !snoozed.length && !watches.length && !drafts.length && !sent.length) return <p className="px-2 pt-2 text-[12px] leading-snug text-ink-3">{t("library.noLater")}</p>;
  return (
    <div>
      {reminders.length > 0 && (
        <Section title={t("later.reminders")}>
          {reminders.map((i) => (
            <Row key={i.id} icon={<Favicon src={i.favicon} url={i.url} />} title={title(i)} sub={i.remindAt ? when(i.remindAt) : t("later.nextVisit", { space: spaceOf(i.id) })} onOpen={() => void act({ type: "activate", id: i.id })}>
              <Tiny label={t("later.cancelReminder")} onClick={() => void act({ type: "later", id: i.id, op: "remind", at: null })}>
                <BellOff size={13} />
              </Tiny>
            </Row>
          ))}
        </Section>
      )}
      {snoozed.length > 0 && (
        <Section title={t("later.snoozedTitle")}>
          {snoozed.map((i) => (
            <Row key={i.id} icon={<Favicon src={i.favicon} url={i.url} />} title={title(i)} sub={t("later.until", { when: when(i.snoozeUntil ?? 0) })} onOpen={() => void act({ type: "activate", id: i.id })}>
              <Tiny label={t("later.wake")} onClick={() => void act({ type: "later", id: i.id, op: "snooze", at: null })}>
                <Undo2 size={13} />
              </Tiny>
            </Row>
          ))}
        </Section>
      )}
      {watches.length > 0 && (
        <Section title={t("watch.title")}>
          {watches.map((w) => (
            <Row
              key={w.id}
              icon={w.changedAt && !w.seen ? <span className="size-2 rounded-full bg-accent" aria-label={t("watch.changed")} /> : <Eye size={14} className="text-ink-3" aria-hidden />}
              title={w.label || hostOf(w.url)}
              sub={w.error ? t("watch.error") : w.changedAt && !w.seen ? `${t("watch.changed")}: ${w.change}` : w.checkedAt ? `${t("watch.checked", { when: when(w.checkedAt) })} · ${nextCheck(w.checkedAt, w.every)}` : t("watch.waiting")}
              onOpen={() => void act({ type: "watch", op: "open", id: w.id })}
              below={
                picking === w.id && (
                  <div role="group" aria-label={t("watch.howOften")} className="flex flex-wrap gap-1 pb-1 pl-9">
                    {WATCH_EVERY.map((m) => (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={w.every === m}
                        onClick={() => {
                          void act({ type: "watch", op: "every", id: w.id, every: m });
                          setPicking(null);
                        }}
                        className={`press h-6 rounded-[6px] px-2 text-[11.5px] tabular-nums ${w.every === m ? "bg-accent text-white" : "bg-hover text-ink-2 hover:bg-active hover:text-ink"}`}
                      >
                        {every(m)}
                      </button>
                    ))}
                  </div>
                )
              }
            >
              <Tiny label={t("watch.howOften")} onClick={() => setPicking(picking === w.id ? null : w.id)}>
                <Clock size={12} />
              </Tiny>
              <Tiny label={t("watch.checkNow")} onClick={() => void act({ type: "watch", op: "check", id: w.id })}>
                <RefreshCw size={12} />
              </Tiny>
              <Tiny label={t("watch.stop")} onClick={() => void act({ type: "watch", op: "stop", id: w.id })}>
                <EyeOff size={13} />
              </Tiny>
            </Row>
          ))}
        </Section>
      )}
      {sent.length > 0 && (
        <Section title={t("phone.sentTitle")}>
          {sent.map((x) => (
            <Row key={`${x.url}${x.at}`} icon={<Smartphone size={14} className="text-ink-3" aria-hidden />} title={x.title || hostOf(x.url)} sub={`${hostOf(x.url)} · ${when(x.at)}`} onOpen={() => void act({ type: "open", input: x.url, where: "new" })}>
              <Tiny label={t("phone.unsend")} onClick={() => void act({ type: "unsend", url: x.url })}>
                <Trash2 size={12} />
              </Tiny>
            </Row>
          ))}
        </Section>
      )}
      {drafts.length > 0 && (
        <Section title={t("drafts.title")}>
          {drafts.map((d) => (
            <Row key={d.id} icon={<Clock size={14} className="text-ink-3" aria-hidden />} title={d.label || hostOf(d.url)} sub={`${hostOf(d.url)} · ${t("drafts.words", { n: d.words })} · ${when(d.at)}`} onOpen={() => void act({ type: "draft", op: "open", id: d.id })}>
              <Tiny label={t("library.copy")} onClick={() => void act({ type: "draft", op: "copy", id: d.id })}>
                <Copy size={12} />
              </Tiny>
              <Tiny label={t("library.delete")} onClick={() => void act({ type: "draft", op: "delete", id: d.id })}>
                <Trash2 size={12} />
              </Tiny>
            </Row>
          ))}
        </Section>
      )}
    </div>
  );
}

