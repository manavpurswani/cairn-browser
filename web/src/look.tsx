import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Settings2, X } from "lucide-react";
import { COPY } from "./copy";
import type { Copy, Lang } from "./copy";

/*
 * The page's own Setup: the same theme choices Cairn has (use-cairn.ts sets the same variables
 * from the same values), applied to this page while you're on it. Nothing is stored: no cookie,
 * no local storage, so the privacy page stays true.
 */

export type Mode = "system" | "light" | "dark";
export type Radius = "square" | "soft" | "round";
export type Font = "system" | "rounded" | "mono";
export type SiteLook = { mode: Mode; accent: string; radius: Radius; font: Font; lang: Lang };

export const CLASSIC: SiteLook = { mode: "system", accent: "#d4573b", radius: "soft", font: "system", lang: "en" };
/** Accents that keep white text readable on a button (with the fill a touch deeper). */
export const ACCENTS = ["#d4573b", "#3aa676", "#4a7de0", "#8a5cf6", "#c0446f", "#b07d12"];

const RADIUS: Record<Radius, string> = { square: "4px", soft: "10px", round: "16px" };
const FONT: Record<Font, string> = {
  system: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
  rounded: 'ui-rounded, "SF Pro Rounded", -apple-system, system-ui, sans-serif',
  mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
};

type Ctx = { look: SiteLook; set: (p: Partial<SiteLook>) => void; dark: boolean; open: boolean; setOpen: (o: boolean) => void };
const LookContext = createContext<Ctx>({ look: CLASSIC, set: () => undefined, dark: true, open: false, setOpen: () => undefined });

export const useLook = () => useContext(LookContext);
export const useCopy = (): Copy => COPY[useContext(LookContext).look.lang];

function prefersDark(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
}

export function LookProvider({ children }: { children: ReactNode }) {
  const [look, setLook] = useState<SiteLook>(() => ({ ...CLASSIC, lang: typeof navigator !== "undefined" && navigator.language?.toLowerCase().startsWith("es") ? "es" : "en" }));
  const [system, setSystem] = useState(prefersDark);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const q = matchMedia("(prefers-color-scheme: dark)");
    const on = () => setSystem(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  const dark = look.mode === "dark" || (look.mode === "system" && system);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = dark ? "dark" : "light";
    root.style.setProperty("--accent", look.accent);
    root.style.setProperty("--r", RADIUS[look.radius]);
    root.style.setProperty("--ui-font", FONT[look.font]);
    root.lang = look.lang;
  }, [look, dark]);
  const value = useMemo<Ctx>(() => ({ look, set: (p) => setLook((l) => ({ ...l, ...p })), dark, open, setOpen }), [look, dark, open]);
  return <LookContext.Provider value={value}>{children}</LookContext.Provider>;
}

