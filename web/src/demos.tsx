import { AnimatePresence, LayoutGroup, m } from "framer-motion";
import type { CSSProperties, ReactNode } from "react";
import { useLoop, useTyped } from "./loop";

const ease = [0.22, 1, 0.36, 1] as const;
const quick = { duration: 0.24, ease };

/* ---------- The Cairn window, drawn from the real app's anatomy ---------- */

function Dots() {
  return (
    <div className="flex gap-1.5 px-1 pb-2">
      {[0, 1, 2].map((i) => (
        <span key={i} className="size-2.5 rounded-full bg-ink/20" />
      ))}
    </div>
  );
}

export function Row({ icon, label, active, accent = "var(--accent)" }: { icon: string; label: string; active?: boolean; accent?: string }) {
  return (
    <div className={`flex h-8 items-center gap-2 rounded-lg px-2 text-[13px] ${active ? "bg-ink/10 font-medium text-ink" : "text-ink-2"}`}>
      <span className="grid size-4 shrink-0 place-items-center rounded text-[9px] font-bold text-white" style={{ background: icon.startsWith("#") ? icon : accent }}>
        {icon.startsWith("#") ? "" : icon}
      </span>
      <span className="truncate">{label}</span>
    </div>
  );
}

function Sidebar({ children, accent, fill }: { children: ReactNode; accent: string; fill?: boolean }) {
  return (
    <div className={`flex shrink-0 flex-col gap-1 p-2.5 ${fill ? "w-full" : "w-[34%] max-w-52"}`}>
      <Dots />
      <div className="mb-1 h-7 rounded-lg bg-ink/8" />
      <div className="px-2 pt-1 pb-1 text-[11px] font-semibold text-ink-3">Personal</div>
      {children}
      <div className="mt-auto flex gap-1.5 px-1 pt-2">
        <span className="size-3 rounded-full" style={{ background: accent }} />
        <span className="size-3 rounded-full bg-[#3c6fd9]" />
        <span className="size-3 rounded-full bg-[#3aa676]" />
      </div>
    </div>
  );
}

/** A stand-in web page: real-looking structure, no fake brand. */
function Page({ title, lines = 5, children }: { title: string; lines?: number; children?: ReactNode }) {
  return (
    <div className="h-full overflow-hidden rounded-lg bg-page p-4 text-page-ink">
      <div className="mb-3 h-2.5 w-20 rounded bg-page-ink/15" />
      <div className="mb-2 font-display text-[17px] leading-tight font-semibold">{title}</div>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="mb-1.5 h-2 rounded bg-page-ink/10" style={{ width: `${92 - ((i * 17) % 30)}%` }} />
      ))}
      {children}
    </div>
  );
}

export function Window({ children, className = "", style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <div className={`flex overflow-hidden rounded-2xl bg-chrome shadow-[0_30px_70px_-30px_rgb(0_0_0/0.45),0_0_0_1px_var(--line)] ${className}`} style={style}>
      {children}
    </div>
  );
}

/* ---------- Hero: edit the Setup file, the browser changes while it's open ---------- */

