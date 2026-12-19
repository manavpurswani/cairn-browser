import { m, useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import type { MouseEvent, ReactNode } from "react";
import { AppWindow, Archive, ArrowDownToLine, ChevronDown, ChevronRight, Columns2, Download, Eye, Folder, Layers, LayoutGrid, NotebookPen, Palette, ShieldCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { AdsDemo, ImportDemo, NotesDemo, PreviewDemo, SpacesDemo, SplitDemo, StyleDemo, TodayDemo, WatchDemo } from "./demos";
import { PausedContext } from "./loop";
import { Exploded } from "./exploded";
import { useSectionLink } from "./smooth-scroll";
import { AppleMark, LinuxMark, WindowsMark } from "./marks";
import { CustomizeButton, Customizer, LookProvider, useCopy } from "./look";

const REPO = "manavpurswani/cairn-browser";
const GITHUB = `https://github.com/${REPO}`;

type Sys = "mac-arm" | "mac-intel" | "windows" | "linux";
type File = { label: string; match: RegExp };
type Build = { sys: Sys; Mark: (p: { className?: string }) => ReactNode; files: File[] };

/** Every desktop build, in the order the install section shows them. Names match release.yml's artifacts. */
const BUILDS: Build[] = [
  { sys: "mac-arm", Mark: AppleMark, files: [{ label: ".dmg", match: /mac-arm64\.dmg$/i }] },
  { sys: "mac-intel", Mark: AppleMark, files: [{ label: ".dmg", match: /mac-x64\.dmg$/i }] },
  { sys: "windows", Mark: WindowsMark, files: [{ label: ".exe", match: /win-x64\.exe$/i }] },
  { sys: "linux", Mark: LinuxMark, files: [{ label: ".deb", match: /\.deb$/i }, { label: "AppImage", match: /\.AppImage$/i }] },
];
const family = (sys: Sys) => (sys === "mac-arm" || sys === "mac-intel" ? "mac" : sys);

type Asset = { name: string; browser_download_url: string; size: number };
/** loading: still asking GitHub. none: nothing published yet. */
type Release = "loading" | "none" | { version: string; assets: Asset[] };
type Seen = Sys | "mobile" | "other";

function platform(): "mac" | "linux" | "windows" | "mobile" | "other" {
  const ua = navigator.userAgent.toLowerCase();
  if (/android|iphone|ipad|ipod/.test(ua)) return "mobile";
  const p = ((navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || ua).toLowerCase();
  if (p.includes("mac")) return "mac";
  if (p.includes("linux")) return "linux";
  if (p.includes("win")) return "windows";
  return "other";
}

/**
 * Apple silicon or Intel. Chrome and Edge say so outright; Safari and Firefox only hint at it
 * through the graphics chip's name, and often hide even that. Unknown means Apple silicon
 * (every new Mac since 2023), with the Intel download right next to it.
 */
async function macChip(): Promise<"arm" | "intel" | "unknown"> {
  type UAData = { getHighEntropyValues?: (hints: string[]) => Promise<{ architecture?: string }> };
  try {
    const ua = (navigator as Navigator & { userAgentData?: UAData }).userAgentData;
    const { architecture } = (await ua?.getHighEntropyValues?.(["architecture"])) ?? {};
    if (architecture === "arm") return "arm";
    if (architecture === "x86") return "intel";
  } catch {
    // Not offered: fall through to the graphics chip.
  }
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    const name = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
    if (/apple m\d/i.test(name)) return "arm";
    if (/intel|radeon|amd|nvidia/i.test(name)) return "intel";
  } catch {
    // No WebGL: unknown.
  }
  return "unknown";
}

/** Which computer this is (a guess the install section lets you overrule), and the latest release. */
function useInstall(): { seen: Seen; release: Release } {
  const [seen, setSeen] = useState<Seen>(() => {
    const os = platform();
    return os === "mac" ? "mac-arm" : os;
  });
  const [release, setRelease] = useState<Release>("loading");
  useEffect(() => {
    if (platform() === "mac") void macChip().then((chip) => chip === "intel" && setSeen("mac-intel"));
    fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: "application/vnd.github+json" } })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((rel: { tag_name: string; assets: Asset[] } | null) => setRelease(rel ? { version: rel.tag_name.replace(/^v/, ""), assets: rel.assets } : "none"));
  }, []);
  return { seen, release };
}

