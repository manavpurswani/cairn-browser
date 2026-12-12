import { m, useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { AdsDemo, HeroDemo, HistoryDemo, ImportDemo, PreviewDemo, SplitDemo } from "./demos";
import { PausedContext } from "./loop";
import { Exploded } from "./exploded";
import { useSectionLink } from "./smooth-scroll";

const REPO = "manavpurswani/cairn-browser";
const GITHUB = `https://github.com/${REPO}`;

type Dl = { label: string; href: string; note: string; others: { label: string; href: string }[] };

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
 * (every new Mac since 2023), with the Intel download one link away.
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

/** The right download for this computer, from the latest GitHub release. */
function useDownload(): Dl {
  const [dl, setDl] = useState<Dl>({ label: "Download", href: `${GITHUB}/releases`, note: "Free and open source, for Mac, Windows and Linux.", others: [] });
  useEffect(() => {
    const os = platform();
    Promise.all([
      fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: "application/vnd.github+json" } })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      os === "mac" ? macChip() : Promise.resolve("unknown" as const),
    ]).then(([rel, chip]: [{ tag_name: string; html_url: string; assets: { name: string; browser_download_url: string }[] } | null, "arm" | "intel" | "unknown"]) => {
        if (!rel) {
          setDl({ label: "Coming soon", href: `${GITHUB}/releases`, note: "The first public release is on its way. Watch the repository on GitHub to hear when it's out.", others: [] });
          return;
        }
        const find = (re: RegExp) => rel.assets.find((a) => re.test(a.name))?.browser_download_url;
        const arm = find(/arm64\.dmg$/i) ?? find(/\.dmg$/i), intel = find(/x64\.dmg$/i), deb = find(/\.deb$/i), appimage = find(/\.AppImage$/i), win = find(/win-x64\.exe$/i);
        const mac = chip === "intel" && intel ? intel : arm;
        const v = rel.tag_name.replace(/^v/, "");
        const all = [
          { label: "Mac with Apple silicon (.dmg)", href: arm },
          { label: "Mac with Intel (.dmg)", href: intel },
          { label: "Windows (.exe)", href: win },
          { label: "Linux (.deb)", href: deb },
          { label: "Linux (AppImage)", href: appimage },
        ].filter((x): x is { label: string; href: string } => Boolean(x.href));
        if (os === "mac" && mac) setDl({ label: "Download for Mac", href: mac, note: mac === intel ? `Version ${v}, for Macs with an Intel processor.` : `Version ${v}, for Macs with Apple silicon (M1 or later).`, others: all.filter((x) => x.href !== mac) });
        else if (os === "windows" && win) setDl({ label: "Download for Windows", href: win, note: `Version ${v}, for 64-bit Windows 10 and 11.`, others: all.filter((x) => x.href !== win) });
        else if (os === "linux" && deb) setDl({ label: "Download for Linux", href: deb, note: `Version ${v}, for 64-bit Linux.`, others: all.filter((x) => x.href !== deb) });
        else setDl({ label: "All downloads", href: rel.html_url, note: `Version ${v}, for Mac, Windows and Linux.`, others: all });
      });
  }, []);
  return dl;
}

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

export function App() {
  const dl = useDownload();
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
            <div className="mt-8 flex flex-wrap gap-3">
              <a href={dl.href} className="press inline-flex h-12 items-center rounded-xl bg-accent-fill px-6 font-semibold text-on-accent no-underline hover:brightness-105">{dl.label}</a>
              <a href={GITHUB} className="press inline-flex h-12 items-center rounded-xl bg-ink/8 px-6 font-semibold text-ink no-underline hover:bg-ink/12">View the source</a>
            </div>
            <p className="mt-4 text-[14px] text-ink-2">{dl.note}</p>
            {dl.others.length > 0 && (
              <p className="mt-1 flex flex-wrap gap-x-4 text-[14px]">
                {dl.others.map((o) => <a key={o.href} href={o.href}>{o.label}</a>)}
              </p>
            )}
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
                ["No telemetry or crash reports. Sync only through your own iCloud Drive, and only if you turn it on.", "#d4573b"],
                ["No history leaving your computer. Cookies are encrypted with your keychain.", "#3c6fd9"],
                ["No search suggestions until you turn them on.", "#3aa676"],
                ["Only two downloads of its own, carrying nothing about you: Google's Widevine module and Ghostery's ad-block lists.", "#8a5cf6"],
              ].map(([t, hue]) => (
                <li key={t} className="tint rounded-xl px-5 py-4 text-[16px] font-medium" style={{ ["--hue" as string]: hue }}>{t}</li>
              ))}
            </ul>
          </div>
        </section>

        <section className="bg-surface py-24" aria-labelledby="install-title">
          <div className="wrap grid gap-12 md:grid-cols-2">
            <div>
              <h2 id="install-title" className="text-[34px] md:text-[46px]">Installing on a Mac</h2>
              <p className="mt-4 text-ink-2">This preview isn't signed yet, so macOS asks once before opening it.</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a href={dl.href} className="press inline-flex h-12 items-center rounded-xl bg-accent-fill px-6 font-semibold text-on-accent no-underline hover:brightness-105">{dl.label}</a>
              </div>
            </div>
            <ol className="grid list-none gap-4 p-0 [counter-reset:s]">
              {[
                "Open the downloaded .dmg and drag Cairn to Applications.",
                "Open Cairn. macOS says it can't verify the developer.",
                "In System Settings, Privacy & Security, scroll down and click Open Anyway. You only do this once.",
              ].map((s, i) => (
                <li key={s} className="flex gap-4 rounded-xl bg-bg p-4 ring-1 ring-line">
                  <span className="font-mono text-[15px] font-semibold text-accent-ink tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                  <span>{s}</span>
                </li>
              ))}
              <li className="px-1 text-[14px] text-ink-2">On Windows, the installer isn't signed yet either: when Windows says it protected your PC, click More info, then Run anyway.</li>
              <li className="px-1 text-[14px] text-ink-2">On Linux, use the .deb on Ubuntu and Debian, and the AppImage elsewhere.</li>
            </ol>
          </div>
        </section>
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
