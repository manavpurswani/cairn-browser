import { m } from "framer-motion";
import { createContext, useContext } from "react";
import { useLook } from "./look";
import type { CSSProperties, ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  FolderPlus,
  Library,
  Lock,
  Mail,
  NotebookPen,
  Plus,
  RotateCw,
  Settings2,
  SquareCode,
  X,
} from "lucide-react";

/*
 * Cairn's window, drawn from the app's own anatomy (Sidebar.tsx): the space rail on the outside
 * edge with the Library and Settings at its foot; the sidebar with its toolbar, the address, the
 * space's name and account, pinned tabs and folders, the "Tabs" section, and favorites along the
 * bottom; and the page, edge to edge. Colours are the app's dark theme, so the demos look like
 * the app does, whatever the site's own theme.
 */

export const ease = [0.22, 1, 0.36, 1] as const;
export const quick = { duration: 0.24, ease };

export const APP = {
  rail: "var(--a-rail)",
  side: "var(--a-side)",
  raised: "var(--a-raised)",
  ink: "var(--a-ink)",
  ink2: "var(--a-ink2)",
  ink3: "var(--a-ink3)",
  hover: "var(--a-hover)",
  line: "var(--a-line)",
  accent: "var(--a-accent)",
};

/** How the window looks: the same choices as the Setup's theme and layout. */
export type Look = { mode?: "dark" | "light"; accent?: string; radius?: "square" | "soft" | "round"; font?: "system" | "rounded" | "mono"; lang?: "en" | "es" };

const RADIUS = { square: "3px", soft: "7px", round: "11px" };
const FONT = { system: "-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif", rounded: "ui-rounded, 'SF Pro Rounded', -apple-system, system-ui, sans-serif", mono: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace" };

function lookVars({ mode = "dark", accent = "#d4573b", radius = "soft", font = "system" }: Look): CSSProperties {
  const dark = mode === "dark";
  return {
    ["--a-rail" as string]: dark ? "#131211" : "#e4e2de",
    ["--a-side" as string]: dark ? "#181716" : "#efedea",
    ["--a-raised" as string]: dark ? "#22201e" : "#fbfaf8",
    ["--a-ink" as string]: dark ? "#edebe8" : "#1d1b19",
    ["--a-ink2" as string]: dark ? "#b5b1ac" : "#54514d",
    ["--a-ink3" as string]: dark ? "#98948f" : "#686560",
    ["--a-hover" as string]: dark ? "rgba(255,255,255,0.08)" : "rgba(29,27,25,0.07)",
    ["--a-line" as string]: dark ? "rgba(255,255,255,0.09)" : "rgba(29,27,25,0.11)",
    ["--a-accent" as string]: accent,
    ["--a-r" as string]: RADIUS[radius],
    fontFamily: FONT[font],
  };
}

const WORDS = { en: { tabs: "Tabs", clear: "Clear" }, es: { tabs: "Pestañas", clear: "Limpiar" } };
const FrameLang = createContext<"en" | "es">("en");
/** A space's name as the demos show it, in the page's language. */
export const SPACE_NAMES: Record<string, string> = { School: "Escuela", Personal: "Personal", Work: "Trabajo" };

export type SpaceDef = { letter: string; name: string; tint: string };
export const SCHOOL: SpaceDef = { letter: "S", name: "School", tint: "#8d939b" };
export const PERSONAL: SpaceDef = { letter: "P", name: "Personal", tint: "#4a7de0" };
export const WORK: SpaceDef = { letter: "W", name: "Work", tint: "#3aa676" };
export const SPACES_ALL = [SCHOOL, PERSONAL, WORK];

/** A space's lettered chip, tinted as the app tints it. */
export function Chip({ space, active = true, size = 18 }: { space: SpaceDef; active?: boolean; size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-[6px] font-semibold"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.5,
        background: `color-mix(in srgb, ${space.tint} ${active ? 30 : 18}%, transparent)`,
        color: `color-mix(in srgb, ${space.tint} 70%, ${APP.ink})`,
      }}
    >
      {space.letter}
    </span>
  );
}

/** A site's icon: a plain tinted square with a letter, never another company's logo. */
export function Fav({ c, l }: { c: string; l: string }) {
  return (
    <span className="grid size-[13px] shrink-0 place-items-center rounded-[3px] text-[8px] font-bold text-white" style={{ background: c }}>
      {l}
    </span>
  );
}

