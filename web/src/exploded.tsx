import { useReducedMotion } from "framer-motion";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useRef } from "react";
import type { CSSProperties, ReactNode } from "react";
import { useCopy } from "./look";

/*
 * "Take it apart": an exploded drawing of the Cairn window. Each layer lifts off in turn while the
 * Setup line that controls it lights up, and each layer acts out its line: the ads peel off the page,
 * a per-site card rises, and the frame retints when the accent changes.
 *
 * Drawn from the site's own colour tokens (not screenshots), so it stays sharp at any size, follows
 * light and dark mode, and can't fall behind the app's palette. Sizes use container units, so the
 * whole drawing scales with its width.
 *
 * The markup's resting state is the finished, taken-apart view. That is what reduced motion shows;
 * otherwise GSAP scrubs from the flat window to it while the section is pinned.
 */

const SLATE = "#5b7a99";
const TERRACOTTA = "#d4573b";

const frame = (accent: string): CSSProperties => ({ background: `color-mix(in oklab, ${accent} 20%, var(--chrome))` });

function Tag({ name, className }: { name: string; className: string }) {
  return (
    <span className={`x-tag absolute flex items-center gap-[0.6cqw] rounded-full bg-ink px-[1.2cqw] py-[0.5cqw] font-mono text-[1.7cqw] font-semibold leading-none text-bg shadow-lg ${className}`}>
      <span className="size-[0.9cqw] rounded-full bg-accent" />
      {name}
    </span>
  );
}

function Line({ w, className = "" }: { w: string; className?: string }) {
  return <span className={`block h-[0.75cqw] rounded-full bg-[color-mix(in_srgb,var(--page-ink)_13%,transparent)] ${className}`} style={{ width: w }} />;
}

function Ad({ className, children }: { className: string; children?: ReactNode }) {
  return (
    <div
      className={`x-ad absolute grid place-items-center rounded-[0.6cqw] font-mono text-[1.1cqw] font-semibold tracking-wide text-[#7a5d00] opacity-0 [transform:translateZ(110px)] ${className}`}
      style={{ background: "repeating-linear-gradient(-45deg, #ffe58a 0 0.8cqw, #ffd84d 0.8cqw 1.6cqw)", boxShadow: "inset 0 0 0 0.15cqw #e0b400" }}
    >
      {children ?? "AD"}
    </div>
  );
}

