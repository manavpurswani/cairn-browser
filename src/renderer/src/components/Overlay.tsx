import { m } from "framer-motion";
import { EASE_OUT, SLIDE, SPRING, SPRING_SOFT } from "../motion";
import { Archive, ArrowRight, BellRing, BookMarked, Check, ChevronDown, ChevronUp, Clock, Copy, Eye, EyeOff, Globe, KeyRound, MousePointerClick, NotebookPen, PenLine, Quote, ScanSearch, Search, Server, Settings2, Sparkles, Timer, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { focusOn, isTab } from "../../../shared/library";
import { resolveInput } from "../../../shared/setup";
import type { MessageKey } from "../../../shared/i18n";
import { act, hostOf, useApp, useT } from "../use-cairn";
import { Favicon } from "./Favicon";
import { DRAG_TYPE, Sidebar } from "./Sidebar";
import { dropRect, sideAt } from "../../../shared/split";
import type { Side } from "../../../shared/split";

export function OverlayRoot() {
  const { overlay, setup } = useApp();
  if (!overlay) return null;
  if (overlay.kind === "command") return <CommandBar key={`${overlay.mode}`} />;
  if (overlay.kind === "find") return <FindBar />;
  if (overlay.kind === "permission") return <PermissionPrompt />;
  if (overlay.kind === "notice") return <Notice />;
  if (overlay.kind === "findAll") return <FindAll />;
  if (overlay.kind === "peek") return <PeekFrame />;
  if (overlay.kind === "drop") return <DropZones />;
  if (overlay.kind === "toast") return <Toast text={overlay.text} />;
  if (overlay.kind === "slide") return <Slide image={overlay.image} dir={overlay.dir} go={overlay.go} />;
  if (overlay.kind === "capture") return <CaptureFrame />;
  return <FloatingSidebar right={setup.layout.sidebar === "right"} />;
}

/**
 * The Library's Capture button: drag a box over the page to capture that part, or press Enter for the whole page. The
 * rest dims while you draw, and the box shows its size.
 */
function CaptureFrame() {
  const t = useT();
  const [from, setFrom] = useState<{ x: number; y: number } | null>(null);
  const [box, setBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") void act({ type: "closeOverlay" });
      if (e.key === "Enter") void act({ type: "captureArea", rect: null });
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const toBox = (a: { x: number; y: number }, b: { x: number; y: number }) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) });
  return (
    <div
      className="fixed inset-0 cursor-crosshair select-none"
      onMouseDown={(e) => {
        setFrom({ x: e.clientX, y: e.clientY });
        setBox(null);
      }}
      onMouseMove={(e) => from && setBox(toBox(from, { x: e.clientX, y: e.clientY }))}
      onMouseUp={() => {
        setFrom(null);
        if (box && box.width >= 4 && box.height >= 4) void act({ type: "captureArea", rect: box });
        else setBox(null);
      }}
    >
      {!box && <div className="absolute inset-0 bg-black/25" />}
      {box && (
        <div className="absolute ring-2 ring-white" style={{ left: box.x, top: box.y, width: box.width, height: box.height, boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.38)" }}>
          <span className="absolute right-0 -bottom-6 rounded-[5px] bg-black/70 px-1.5 py-0.5 text-[11px] text-white tabular-nums">
            {Math.round(box.width)} × {Math.round(box.height)}
          </span>
        </div>
      )}
      <m.div
        initial={{ y: -6, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.16, ease: EASE_OUT }}
        className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 rounded-full bg-surface px-3.5 py-1.5 text-[12.5px] whitespace-nowrap text-ink shadow-lg ring-1 ring-line"
      >
        {t("capture.hint")} <span className="text-ink-3">· {t("capture.cancel")}</span>
      </m.div>
    </div>
  );
}

