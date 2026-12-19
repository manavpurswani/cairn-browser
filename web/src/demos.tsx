import { AnimatePresence, m } from "framer-motion";
import type { ReactNode } from "react";
import { Camera, ChevronDown, Clock, Ellipsis, Eye, Globe, NotebookPen, Plus, Search, User, X } from "lucide-react";
import { useLoop, useTyped } from "./loop";
import { useCopy, useLook } from "./look";
import { APP, AppFrame, Fav, FolderRow, PageBody, PERSONAL, SCHOOL, SpaceHeader, TabRow, TabsHeading, WORK, ease, quick } from "./app-frame";
import type { Look, SpaceDef } from "./app-frame";

/* ---------- A number that changes: the old one leaves, then the new one arrives ---------- */

export function Swap({ value, className = "" }: { value: string; className?: string }) {
  return (
    <span className={`relative inline-grid overflow-hidden align-bottom ${className}`}>
      <span className="invisible">{value}</span>
      <AnimatePresence initial={false}>
        <m.span key={value} className="absolute inset-0" initial={{ y: "100%" }} animate={{ y: 0, transition: { duration: 0.2, ease, delay: 0.09 } }} exit={{ y: "-100%", transition: { duration: 0.12, ease } }}>
          {value}
        </m.span>
      </AnimatePresence>
    </span>
  );
}

/** A line of caption under a demo, in a slot that never changes height. */
function Caption({ text }: { text: string }) {
  return (
    <p className="m-0 mt-3 h-6 text-[14px] text-ink-2" aria-live="off">
      <AnimatePresence mode="wait" initial={false}>
        <m.span key={text} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18, ease }} className="inline-block">
          {text}
        </m.span>
      </AnimatePresence>
    </p>
  );
}