function Choice<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div>
      <div className="mb-1.5 text-[13px] font-semibold text-ink-2">{label}</div>
      <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-[var(--r)] bg-ink/6 p-1">
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            onClick={() => onPick(v)}
            className={`press h-8 cursor-pointer rounded-[calc(var(--r)-3px)] border-0 px-2 text-[13.5px] font-medium ${value === v ? "bg-surface text-ink shadow-sm" : "bg-transparent text-ink-2 hover:text-ink"}`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The panel: Cairn's own theme choices, applied to this page as you pick. */
export function Customizer() {
  const { look, set, open, setOpen } = useLook();
  const c = useCopy().look;
  const reduced = useReducedMotion();
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement;
    heading.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("keydown", esc);
    return () => {
      removeEventListener("keydown", esc);
      (opener.current as HTMLElement | null)?.focus?.();
    };
  }, [open, setOpen]);
  const changed: string[] = [];
  if (look.mode !== CLASSIC.mode) changed.push(`"mode": "${look.mode}"`);
  if (look.accent !== CLASSIC.accent) changed.push(`"accent": "${look.accent}"`);
  if (look.radius !== CLASSIC.radius) changed.push(`"radius": "${look.radius}"`);
  if (look.font !== CLASSIC.font) changed.push(`"font": "${look.font}"`);
  return (
    <AnimatePresence>
      {open && (
        <m.div
          role="dialog"
          aria-labelledby="look-title"
          initial={reduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="fixed right-3 bottom-3 z-50 max-h-[calc(100dvh-24px)] w-[min(360px,calc(100vw-24px))] overflow-y-auto rounded-[calc(var(--r)+6px)] bg-surface p-5 shadow-[0_30px_80px_-20px_rgb(0_0_0/0.55)] ring-1 ring-line lg:right-5 lg:bottom-5"
        >
          <div className="flex items-start justify-between gap-3">
            <h2 ref={heading} id="look-title" tabIndex={-1} className="text-[22px] outline-none">{c.title}</h2>
            <button type="button" onClick={() => setOpen(false)} aria-label={c.close} className="press grid size-8 shrink-0 cursor-pointer place-items-center rounded-[var(--r)] border-0 bg-ink/6 text-ink-2 hover:text-ink">
              <X size={16} />
            </button>
          </div>
          <p className="mt-1.5 text-[14px] text-ink-2">{c.body}</p>
          <div className="mt-5 grid gap-4">
            <Choice label={c.theme} value={look.mode} onPick={(mode) => set({ mode })} options={[["system", c.themes.system], ["light", c.themes.light], ["dark", c.themes.dark]]} />
            <div>
              <div className="mb-1.5 text-[13px] font-semibold text-ink-2">{c.accent}</div>
              <div role="radiogroup" aria-label={c.accent} className="flex flex-wrap gap-2">
                {ACCENTS.map((a) => (
                  <button
                    key={a}
                    type="button"
                    role="radio"
                    aria-checked={look.accent === a}
                    aria-label={a}
                    onClick={() => set({ accent: a })}
                    className={`press size-8 cursor-pointer rounded-full border-0 ${look.accent === a ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : ""}`}
                    style={{ background: a }}
                  />
                ))}
              </div>
            </div>
            <Choice label={c.corners} value={look.radius} onPick={(radius) => set({ radius })} options={[["square", c.radii.square], ["soft", c.radii.soft], ["round", c.radii.round]]} />
            <Choice label={c.font} value={look.font} onPick={(font) => set({ font })} options={[["system", c.fonts.system], ["rounded", c.fonts.rounded], ["mono", c.fonts.mono]]} />
            <Choice label={c.language} value={look.lang} onPick={(lang) => set({ lang })} options={[["en", "English"], ["es", "Español"]]} />
          </div>
          <div className="mt-5 rounded-[var(--r)] bg-[#16191d] p-3 font-mono text-[12px] leading-[1.7] text-[#d5dae1]">
            <div className="mb-1 font-sans text-[11.5px] text-[#9aa1ab]">{c.file}</div>
            <div>
              <span className="text-[#9aa1ab]">"theme": {"{"}</span>
            </div>
            {(changed.length ? changed : [`"accent": "${look.accent}"`]).map((l) => (
              <div key={l} className="pl-4 text-[#e6a07f]">{l}</div>
            ))}
            <div className="text-[#9aa1ab]">{"}"}</div>
            {look.lang !== "en" && <div className="mt-1 font-sans text-[11.5px] text-[#9aa1ab]">{c.note}</div>}
          </div>
          <button type="button" onClick={() => set({ ...CLASSIC, lang: look.lang })} className="press mt-4 cursor-pointer border-0 bg-transparent p-0 text-[14px] text-accent-ink underline">
            {c.reset}
          </button>
        </m.div>
      )}
    </AnimatePresence>
  );
}

/** The button that opens it: the rail's Settings icon, as in the app. */
export function CustomizeButton({ className = "", label }: { className?: string; label?: boolean }) {
  const { open, setOpen } = useLook();
  const c = useCopy();
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={label ? undefined : c.nav.customize}
      title={c.nav.customize}
      onClick={() => setOpen(!open)}
      className={`press inline-flex cursor-pointer items-center justify-center gap-2 border-0 ${className}`}
    >
      <Settings2 size={label ? 16 : 18} />
      {label && <span>{c.nav.customize}</span>}
    </button>
  );
}
