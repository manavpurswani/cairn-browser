import { m, useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import type { MouseEvent, ReactNode } from "react";
import { AdsDemo, HeroDemo, HistoryDemo, ImportDemo, PreviewDemo, SplitDemo } from "./demos";
import { PausedContext } from "./loop";
import { Exploded } from "./exploded";
import { useSectionLink } from "./smooth-scroll";
import { AppleMark, LinuxMark, WindowsMark } from "./marks";

const REPO = "manavpurswani/cairn-browser";
const GITHUB = `https://github.com/${REPO}`;

type Sys = "mac-arm" | "mac-intel" | "windows" | "linux";
type File = { label: string; match: RegExp };
type Build = { sys: Sys; name: string; detail: string; Mark: (p: { className?: string }) => ReactNode; files: File[] };

/** Every desktop build, in the order the install section shows them. Names match release.yml's artifacts. */
const BUILDS: Build[] = [
  { sys: "mac-arm", name: "Mac with Apple silicon", detail: "M1 or later, so most Macs from 2021 on.", Mark: AppleMark, files: [{ label: ".dmg", match: /mac-arm64\.dmg$/i }] },
  { sys: "mac-intel", name: "Mac with Intel", detail: "Older Macs with an Intel processor, on macOS 12 or later.", Mark: AppleMark, files: [{ label: ".dmg", match: /mac-x64\.dmg$/i }] },
  { sys: "windows", name: "Windows", detail: "64-bit Windows 10 and 11.", Mark: WindowsMark, files: [{ label: ".exe", match: /win-x64\.exe$/i }] },
  { sys: "linux", name: "Linux", detail: "64-bit. The .deb for Ubuntu and Debian, the AppImage for the rest.", Mark: LinuxMark, files: [{ label: ".deb", match: /\.deb$/i }, { label: "AppImage", match: /\.AppImage$/i }] },
];

/** What to do the first time, while the builds aren't signed. */
const FIRST_OPEN: Record<"mac" | "windows" | "linux", { title: string; steps: string[] }> = {
  mac: {
    title: "Mac",
    steps: [
      "Open the downloaded .dmg and drag Cairn to Applications.",
      "Open Cairn. macOS says it can't verify the developer.",
      "In System Settings, Privacy & Security, scroll down and click Open Anyway. You only do this once.",
    ],
  },
  windows: {
    title: "Windows",
    steps: ["Open the downloaded installer.", "Windows says it protected your PC. Click More info, then Run anyway. You only do this once."],
  },
  linux: {
    title: "Linux",
    steps: ["For the .deb, open it in your software installer, or run sudo apt install ./Cairn-linux-amd64.deb.", "For the AppImage, mark it as executable (chmod +x), then open it."],
  },
};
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

function Feature({ title, body, hue, tag, demo, flip }: { title: string; body: string; hue: string; tag: string; demo: ReactNode; flip?: boolean }) {
  return (
    <div data-feature className={`grid items-center gap-10 md:grid-cols-2 md:gap-16 ${flip ? "md:[&>*:first-child]:order-2" : ""}`}>
      <Rise>
        <span className="tint inline-block rounded-full px-3 py-1 text-[13px] font-semibold" style={{ ["--hue" as string]: hue }}>{tag}</span>
        <h3 className="mt-4 text-[30px] md:text-[36px]">{title}</h3>
        <p className="mt-3 max-w-[32em] text-[17px] text-ink-2">{body}</p>
      </Rise>
      <Rise>{demo}</Rise>
    </div>
  );
}

/** What the hero button names: on a Mac, which chip too, since the two builds differ. */
const SHORT: Record<Sys, string> = { "mac-arm": "Mac (Apple silicon)", "mac-intel": "Mac (Intel)", windows: "Windows", linux: "Linux" };

/** The hero's button: the build for this computer, straight from the latest release. */
function HeroInstall({ seen, release, sectionLink }: { seen: Seen; release: Release; sectionLink: (e: MouseEvent<HTMLAnchorElement>) => void }) {
  const build = BUILDS.find((b) => b.sys === seen);
  const file = build ? asset(release, build.files[0]) : null;
  const primary = "press inline-flex h-12 items-center gap-2.5 rounded-xl bg-accent-fill px-6 font-semibold text-on-accent no-underline hover:brightness-105";
  let label: string;
  let note: string;
  if (seen === "mobile") {
    label = "Get it for your computer";
    note = "Cairn for iPhone and Android is on its way to the App Store and Google Play.";
  } else if (!build) {
    label = "See the downloads";
    note = "Free and open source, for Mac, Windows and Linux.";
  } else if (release === "none") {
    label = `Coming soon for ${SHORT[build.sys]}`;
    note = "The first public release is on its way. Watch the repository on GitHub to hear when it's out.";
  } else {
    label = `Install for ${SHORT[build.sys]}`;
    note = typeof release === "object" && file ? `Version ${release.version}, ${megabytes(file.size)}.` : "Free and open source.";
  }
  const Mark = build?.Mark;
  return (
    <>
      <div className="mt-8 flex flex-wrap gap-3">
        <a href={file ? file.browser_download_url : "#install"} onClick={file ? undefined : sectionLink} className={primary}>
          {Mark && <Mark className="h-[18px] w-[18px]" />}
          {label}
        </a>
        <a href={GITHUB} className="press inline-flex h-12 items-center rounded-xl bg-ink/8 px-6 font-semibold text-ink no-underline hover:bg-ink/12">View the source</a>
      </div>
      <p className="mt-4 text-[14px] text-ink-2">
        {note}{" "}
        {build && (
          <a href="#install" onClick={sectionLink}>
            {build.sys === "mac-arm" || build.sys === "mac-intel" ? "Different Mac or computer?" : "Other computers"}
          </a>
        )}
      </p>
    </>
  );
}

/** Every build, with this computer's marked, in case the guess was wrong. Then what to do on first open. */
function InstallSection({ seen, release }: { seen: Seen; release: Release }) {
  const guessed = BUILDS.some((b) => b.sys === seen) ? (seen as Sys) : null;
  const [steps, setSteps] = useState<"mac" | "windows" | "linux">(guessed ? family(guessed) : "mac");
  useEffect(() => {
    if (guessed) setSteps(family(guessed));
  }, [guessed]);
  const first = FIRST_OPEN[steps];
  return (
    <section id="install" className="bg-surface py-24" aria-labelledby="install-title">
      <div className="wrap">
        <Rise>
          <h2 id="install-title" className="text-[34px] md:text-[46px]">Install Cairn on your computer.</h2>
          <p className="mt-4 max-w-[36em] text-ink-2">
            {typeof release === "object" ? `Version ${release.version}, free and open source. ` : ""}
            {guessed ? "Yours is marked. If that's the wrong one, every build is here." : "Pick your computer."}
            {release === "none" && (
              <>
                {" "}The first public release is on its way: <a href={`${GITHUB}/releases`}>watch for it on GitHub</a>.
              </>
            )}
          </p>
        </Rise>
        <ul className="mt-10 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-4">
          {BUILDS.map((b) => {
            const mine = b.sys === guessed;
            return (
              <li key={b.sys} className={`relative flex flex-col rounded-2xl bg-bg p-5 ${mine ? "ring-2 ring-accent" : "ring-1 ring-line"}`}>
                <div className="flex items-start justify-between gap-3">
                  <b.Mark className="h-7 w-7 text-ink" />
                  {mine && (
                    <span className="tint rounded-full px-2.5 py-0.5 text-[12.5px] font-semibold" style={{ ["--hue" as string]: "#d4573b" }}>
                      Your computer
                    </span>
                  )}
                </div>
                <h3 className="mt-4 text-[20px]">{b.name}</h3>
                <p className="mt-1 mb-5 text-[14.5px] text-ink-2">{b.detail}</p>
                <div className="mt-auto grid gap-2">
                  {b.files.map((f) => {
                    const a = asset(release, f);
                    const look = mine ? "bg-accent-fill text-on-accent hover:brightness-105" : "bg-ink/8 text-ink hover:bg-ink/12";
                    return a ? (
                      <a key={f.label} href={a.browser_download_url} onClick={() => setSteps(family(b.sys))} className={`press flex h-11 items-center justify-between gap-3 rounded-xl px-4 font-semibold whitespace-nowrap no-underline ${look}`}>
                        <span>Download {f.label}</span>
                        <span className="font-mono text-[12.5px] font-medium tabular-nums opacity-80">{megabytes(a.size)}</span>
                      </a>
                    ) : (
                      <span key={f.label} className="flex h-11 items-center rounded-xl px-4 text-[15px] font-medium text-ink-2 ring-1 ring-line ring-inset">
                        {release === "loading" ? `${f.label}, checking…` : `${f.label}, coming soon`}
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
            <h3 className="text-[24px]">Opening it the first time</h3>
            <p className="mt-2 text-[15.5px] text-ink-2">These first builds aren't signed yet, so your computer asks once before opening Cairn.</p>
            <div role="group" aria-label="Show the steps for" className="mt-5 inline-flex rounded-xl bg-ink/8 p-1">
              {(["mac", "windows", "linux"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={steps === k}
                  onClick={() => setSteps(k)}
                  className={`press h-9 cursor-pointer rounded-lg border-0 px-4 text-[14.5px] font-semibold ${steps === k ? "bg-bg text-ink shadow-sm" : "bg-transparent text-ink-2 hover:text-ink"}`}
                >
                  {FIRST_OPEN[k].title}
                </button>
              ))}
            </div>
          </div>
          <ol className="grid list-none content-start gap-3 p-0" aria-label={`First open on ${first.title}`}>
            {first.steps.map((s, i) => (
              <li key={s} className="flex gap-4 rounded-xl bg-bg p-4 ring-1 ring-line">
                <span className="font-mono text-[15px] font-semibold text-accent-ink tabular-nums">{i + 1}</span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
        </div>
        <p className="mt-12 text-[15px] text-ink-2">On a phone? Cairn for iPhone and Android opens the spaces your computer syncs, and is on its way to the App Store and Google Play.</p>
      </div>
    </section>
  );
}

export function App() {
  const { seen, release } = useInstall();
  const sectionLink = useSectionLink();
  const [paused, setPaused] = useState(false);
  const pause = useMemo(() => ({ paused, toggle: () => setPaused((p) => !p) }), [paused]);
  return (
    <PausedContext.Provider value={pause}>
      <a href="#main" className="absolute -left-[9999px] focus:top-4 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2">Skip to content</a>
      <header className="wrap flex items-center justify-between py-5">
        <a href="./" className="flex items-center gap-2.5 font-display text-[21px] font-bold text-ink no-underline">
          <img src="icon.svg" alt="" width={28} height={28} /> Cairn Browser
        </a>
        <nav aria-label="Main" className="flex gap-6 text-[15px] font-medium">
          <a href="#features" onClick={sectionLink} className="hidden text-ink-2 no-underline hover:text-ink sm:inline">Features</a>
          <a href={GITHUB} className="text-ink-2 no-underline hover:text-ink">GitHub</a>
        </nav>
      </header>

      <main id="main">
        <section className="wrap grid items-center gap-14 pt-8 pb-24 lg:grid-cols-[7fr_6fr] lg:pt-14">
          <div>
            <h1 className="text-[40px] sm:text-[50px] lg:text-[54px]">
              Your whole browser, in <Swipe>one readable file</Swipe>.
            </h1>
            <p className="mt-6 max-w-[33em] text-[19px] text-ink-2">A calm browser with spaces, split view and ad blocking built in. How it looks and behaves lives in a Setup file on your computer, and changes the moment you save it.</p>
            <HeroInstall seen={seen} release={release} sectionLink={sectionLink} />
          </div>
          <HeroDemo />
        </section>

        <Exploded />

        <section id="features" className="py-24" aria-label="Features">
          <div className="wrap grid gap-28">
            <Feature tag="Split view" hue="#3aa676" title="Two tabs, side by side." body="Read your sources while you write. Click either side and it becomes the active tab, so the address, shortcuts and find follow you." demo={<SplitDemo />} />
            <Feature flip tag="Link previews" hue="#3c6fd9" title="Links from other apps open in a card first." body="Click a link in Mail or Slack and it opens over what you were doing. Keep it as a tab, or close it and nothing is left behind." demo={<PreviewDemo />} />
            <Feature tag="Ad blocking" hue="#d4573b" title="Pages without the clutter." body="Ads and trackers are blocked before they load. If a site breaks, turn blocking off for just that site from the lock next to the address." demo={<AdsDemo />} />
            <Feature flip tag="History" hue="#8a5cf6" title="Find the page you saw last week." body="Type a few letters in ⌘T. History stays on your computer, and you can clear the last hour, the day or all of it." demo={<HistoryDemo />} />
            <Feature tag="Switching" hue="#c08a1e" title="Bring your browser with you." body="Bookmarks and history from Chrome, Brave, Edge, Vivaldi, Opera, Firefox and Safari. From Arc, your spaces, pinned tabs and folders too. Cairn only reads the other browser's files." demo={<ImportDemo />} />
          </div>
          <p className="wrap mt-10 text-[14px] text-ink-2">Arc stops working on December 22, 2026; Cairn reads its files straight from disk, so the import keeps working after that. Arc is a trademark of The Browser Company. Cairn is independent and isn't affiliated with it.</p>
        </section>

        <section className="bg-surface py-24" aria-labelledby="more-title">
          <div className="wrap">
            <Rise>
              <h2 id="more-title" className="text-[34px] md:text-[46px]">And the rest you'd expect.</h2>
            </Rise>
            <ul className="mt-10 grid list-none gap-x-8 gap-y-7 p-0 sm:grid-cols-2 lg:grid-cols-3">
              {[
                ["Separate logins per space", "Work and personal accounts, signed in side by side."],
                ["Swipe between spaces", "Two fingers sideways on the sidebar, however your spaces are laid out."],
                ["A private space", "⇧⌘N. Its tabs, cookies and history are never saved."],
                ["Reader mode", "⌥⌘R strips an article to its words, with scripts off."],
                ["Picture-in-picture", "Switch tabs and the video you were watching floats along."],
                ["Protected video", "Netflix, Spotify and most streaming sites play."],
                ["Sites that know their space", "Send github.com to Work, and its links open there from anywhere."],
                ["A timetable for spaces", "School comes up at 9 on weekdays, Personal after 5."],
                ["A focus timer", "25 or 50 minutes in one space, with the others shut until it ends."],
                ["Citations", "Copy the page as an APA or MLA reference, ready to paste."],
                ["Click with the keyboard", "⌘J puts a letter on every link. Every shortcut can be changed."],
                ["For developers", "JSON opens as a tree, and ⌘T finds the servers running on localhost."],
              ].map(([t, d]) => (
                <li key={t}>
                  <h3 className="text-[19px]">{t}</h3>
                  <p className="mt-1.5 text-[15.5px] text-ink-2">{d}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="py-24" aria-labelledby="trust-title">
          <div className="wrap grid gap-12 md:grid-cols-[5fr_7fr]">
            <Rise>
              <h2 id="trust-title" className="text-[34px] md:text-[46px]">What Cairn won't do.</h2>
              <p className="mt-4 text-ink-2">There's no Cairn account and no Cairn server, so there's nothing to send your browsing to.</p>
            </Rise>
            <ul className="grid list-none gap-3 p-0">
              {[
                ["No telemetry or crash reports. Sync only through your own iCloud Drive or Google Drive, and only if you turn it on.", "#d4573b"],
                ["No history leaving your computer. Cookies are encrypted with your keychain.", "#3c6fd9"],
                ["No search suggestions until you turn them on.", "#3aa676"],
                ["Only three requests of its own, carrying nothing about you: Google's Widevine module, Ghostery's ad-block lists and a twice-daily check with GitHub for a new version.", "#8a5cf6"],
              ].map(([t, hue]) => (
                <li key={t} className="tint rounded-xl px-5 py-4 text-[16px] font-medium" style={{ ["--hue" as string]: hue }}>{t}</li>
              ))}
            </ul>
          </div>
        </section>

        <InstallSection seen={seen} release={release} />
      </main>

      <footer className="wrap flex flex-wrap items-center justify-between gap-4 border-t border-line py-10 text-[15px] text-ink-2">
        <p className="m-0">Cairn Browser is free, open-source software under the MIT licence.</p>
        <nav aria-label="Footer" className="flex flex-wrap gap-5">
          <a href={GITHUB}>GitHub</a>
          <a href={`${GITHUB}/issues`}>Report a problem</a>
          <a href="privacy.html">Privacy</a>
          <a href="terms.html">Terms</a>
          <button type="button" onClick={pause.toggle} className="press cursor-pointer border-0 bg-transparent p-0 text-[15px] text-accent-ink underline">
            {paused ? "Play animations" : "Pause animations"}
          </button>
        </nav>
      </footer>
    </PausedContext.Provider>
  );
}