/** An inbox page, signed in as `email`. */
function Inbox({ email, tint, mail }: { email: string; tint: string; mail: string[][] }) {
  return (
    <div className="h-full p-4">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="h-2.5 w-14 rounded bg-page-ink/15" />
        <span className="flex min-w-0 items-center gap-1.5 text-[11.5px]">
          <span className="truncate text-page-ink/75">{email}</span>
          <span className="grid size-5 shrink-0 place-items-center rounded-full text-white" style={{ background: `color-mix(in srgb, ${tint} 78%, #000)` }}><User size={11} /></span>
        </span>
      </div>
      <div className="mb-2 font-display text-[16px] font-semibold">Inbox</div>
      <div className="grid gap-1.5">
        {mail.map(([from, subject]) => (
          <div key={subject} className="flex h-9 items-center gap-2.5 rounded-md bg-page-ink/5 px-2.5 text-[12px]">
            <span className="w-[30%] shrink-0 truncate font-semibold">{from}</span>
            <span className="min-w-0 truncate text-page-ink/75">{subject}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const slide = { initial: { x: 26, opacity: 0 }, animate: { x: 0, opacity: 1 }, exit: { x: -26, opacity: 0 }, transition: quick };

/* ---------- Hero: spaces, each signed in as its own Google account ---------- */

type Scene = { space: SpaceDef; email: string; host: string; caption: string; body: ReactNode; mail: string[][] };
const SCENES: Scene[] = [
  {
    space: SCHOOL,
    email: "you@school.edu",
    host: "mail.google.com",
    caption: "Weekdays at 9, School comes up on its own.",
    mail: [["Chemistry", "Lab report due Thursday"], ["Registrar", "Spring schedule is posted"], ["Study group", "Room 204 at 4?"], ["Soccer", "Practice moved to 3:30"]],
    body: (
      <>
        <FolderRow label="Chemistry" />
        <FolderRow label="Calculus" />
        <FolderRow label="Spanish" open />
        <TabRow depth={1} fav={<Fav c="#c08a1e" l="V" />} label="Vocab, unit 6" />
        <TabRow depth={1} fav={<Fav c="#3aa676" l="L" />} label="Listening practice" />
        <TabsHeading count="1" />
        <TabRow active tint={SCHOOL.tint} fav={<Fav c="#d4573b" l="M" />} label="Inbox" />
      </>
    ),
  },
  {
    space: PERSONAL,
    email: "you@gmail.com",
    host: "mail.google.com",
    caption: "After 5, Personal, signed in as you.",
    mail: [["Family", "Dinner on Sunday?"], ["Box office", "Your tickets are confirmed"], ["Friends", "Photos from the trip"], ["Bank", "Your statement is ready"]],
    body: (
      <>
        <TabRow fav={<Fav c="#3aa676" l="S" />} label="Spending plan" />
        <TabRow fav={<Fav c="#c08a1e" l="R" />} label="Recipes to try" />
        <FolderRow label="Trip to Denver" />
        <TabsHeading count="2" />
        <TabRow active tint={PERSONAL.tint} fav={<Fav c="#d4573b" l="M" />} label="Inbox" />
        <TabRow fav={<Fav c="#8a5cf6" l="C" />} label="Concert tickets" />
      </>
    ),
  },
  {
    space: WORK,
    email: "you@work.com",
    host: "mail.google.com",
    caption: "Work keeps its own logins, cookies and inbox.",
    mail: [["Manager", "Can you cover Saturday?"], ["Payroll", "Your December pay stub"], ["Team", "Menu draft, take two"], ["Schedule", "Shifts for next week"]],
    body: (
      <>
        <TabRow fav={<Fav c="#3aa676" l="S" />} label="Shift schedule" />
        <TabRow fav={<Fav c="#c08a1e" l="M" />} label="New menu draft" />
        <TabRow fav={<Fav c="#5b7a99" l="O" />} label="Supplier orders" />
        <TabsHeading count="1" />
        <TabRow active tint={WORK.tint} fav={<Fav c="#d4573b" l="M" />} label="Inbox" />
      </>
    ),
  },
];

export function SpacesDemo() {
  const { ref, step } = useLoop([2800, 2800, 3400]);
  const words = useCopy().demos.spaces;
  const s = SCENES[step];
  return (
    <div ref={ref} aria-label="Demo: switching between School, Personal and Work spaces. Each space is signed in to its own Google account, with its own tabs, folders and inbox.">
      <AppFrame
        active={s.space.letter}
        host={s.host}
        page={
          <AnimatePresence initial={false} mode="popLayout">
            <m.div key={s.space.name} {...slide} className="absolute inset-0">
              <Inbox email={s.email} tint={s.space.tint} mail={s.mail} />
            </m.div>
          </AnimatePresence>
        }
      >
        <AnimatePresence initial={false} mode="popLayout">
          <m.div key={s.space.name} {...slide} className="absolute inset-0">
            <SpaceHeader space={s.space} account={s.email} />
            {s.body}
          </m.div>
        </AnimatePresence>
      </AppFrame>
      <Caption text={words[step]} />
    </div>
  );
}

/* ---------- Peek: a link from another app opens in a card first ---------- */

export function PreviewDemo() {
  const { ref, step } = useLoop([1500, 1900, 1200, 2400]);
  const card = step === 1 || step === 2;
  const kept = step === 3;
  return (
    <div ref={ref} aria-label="Demo: a link opens in a Peek card over the page; Open as tab keeps it as a tab.">
      <AppFrame
        active="P"
        host={kept ? "tickets.example" : "mail.google.com"}
        page={
          kept ? (
            <PageBody title="Saturday, 8pm" lines={7} />
          ) : (
            <PageBody title="Saturday's on!" lines={2}>
              <div className="mb-3 rounded-lg bg-page-ink/6 p-3 text-[12px]">
                Tickets are here: <span className="text-[#3c6fd9] underline">tickets.example/saturday</span>
              </div>
            </PageBody>
          )
        }
        overlay={
          <AnimatePresence>
            {card && (
              <m.div key="peek" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} className="absolute inset-y-0 right-0 left-[calc(32px+min(29%,176px))] bg-black/35">
                <m.div initial={{ scale: 0.96, y: 6 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.98 }} transition={quick} className="absolute inset-x-[7%] top-[9%] bottom-[7%] overflow-hidden rounded-[10px] shadow-2xl">
                  <div className="flex h-9 items-center gap-2 px-3" style={{ background: APP.raised, color: APP.ink }}>
                    <Globe size={12} style={{ color: APP.ink3 }} />
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block truncate text-[11.5px] font-semibold">Concert tickets</span>
                      <span className="block truncate text-[9.5px]" style={{ color: APP.ink3 }}>tickets.example</span>
                    </span>
                    <m.span className="rounded-[6px] px-2 py-1 text-[10.5px] font-semibold text-white" style={{ background: APP.accent }} animate={{ scale: step === 2 ? 0.93 : 1 }} transition={{ duration: 0.12 }}>
                      Open as tab
                    </m.span>
                    <X size={12} style={{ color: APP.ink3 }} />
                  </div>
                  <div className="h-full bg-page text-page-ink">
                    <PageBody title="Saturday, 8pm" lines={5} />
                  </div>
                </m.div>
              </m.div>
            )}
          </AnimatePresence>
        }
      >
        <SpaceHeader space={PERSONAL} account="you@gmail.com" />
        <TabRow fav={<Fav c="#3aa676" l="S" />} label="Spending plan" />
        <TabsHeading count={kept ? "2" : "1"} />
        <TabRow active={!kept} tint={PERSONAL.tint} fav={<Fav c="#d4573b" l="M" />} label="Inbox" />
        <div className="h-[25px]">
          <AnimatePresence initial={false}>
            {kept && (
              <m.div initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={quick}>
                <TabRow active tint={PERSONAL.tint} fav={<Fav c="#8a5cf6" l="C" />} label="Concert tickets" />
              </m.div>
            )}
          </AnimatePresence>
        </div>
      </AppFrame>
    </div>
  );
}

/* ---------- Split view: two tabs side by side ---------- */

export function SplitDemo() {
  const { ref, step } = useLoop([1700, 1900]);
  const right = step === 1;
  return (
    <div ref={ref} aria-label="Demo: two tabs side by side; clicking a pane makes it the active tab.">
      <AppFrame
        active="S"
        host={right ? "jstor.example" : "docs.google.com"}
        page={
          <div className="flex h-full gap-1.5 p-1.5" style={{ background: APP.side }}>
            {(["Essay draft", "Sources"] as const).map((t, i) => (
              <div key={t} className="relative min-w-0 flex-1 overflow-hidden rounded-[8px] bg-page">
                <PageBody title={t} lines={8} />
                <m.div className="pointer-events-none absolute inset-0 rounded-[8px] ring-2 ring-inset" style={{ ["--tw-ring-color" as string]: SCHOOL.tint }} initial={false} animate={{ opacity: (i === 1) === right ? 1 : 0 }} transition={quick} />
              </div>
            ))}
          </div>
        }
      >
        <SpaceHeader space={SCHOOL} account="you@school.edu" />
        <FolderRow label="English" open />
        <TabRow depth={1} active={!right} tint={SCHOOL.tint} fav={<Fav c="#4a7de0" l="D" />} label="Essay draft" />
        <TabRow depth={1} active={right} tint={SCHOOL.tint} fav={<Fav c="#5b7a99" l="J" />} label="Sources" />
        <FolderRow label="Physics" />
      </AppFrame>
    </div>
  );
}

/* ---------- Notes over the page: type while the lecture plays, stamp the moment, see through ---------- */

export function NotesDemo() {
  const { ref, step, still } = useLoop([1400, 1900, 1500, 1800, 2800]);
  const todo = useTyped("Redo problem 4", step === 1, still, 45);
  const through = step === 3;
  const words = useCopy().demos.notes;
  const level = through ? 0.3 : 0.92;
  return (
    <div ref={ref} aria-label="Demo: a notebook floats over a lecture video. A to-do is typed, the video's moment is added, and the slider makes the notes see-through.">
      <AppFrame
        active="S"
        host="lectures.example"
        notes
        page={
          <div className="h-full p-3">
            <div className="relative aspect-video w-[44%] overflow-hidden rounded-md bg-[#1d2a24]">
              <div className="absolute inset-0 grid place-items-center font-display text-[14px] font-semibold text-white/85">Markovnikov's rule</div>
              <div className="absolute inset-x-2 bottom-2 h-1 rounded-full bg-white/25">
                <div className="h-full w-[58%] rounded-full bg-[#3aa676]" />
              </div>
            </div>
            <div className="mt-2 max-w-[44%] font-display text-[13px] leading-tight font-semibold">Organic chemistry, lecture 12</div>
            <div className="mt-1.5 h-2 w-[50%] rounded bg-page-ink/10" />
          </div>
        }
        overlay={
          <m.div
            className="absolute top-[4%] right-[2.5%] bottom-[24%] flex w-[30%] flex-col overflow-hidden rounded-[11px] shadow-2xl"
            style={{ background: APP.raised, color: APP.ink, border: `1px solid ${APP.line}` }}
            initial={false}
            animate={{ opacity: level }}
            transition={{ duration: 0.2, ease }}
          >
            <div className="flex h-8 items-center gap-1.5 px-2.5" style={{ color: APP.ink3, borderBottom: `1px solid ${APP.line}` }}>
              <NotebookPen size={11} />
              <span className="min-w-0 flex-1 truncate text-[10.5px] font-semibold" style={{ color: APP.ink }}>Organic chemistry</span>
              <ChevronDown size={10} />
              <Camera size={11} />
              <Clock size={11} style={{ color: step === 2 ? APP.accent : undefined }} />
              <Ellipsis size={11} />
              <X size={11} />
            </div>
            <div className="flex items-center gap-1 px-2.5 py-1.5">
              <span className="rounded-[5px] px-1.5 py-0.5 text-[10px] font-medium" style={{ background: APP.hover }}>Lecture 12</span>
              <Plus size={10} style={{ color: APP.ink3 }} />
            </div>
            <div className="flex-1 px-2.5 text-[10.5px] leading-snug">
              <div className="font-display text-[12.5px] font-semibold">Alkenes</div>
              <div className="mt-0.5" style={{ color: APP.ink2 }}>H goes to the carbon that already has more H.</div>
              <div className="mt-1.5 flex h-4 items-center gap-1.5">
                <span className="size-2.5 shrink-0 rounded-[3px]" style={{ border: `1px solid ${APP.ink3}` }} />
                <span className="truncate">{step === 0 ? "" : step === 1 ? todo : "Redo problem 4"}</span>
              </div>
              <div className="mt-1.5 h-5">
                <AnimatePresence initial={false}>
                  {step >= 2 && (
                    <m.span initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={quick} className="inline-flex h-5 items-center gap-1 rounded-[5px] px-1.5 text-[10px]" style={{ background: "rgba(212,87,59,0.18)", color: "#f0a58f" }}>
                      ▶ <span className="font-mono tabular-nums">12:40</span> Markovnikov's rule
                    </m.span>
                  )}
                </AnimatePresence>
              </div>
            </div>
            <div className="flex items-center gap-2 px-2.5 pb-2.5">
              <span className="relative h-[3px] flex-1 rounded-full" style={{ background: APP.line }}>
                <m.span className="absolute inset-y-0 left-0 w-full origin-left rounded-full" style={{ background: APP.accent }} initial={false} animate={{ scaleX: level }} transition={{ duration: 0.2, ease }} />
              </span>
              <span className="w-7 text-right font-mono text-[9.5px] tabular-nums" style={{ color: APP.ink3 }}>
                {Math.round(level * 100)}%
              </span>
            </div>
          </m.div>
        }
      >
        <SpaceHeader space={SCHOOL} account="you@school.edu" />
        <FolderRow label="Chemistry" open />
        <TabRow depth={1} active tint={SCHOOL.tint} fav={<Fav c="#3aa676" l="L" />} label="Lecture 12" />
        <TabRow depth={1} fav={<Fav c="#c08a1e" l="P" />} label="Problem set 4" />
      </AppFrame>
      <Caption text={through ? words[2] : step >= 2 ? words[1] : words[0]} />
    </div>
  );
}

/* ---------- Tabs tidy themselves into the archive ---------- */

const OPEN_TABS = [
  ["Flight to Denver, check-in", "#4a7de0", false],
  ["Weekend recipes", "#c08a1e", false],
  ["Best budget headphones", "#5b7a99", true],
  ["Hotel near the venue", "#8a5cf6", true],
  ["Concert tickets", "#d4573b", false],
] as const;

export function TodayDemo() {
  const { ref, step } = useLoop([2000, 1800, 3000]);
  const tidy = step >= 1;
  const library = step === 2;
  const words = useCopy().demos.tidy;
  const left = OPEN_TABS.filter(([, , old]) => !(tidy && old));
  return (
    <div ref={ref} aria-label="Demo: tabs left alone for 12 hours move into the archive by themselves; the Library's archive lists them.">
      <AppFrame active="P" host="recipes.example" library={library} page={<PageBody title="Weekend recipes" lines={9} />}>
        <AnimatePresence initial={false} mode="popLayout">
          {library ? (
            <m.div key="lib" {...slide} className="absolute inset-0">
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="font-display text-[14px] font-semibold" style={{ color: APP.ink }}>Library</span>
                <span className="flex items-center gap-1 text-[10.5px]" style={{ color: APP.ink3 }}><Camera size={10} /> Capture</span>
              </div>
              <div className="mb-2 flex h-6 items-center justify-end rounded-[7px] px-2 text-[10.5px] font-semibold" style={{ background: APP.hover, color: APP.ink }}>Archive</div>
              <div className="mb-1.5 flex h-6 items-center gap-1.5 rounded-[7px] px-2 text-[10.5px]" style={{ border: `1px solid ${APP.line}`, color: APP.ink3 }}>
                <Search size={10} /> Search the archive
              </div>
              {[["Best budget headphones", "#5b7a99", "yesterday"], ["Hotel near the venue", "#8a5cf6", "2 days ago"]].map(([t, c, when]) => (
                <div key={t} className="flex items-center gap-2 px-1.5 py-1">
                  <Fav c={c} l={t[0]} />
                  <span className="min-w-0 leading-tight">
                    <span className="block truncate text-[11.5px]" style={{ color: APP.ink }}>{t}</span>
                    <span className="block text-[10px]" style={{ color: APP.ink3 }}>Personal · {when}</span>
                  </span>
                </div>
              ))}
            </m.div>
          ) : (
            <m.div key="tabs" {...slide} className="absolute inset-0">
              <SpaceHeader space={PERSONAL} account="you@gmail.com" />
              <TabRow fav={<Fav c="#3aa676" l="S" />} label="Spending plan" />
              <TabsHeading count={<Swap value={String(left.length)} />} />
              <AnimatePresence initial={false}>
                {left.map(([t, c]) => (
                  <m.div key={t} layout exit={{ opacity: 0, x: -14 }} transition={quick}>
                    <TabRow active={t === "Weekend recipes"} tint={PERSONAL.tint} fav={<Fav c={c} l={t[0]} />} label={t} />
                  </m.div>
                ))}
              </AnimatePresence>
            </m.div>
          )}
        </AnimatePresence>
      </AppFrame>
      <Caption text={library ? words[2] : tidy ? words[1] : words[0]} />
    </div>
  );
}

/* ---------- Watch a page: Cairn checks it and tells you when it changes ---------- */

export function WatchDemo() {
  const { ref, step } = useLoop([1800, 1300, 3200]);
  const changed = step === 2;
  return (
    <div ref={ref} aria-label="Demo: a watched course page is checked every 15 minutes; when the waitlist position changes, Cairn sends a notification.">
      <AppFrame
        active="S"
        host="registrar.example"
        library
        page={
          <div className="h-full p-4">
            <div className="mb-3 h-2.5 w-16 rounded bg-page-ink/15" />
            <div className="font-display text-[16px] leading-tight font-semibold">CS 61A, spring</div>
            <div className="mt-3 flex items-center justify-between rounded-md p-2.5 text-[12.5px] ring-2 ring-[#8a5cf6]">
              <span>Waitlist position</span>
              <Swap value={changed ? "3" : "14"} className="font-mono text-[15px] font-semibold tabular-nums" />
            </div>
            {[88, 72, 80, 64].map((w) => (
              <div key={w} className="mt-2 h-2 rounded bg-page-ink/10" style={{ width: `${w}%` }} />
            ))}
          </div>
        }
        overlay={
          <AnimatePresence>
            {changed && (
              <m.div initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }} transition={quick} className="absolute top-[5%] right-[3%] w-[36%] rounded-xl p-2.5 shadow-2xl" style={{ background: APP.raised, border: `1px solid ${APP.line}` }}>
                <div className="flex items-center gap-1.5 text-[9.5px]" style={{ color: APP.ink3 }}>
                  <img src="icon.svg" alt="" className="size-3.5" /> Cairn · now
                </div>
                <div className="mt-1 text-[11.5px] font-semibold" style={{ color: APP.ink }}>Changed: Waitlist position</div>
                <div className="font-mono text-[11px] tabular-nums" style={{ color: APP.ink2 }}>14 → 3</div>
              </m.div>
            )}
          </AnimatePresence>
        }
      >
        <div className="mb-2 px-1 font-display text-[14px] font-semibold" style={{ color: APP.ink }}>Library</div>
        <div className="mb-2 flex h-6 items-center justify-center rounded-[7px] text-[10.5px] font-semibold" style={{ background: APP.hover, color: APP.ink }}>
          <Clock size={10} className="mr-1" /> Later
        </div>
        <div className="px-1.5 pb-1 text-[10.5px] font-semibold" style={{ color: APP.ink3 }}>Watching</div>
        <div className="flex items-start gap-2 rounded-[7px] px-1.5 py-1.5" style={{ background: changed ? "rgba(138,92,246,0.14)" : undefined }}>
          <Eye size={12} style={{ color: "#a98bf8" }} className="mt-0.5 shrink-0" />
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-[11.5px]" style={{ color: APP.ink }}>Waitlist position</span>
            <span className="relative block h-4 overflow-hidden text-[10px]" style={{ color: APP.ink3 }}>
              <AnimatePresence initial={false} mode="wait">
                <m.span key={step} className="block truncate" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.16, ease }}>
                  {["Every 15 min · checked 2 min ago", "Checking now…", "Changed · just now"][step]}
                </m.span>
              </AnimatePresence>
            </span>
          </span>
        </div>
        <div className="flex items-start gap-2 px-1.5 py-1.5">
          <Eye size={12} style={{ color: APP.ink3 }} className="mt-0.5 shrink-0" />
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-[11.5px]" style={{ color: APP.ink2 }}>Dorm assignment</span>
            <span className="block text-[10px]" style={{ color: APP.ink3 }}>Every hour · checked 20 min ago</span>
          </span>
        </div>
      </AppFrame>
    </div>
  );
}