/** The hidden sidebar (⌘S), slid in from its edge while the pointer is there, and out when it leaves. */
function FloatingSidebar({ right }: { right: boolean }) {
  const [leaving, setLeaving] = useState(false);
  const away = { x: right ? 32 : -32, opacity: 0 };
  return (
    <div className="fixed inset-0" onMouseDown={(e) => e.target === e.currentTarget && void act({ type: "closeOverlay" })}>
      <m.div
        className={`absolute top-0 bottom-0 ${right ? "right-0" : "left-0"}`}
        initial={away}
        animate={leaving ? away : { x: 0, opacity: 1 }}
        transition={leaving ? { duration: 0.15, ease: EASE_OUT } : SPRING}
        onMouseEnter={() => setLeaving(false)}
        onMouseLeave={() => setLeaving(true)}
        onAnimationComplete={() => leaving && void act({ type: "closeOverlay" })}
      >
        <Sidebar floating />
      </m.div>
    </div>
  );
}

/**
 * The page as it was a moment ago, held over the new one and then slid aside, so a swipe or a
 * space switch reads as movement instead of a cut. Main shows it still (go=false), changes the
 * page underneath, then flips go once the new page has painted.
 */
function Slide({ image, dir, go }: { image: string; dir: 1 | -1; go: boolean }) {
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden rounded-c">
      <m.img
        src={image}
        alt=""
        draggable={false}
        className="absolute inset-0 h-full w-full object-cover object-left-top"
        initial={false}
        animate={go ? { x: `${dir * 38}%`, opacity: 0 } : { x: 0, opacity: 1 }}
        transition={go ? SLIDE : { duration: 0 }}
      />
    </div>
  );
}

interface Result {
  key: string;
  icon: ReactNode;
  label: string;
  /** Muted text after the label (a note's matching line). */
  detail?: string;
  hint?: string;
  run: () => void;
}

const ENGINE_NAMES: Record<string, string> = { duckduckgo: "DuckDuckGo", startpage: "Startpage", brave: "Brave Search", google: "Google", kagi: "Kagi", ecosia: "Ecosia", custom: "" };