const HERO = [1400, 1500, 1300, 1500, 1300, 2600];
export function HeroDemo() {
  const { ref, step, still } = useLoop(HERO);
  const blue = step >= 2 && step <= 5;
  const right = step >= 4 && step <= 5;
  const accent = blue ? "#3c6fd9" : "#d4573b";
  const typedAccent = useTyped("#3c6fd9", step === 1, still, 90);
  const typedSide = useTyped("right", step === 3, still, 110);
  const accentValue = step === 1 ? typedAccent : blue ? "#3c6fd9" : "#d4573b";
  const sideValue = step === 3 ? typedSide : right ? "right" : "left";
  const caption = ["Your browser, as your Setup file describes it.", "Editing the file…", "Saved. Cairn applied it.", "Editing the file…", "Saved. Cairn applied it.", "No restart. The file is the browser."][step];
  return (
    <div ref={ref} className="relative pb-20 sm:pb-16" aria-label="Demo: editing the Setup file changes Cairn's colour and moves its sidebar, while it's open.">
      <LayoutGroup>
        <Window className="aspect-[16/11] w-full p-2" style={{ flexDirection: right ? "row-reverse" : "row" }}>
          <m.div layout transition={quick} className="flex w-[34%] max-w-52 shrink-0">
            <Sidebar accent={accent} fill>
              <Row icon={accent} label="Spending plan" active accent={accent} />
              <Row icon="#7d848f" label="Recipes to try" />
              <Row icon="#7d848f" label="Train times" />
            </Sidebar>
          </m.div>
          <m.div layout transition={quick} className="min-w-0 flex-1 p-1">
            <Page title="Spending plan, December" lines={6}>
              <div className="mt-4 flex gap-2">
                <span className="rounded-md px-3 py-1.5 text-[12px] font-semibold text-white" style={{ background: `color-mix(in srgb, ${accent} 88%, #000)` }}>
                  Share
                </span>
                <span className="rounded-md bg-page-ink/8 px-3 py-1.5 text-[12px]">Export</span>
              </div>
            </Page>
          </m.div>
        </Window>
      </LayoutGroup>
      <div className="absolute -bottom-2 left-3 w-[min(330px,88%)] rounded-xl bg-[#16191d] p-3.5 font-mono text-[12.5px] leading-[1.7] text-[#d5dae1] shadow-[0_20px_50px_-20px_rgb(0_0_0/0.6)] sm:-left-6">
        <div className="mb-1.5 flex items-center justify-between font-sans text-[11px] text-[#8a919c]">
          <span>setup.json</span>
          <span className="tabular-nums">{step === 1 || step === 3 ? "editing" : "saved"}</span>
        </div>
        <div>
          <span className="text-[#8a919c]">"theme": {"{"} </span>
          <span className="text-[#e6a07f]">"accent"</span>: "<span style={{ color: accent }}>{accentValue}</span>" {"}"}
        </div>
        <div>
          <span className="text-[#8a919c]">"layout": {"{"} </span>
          <span className="text-[#e6a07f]">"sidebar"</span>: "{sideValue}" {"}"}
        </div>
      </div>
      <p className="absolute right-0 bottom-0 h-6 text-right text-[13px] text-ink-2 sm:w-1/2" aria-live="off">
        <AnimatePresence mode="wait" initial={false}>
          <m.span key={caption} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18, ease }} className="inline-block">
            {caption}
          </m.span>
        </AnimatePresence>
      </p>
    </div>
  );
}

/* ---------- Split view: click a pane, it becomes the active tab ---------- */

export function SplitDemo() {
  const { ref, step } = useLoop([1600, 1800]);
  const right = step === 1;
  return (
    <div ref={ref} aria-label="Demo: two tabs side by side; clicking a pane makes it the active tab.">
      <Window className="aspect-[16/10] w-full p-2">
        <Sidebar accent="#d4573b">
          <Row icon="#d4573b" label="Essay draft" active={!right} />
          <Row icon="#3aa676" label="Sources" active={right} />
          <Row icon="#7d848f" label="Notes" />
        </Sidebar>
        <div className="flex min-w-0 flex-1 gap-2 p-1">
          {[
            ["Essay draft", !right],
            ["Sources", right],
          ].map(([t, on]) => (
            <div key={t as string} className="relative min-w-0 flex-1">
              <Page title={t as string} lines={7} />
              <m.div className="pointer-events-none absolute inset-0 rounded-lg ring-2 ring-accent" animate={{ opacity: on ? 1 : 0 }} transition={quick} />
            </div>
          ))}
        </div>
      </Window>
    </div>
  );
}

/* ---------- Link previews: a link from Mail opens in a card first ---------- */