/* ---------- Ads and trackers: blocked before they load ---------- */

export function AdsDemo() {
  const { ref, step } = useLoop([1700, 2400]);
  const blocked = step === 1;
  const ad = (h: string, key: string) => (
    <AnimatePresence initial={false}>
      {!blocked && (
        <m.div key={key} layout exit={{ opacity: 0, scale: 0.97 }} transition={quick} className={`my-2 grid place-items-center rounded border border-dashed border-page-ink/25 text-[11px] text-page-ink/70 ${h}`}>
          Advertisement
        </m.div>
      )}
    </AnimatePresence>
  );
  return (
    <div ref={ref} aria-label="Demo: ad slots on a page disappear when blocking is on.">
      <AppFrame
        active="P"
        host="recipes.example"
        page={
          <div className="h-full p-4">
            <m.div layout transition={quick} className="mb-2 font-display text-[16px] font-semibold">Weekend recipes</m.div>
            {ad("h-10", "a1")}
            {[90, 78, 84].map((w) => <m.div layout transition={quick} key={w} className="mb-1.5 h-2 rounded bg-page-ink/10" style={{ width: `${w}%` }} />)}
            {ad("h-14", "a2")}
            {[88, 70, 82].map((w) => <m.div layout transition={quick} key={`b${w}`} className="mb-1.5 h-2 rounded bg-page-ink/10" style={{ width: `${w}%` }} />)}
          </div>
        }
      >
        <SpaceHeader space={PERSONAL} account="you@gmail.com" />
        <TabRow fav={<Fav c="#3aa676" l="S" />} label="Spending plan" />
        <TabsHeading count="2" />
        <TabRow active tint={PERSONAL.tint} fav={<Fav c="#c08a1e" l="W" />} label="Weekend recipes" />
        <TabRow fav={<Fav c="#4a7de0" l="T" />} label="Train times" />
      </AppFrame>
    </div>
  );
}