export function TabRow({ fav, label, active, tint, depth = 0, children }: { fav?: ReactNode; label: string; active?: boolean; tint?: string; depth?: number; children?: ReactNode }) {
  return (
    <div
      className="relative flex h-[24px] items-center gap-1.5 rounded-[var(--a-r)] px-2 text-[11.5px]"
      style={{ paddingLeft: 8 + depth * 14, background: active ? APP.hover : undefined, color: active ? APP.ink : APP.ink2 }}
    >
      {active && <span aria-hidden className="absolute top-1 bottom-1 left-0 w-[3px] rounded-full" style={{ background: tint }} />}
      {fav}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {children}
      {active && <X size={11} style={{ color: APP.ink3 }} />}
    </div>
  );
}

export function FolderRow({ label, open, depth = 0 }: { label: string; open?: boolean; depth?: number }) {
  return (
    <div className="flex h-[25px] items-center gap-1.5 px-1 text-[12px]" style={{ paddingLeft: 4 + depth * 14, color: APP.ink2 }}>
      {open ? <ChevronDown size={11} style={{ color: APP.ink3 }} /> : <ChevronRight size={11} style={{ color: APP.ink3 }} />}
      <Folder size={12} style={{ color: APP.ink3 }} />
      <span className="truncate">{label}</span>
    </div>
  );
}

/** "Tabs  3   Clear  +", the heading over the tabs that tidy themselves away. */
export function TabsHeading({ count, lang: forced }: { count: ReactNode; lang?: "en" | "es" }) {
  const frameLang = useContext(FrameLang);
  const lang = forced ?? frameLang;
  return (
    <div className="mt-2 mb-0.5 flex h-6 items-center gap-1.5 pl-2 text-[10.5px]" style={{ color: APP.ink3 }}>
      <span className="font-semibold">{WORDS[lang].tabs}</span>
      <span className="tabular-nums">{count}</span>
      <span className="flex-1" />
      <span>{WORDS[lang].clear}</span>
      <Plus size={11} />
    </div>
  );
}

/** The space's name, its chip, and the Google account it's signed in as. */
export function SpaceHeader({ space, account }: { space: SpaceDef; account: string }) {
  const lang = useContext(FrameLang);
  return (
    <div className="mb-1 px-1">
      <div className="flex items-center gap-2">
        <Chip space={space} />
        <span className="min-w-0 flex-1 truncate font-display text-[14px] font-semibold tracking-[-0.01em]" style={{ color: APP.ink }}>
          {lang === "es" ? (SPACE_NAMES[space.name] ?? space.name) : space.name}
        </span>
        <FolderPlus size={12} style={{ color: APP.ink3 }} />
      </div>
      <div className="truncate pt-0.5 pl-[26px] text-[10.5px]" style={{ color: APP.ink3 }}>
        {account}
      </div>
    </div>
  );
}

function Rail({ spaces, active, library }: { spaces: SpaceDef[]; active: string; library?: boolean }) {
  return (
    <div className="flex w-[32px] shrink-0 flex-col items-center gap-1.5 pt-[34px] pb-2.5" style={{ background: APP.rail, borderRight: `1px solid ${APP.line}` }}>
      {spaces.map((s) => {
        const on = s.letter === active;
        return (
          <span key={s.letter} className="relative grid w-full place-items-center">
            <m.span initial={false} animate={{ opacity: on ? 1 : 0, scaleY: on ? 1 : 0.3 }} transition={quick} aria-hidden className="absolute top-[4px] left-0 h-[14px] w-[2px] rounded-full" style={{ background: s.tint }} />
            <Chip space={s} active={on} size={20} />
          </span>
        );
      })}
      <Plus size={13} style={{ color: APP.ink3 }} className="mt-0.5" />
      <span className="flex-1" />
      <span className="grid size-[24px] place-items-center rounded-[var(--a-r)]" style={{ background: library ? APP.hover : undefined }}>
        <Library size={13} style={{ color: library ? APP.ink : APP.ink3 }} />
      </span>
      <Settings2 size={13} style={{ color: APP.ink3 }} />
    </div>
  );
}

export const FAVORITES = [
  { c: "#d4573b", Icon: Mail, badge: "4" },
  { c: "#4a7de0", Icon: FileText },
  { c: "#4a7de0", Icon: Calendar },
  { c: "#3b3b3f", Icon: SquareCode },
];

function Favorites({ list }: { list?: boolean }) {
  if (list) return null;
  return (
    <div className="mt-auto flex items-center gap-3 px-1.5 pt-2.5" style={{ borderTop: `1px solid ${APP.line}` }}>
      {FAVORITES.map(({ c, Icon, badge }, i) => (
        <span key={i} className="relative grid size-[18px] place-items-center rounded-[4px]" style={{ background: c }}>
          <Icon size={11} color="#fff" strokeWidth={2.2} />
          {badge && <span className="absolute -top-[7px] -right-[7px] rounded-full px-1 text-[8px] leading-[12px] font-semibold text-white tabular-nums" style={{ background: "#3aa676" }}>{badge}</span>}
        </span>
      ))}
    </div>
  );
}