export function PreviewDemo() {
  const { ref, step } = useLoop([1500, 1900, 1200, 2200]);
  const card = step === 1 || step === 2;
  const kept = step === 3;
  return (
    <div ref={ref} aria-label="Demo: a link clicked in another app opens in a preview card; Open as tab keeps it.">
      <Window className="relative aspect-[16/10] w-full p-2">
        <Sidebar accent="#d4573b">
          <Row icon="#d4573b" label="Inbox" active={!kept} />
          <div className="h-8">
            <AnimatePresence>{kept && <m.div initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={quick}><Row icon="#3c6fd9" label="Concert tickets" active /></m.div>}</AnimatePresence>
          </div>
        </Sidebar>
        <div className="min-w-0 flex-1 p-1">
          <Page title={kept ? "Concert tickets" : "Inbox"} lines={kept ? 7 : 3}>
            {!kept && (
              <div className="mt-3 rounded-lg bg-page-ink/6 p-3 text-[12.5px]">
                Saturday's on! Tickets are here: <span className="text-[#3c6fd9] underline">tickets.example/saturday</span>
              </div>
            )}
          </Page>
        </div>
        <AnimatePresence>
          {card && (
            <m.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.98 }} transition={quick} className="absolute inset-x-[16%] top-[12%] overflow-hidden rounded-xl bg-surface shadow-2xl ring-1 ring-line">
              <div className="flex h-9 items-center gap-2 border-b border-line px-3 text-[12px]">
                <span className="min-w-0 flex-1 truncate font-semibold">Concert tickets</span>
                <m.span className="rounded-md bg-accent-fill px-2 py-1 text-[11px] font-semibold text-on-accent" animate={{ scale: step === 2 ? 0.94 : 1 }} transition={{ duration: 0.12 }}>
                  Open as tab
                </m.span>
              </div>
              <div className="p-2">
                <Page title="Saturday, 8pm" lines={4} />
              </div>
            </m.div>
          )}
        </AnimatePresence>
      </Window>
    </div>
  );
}

/* ---------- Ads and trackers: blocked before they load ---------- */

export function AdsDemo() {
  const { ref, step } = useLoop([1700, 2400]);
  const blocked = step === 1;
  return (
    <div ref={ref} aria-label="Demo: ad slots on a page disappear when blocking is on.">
      <Window className="aspect-[16/10] w-full p-2">
        <Sidebar accent="#d4573b">
          <Row icon="#d4573b" label="Weekend recipes" active />
          <Row icon="#7d848f" label="Train times" />
        </Sidebar>
        <div className="min-w-0 flex-1 p-1">
          <div className="h-full overflow-hidden rounded-lg bg-page p-4 text-page-ink">
            <LayoutGroup>
              <m.div layout transition={quick} className="mb-2 font-display text-[17px] font-semibold">Weekend recipes</m.div>
              <AnimatePresence initial={false}>
                {!blocked && (
                  <m.div key="ad1" layout exit={{ opacity: 0, scale: 0.97 }} transition={quick} className="mb-2 grid h-10 place-items-center rounded border border-dashed border-page-ink/25 text-[11px] text-page-ink/50">
                    Advertisement
                  </m.div>
                )}
              </AnimatePresence>
              {[90, 78, 84].map((w, i) => (
                <m.div layout transition={quick} key={i} className="mb-1.5 h-2 rounded bg-page-ink/10" style={{ width: `${w}%` }} />
              ))}
              <AnimatePresence initial={false}>
                {!blocked && (
                  <m.div key="ad2" layout exit={{ opacity: 0, scale: 0.97 }} transition={quick} className="my-2 grid h-14 place-items-center rounded border border-dashed border-page-ink/25 text-[11px] text-page-ink/50">
                    Advertisement
                  </m.div>
                )}
              </AnimatePresence>
              {[88, 70].map((w, i) => (
                <m.div layout transition={quick} key={`b${i}`} className="mb-1.5 h-2 rounded bg-page-ink/10" style={{ width: `${w}%` }} />
              ))}
            </LayoutGroup>
          </div>
        </div>
      </Window>
    </div>
  );
}

/* ---------- History: ⌘T finds the page you saw last week ---------- */