/* ---------- Hero: one browser, made your own: colour, light, shapes, side, language ---------- */

const LOOKS: { look: Look; right?: boolean; where: string; line: ReactNode }[] = [
  { look: {}, where: "setup.json", line: <><K>"basedOn"</K>: "classic"</> },
  { look: { accent: "#3aa676" }, where: "setup.json", line: <>"theme": {"{"} <K>"accent"</K>: "<span style={{ color: "#3aa676" }}>#3aa676</span>" {"}"}</> },
  { look: { accent: "#3aa676", mode: "light" }, where: "setup.json", line: <>"theme": {"{"} <K>"mode"</K>: "light" {"}"}</> },
  { look: { accent: "#3aa676", mode: "light", radius: "round", font: "rounded" }, where: "setup.json", line: <>"theme": {"{"} <K>"radius"</K>: "round" {"}"}</> },
  { look: { accent: "#3aa676", mode: "light", radius: "round", font: "rounded" }, right: true, where: "setup.json", line: <>"layout": {"{"} <K>"sidebar"</K>: "right" {"}"}</> },
  { look: { accent: "#3aa676", mode: "light", radius: "round", font: "rounded" }, right: true, where: "Settings", line: null },
];

function K({ children }: { children: ReactNode }) {
  return <span className="text-[#e6a07f]">{children}</span>;
}

export function StyleDemo() {
  const { ref, step } = useLoop([2000, 1700, 1700, 1700, 1700, 3200]);
  const siteLang = useLook().look.lang;
  const other = siteLang === "es" ? "en" : "es";
  const last = step === LOOKS.length - 1;
  const { right, where: place, line: given } = LOOKS[step];
  const look: Look = { ...LOOKS[step].look, lang: last ? other : siteLang };
  const where = place === "Settings" && siteLang === "es" ? "Ajustes" : place;
  const line = given ?? (
    <>
      {siteLang === "es" ? "Idioma" : "Language"} <span className="text-[#8a919c]">›</span> <K>{other === "es" ? "Español" : "English"}</K>
    </>
  );
  const me: SpaceDef = { ...PERSONAL, tint: look.accent ?? "#d4573b" };
  const saved = useCopy().demos.style;
  return (
    <div ref={ref} className="relative" aria-label="Demo: one Cairn window restyled step by step: a green accent, light mode, rounder shapes and a rounded font, the sidebar on the right, and Spanish.">
      <AppFrame movable look={look} right={right} spaces={[SCHOOL, me, WORK]} active="P" host="budget.example" page={<PageBody title="Spending plan, December" lines={8} />}>
        <SpaceHeader space={me} account="you@gmail.com" />
        <TabRow fav={<Fav c="#3aa676" l="R" />} label="Recipes to try" />
        <FolderRow label="Trip to Denver" />
        <TabsHeading count="2" lang={look.lang} />
        <TabRow active tint={me.tint} fav={<Fav c="#4a7de0" l="S" />} label="Spending plan" />
        <TabRow fav={<Fav c="#c08a1e" l="T" />} label="Train times" />
      </AppFrame>
      <div className="relative z-10 mt-3 w-[min(360px,88%)] rounded-xl bg-[#16191d] p-3.5 font-mono text-[12.5px] leading-[1.7] text-[#d5dae1] shadow-[0_20px_50px_-20px_rgb(0_0_0/0.6)] ring-1 ring-white/10">
        <div className="mb-1 flex items-center justify-between font-sans text-[11px] text-[#8a919c]">
          <span>{where}</span>
          <span>{saved}</span>
        </div>
        <div className="relative h-[22px] overflow-hidden">
          <AnimatePresence initial={false} mode="popLayout">
            <m.div key={step} className="absolute inset-0 truncate" initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1, transition: { duration: 0.2, ease, delay: 0.09 } }} exit={{ y: -14, opacity: 0, transition: { duration: 0.12, ease } }}>
              {line}
            </m.div>
          </AnimatePresence>
        </div>
      </div>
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