function asset(release: Release, file: File): Asset | null {
  return typeof release === "object" ? (release.assets.find((a) => file.match.test(a.name)) ?? null) : null;
}

const megabytes = (bytes: number) => `${Math.round(bytes / 1_000_000)} MB`;

function Swipe({ children }: { children: ReactNode }) {
  return (
    <span className="swipe">
      {children}
      <svg viewBox="0 0 300 24" preserveAspectRatio="none" aria-hidden>
        <path d="M3 15 C 60 7, 140 6, 297 10 L 296 21 C 190 18, 90 20, 5 23 Z" fill="var(--mark)" />
      </svg>
    </span>
  );
}

/** Sections slide in; they never start invisible (screenshots, crawlers and background tabs see them). */
function Rise({ children, className = "" }: { children: ReactNode; className?: string }) {
  const reduced = useReducedMotion();
  return (
    <m.div className={className} initial={reduced ? false : { y: 18 }} whileInView={{ y: 0 }} viewport={{ once: true, amount: 0.2 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </m.div>
  );
}

/* ---------- The page's sections, as the rail lists them: each one a space-like chip ---------- */

type Section = { id: string; hue: string; Icon: LucideIcon };
const SECTIONS: Section[] = [
  { id: "make", hue: "#d4573b", Icon: Palette },
  { id: "spaces", hue: "#3aa676", Icon: Layers },
  { id: "peek", hue: "#4a7de0", Icon: AppWindow },
  { id: "notes", hue: "#3aa676", Icon: NotebookPen },
  { id: "split", hue: "#4a7de0", Icon: Columns2 },
  { id: "watch", hue: "#8a5cf6", Icon: Eye },
  { id: "tidy", hue: "#b07d12", Icon: Archive },
  { id: "ads", hue: "#d4573b", Icon: ShieldCheck },
  { id: "import", hue: "#b07d12", Icon: ArrowDownToLine },
  { id: "more", hue: "#5b7a99", Icon: LayoutGrid },
  { id: "install", hue: "#d4573b", Icon: Download },
];
const hueOf = (id: string) => SECTIONS.find((s) => s.id === id)?.hue ?? "#d4573b";

/** Which section is on screen: the last one whose top has passed a third of the way down. */
function useCurrentSection(): string {
  const [current, setCurrent] = useState("make");
  useEffect(() => {
    const els = SECTIONS.map((s) => document.querySelector<HTMLElement>(`[data-rail="${s.id}"]`)).filter((e): e is HTMLElement => e !== null);
    let frame = 0;
    const update = () => {
      frame = 0;
      const line = innerHeight / 3;
      let id = "make";
      for (const el of els) if (el.getBoundingClientRect().top <= line) id = el.dataset.rail ?? id;
      setCurrent(id);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    addEventListener("scroll", onScroll, { passive: true });
    return () => {
      removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);
  return current;
}

/** The space rail, as in Cairn: a chip per section, the one you're in marked, Settings at the foot. */
function Rail({ sectionLink }: { sectionLink: (e: MouseEvent<HTMLAnchorElement>) => void }) {
  const c = useCopy();
  const current = useCurrentSection();
  const names: Record<string, string> = Object.fromEntries([
    ["make", c.nav.customize],
    ...c.features.map((f) => [f.id, f.tag]),
    ["more", c.more.title.replace(/\.$/, "")],
    ["install", c.install.title.replace(/\.$/, "")],
  ]);
  return (
    <nav aria-label={c.nav.sections} className="fixed inset-y-0 left-0 z-40 hidden w-[60px] flex-col items-center border-r border-line bg-chrome py-4 lg:flex">
      <a href="#top" onClick={sectionLink} aria-label="Cairn Browser" className="mb-4 grid size-9 place-items-center">
        <img src="icon.svg" alt="" width={28} height={28} />
      </a>
      <ul className="m-0 flex list-none flex-col items-center gap-2 p-0">
        {SECTIONS.map(({ id, hue, Icon }) => {
          const on = id === current;
          return (
            <li key={id} className="relative">
              <m.span aria-hidden className="absolute top-1/2 -left-[11px] h-5 w-[3px] -translate-y-1/2 rounded-full" style={{ background: hue }} initial={false} animate={{ opacity: on ? 1 : 0, scaleY: on ? 1 : 0.4 }} transition={{ duration: 0.2 }} />
              <a
                href={`#${id === "make" ? "top" : id}`}
                onClick={sectionLink}
                aria-current={on ? "true" : undefined}
                title={names[id]}
                aria-label={names[id]}
                className="press grid size-9 place-items-center rounded-[var(--r)] no-underline"
                style={{ background: `color-mix(in srgb, ${hue} ${on ? 30 : 14}%, transparent)`, color: `color-mix(in srgb, ${hue} 72%, var(--ink))` }}
              >
                <Icon size={16} />
              </a>
            </li>
          );
        })}
      </ul>
      <span className="flex-1" />
      <CustomizeButton className="size-9 rounded-[var(--r)] bg-transparent text-ink-2 hover:bg-ink/8 hover:text-ink" />
    </nav>
  );
}

/* ---------- A feature: its heading is a sidebar tab, with the section's coloured bar ---------- */

function TabTag({ hue, children }: { hue: string; children: ReactNode }) {
  return (
    <span className="relative inline-flex h-9 items-center gap-2.5 rounded-[var(--r)] py-0 pr-4 pl-4 text-[14px] font-semibold text-ink" style={{ background: `color-mix(in srgb, ${hue} 18%, transparent)` }}>
      <span aria-hidden className="absolute top-2 bottom-2 left-0 w-[3px] rounded-full" style={{ background: hue }} />
      <span aria-hidden className="size-3.5 rounded-[4px]" style={{ background: hue }} />
      {children}
    </span>
  );
}

function Feature({ id, demo, flip }: { id: string; demo: ReactNode; flip?: boolean }) {
  const f = useCopy().features.find((x) => x.id === id);
  if (!f) return null;
  return (
    <div id={id} data-rail={id} data-feature className="wash scroll-mt-8 py-20 md:py-24" style={{ ["--hue" as string]: hueOf(id), ["--glow-x" as string]: flip ? "25%" : "75%" }}>
      <div className={`wrap grid items-center gap-10 md:grid-cols-2 md:gap-16 ${flip ? "md:[&>*:first-child]:order-2" : ""}`}>
        <Rise>
          <TabTag hue={hueOf(id)}>{f.tag}</TabTag>
          <h2 className="mt-5 text-[30px] md:text-[38px]">{f.title}</h2>
          <p className="mt-3 max-w-[32em] text-[17px] text-ink-2">{f.body}</p>
          {f.note && <p className="mt-4 max-w-[34em] text-[14px] text-ink-3">{f.note}</p>}
        </Rise>
        <Rise>{demo}</Rise>
      </div>
    </div>
  );
}

/* ---------- "There's a lot more": folders, as in the sidebar ---------- */

const GROUP_HUES = ["#d4573b", "#3aa676", "#4a7de0", "#8a5cf6"];

function FolderGroup({ name, items, hue }: { name: string; items: [string, string][]; hue: string }) {
  const [open, setOpen] = useState(true);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="press flex h-11 w-full cursor-pointer items-center gap-2.5 rounded-[var(--r)] border-0 bg-transparent px-2 text-left text-ink hover:bg-ink/6"
      >
        {open ? <ChevronDown size={16} className="text-ink-3" /> : <ChevronRight size={16} className="text-ink-3" />}
        <Folder size={18} style={{ color: hue }} />
        <span className="font-display text-[21px] font-bold tracking-[-0.01em]">{name}</span>
        <span className="text-[14px] text-ink-3 tabular-nums">{items.length}</span>
      </button>
      {open && (
        <ul className="relative mt-1 ml-[19px] grid list-none gap-1 border-l border-line p-0 pl-4">
          {items.map(([t, d]) => (
            <li key={t} className="rounded-[var(--r)] px-3 py-2.5 hover:bg-ink/5">
              <h3 className="m-0 font-display text-[17px] font-semibold tracking-[-0.01em]">{t}</h3>
              <p className="mt-0.5 text-[15px] text-ink-2">{d}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------- Install ---------- */

/** The hero's button: the build for this computer, straight from the latest release. */
/* ---------- The hero fills the window, so a cue says there's more below ---------- */

function ScrollCue({ label }: { label: string }) {
  const reduced = useReducedMotion();
  const sectionLink = useSectionLink();
  return (
    <a
      href="#apart"
      onClick={sectionLink}
      className="absolute bottom-7 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-1.5 text-[13px] font-medium text-ink-3 no-underline hover:text-ink lg:flex"
    >
      {label}
      <span className="grid size-8 place-items-center rounded-full bg-ink/8">
        <m.span
          className="grid"
          animate={reduced ? undefined : { y: [0, 4, 0] }}
          transition={reduced ? undefined : { duration: 1.6, repeat: Infinity, ease: "easeInOut", repeatDelay: 0.6 }}
        >
          <ChevronDown size={16} />
        </m.span>
      </span>
    </a>
  );
}

function HeroInstall({ seen, release, sectionLink }: { seen: Seen; release: Release; sectionLink: (e: MouseEvent<HTMLAnchorElement>) => void }) {
  const c = useCopy().install;
  const build = BUILDS.find((b) => b.sys === seen);
  const file = build ? asset(release, build.files[0]) : null;
  const primary = "press inline-flex h-12 items-center gap-2.5 rounded-[var(--r)] bg-accent-fill px-6 font-semibold text-on-accent no-underline hover:brightness-105";
  let label: string;
  let note: string;
  if (seen === "mobile") {
    label = c.button.mobile;
    note = c.note.mobile;
  } else if (!build) {
    label = c.button.any;
    note = c.note.any;
  } else if (release === "none") {
    label = c.button.soon(c.builds[build.sys].short);
    note = c.note.soon;
  } else {
    label = c.button.get(c.builds[build.sys].short);
    note = typeof release === "object" && file ? c.note.version(release.version, megabytes(file.size)) : c.note.free;
  }
  const Mark = build?.Mark;
  return (
    <>
      <div className="mt-8 flex flex-wrap gap-3">
        <a href={file ? file.browser_download_url : "#install"} onClick={file ? undefined : sectionLink} className={primary}>
          {Mark && <Mark className="h-[18px] w-[18px]" />}
          {label}
        </a>
        <CustomizeButton label className="h-12 rounded-[var(--r)] bg-ink/8 px-5 font-semibold text-ink hover:bg-ink/12" />
      </div>
      <p className="mt-4 text-[14px] text-ink-2">
        {note}{" "}
        {build && (
          <a href="#install" onClick={sectionLink}>
            {build.sys === "mac-arm" || build.sys === "mac-intel" ? c.otherMac : c.other}
          </a>
        )}
      </p>
    </>
  );
}

/** Every build, with this computer's marked, in case the guess was wrong. Then what to do on first open. */
function InstallSection({ seen, release }: { seen: Seen; release: Release }) {
  const c = useCopy().install;
  const guessed = BUILDS.some((b) => b.sys === seen) ? (seen as Sys) : null;
  const [steps, setSteps] = useState<"mac" | "windows" | "linux">(guessed ? family(guessed) : "mac");
  useEffect(() => {
    if (guessed) setSteps(family(guessed));
  }, [guessed]);
  const first = c.steps[steps];
  return (
    <section id="install" data-rail="install" className="wash scroll-mt-8 py-24" style={{ ["--glow-x" as string]: "50%" }} aria-labelledby="install-title">
      <div className="wrap">
        <Rise>
          <h2 id="install-title" className="text-[34px] md:text-[46px]">{c.title}</h2>
          <p className="mt-4 max-w-[36em] text-ink-2">
            {typeof release === "object" ? c.version(release.version) : ""}
            {guessed ? c.yours : c.pick}
            {release === "none" && (
              <>
                {" "}
                {c.soonLead}
                <a href={`${GITHUB}/releases`}>{c.soonLink}</a>.
              </>
            )}
          </p>
        </Rise>
        <ul className="mt-10 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-4">
          {BUILDS.map((b) => {
            const mine = b.sys === guessed;
            const words = c.builds[b.sys];
            return (
              <li key={b.sys} className={`relative flex flex-col rounded-2xl bg-bg p-5 ${mine ? "ring-2 ring-accent" : "ring-1 ring-line"}`}>
                <div className="flex items-start justify-between gap-3">
                  <b.Mark className="h-7 w-7 text-ink" />
                  {mine && <TabTag hue="var(--accent)">{c.mine}</TabTag>}
                </div>
                <h3 className="mt-4 text-[20px]">{words.name}</h3>
                <p className="mt-1 mb-5 text-[14.5px] text-ink-2">{words.detail}</p>
                <div className="mt-auto grid gap-2">
                  {b.files.map((f) => {
                    const a = asset(release, f);
                    const look = mine ? "bg-accent-fill text-on-accent hover:brightness-105" : "bg-ink/8 text-ink hover:bg-ink/12";
                    return a ? (
                      <a key={f.label} href={a.browser_download_url} onClick={() => setSteps(family(b.sys))} className={`press flex h-11 items-center justify-between gap-3 rounded-[var(--r)] px-4 font-semibold whitespace-nowrap no-underline ${look}`}>
                        <span>{c.download(f.label)}</span>
                        <span className="font-mono text-[12.5px] font-medium tabular-nums opacity-80">{megabytes(a.size)}</span>
                      </a>
                    ) : (
                      <span key={f.label} className="flex h-11 items-center rounded-[var(--r)] px-4 text-[15px] font-medium text-ink-2 ring-1 ring-line ring-inset">
                        {release === "loading" ? c.checking(f.label) : c.soonFile(f.label)}
                      </span>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="mt-12 grid gap-8 md:grid-cols-[5fr_7fr]">
          <div>
            <h3 className="text-[24px]">{c.firstTitle}</h3>
            <p className="mt-2 text-[15.5px] text-ink-2">{c.firstBody}</p>
            <div role="group" aria-label={c.stepsFor} className="mt-5 inline-flex rounded-[var(--r)] bg-ink/8 p-1">
              {(["mac", "windows", "linux"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={steps === k}
                  onClick={() => setSteps(k)}
                  className={`press h-9 cursor-pointer rounded-[calc(var(--r)-3px)] border-0 px-4 text-[14.5px] font-semibold ${steps === k ? "bg-bg text-ink shadow-sm" : "bg-transparent text-ink-2 hover:text-ink"}`}
                >
                  {c.steps[k].title}
                </button>
              ))}
            </div>
          </div>
          <ol className="grid list-none content-start gap-3 p-0" aria-label={c.firstOn(first.title)}>
            {first.steps.map((s, i) => (
              <li key={s} className="flex gap-4 rounded-[var(--r)] bg-bg p-4 ring-1 ring-line">
                <span className="font-mono text-[15px] font-semibold text-accent-ink tabular-nums">{i + 1}</span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
        </div>
        <p className="mt-12 text-[15px] text-ink-2">{c.phone}</p>
      </div>
    </section>
  );
}

const DEMOS: Record<string, ReactNode> = {
  spaces: <SpacesDemo />,
  peek: <PreviewDemo />,
  notes: <NotesDemo />,
  split: <SplitDemo />,
  watch: <WatchDemo />,
  tidy: <TodayDemo />,
  ads: <AdsDemo />,
  import: <ImportDemo />,
};

function Page() {
  const c = useCopy();
  const { seen, release } = useInstall();
  const sectionLink = useSectionLink();
  const [paused, setPaused] = useState(false);
  const pause = useMemo(() => ({ paused, toggle: () => setPaused((p) => !p) }), [paused]);
  return (
    <PausedContext.Provider value={pause}>
      <a href="#main" className="absolute -left-[9999px] rounded-lg bg-surface px-3 py-2 focus:top-4 focus:left-4 focus:z-50">{c.skip}</a>
      <Rail sectionLink={sectionLink} />
      <Customizer />
      <div className="relative lg:pl-[60px]">
        {/* Over the hero, so the hero's colour runs to the top of the window. */}
        <header id="top" className="absolute inset-x-0 mx-auto w-[min(1320px,100%-32px)] top-0 z-10 flex items-center justify-between py-5 lg:left-[60px]">
          <a href="./" className="flex items-center gap-2.5 font-display text-[21px] font-bold text-ink no-underline">
            <img src="icon.svg" alt="" width={28} height={28} className="lg:hidden" /> Cairn Browser
          </a>
          <nav aria-label="Main" className="flex items-center gap-5 text-[15px] font-medium">
            <a href="#spaces" onClick={sectionLink} className="hidden text-ink-2 no-underline hover:text-ink sm:inline">{c.nav.features}</a>
            <a href={GITHUB} className="text-ink-2 no-underline hover:text-ink">GitHub</a>
            <CustomizeButton className="size-9 rounded-[var(--r)] bg-ink/8 text-ink hover:bg-ink/12 lg:hidden" />
          </nav>
        </header>

        <main id="main">
          <div className="wash seamless relative" style={{ ["--glow-x" as string]: "74%" }}>
            <section data-rail="make" className="mx-auto grid w-[min(1320px,100%-32px)] items-center gap-14 pt-28 pb-32 lg:min-h-[100svh] lg:grid-cols-[1fr_1.12fr] lg:gap-16 lg:pt-24 lg:pb-28">
              <div>
                <h1 className="text-[42px] sm:text-[54px] lg:text-[64px] xl:text-[70px]">
                  {c.hero.a}
                  <Swipe>{c.hero.swipe}</Swipe>
                  {c.hero.b}
                </h1>
                <p className="mt-6 max-w-[30em] text-[19px] text-ink-2 lg:text-[21px]">{c.hero.body}</p>
                <HeroInstall seen={seen} release={release} sectionLink={sectionLink} />
              </div>
              <StyleDemo />
            </section>
            <ScrollCue label={c.hero.scroll} />
          </div>

          <div id="apart" data-rail="make" className="scroll-mt-0">
            <Exploded />
          </div>

          <section aria-label={c.nav.features}>
            {c.features.map((f, i) => (
              <Feature key={f.id} id={f.id} flip={i % 2 === 1} demo={DEMOS[f.id]} />
            ))}
          </section>

          <section id="more" data-rail="more" className="scroll-mt-8 py-24" aria-labelledby="more-title">
            <div className="wrap">
              <Rise>
                <h2 id="more-title" className="text-[34px] md:text-[46px]">{c.more.title}</h2>
                <p className="mt-4 max-w-[34em] text-ink-2">{c.more.body}</p>
              </Rise>
              <div className="mt-10 grid gap-x-14 gap-y-8 md:grid-cols-2">
                {c.more.groups.map((g, i) => (
                  <FolderGroup key={g.group} name={g.group} items={g.items} hue={GROUP_HUES[i % GROUP_HUES.length]} />
                ))}
              </div>
            </div>
          </section>

          <section className="bg-surface py-24" aria-labelledby="trust-title">
            <div className="wrap grid gap-12 md:grid-cols-[5fr_7fr]">
              <Rise>
                <h2 id="trust-title" className="text-[34px] md:text-[46px]">{c.trust.title}</h2>
                <p className="mt-4 text-ink-2">{c.trust.body}</p>
              </Rise>
              <ul className="grid list-none gap-3 p-0">
                {c.trust.items.map((t, i) => (
                  <li key={t} className="tint rounded-[var(--r)] px-5 py-4 text-[16px] font-medium" style={{ ["--hue" as string]: GROUP_HUES[i] }}>
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <InstallSection seen={seen} release={release} />
        </main>

        <footer className="wrap flex flex-wrap items-center justify-between gap-4 border-t border-line py-10 text-[15px] text-ink-2">
          <p className="m-0">{c.footer.licence}</p>
          <nav aria-label="Footer" className="flex flex-wrap gap-5">
            <a href={GITHUB}>{c.footer.github}</a>
            <a href={`${GITHUB}/issues`}>{c.footer.problem}</a>
            <a href="privacy.html">{c.footer.privacy}</a>
            <a href="terms.html">{c.footer.terms}</a>
            <button type="button" onClick={pause.toggle} className="press cursor-pointer border-0 bg-transparent p-0 text-[15px] text-accent-ink underline">
              {paused ? c.footer.play : c.footer.pause}
            </button>
          </nav>
        </footer>
      </div>
    </PausedContext.Provider>
  );
}

export function App() {
  return (
    <LookProvider>
      <Page />
    </LookProvider>
  );
}