/** The sidebar's own toolbar: back, forward, notes, reader, reload. */
function Toolbar({ notes }: { notes?: boolean }) {
  return (
    <div className="flex h-[30px] items-center justify-end gap-2 pr-1" style={{ color: APP.ink3 }}>
      <ArrowLeft size={12} />
      <ArrowRight size={12} />
      <NotebookPen size={12} style={{ color: notes ? APP.accent : undefined }} />
      <BookOpen size={12} />
      <RotateCw size={11} />
    </div>
  );
}

export function Address({ host }: { host: string }) {
  return (
    <div className="mb-2 flex h-[26px] items-center gap-1.5 rounded-[var(--a-r)] px-2.5 text-[11.5px]" style={{ background: "rgba(255,255,255,0.03)", border: `1px solid ${APP.line}`, color: APP.ink2 }}>
      <Lock size={10} />
      <span className="truncate">{host}</span>
    </div>
  );
}

/**
 * The whole window. `children` is the sidebar's body (space header, tabs); `page` fills the rest.
 * `overlay` sits over everything (a Peek card, the notes, a notification).
 */
export function AppFrame({
  spaces = SPACES_ALL,
  active,
  host,
  children,
  page,
  overlay,
  notes,
  library,
  right,
  favoritesList,
  aspect = "16/10.5",
  label,
  style,
  movable,
  look: forced,
}: {
  spaces?: SpaceDef[];
  active: string;
  host: string;
  children: ReactNode;
  page: ReactNode;
  overlay?: ReactNode;
  notes?: boolean;
  library?: boolean;
  right?: boolean;
  favoritesList?: boolean;
  aspect?: string;
  label?: string;
  style?: CSSProperties;
  /** Only a window whose sidebar changes sides animates its layout. */
  movable?: boolean;
  look?: Look;
}) {
  const site = useLook();
  const look: Look = forced ?? { mode: site.dark ? "dark" : "light", accent: site.look.accent, radius: site.look.radius, font: site.look.font, lang: site.look.lang };
  return (
    <FrameLang.Provider value={look.lang ?? "en"}>
    <div
      aria-label={label}
      className="relative flex w-full overflow-hidden rounded-[14px] shadow-[0_30px_70px_-30px_rgb(0_0_0/0.55)]"
      style={{ ...lookVars(look), aspectRatio: aspect, background: APP.side, border: `1px solid ${APP.line}`, flexDirection: right ? "row-reverse" : "row", ...style }}
    >
      <m.div layout={movable} transition={quick} className="flex" style={{ flexDirection: right ? "row-reverse" : "row" }}>
        <Rail spaces={spaces} active={active} library={library} />
      </m.div>
      <m.div layout={movable} transition={quick} className="flex w-[29%] max-w-[176px] shrink-0 flex-col px-1.5 pb-2.5" style={{ borderRight: right ? undefined : `1px solid ${APP.line}`, borderLeft: right ? `1px solid ${APP.line}` : undefined }}>
        <Toolbar notes={notes} />
        <Address host={host} />
        <div className="relative min-h-0 flex-1 overflow-hidden">{children}</div>
        <Favorites list={favoritesList} />
      </m.div>
      <m.div layout={movable} transition={quick} className="relative min-w-0 flex-1 overflow-hidden bg-page text-page-ink">
        {page}
      </m.div>
      {overlay}
    </div>
    </FrameLang.Provider>
  );
}

/** A stand-in web page: real-looking structure, no real brand. */
export function PageBody({ title, lines = 6, children, kicker = true }: { title: string; lines?: number; children?: ReactNode; kicker?: boolean }) {
  return (
    <div className="h-full p-4">
      {kicker && <div className="mb-3 h-2.5 w-16 rounded" style={{ background: "color-mix(in srgb, var(--hue, var(--a-accent)) 70%, transparent)" }} />}
      <div className="mb-2 font-display text-[16px] leading-tight font-semibold">{title}</div>
      {children}
      {lines >= 5 && (
        <div
          aria-hidden
          className="mb-3 h-14 rounded"
          style={{ background: "linear-gradient(120deg, color-mix(in srgb, var(--hue, var(--a-accent)) 55%, white), color-mix(in srgb, var(--hue, var(--a-accent)) 22%, white))" }}
        />
      )}
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="mb-1.5 h-2 rounded bg-page-ink/10" style={{ width: `${92 - ((i * 17) % 30)}%` }} />
      ))}
    </div>
  );
}