function CommandBar() {
  const state = useApp();
  const t = useT();
  const overlay = state.overlay?.kind === "command" ? state.overlay : null;
  const [query, setQuery] = useState(overlay?.query ?? "");
  const [cursor, setCursor] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const editing = overlay?.mode === "edit";

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  // History and notes are searched here on this computer; the main process only asks the
  // search engine for suggestions when they're turned on.
  useEffect(() => {
    const timer = setTimeout(() => void act({ type: "query", query }), 120);
    return () => clearTimeout(timer);
  }, [query]);

  const results = useMemo<Result[]>(() => {
    const q = query.trim();
    const lower = q.toLowerCase();
    const out: Result[] = [];
    const where = editing ? "current" : "new";
    if (q) {
      const url = resolveInput(q, state.setup.search);
      const isSearch = url !== q && !url.startsWith("https://" + q) && !url.startsWith("http://" + q);
      out.push({
        key: "go",
        icon: isSearch ? <Search size={15} /> : <Globe size={15} />,
        label: isSearch ? q : hostOf(url) + (new URL(url).pathname.length > 1 ? new URL(url).pathname : ""),
        hint: isSearch ? t("command.search", { engine: ENGINE_NAMES[state.setup.search.engine] || hostOf(state.setup.search.customUrl ?? "") }) : t("command.go"),
        run: () => void act({ type: "open", input: q, where }),
      });
      // Dev servers running on this computer, for "localhost" or ":".
      if (/^(localhost|127\.0\.0\.1|:)/i.test(q)) {
        const typed = q.match(/:(\d*)/)?.[1] ?? "";
        for (const port of state.ports.filter((p) => String(p).startsWith(typed))) {
          out.push({ key: `port:${port}`, icon: <Server size={15} className="opacity-70" />, label: `localhost:${port}`, hint: t("command.running"), run: () => void act({ type: "open", input: `http://localhost:${port}`, where }) });
        }
      }
      for (const s of state.suggestions.filter((s) => s.toLowerCase() !== lower).slice(0, 4)) {
        out.push({ key: `s:${s}`, icon: <Search size={15} className="opacity-60" />, label: s, run: () => void act({ type: "open", input: s, where }) });
      }
    }
    // Open tabs, every space: switch instead of opening a duplicate.
    const tabs = Object.values(state.library.items).filter(isTab);
    const matches = q
      ? tabs.filter((tab) => (tab.rename ?? "").toLowerCase().includes(lower) || (state.live[tab.id]?.title ?? tab.title).toLowerCase().includes(lower) || tab.url.toLowerCase().includes(lower))
      : [...tabs].sort((a, b) => Date.parse(b.lastActive) - Date.parse(a.lastActive));
    for (const tab of matches.filter((x) => x.id !== state.activeTabId).slice(0, q ? 5 : 6)) {
      out.push({
        key: `t:${tab.id}`,
        icon: <Favicon src={state.live[tab.id]?.favicon ?? tab.favicon} url={tab.url} />,
        label: tab.rename || state.live[tab.id]?.title || tab.title,
        hint: t("command.switch"),
        run: () => void act({ type: "activate", id: tab.id }),
      });
    }
    // History: pages you've been to that aren't open now.
    const openUrls = new Set(tabs.map((tab) => state.live[tab.id]?.url ?? tab.url));
    for (const h of state.history.filter((h) => !openUrls.has(h.url)).slice(0, 4)) {
      out.push({ key: `h:${h.url}`, icon: <Clock size={15} className="opacity-60" />, label: h.title || hostOf(h.url), hint: hostOf(h.url), run: () => void act({ type: "open", input: h.url, where }) });
    }
    // Notes with these words: open the page they're for, with its notebook.
    for (const n of state.noteHits) {
      out.push({
        key: `n:${n.bookId}:${n.pageId}`,
        icon: <NotebookPen size={15} className="opacity-70" />,
        label: n.title || t("notes.untitled"),
        detail: n.snippet,
        hint: t("command.notes"),
        // A page's notes: open the page, and its notebook follows. Any other: keep that notebook showing.
        run: () =>
          void (async () => {
            if (n.url) {
              await act({ type: "open", input: n.url, where: "new" });
              await act({ type: "notes", op: "follow" });
            } else {
              await act({ type: "closeOverlay" });
              await act({ type: "notes", op: "show", id: n.bookId });
            }
            if (!state.notes.open) await act({ type: "notes", op: "toggle" });
          })(),
      });
    }
    if (q) {
      state.library.archive
        .map((a, index) => ({ a, index }))
        .filter(({ a }) => a.title.toLowerCase().includes(lower) || a.url.toLowerCase().includes(lower))
        .slice(0, 3)
        .forEach(({ a, index }) => out.push({ key: `a:${index}`, icon: <Archive size={15} className="opacity-60" />, label: a.title || a.url, hint: t("command.archived"), run: () => void act({ type: "reopenArchived", index }) }));
    }
    const actions: { key: MessageKey; run: () => void; icon: ReactNode }[] = [
      { key: "command.action.settings", icon: <Settings2 size={15} />, run: () => void act({ type: "view", view: "settings" }) },
      { key: "command.action.compact", icon: <Sparkles size={15} />, run: () => void act({ type: "setSetup", path: "layout.compact", value: !state.setup.layout.compact }).then(() => act({ type: "closeOverlay" })) },
      { key: "command.action.clearToday", icon: <Archive size={15} />, run: () => void act({ type: "clearToday" }) },
      { key: "menu.newPrivate", icon: <EyeOff size={15} />, run: () => void act({ type: "privateSpace" }) },
      { key: "command.action.import", icon: <ArrowRight size={15} />, run: () => void act({ type: "view", view: "settings" }) },
      { key: "command.action.hints", icon: <MousePointerClick size={15} />, run: () => void act({ type: "linkHints" }) },
      { key: "command.action.notes", icon: <NotebookPen size={15} />, run: () => void act({ type: "closeOverlay" }).then(() => act({ type: "notes", op: "toggle" })) },
      { key: "command.action.findAll", icon: <ScanSearch size={15} />, run: () => void act({ type: "openFindAll" }) },
      ...(state.activeTabId ? [{ key: "menu.duplicate" as MessageKey, icon: <Copy size={15} />, run: () => void act({ type: "duplicate" }) }] : []),
      { key: "command.action.citeApa", icon: <Quote size={15} />, run: () => void act({ type: "cite", style: "apa" }) },
      { key: "command.action.citeMla", icon: <Quote size={15} />, run: () => void act({ type: "cite", style: "mla" }) },
      { key: "command.action.citeChicago", icon: <Quote size={15} />, run: () => void act({ type: "cite", style: "chicago" }) },
      ...(focusOn(state.library, new Date())
        ? [{ key: "focus.end" as MessageKey, icon: <Timer size={15} />, run: () => void act({ type: "focus", minutes: null }) }]
        : [
            { key: "command.action.focus25" as MessageKey, icon: <Timer size={15} />, run: () => void act({ type: "focus", minutes: 25 }) },
            { key: "command.action.focus50" as MessageKey, icon: <Timer size={15} />, run: () => void act({ type: "focus", minutes: 50 }) },
          ]),
    ];
    for (const a of actions) {
      const label = t(a.key);
      if (!q || label.toLowerCase().includes(lower)) out.push({ key: a.key, icon: a.icon, label, hint: t("command.actions"), run: a.run });
    }
    return out;
  }, [query, state, editing, t]);

  const safeCursor = Math.min(cursor, Math.max(0, results.length - 1));

  return (
    <div className="fixed inset-0 bg-black/25" onMouseDown={(e) => e.target === e.currentTarget && void act({ type: "closeOverlay" })}>
      <div className="mx-auto mt-[14vh] w-[min(640px,calc(100vw-32px))] overflow-hidden rounded-[16px] bg-surface shadow-2xl ring-1 ring-line" role="dialog" aria-label={t("command.placeholder")}>
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search size={18} className="shrink-0 text-ink-3" aria-hidden />
          <input
            ref={input}
            value={query}
            placeholder={t("command.placeholder")}
            spellCheck={false}
            aria-autocomplete="list"
            aria-controls="command-results"
            aria-activedescendant={results[safeCursor] ? `r-${safeCursor}` : undefined}
            onChange={(e) => {
              setQuery(e.target.value);
              setCursor(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setCursor((c) => Math.min(c + 1, results.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setCursor((c) => Math.max(c - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                results[safeCursor]?.run();
              } else if (e.key === "Escape") {
                void act({ type: "closeOverlay" });
              }
            }}
            className="h-14 min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-ink-3"
          />
        </div>
        <ul id="command-results" role="listbox" className="max-h-[52vh] overflow-y-auto p-1.5">
          {results.map((r, i) => (
            <li
              key={r.key}
              id={`r-${i}`}
              role="option"
              aria-selected={i === safeCursor}
              onMouseMove={() => i !== safeCursor && setCursor(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                r.run();
              }}
              className={`relative flex h-10 cursor-default items-center gap-3 rounded-[10px] px-3 ${i === safeCursor ? "bg-active text-ink shadow-[0_1px_2px_rgb(0_0_0/0.06)]" : "text-ink-2"}`}
            >
              {i === safeCursor && <span aria-hidden className="absolute inset-y-2.5 left-0 w-[3px] rounded-full bg-accent" />}
              <span className={`grid size-5 shrink-0 place-items-center ${i === safeCursor ? "text-accent" : ""}`}>{r.icon}</span>
              <span className={`min-w-0 flex-1 truncate ${i === safeCursor ? "text-ink" : "text-ink"}`}>{r.label}
                {r.detail && <span className="text-ink-3"> · {r.detail}</span>}
              </span>
              {i === safeCursor ? (
                <kbd className="shrink-0 rounded-[5px] bg-hover px-1.5 py-0.5 font-ui text-[11px] text-ink-2">↵</kbd>
              ) : (
                r.hint && r.hint !== results[i - 1]?.hint && <span className="shrink-0 text-[11.5px] text-ink-3">{r.hint}</span>
              )}
            </li>
          ))}
        </ul>
        {!state.setup.behavior.searchSuggestions && query.trim().length > 1 && (
          <p className="border-t border-line px-4 py-2 text-[12px] text-ink-3">{t("command.suggestionsOff")}</p>
        )}
      </div>
    </div>
  );
}

function FindBar() {
  const { find } = useApp();
  const t = useT();
  const [query, setQuery] = useState(find?.query ?? "");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const go = (forward: boolean) => void act({ type: "find", query, forward });
  return (
    <div className="fixed inset-0 p-1">
      <div className="flex h-14 items-center gap-1 rounded-[12px] bg-surface pr-1.5 pl-3 shadow-xl ring-1 ring-line">
        <input
          ref={input}
          value={query}
          placeholder={t("find.placeholder")}
          onChange={(e) => {
            setQuery(e.target.value);
            void act({ type: "find", query: e.target.value });
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") go(!e.shiftKey);
            if (e.key === "Escape") void act({ type: "closeOverlay" });
          }}
          className="h-9 min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-ink-3"
        />
        <span className="w-16 shrink-0 text-right font-mono text-[12px] tabular-nums text-ink-3" aria-live="polite">
          {query ? (find && find.matches > 0 ? t("find.count", { active: find.active, total: find.matches }) : t("find.none")) : ""}
        </span>
        <button type="button" aria-label="Previous" onClick={() => go(false)} className="press grid size-8 place-items-center rounded-[8px] text-ink-2 hover:bg-hover">
          <ChevronUp size={16} />
        </button>
        <button type="button" aria-label="Next" onClick={() => go(true)} className="press grid size-8 place-items-center rounded-[8px] text-ink-2 hover:bg-hover">
          <ChevronDown size={16} />
        </button>
        <button type="button" aria-label="Close" onClick={() => void act({ type: "closeOverlay" })} className="press grid size-8 place-items-center rounded-[8px] text-ink-2 hover:bg-hover">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}

const PERMISSION_KEYS: Record<string, MessageKey> = {
  media: "perm.media",
  geolocation: "perm.geolocation",
  notifications: "perm.notifications",
  "clipboard-read": "perm.clipboard-read",
  midi: "perm.midi",
  midiSysex: "perm.midi",
};

function PermissionPrompt() {
  const { overlay } = useApp();
  const t = useT();
  if (overlay?.kind !== "permission") return null;
  const what = PERMISSION_KEYS[overlay.permission] ? t(PERMISSION_KEYS[overlay.permission]) : t("perm.other", { permission: overlay.permission });
  return (
    <div className="fixed inset-0 bg-black/10">
      <m.div
        role="alertdialog"
        aria-label={t("perm.ask", { origin: hostOf(overlay.origin), what })}
        initial={{ opacity: 0, y: -14, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={SPRING}
        className="mx-auto mt-6 w-[min(420px,calc(100vw-32px))] rounded-[14px] bg-surface p-4 shadow-2xl ring-1 ring-line"
      >
        <p className="text-[14px] leading-snug">
          <span className="font-semibold">{hostOf(overlay.origin)}</span> {t("perm.ask", { origin: "", what }).trim()}
        </p>
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={() => void act({ type: "permission", id: overlay.id, allow: false })} className="press h-8 rounded-[8px] px-3 hover:bg-hover">
            {t("perm.deny")}
          </button>
          <button type="button" autoFocus onClick={() => void act({ type: "permission", id: overlay.id, allow: true })} className="press h-8 rounded-[8px] bg-accent px-3 font-semibold text-on-accent">
            {t("perm.allow")}
          </button>
        </div>
      </m.div>
    </div>
  );
}

/** Non-blocking card over the page. It sits in its own small view, so the page stays clickable around it. */
function Notice() {
  const { overlay, prefs } = useApp();
  const t = useT();
  if (overlay?.kind !== "notice") return null;
  const ago = (ms: number) => {
    const rtf = new Intl.RelativeTimeFormat(prefs.lang === "es" ? "es-419" : "en", { numeric: "auto" });
    const h = Math.round((ms - Date.now()) / 3_600_000);
    return Math.abs(h) < 24 ? rtf.format(h, "hour") : rtf.format(Math.round(h / 24), "day");
  };
  let icon: ReactNode = <KeyRound size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />;
  let title = t("notice.passkey.title");
  let body = t("notice.passkey.body");
  let buttons: ReactNode = null;
  const button = (label: string, op: "draft" | "draftCopy" | "resume" | "news" | "open", primary = false) => (
    <button type="button" onClick={() => void act({ type: "notice", op })} className={`press h-7 rounded-[7px] px-2.5 text-[12px] font-semibold ${primary ? "bg-accent text-on-accent" : "text-ink-2 ring-1 ring-line hover:bg-hover hover:text-ink"}`}>
      {label}
    </button>
  );
  if (overlay.notice === "draft") {
    icon = <PenLine size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />;
    title = t("notice.draft.title");
    body = t("notice.draft.body", { n: overlay.words });
    buttons = (
      <>
        {button(t("notice.draft.restore"), "draft", true)}
        {button(t("notice.copy"), "draftCopy")}
      </>
    );
  } else if (overlay.notice === "resume") {
    icon = <BookMarked size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />;
    title = t("notice.resume.title");
    body = t("notice.resume.body", { n: overlay.percent });
    buttons = button(t("notice.resume.go"), "resume", true);
  } else if (overlay.notice === "alert") {
    icon = overlay.icon === "watch" ? <Eye size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden /> : <BellRing size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />;
    title = overlay.title;
    body = overlay.body;
    buttons = button(t("notice.open"), "open", true);
  } else if (overlay.notice === "news") {
    icon = <Sparkles size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />;
    title = t("notice.news.title");
    body = t("notice.news.body", { n: overlay.count, when: ago(overlay.since) });
    buttons = button(t("notice.news.show"), "news", true);
  }
  return (
    <div className="fixed inset-0 p-1">
      <m.div
        role="status"
        initial={{ opacity: 0, y: -14, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={SPRING}
        className="flex gap-3 rounded-[12px] bg-surface p-3.5 shadow-xl ring-1 ring-line"
      >
        {icon}
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold leading-snug">{title}</p>
          <p className="mt-1 text-[13px] leading-snug text-ink-2">{body}</p>
          {buttons && <div className="mt-2.5 flex gap-1.5">{buttons}</div>}
        </div>
        <button type="button" aria-label={t("notice.dismiss")} onClick={() => void act({ type: "closeOverlay" })} className="press -mt-1 -mr-1 grid size-8 shrink-0 place-items-center rounded-[8px] text-ink-2 hover:bg-hover">
          <X size={16} />
        </button>
      </m.div>
    </div>
  );
}

/** Search every open tab: matches per tab, with a little of the text around them. */
function FindAll() {
  const state = useApp();
  const t = useT();
  const overlay = state.overlay?.kind === "findAll" ? state.overlay : null;
  const [query, setQuery] = useState(overlay?.query ?? "");
  const [cursor, setCursor] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    const timer = setTimeout(() => void act({ type: "findAll", query }), 220);
    return () => clearTimeout(timer);
  }, [query]);
  const results = overlay?.results ?? [];
  const safe = Math.min(cursor, Math.max(0, results.length - 1));
  const open = (i: number) => results[i] && void act({ type: "findAllOpen", tabId: results[i].tabId, query: query.trim() });
  return (
    <div className="fixed inset-0 bg-black/25" onMouseDown={(e) => e.target === e.currentTarget && void act({ type: "closeOverlay" })}>
      <div className="mx-auto mt-[14vh] w-[min(640px,calc(100vw-32px))] overflow-hidden rounded-[16px] bg-surface shadow-2xl ring-1 ring-line" role="dialog" aria-label={t("findAll.placeholder")}>
        <div className="flex items-center gap-3 border-b border-line px-4">
          <ScanSearch size={18} className="shrink-0 text-ink-3" aria-hidden />
          <input
            ref={input}
            value={query}
            placeholder={t("findAll.placeholder")}
            spellCheck={false}
            aria-controls="findall-results"
            onChange={(e) => {
              setQuery(e.target.value);
              setCursor(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setCursor((c) => Math.min(c + 1, results.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setCursor((c) => Math.max(c - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                open(safe);
              } else if (e.key === "Escape") void act({ type: "closeOverlay" });
            }}
            className="h-14 min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-ink-3"
          />
          {overlay?.busy && <span className="shrink-0 text-[12px] text-ink-3">{t("findAll.searching")}</span>}
        </div>
        <ul id="findall-results" role="listbox" className="max-h-[56vh] overflow-y-auto p-1.5">
          {results.map((r, i) => {
            const tab = state.library.items[r.tabId];
            return (
              <li
                key={r.tabId}
                role="option"
                aria-selected={i === safe}
                onMouseMove={() => i !== safe && setCursor(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  open(i);
                }}
                className={`relative flex cursor-default gap-3 rounded-[10px] px-3 py-2 ${i === safe ? "bg-active shadow-[0_1px_2px_rgb(0_0_0/0.06)]" : ""}`}
              >
                {i === safe && <span aria-hidden className="absolute inset-y-2.5 left-0 w-[3px] rounded-full bg-accent" />}
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center">
                  <Favicon src={state.live[r.tabId]?.favicon ?? (isTab(tab) ? tab.favicon : undefined)} url={r.url} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{r.title || hostOf(r.url)}</span>
                    <span className="shrink-0 text-[11.5px] text-ink-3 tabular-nums">{r.asleep ? t("findAll.asleep") : r.count === 1 ? t("findAll.one") : t("findAll.count", { n: r.count })}</span>
                  </span>
                  {r.snippets.map((sn, k) => (
                    <span key={k} className="mt-0.5 block truncate text-[12.5px] text-ink-2">
                      <Highlighted text={sn} query={query.trim()} />
                    </span>
                  ))}
                </span>
              </li>
            );
          })}
          {query.trim().length >= 2 && !overlay?.busy && results.length === 0 && <li className="px-3 py-3 text-[13px] text-ink-3">{t("findAll.none")}</li>}
        </ul>
      </div>
    </div>
  );
}

function Highlighted({ text, query }: { text: string; query: string }) {
  if (!query) return <>{text}</>;
  const i = text.toLowerCase().indexOf(query.toLowerCase());
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-[3px] bg-accent/20 px-0.5 text-ink">{text.slice(i, i + query.length)}</mark>
      {text.slice(i + query.length)}
    </>
  );
}

/** The preview card around a link from another app: dims the page behind, toolbar on top; the page itself is a view Cairn places inside. */
function PeekFrame() {
  const { overlay, library } = useApp();
  const t = useT();
  if (overlay?.kind !== "peek") return null;
  // Other spaces you could open it in (the current one is the main button).
  const spaces = library.spaces.filter((s) => !s.private && s.id !== library.activeSpaceId).slice(0, 4);
  const { frame } = overlay;
  return (
    <div className="fixed inset-0 bg-black/30" onMouseDown={(e) => e.target === e.currentTarget && void act({ type: "closeOverlay" })}>
      <m.div
        role="dialog"
        aria-label={overlay.title || hostOf(overlay.url)}
        initial={{ opacity: 0, scale: 0.94, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={SPRING_SOFT}
        className="absolute overflow-hidden rounded-c bg-surface shadow-2xl ring-1 ring-line"
        style={{ left: frame.x, top: frame.y, width: frame.width, height: frame.height }}
      >
        <div className="flex h-11 items-center gap-2 border-b border-line pr-1.5 pl-3">
          <Globe size={14} className="shrink-0 text-ink-3" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold leading-tight">{overlay.title || hostOf(overlay.url)}</p>
            <p className="truncate text-[11.5px] leading-tight text-ink-3">{hostOf(overlay.url)}</p>
          </div>
          {spaces.length > 0 && (
            <div className="flex shrink-0 items-center gap-1" role="group" aria-label={t("peek.openIn")}>
              <span className="mr-0.5 text-[12px] text-ink-3">{t("peek.openIn")}</span>
              {spaces.map((s) => (
                <button key={s.id} type="button" onClick={() => void act({ type: "peekOpen", space: s.id })} title={s.name} className="press flex h-8 items-center gap-1.5 rounded-[8px] px-2 text-[12.5px] font-medium hover:bg-hover">
                  <span aria-hidden className="grid size-[18px] place-items-center rounded-[5px] text-[10.5px] font-semibold" style={{ background: `color-mix(in srgb, ${s.tint} 28%, transparent)`, color: `color-mix(in srgb, ${s.tint} 70%, var(--ink))` }}>
                    {s.icon || s.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="max-w-24 truncate">{s.name}</span>
                </button>
              ))}
            </div>
          )}
          <button type="button" onClick={() => void act({ type: "peekOpen" })} className="press h-8 shrink-0 rounded-[8px] bg-accent px-3 text-[12.5px] font-semibold text-on-accent">
            {spaces.length > 0 ? t("peek.openHere") : t("peek.open")}
          </button>
          <button type="button" aria-label={t("peek.close")} onClick={() => void act({ type: "closeOverlay" })} className="press grid size-8 shrink-0 place-items-center rounded-[8px] text-ink-2 hover:bg-hover">
            <X size={16} />
          </button>
        </div>
      </m.div>
    </div>
  );
}

/**
 * Over the page while a tab is dragged out of the sidebar: hover a side of a pane to see
 * the half the tab would take, drop to split. Covers only the page area, so the sidebar
 * underneath keeps taking drops for reordering.
 */
function DropZones() {
  const state = useApp();
  const t = useT();
  const overlay = state.overlay?.kind === "drop" ? state.overlay : null;
  const [hit, setHit] = useState<{ target: string; side: Side } | null>(null);
  if (!overlay) return null;
  const find = (x: number, y: number) => {
    const pane = overlay.panes.find(({ rect: r }) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height);
    if (!pane || overlay.full || pane.id === overlay.id) return null;
    return { target: pane.id, side: sideAt(pane.rect, x, y) };
  };
  const pane = hit ? overlay.panes.find((p) => p.id === hit.target) : undefined;
  const zone = pane && hit ? dropRect(pane.rect, hit.side, overlay.gap) : null;
  return (
    <div
      className="fixed inset-0"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
        const next = find(e.clientX, e.clientY);
        if (next) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
        }
        if (next?.target !== hit?.target || next?.side !== hit?.side) setHit(next);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setHit(null);
      }}
      onDrop={(e) => {
        e.preventDefault();
        const next = find(e.clientX, e.clientY);
        setHit(null);
        if (next) void act({ type: "splitDrop", id: overlay.id, ...next });
        else void act({ type: "dragTab", id: null });
      }}
    >
      {zone && hit && (
        <m.div
          key={`${hit.target}-${hit.side}`}
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.14, ease: EASE_OUT }}
          className="pointer-events-none absolute grid place-items-center rounded-c bg-accent/18 ring-2 ring-accent backdrop-blur-[2px]"
          style={{ left: zone.x, top: zone.y, width: zone.width, height: zone.height }}
        >
          <span className="rounded-full bg-accent px-3 py-1.5 text-[13px] font-semibold text-on-accent shadow-lg">{t(`split.${hit.side}` as MessageKey)}</span>
        </m.div>
      )}
      {overlay.full && (
        <div className="pointer-events-none absolute inset-x-0 top-6 grid place-items-center">
          <span className="rounded-full bg-chrome px-3 py-1.5 text-[13px] text-ink-2 shadow-lg ring-1 ring-line">{t("split.full")}</span>
        </div>
      )}
    </div>
  );
}

/** A short confirmation at the bottom of the page ("Citation copied"); fades on its own, never takes focus. */
function Toast({ text }: { text: string }) {
  return (
    <div className="pointer-events-none fixed inset-0 flex items-end justify-center p-2">
      <m.div
        role="status"
        initial={{ opacity: 0, y: 16, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={SPRING}
        className="flex max-w-full items-center gap-2 rounded-2xl bg-[#1d1b19] px-4 py-2.5 text-[13px] font-medium leading-snug text-white shadow-xl"
      >
        <Check size={14} className="shrink-0 text-[#e8957f]" aria-hidden />
        <span className="line-clamp-2">{text}</span>
      </m.div>
    </div>
  );
}