function Window() {
  return (
    <div className="x-stack relative aspect-[16/10] w-full [container-type:inline-size] [transform-style:preserve-3d] [transform:rotateX(50deg)_rotateZ(-24deg)_scale(0.84)]">
      {/* theme: the frame. Two tints stacked; the change of accent is a crossfade. */}
      <div className="absolute inset-0 rounded-[1.6cqw] shadow-[0_50px_90px_-35px_rgb(0_0_0/0.55)]" style={frame(SLATE)} />
      <div className="x-theme absolute inset-0 rounded-[1.6cqw]" style={frame(TERRACOTTA)} />
      <div className="absolute inset-0 rounded-[1.6cqw] ring-1 ring-line ring-inset" />
      <Tag name="theme" className="right-[3%] -bottom-[1.6cqw]" />

      {/* layout: the sidebar */}
      <div className="x-side absolute top-[7.5%] left-[1.4%] flex h-[89%] w-[18.6%] rounded-[1.1cqw] bg-[color-mix(in_srgb,var(--surface)_72%,transparent)] ring-1 ring-line [transform:translateZ(70px)]">
        {/* the space rail, as in the app: lettered chips down the outside edge */}
        <div className="flex w-[3.4cqw] shrink-0 flex-col items-center gap-[0.7cqw] border-r border-line pt-[1.4cqw]">
          {[["S", "#8d939b", false], ["P", "#4a7de0", true], ["W", "#3aa676", false]].map(([l, c, on]) => (
            <span key={l as string} className="grid size-[2cqw] place-items-center rounded-[0.5cqw] text-[1cqw] font-semibold" style={{ background: `color-mix(in srgb, ${c} ${on ? 32 : 18}%, transparent)`, color: `color-mix(in srgb, ${c} 70%, var(--ink))` }}>{l as string}</span>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-[1.1cqw] p-[1cqw]">
        <div className="flex items-center gap-[0.6cqw] rounded-[0.7cqw] bg-surface px-[0.8cqw] py-[0.6cqw] text-[1.05cqw] text-ink-3 ring-1 ring-line">
          <span className="size-[0.8cqw] rounded-full ring-[0.15cqw] ring-ink-3" />
          trains.example
        </div>
        <span className="px-[0.3cqw] font-display text-[1.25cqw] font-semibold text-ink">Personal</span>
        <div className="grid gap-[0.35cqw] text-[1.1cqw] text-ink">
          {[["Night trains are back", "#8a6df0", true], ["Spending plan", "#d4573b", false], ["Recipes to try", "#2e9e6b", false]].map(([t, c, on]) => (
            <span key={t as string} className={`flex items-center gap-[0.6cqw] truncate rounded-[0.6cqw] px-[0.6cqw] py-[0.55cqw] ${on ? "bg-surface font-semibold ring-1 ring-line" : "text-ink-2"}`}>
              <span className="size-[1cqw] shrink-0 rounded-[0.25cqw]" style={{ background: c as string }} />
              <span className="truncate">{t as string}</span>
            </span>
          ))}
          <span className="flex items-center gap-[0.6cqw] px-[0.6cqw] py-[0.55cqw] text-ink-2">
            <svg viewBox="0 0 16 16" className="size-[1.1cqw] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M1.5 4.5v8h13v-7H7.5L6 4H1.5z" /></svg>
            Trips
          </span>
        </div>
        <div className="mt-auto flex gap-[0.9cqw] border-t border-line px-[0.3cqw] pt-[0.9cqw]">
          {["#d4573b", "#3c6fd9", "#2e9e6b"].map((c) => <span key={c} className="size-[1.3cqw] rounded-[0.3cqw]" style={{ background: c }} />)}
        </div>
        </div>
        <Tag name="layout" className="-bottom-[1.6cqw] left-[1cqw]" />
      </div>

      {/* behavior: the page, with its ads (they peel off as blockAds kicks in) */}
      <div className="x-pages absolute top-[2%] left-[21.2%] h-[96%] w-[77%] rounded-[1.1cqw] bg-page shadow-[0_30px_60px_-30px_rgb(0_0_0/0.45)] [transform-style:preserve-3d] [transform:translateZ(150px)]">
        <div className="absolute inset-x-[4%] top-[4%] flex items-center justify-between">
          <span className="flex items-center gap-[0.7cqw] font-display text-[1.6cqw] font-bold text-page-ink">
            <span className="size-[1.6cqw] rounded-[0.4cqw] bg-[#8a6df0]" />
            The Slow Line
          </span>
          <span className="flex gap-[1.2cqw]"><Line w="4cqw" /><Line w="4cqw" /><Line w="4cqw" /></span>
        </div>
        <div className="absolute inset-x-[4%] top-[27%] grid grid-cols-[1fr_30%] gap-[3%]">
          <div className="grid content-start gap-[1.1cqw]">
            <p className="m-0 font-display text-[2.9cqw] leading-[1.05] font-bold text-page-ink">Night trains are back</p>
            <Line w="38%" className="opacity-70" />
            <div className="mt-[0.4cqw] aspect-[16/6] rounded-[0.8cqw] bg-[linear-gradient(160deg,#c9d6ec,#8fa7c9_55%,#5b7a99)]" />
            <Line w="100%" /><Line w="94%" /><Line w="98%" /><Line w="71%" />
          </div>
          <div className="grid content-start gap-[1.1cqw] pt-[0.4cqw]">
            <Line w="60%" className="opacity-70" /><Line w="100%" /><Line w="88%" /><Line w="95%" />
            <Line w="60%" className="mt-[1cqw] opacity-70" /><Line w="100%" /><Line w="80%" />
          </div>
        </div>
        <Ad className="inset-x-[4%] top-[12%] h-[11%]">AD · 728 × 90</Ad>
        <Ad className="right-[4%] bottom-[6%] h-[26%] w-[28.5%]" />
        <Ad className="bottom-[6%] left-[4%] h-[9%] w-[39%]" />
        <Tag name="behavior" className="-bottom-[1.6cqw] left-[3%]" />
      </div>

      {/* sites: a per-site card, rising above the page */}
      <div className="x-site absolute top-[18%] left-[57%] grid w-[31%] gap-[1cqw] rounded-[1.1cqw] bg-surface p-[1.4cqw] text-[1.15cqw] text-ink shadow-[0_30px_60px_-20px_rgb(0_0_0/0.5)] ring-1 ring-line [transform:translateZ(270px)]">
        <span className="flex items-center gap-[0.6cqw] font-semibold">
          <span className="size-[1.1cqw] rounded-[0.3cqw] bg-[#8a6df0]" />
          trains.example
        </span>
        <span className="flex justify-between text-ink-2">Zoom <b className="font-semibold text-ink">120%</b></span>
        <span className="relative block h-[0.6cqw] rounded-full bg-chrome">
          <span className="absolute inset-y-0 left-0 w-[62%] rounded-full bg-ink-2" />
          <span className="absolute top-1/2 left-[62%] size-[1.5cqw] -translate-x-1/2 -translate-y-1/2 rounded-full bg-surface shadow ring-1 ring-line" />
        </span>
        <span className="flex items-center justify-between text-ink-2">Ads <b className="rounded-full bg-chrome px-[0.7cqw] py-[0.2cqw] font-semibold text-ink">Blocked</b></span>
        <span className="flex items-center justify-between text-ink-2">
          Larger text
          <span className="flex h-[1.6cqw] w-[2.8cqw] items-center justify-end rounded-full bg-ink-2 p-[0.2cqw]"><span className="size-[1.2cqw] rounded-full bg-surface" /></span>
        </span>
        <Tag name="sites" className="-bottom-[1.6cqw] left-[1.2cqw]" />
      </div>
    </div>
  );
}

const LEGEND: { code: ReactNode; text: string }[] = [
  { code: <>"layout": {"{"} "sidebar": "left" {"}"}</>, text: "The sidebar: spaces, pinned tabs, folders and favorites." },
  { code: <>"behavior": {"{"} "blockAds": true {"}"}</>, text: "Every page, with ads and trackers already gone." },
  { code: <>"sites": [{"{"} "match": "…", "zoom": 1.2 {"}"}]</>, text: "Per-site tweaks: zoom, styling, ads on or off." },
  {
    code: (
      <>
        "theme": {"{"} "accent": "
        <span className="inline-grid">
          <span className="x-v1 col-start-1 row-start-1 opacity-0">{SLATE}</span>
          <span className="x-v2 col-start-1 row-start-1">{TERRACOTTA}</span>
        </span>
        " {"}"}
      </>
    ),
    text: "The frame around it all: colour, corners and density.",
  },
];

export function Exploded() {
  const words = useCopy().exploded;
  const section = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced || !section.current) return;
    gsap.registerPlugin(ScrollTrigger);
    const mm = gsap.matchMedia(section);
    // Wide screens pin the section while it comes apart. On phones the pinned frame would be taller
    // than the screen, so the same animation plays as the section scrolls past instead.
    mm.add({ wide: "(min-width: 768px)", narrow: "(max-width: 767px)" }, (c) => {
      const wide = Boolean(c.conditions?.wide);
      const tl = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: wide
          ? { trigger: section.current, start: "top top", end: "+=200%", scrub: 0.5, pin: ".x-pin" }
          : { trigger: ".x-stack", start: "top 85%", end: "bottom 15%", scrub: 0.5 },
      });
      const hl = gsap.utils.toArray<HTMLElement>(".x-hl");
      const tags = gsap.utils.toArray<HTMLElement>(".x-tag");
      // 1. The window tilts into an exploded view.
      tl.fromTo(".x-stack", { rotateX: 0, rotateZ: 0, scale: 1 }, { rotateX: 50, rotateZ: -24, scale: 0.84, duration: 0.22 }, 0);
      tl.fromTo(tags, { opacity: 0 }, { opacity: 1, duration: 0.08, stagger: 0.04 }, 0.16);
      // 2. layout: the sidebar lifts.
      tl.fromTo(".x-side", { z: 0 }, { z: 70, duration: 0.24 }, 0.14);
      // 3. behavior: the page lifts and its ads peel away.
      tl.fromTo(".x-pages", { z: 0 }, { z: 150, duration: 0.24 }, 0.3);
      tl.fromTo(".x-ad", { z: 0, opacity: 1 }, { z: 110, opacity: 0, duration: 0.14, stagger: 0.02 }, 0.46);
      // 4. sites: the per-site card rises above the page.
      tl.fromTo(".x-site", { z: 150, opacity: 0 }, { z: 270, opacity: 1, duration: 0.16 }, 0.6);
      // 5. theme: the accent changes and the frame follows.
      tl.fromTo(".x-theme", { opacity: 0 }, { opacity: 1, duration: 0.1 }, 0.8);
      tl.fromTo(".x-v1", { opacity: 1 }, { opacity: 0, duration: 0.05 }, 0.8);
      tl.fromTo(".x-v2", { opacity: 0 }, { opacity: 1, duration: 0.05 }, 0.8);
      // The legend line for each step lights up while its layer moves.
      const at = [0.14, 0.32, 0.58, 0.78];
      hl.forEach((el, i) => {
        tl.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.04 }, at[i]);
        if (i < hl.length - 1) tl.to(el, { opacity: 0, duration: 0.04 }, at[i + 1]);
      });
      tl.to({}, { duration: 0.08 }); // a beat of rest on the finished view before the pin releases
    });
    return () => mm.revert();
  }, [reduced]);

  return (
    <section ref={section} className="wash seamless overflow-x-clip py-24" style={{ ["--glow-x" as string]: "70%" }} aria-labelledby="x-title">
      <div className="x-pin wrap grid min-h-[80vh] items-center gap-10 md:grid-cols-[5fr_7fr] md:gap-12">
        <div>
          <h2 id="x-title" className="text-[34px] md:text-[46px]">{words.title}</h2>
          <p className="mt-4 max-w-[30em] text-ink-2">{words.body}</p>
          <ol className="mt-7 grid list-none gap-2.5 p-0 md:gap-3">
            {LEGEND.map(({ code }, i) => (
              <li key={i} className="relative grid gap-0.5 rounded-xl bg-bg px-4 py-2.5 ring-1 ring-line md:py-3">
                <span className="x-hl pointer-events-none absolute inset-0 rounded-xl bg-[color-mix(in_srgb,var(--accent)_9%,transparent)] opacity-0 ring-2 ring-accent" />
                <code className="relative font-mono text-[13px] whitespace-nowrap text-accent-ink md:text-[13.5px]">{code}</code>
                <span className="relative text-[14px] text-ink-2 md:text-[15px]">{words.layers[i]}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="-order-1 grid place-items-center px-[7%] pt-20 [perspective:1800px] md:order-none md:p-0" aria-hidden>
          <Window />
        </div>
      </div>
    </section>
  );
}