const HITS = [
  ["Flat white vs cortado, explained", "coffeeguide.example", "Tue"],
  ["Cortado recipe and ratios", "baristanotes.example", "last week"],
];
export function HistoryDemo() {
  const { ref, step, still } = useLoop([900, 1700, 2600]);
  const typed = useTyped("cortado", step === 1, still, 120);
  const query = step === 0 ? "" : step === 1 ? typed : "cortado";
  return (
    <div ref={ref} aria-label="Demo: typing in the command bar finds pages from your history.">
      <Window className="relative aspect-[16/10] w-full p-2">
        <Sidebar accent="#d4573b">
          <Row icon="#d4573b" label="Today's plan" active />
        </Sidebar>
        <div className="min-w-0 flex-1 p-1">
          <Page title="Today's plan" lines={6} />
        </div>
        <div className="absolute inset-x-[12%] top-[14%] rounded-xl bg-surface shadow-2xl ring-1 ring-line">
          <div className="flex h-11 items-center gap-2 border-b border-line px-3 text-[14px]">
            <span className="text-ink-3">⌘T</span>
            <span className="min-w-0 flex-1 truncate">{query || <span className="text-ink-3">Search, or type an address</span>}</span>
          </div>
          <div className="h-[92px] p-1.5">
            {HITS.map(([t, host, when], i) => (
              <m.div key={t} initial={false} animate={{ opacity: step === 2 ? 1 : 0, y: step === 2 ? 0 : 4 }} transition={{ ...quick, delay: step === 2 ? i * 0.06 : 0 }} className={`flex h-10 items-center gap-2 rounded-lg px-2 text-[12.5px] ${i === 0 ? "bg-accent-fill text-on-accent" : ""}`}>
                <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="8" cy="8" r="6.2" /><path d="M8 4.6V8l2.3 1.5" strokeLinecap="round" /></svg>
                <span className="min-w-0 flex-1 truncate">{t}</span>
                <span className={`shrink-0 text-[11px] ${i === 0 ? "opacity-80" : "text-ink-3"}`}>
                  {host} · {when}
                </span>
              </m.div>
            ))}
          </div>
        </div>
      </Window>
    </div>
  );
}

/* ---------- Import: bring another browser with you ---------- */

const SOURCES = ["Google Chrome", "Firefox", "Safari", "Arc"];
export function ImportDemo() {
  const { ref, step } = useLoop([1200, 1200, 1100, 2800]);
  const done = step === 3;
  return (
    <div ref={ref} aria-label="Demo: importing bookmarks and history from Chrome.">
      <div className="mx-auto w-full max-w-md rounded-2xl bg-surface p-5 shadow-[0_30px_70px_-30px_rgb(0_0_0/0.45),0_0_0_1px_var(--line)]">
        <div className="font-display text-[18px] font-semibold">Import from another browser</div>
        <div className="mt-3 grid gap-1">
          {SOURCES.map((s, i) => (
            <div key={s} className={`flex h-10 items-center gap-3 rounded-lg px-3 text-[14px] ${i === 0 ? "bg-ink/8 font-medium" : "text-ink-2"}`}>
              <span className={`grid size-4 place-items-center rounded-full ring-2 ${i === 0 ? "ring-accent" : "ring-ink/25"}`}>{i === 0 && <span className="size-2 rounded-full bg-accent" />}</span>
              {s}
            </div>
          ))}
        </div>
        <div className="mt-3 grid gap-1.5 text-[13.5px]">
          {["Bookmarks", "History"].map((label, i) => (
            <div key={label} className="flex items-center gap-2">
              <span className="relative grid size-4 place-items-center rounded bg-ink/10">
                <m.span className="absolute inset-0 grid place-items-center rounded bg-accent-fill text-[10px] text-on-accent" initial={false} animate={{ scale: step >= i + 1 ? 1 : 0.4, opacity: step >= i + 1 ? 1 : 0 }} transition={quick}>
                  ✓
                </m.span>
              </span>
              {label}
            </div>
          ))}
        </div>
        <div className="mt-4 h-10 text-[13.5px]">
          <m.p initial={false} animate={{ opacity: done ? 1 : 0, y: done ? 0 : 4 }} transition={quick} className="m-0 text-ink">
            Brought over <span className="font-mono font-semibold tabular-nums">1,284</span> bookmarks and <span className="font-mono font-semibold tabular-nums">9,610</span> history pages from Google Chrome.
          </m.p>
        </div>
      </div>
    </div>
  );
}
