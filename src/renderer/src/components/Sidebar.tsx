import { AnimatePresence, m } from "framer-motion";
import { EASE_OUT, POP, SPRING, SPRING_SOFT } from "../motion";
import { Archive as ArchiveIcon, ArrowDownToLine, ArrowLeft, ArrowRight, BookOpen, Camera, Check, ChevronDown, ChevronRight, Clock, Columns2, Copy, EyeOff, File as FileIcon, Folder, FolderOpen, FolderPlus, Globe, Library as LibraryIcon, Lock, NotebookPen, PanelLeftOpen, PanelRightOpen, Plus, Puzzle, RotateCw, Settings2, Trash2, Volume2, VolumeX, X } from "lucide-react";
import { createElement, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DragEvent, MouseEvent as PointerClick, ReactNode } from "react";
import type { MessageKey } from "../../../shared/i18n";
import type { SiteRule } from "../../../shared/setup";
import { accountOf, activeSpace, focusOn, isTab, MAIN_ACCOUNT, scheduledSpace, spaceOf, SPACE_TINTS, tabsIn, TEXT_SIZES } from "../../../shared/library";
import { archiveIn, descendants, fading, slotEnd, stackTabs, tabTree, unreadCount } from "../../../shared/sidebar";
import type { Entry } from "../../../shared/sidebar";
import type { Account, ScheduleSlot, Space } from "../../../shared/library";
import { panes } from "../../../shared/split";
import { webStoreId } from "../../../shared/extensions";
import { act, hostOf, useApp, useT } from "../use-cairn";
import { Favicon } from "./Favicon";
import { LaterChoices, LaterTab, ReminderMark, snoozedIn } from "./Later";

type Zone = "favorites" | "pinned" | "today";
interface Drop {
  zone: Zone;
  index: number;
  folderId?: string;
  into?: boolean;
}

export const DRAG_TYPE = "application/x-cairn-item";
/** Where a drag past the bottom of a folder's last tab lands: just after the folder. */
interface Exit {
  index: number;
  folderId?: string;
}
/** A space chip being dragged along the switcher to reorder spaces. */
const SPACE_DRAG = "application/x-cairn-space";
/**
 * The sidebar item being dragged right now, so a space in the rail can say whether it would take
 * it (a drag's data can't be read until the drop). Favorites belong to every space: none takes them.
 */
let dragging: string | null = null;
/** A picked group (⌘-click, ⇧-click) being dragged together, in sidebar order; null for a single item. */
let draggingMany: string[] | null = null;

/** The list an item sits in right now, so a drag within the same list lands where it looks like it will. */
function useLists() {
  const { library } = useApp();
  const space = activeSpace(library);
  return (zone: Zone, folderId?: string): string[] => {
    if (folderId) {
      const f = library.items[folderId];
      return f?.kind === "folder" ? f.children : [];
    }
    return zone === "favorites" ? library.favorites : zone === "pinned" ? space.pinned : space.today;
  };
}

/** The rail of spaces (44px) plus the list (244px): 288px, as SIDEBAR_W in the main process. */
const SIDEBAR_WIDTH = "w-[288px]";

/** Re-renders every so often, for things that change with the clock (a tab fading, a slot ending). */
function useNow(every = 60_000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
}

/** "40 min", "3 h": how long until something happens. */
function inTime(ms: number, t: ReturnType<typeof useT>): string {
  const min = Math.max(1, Math.round(ms / 60_000));
  return min < 60 ? t("time.min", { n: min }) : t("time.h", { n: Math.round(min / 60) });
}

/** A site's unread count, from its title: small, in the space's colour. */
function Unread({ n }: { n: number }) {
  const t = useT();
  return (
    <span title={t("tab.unread", { n })} className="shrink-0 rounded-full bg-tint-ground px-1.5 text-[10.5px] leading-[17px] font-semibold text-tint-ink tabular-nums">
      {n > 99 ? "99+" : n}
    </span>
  );
}

/**
 * `rail`: the window is too narrow for the whole sidebar (a small window, or the system's display
 * zoom), so only the rail of spaces shows. Its top button, + and Library slide the whole sidebar
 * over the page, where the list, the space editor and the Library have room.
 */
export function Sidebar({ floating = false, rail = false }: { floating?: boolean; rail?: boolean }) {
  const state = useApp();
  const t = useT();
  const { library, setup } = state;
  const space = activeSpace(library);
  const now = useNow();
  const [drop, setDrop] = useState<Drop | null>(null);
  const [menu, setMenu] = useState<{ id: string; y: number } | null>(null);
  /**
   * Tabs and folders picked with ⌘-click (Ctrl elsewhere) or ⇧-click, to move, group, pin or close
   * together. `order` is the sidebar's rows top to bottom, gathered as they're drawn, for ⇧-click ranges.
   */
  const [picked, setPicked] = useState<string[]>([]);
  const [manyMenu, setManyMenu] = useState<number | null>(null);
  const anchor = useRef<string | null>(null);
  const order: string[] = [];
  const [folderMenu, setFolderMenu] = useState<{ id: string; y: number } | null>(null);
  const [accountMenu, setAccountMenu] = useState<{ id: string; y: number } | null>(null);
  const [editing, setEditing] = useState<Space | "new" | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  /** Tabs whose children are folded away, and stacks that are opened out. */
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const [openStacks, setOpenStacks] = useState<Set<string>>(new Set());
  /** The Library in place of the space's tabs, or null for the tabs. */
  const [library_, setLibrary] = useState<LibraryTab | null>(null);
  const flip = (set: (f: (s: Set<string>) => Set<string>) => void, key: string) =>
    set((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const prevSpace = useRef(space.id);
  const direction = useRef(1);
  const lists = useLists();
  /** A tab drag: reorders in the sidebar, or (not from the floating sidebar) drops onto the page to split it. */
  const startTabDrag = (e: DragEvent, id: string) => {
    dragging = id;
    e.dataTransfer.setData(DRAG_TYPE, id);
    e.dataTransfer.effectAllowed = "move";
    if (dragGroup(e, id)) return;
    if (!floating) void act({ type: "dragTab", id });
  };
  /** Dragging one of several picked items drags them all, under a small "3 items" label. */
  const dragGroup = (e: DragEvent, id: string): boolean => {
    const group = chosen();
    draggingMany = group.length > 1 && group.includes(id) ? group : null;
    if (!draggingMany) return false;
    const label = document.createElement("div");
    label.textContent = t("many.count", { n: draggingMany.length });
    label.style.cssText = "position:fixed;top:-100px;left:0;padding:4px 10px;border-radius:8px;font:600 12px system-ui;background:var(--surface);color:var(--ink);box-shadow:0 4px 14px rgba(0,0,0,.18)";
    document.body.append(label);
    e.dataTransfer.setDragImage(label, 12, 12);
    setTimeout(() => label.remove(), 0);
    return true;
  };
  const mac = state.platform === "darwin";
  /** The picked items still there, in sidebar order. */
  const chosen = () => order.filter((id) => picked.includes(id));
  /**
   * A click with ⌘ (Ctrl) or ⇧ picks instead of opening; a plain click clears the picks and opens.
   * Returns true when the click picked.
   */
  const pick = (e: PointerClick, id: string): boolean => {
    const toggle = mac ? e.metaKey : e.ctrlKey;
    if (!toggle && !e.shiftKey) {
      if (picked.length) setPicked([]);
      anchor.current = id;
      return false;
    }
    e.preventDefault();
    const here = order.includes(state.activeTabId ?? "") ? state.activeTabId : null;
    const base = picked.length ? chosen() : here ? [here] : [];
    if (e.shiftKey) {
      const from = order.indexOf(anchor.current && order.includes(anchor.current) ? anchor.current : (here ?? id));
      const to = order.indexOf(id);
      const range = order.slice(Math.min(from, to), Math.max(from, to) + 1);
      setPicked(toggle ? [...new Set([...base, ...range])] : range);
      return true;
    }
    setPicked(base.includes(id) ? base.filter((x) => x !== id) : [...base, id]);
    anchor.current = id;
    return true;
  };
  // Picks belong to one space's list: they go when the space changes, and Esc clears them.
  useEffect(() => setPicked([]), [space.id]);
  useEffect(() => {
    if (!picked.length) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setPicked([]);
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [picked.length]);

  if (prevSpace.current !== space.id) {
    const from = library.spaces.findIndex((s) => s.id === prevSpace.current);
    const to = library.spaces.findIndex((s) => s.id === space.id);
    direction.current = to >= from ? 1 : -1;
    prevSpace.current = space.id;
  }
  // Only a click or a swipe moves the list; a keyboard switch just swaps it.
  const cause = state.switchCause;
  const moving = cause?.space === space.id && Date.now() - cause.at < 800;
  const enter = { dir: moving ? direction.current : 0 };

  // Snoozed tabs are out of sight until they're back; indexes for dragging still use the real lists.
  const awake = (id: string) => {
    const item = library.items[id];
    return !(isTab(item) && item.snoozeUntil);
  };
  const tree = tabTree(library, { ...space, today: space.today.filter(awake), pinned: space.pinned.filter(awake) });
  const snoozed = snoozedIn(library);
  const tabUrl = (id: string) => {
    const item = library.items[id];
    return state.live[id]?.url || (isTab(item) ? item.url : "");
  };
  const tabTitle = (id: string) => {
    const item = library.items[id];
    return isTab(item) ? item.rename || state.live[id]?.title || item.title || hostOf(item.url) : "";
  };
  const todayEntries = stackTabs(tree.top, library.items, tabTitle, tabUrl, (id) => tree.children.has(id));
  const hours = setup.behavior.archiveAfterHours;

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    const id = e.dataTransfer.getData(DRAG_TYPE);
    const target = drop;
    setDrop(null);
    if (!id || !target) return;
    const group = draggingMany;
    draggingMany = null;
    if (group) {
      const into = target.into && target.folderId;
      void act({ type: "moveMany", ids: group, to: into ? "pinned" : target.zone, index: into ? Number.MAX_SAFE_INTEGER : target.index, folderId: target.folderId });
      return;
    }
    let index = target.index;
    if (target.into && target.folderId) {
      // Dropped on a folder's name: after everything already in it.
      void act({ type: "move", id, to: "pinned", index: Number.MAX_SAFE_INTEGER, folderId: target.folderId });
      return;
    }
    const list = lists(target.zone, target.folderId);
    const from = list.indexOf(id);
    if (from >= 0 && from < index) index -= 1;
    void act({ type: "move", id, to: target.zone, index, folderId: target.folderId });
  };

  /**
   * Where a drag over a row lands: above it, or below it. The last tab in a folder has two
   * "below"s: just under its middle stays in the folder, its bottom edge leaves it (`exit`).
   */
  const dropProps = (zone: Zone, index: number, folderId?: string, exit?: Exit) => ({
    onDragOver: (e: DragEvent<HTMLElement>) => {
      if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = e.currentTarget.getBoundingClientRect();
      const y = (e.clientY - rect.top) / rect.height;
      if (exit && y >= 0.8) setDrop({ zone: "pinned", index: exit.index, folderId: exit.folderId });
      else setDrop({ zone, index: y >= 0.5 ? index + 1 : index, folderId });
    },
    onDrop,
  });

  /** Right-click on one of several picked items: the menu for all of them. A click elsewhere drops the picks. */
  const openMany = (id: string, y: number): boolean => {
    if (picked.length > 1 && picked.includes(id)) {
      setManyMenu(y);
      return true;
    }
    if (picked.length) setPicked([]);
    return false;
  };

  /** The tabs opened from `id`, under it, one step further in. */
  const kidsOf = (id: string, depth: number): ReactNode => {
    const kids = tree.children.get(id);
    if (!kids || folded.has(id)) return null;
    return (
      <m.ul initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.16, ease: EASE_OUT }} className="relative">
        <span aria-hidden className="absolute top-1 bottom-1 w-px bg-line" style={{ left: 16 + depth * 14 }} />
        {kids.map((k) => row(k, "today", space.today.indexOf(k), depth + 1))}
      </m.ul>
    );
  };

  const row = (id: string, zone: Zone, index: number, depth: number, folderId?: string, exit?: Exit): ReactNode => {
    const item = library.items[id];
    if (!item) return null;
    if (zone !== "favorites") order.push(id);
    const isPicked = zone !== "favorites" && picked.includes(id);
    if (item.kind === "folder") {
      const inside = drop?.into && drop.folderId === id;
      return (
        <li key={id}>
          <DropLine depth={depth} show={drop?.zone === zone && drop.index === index && drop.folderId === folderId && !drop.into} />
          <div
            draggable
            onDragStart={(e) => {
              dragging = id;
              e.dataTransfer.setData(DRAG_TYPE, id);
              dragGroup(e, id);
            }}
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
              e.preventDefault();
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              const y = (e.clientY - rect.top) / rect.height;
              if (y > 0.25 && y < 0.75) setDrop({ zone, index, folderId: id, into: true });
              else setDrop({ zone, index: y >= 0.75 ? index + 1 : index, folderId });
            }}
            onDrop={onDrop}
            data-folder={id}
            data-picked={isPicked || undefined}
            onClick={(e) => !pick(e, id) && void act({ type: "toggleFolder", id })}
            onDoubleClick={() => setRenaming(id)}
            onContextMenu={(e) => {
              e.preventDefault();
              if (openMany(id, e.clientY)) return;
              setFolderMenu({ id, y: e.clientY });
            }}
            className={`row flex cursor-default items-center gap-2 rounded-c pr-2 text-ink-2 hover:bg-hover ${inside ? "bg-hover ring-2 ring-accent/60" : isPicked ? PICKED : ""}`}
            style={{ paddingLeft: 8 + depth * 14 }}
          >
            <ChevronRight size={13} className={item.open ? "rotate-90" : ""} aria-hidden />
            <Folder size={15} aria-hidden />
            {renaming === id ? <RenameInput value={item.name} onDone={(name) => { setRenaming(null); if (name !== null) void act({ type: "rename", id, name }); }} /> : <span className="flex-1 truncate font-medium">{item.name}</span>}
          </div>
          {item.open && (
            <ul>
              {item.children.map((c, i) => row(c, "pinned", i, depth + 1, id, i === item.children.length - 1 ? { index: index + 1, folderId } : undefined))}
              {item.children.length === 0 && <li className="row flex items-center text-ink-3" style={{ paddingLeft: 36 + depth * 14 }}>…</li>}
              <li>
                <DropLine depth={depth + 1} show={drop?.folderId === id && drop.index === item.children.length && !drop.into} />
              </li>
            </ul>
          )}
        </li>
      );
    }
    if (item.snoozeUntil) return null;
    const live = state.live[id];
    const active = state.activeTabId === id;
    const partner = !active && panes(state.split).includes(id);
    const progress = live?.progress !== undefined && live.progress > 0.02 && live.progress < 0.98 ? live.progress : null;
    const title = tabTitle(id);
    const kids = tree.children.get(id);
    const hidden = kids && folded.has(id) ? descendants(tree.children, id).length : 0;
    const unread = unreadCount(live?.title ?? item.title);
    // A today tab nearing the archive fades a little, and says when on hover.
    const left = zone === "today" && !active ? archiveIn(item.lastActive, hours, now) : null;
    const fades = fading(left, hours);
    return (
      <li key={id}>
        <DropLine depth={depth} show={drop?.zone === zone && drop.index === index && drop.folderId === folderId && !drop.into} />
        <div
          role="button"
          tabIndex={0}
          aria-current={active ? "page" : undefined}
          draggable
          title={fades && left !== null ? t("tab.archivesIn", { time: inTime(left, t) }) : undefined}
          data-tab={id}
          data-picked={isPicked || undefined}
          onDragStart={(e) => startTabDrag(e, id)}
          {...dropProps(zone, index, folderId, exit)}
          onClick={(e) => (zone === "favorites" || !pick(e, id)) && void act({ type: "activate", id })}
          onKeyDown={(e) => e.key === "Enter" && void act({ type: "activate", id })}
          onAuxClick={(e) => e.button === 1 && void act({ type: "close", id })}
          onDoubleClick={() => zone !== "today" && setRenaming(id)}
          onContextMenu={(e) => {
            e.preventDefault();
            if (zone !== "favorites" && openMany(id, e.clientY)) return;
            setMenu({ id, y: e.clientY });
          }}
          className={`row group relative flex cursor-default items-center gap-2 rounded-c pr-1 ${active ? "bg-tint-ground" : partner ? "bg-hover" : "hover:bg-hover"} ${isPicked ? PICKED : ""} ${zone !== "today" && !live ? "text-ink-2" : ""} ${fades ? "opacity-55 hover:opacity-100" : ""}`}
          style={{ paddingLeft: 8 + depth * 14 }}
        >
          {active && <span aria-hidden className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-full" style={{ background: "var(--tint)" }} />}
          {kids ? (
            <button
              type="button"
              aria-expanded={!folded.has(id)}
              aria-label={folded.has(id) ? t("tab.expand", { n: hidden }) : t("tab.collapse")}
              title={folded.has(id) ? t("tab.expand", { n: hidden }) : t("tab.collapse")}
              onClick={(e) => {
                e.stopPropagation();
                flip(setFolded, id);
              }}
              className="relative grid size-4 shrink-0 place-items-center"
            >
              <span className="transition-opacity group-hover:opacity-0">
                <Favicon src={live?.favicon ?? item.favicon} url={item.url} />
              </span>
              <ChevronRight size={13} aria-hidden className={`absolute text-ink-2 opacity-0 group-hover:opacity-100 ${folded.has(id) ? "" : "rotate-90"}`} />
            </button>
          ) : (
            <Favicon src={live?.favicon ?? item.favicon} url={item.url} />
          )}
          {renaming === id ? (
            <RenameInput value={item.rename || item.title} onDone={(name) => { setRenaming(null); if (name !== null) void act({ type: "rename", id, name }); }} />
          ) : (
            <span className="flex-1 truncate">{title}</span>
          )}
          {hidden > 0 && <span className="shrink-0 rounded-full bg-hover px-1.5 text-[10.5px] leading-[17px] text-ink-2 tabular-nums">+{hidden}</span>}
          <ReminderMark item={item} />
          {/* How far you've read a long page: a hairline along the row's foot. */}
          {progress !== null && (
            <span aria-hidden className="pointer-events-none absolute right-2 bottom-0.5 h-[2px] origin-left rounded-full opacity-70" style={{ left: 30 + depth * 14, background: "var(--tint)", transform: `scaleX(${progress})` }} />
          )}
          {unread !== null && <Unread n={unread} />}
          {(live?.audible || live?.muted) && (
            <button
              type="button"
              aria-label={live.muted ? t("tab.unmute") : t("tab.mute")}
              title={live.muted ? t("tab.unmute") : t("tab.mute")}
              onClick={(e) => {
                e.stopPropagation();
                void act({ type: "mute", id });
              }}
              className="grid size-6 shrink-0 place-items-center rounded-[6px] text-ink-2 hover:bg-hover hover:text-ink"
            >
              {live.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
            </button>
          )}
          {panes(state.split).includes(id) && (
            <button
              type="button"
              aria-label={t("split.exit")}
              title={t("split.exit")}
              onClick={(e) => {
                e.stopPropagation();
                void act({ type: "unsplit" });
              }}
              className="grid size-6 shrink-0 place-items-center rounded-[6px] text-accent hover:bg-hover"
            >
              <Columns2 size={13} />
            </button>
          )}
          <button
            type="button"
            aria-label={t("tab.close")}
            onClick={(e) => {
              e.stopPropagation();
              void act({ type: "close", id });
            }}
            className={`grid size-6 shrink-0 place-items-center rounded-[6px] text-ink-2 hover:bg-hover ${active ? "" : "invisible group-hover:visible"}`}
          >
            <X size={13} />
          </button>
        </div>
        {kidsOf(id, depth)}
      </li>
    );
  };

  /** Three or more tabs from one site, gathered into one row that opens out. */
  const stackRow = (entry: Extract<Entry, { kind: "stack" }>): ReactNode => {
    const holdsActive = state.activeTabId !== null && entry.ids.includes(state.activeTabId);
    const open = openStacks.has(entry.key) || holdsActive;
    const first = library.items[entry.ids[0]];
    const unread = entry.ids.reduce((sum, id) => sum + (unreadCount(state.live[id]?.title ?? (isTab(library.items[id]) ? (library.items[id] as { title: string }).title : "")) ?? 0), 0);
    const label = t(open ? "stack.close" : "stack.open", { n: entry.ids.length, site: entry.label });
    return (
      <li key={entry.key}>
        <button
          type="button"
          aria-expanded={open}
          aria-label={label}
          title={label}
          disabled={holdsActive}
          onClick={() => flip(setOpenStacks, entry.key)}
          className="row press group flex w-full items-center gap-2 rounded-c pr-2 pl-2 text-left hover:bg-hover disabled:cursor-default"
        >
          {/* Two cards behind the icon: a pile, not a folder. */}
          <span className="relative grid size-4 shrink-0 place-items-center">
            <span aria-hidden className="absolute size-4 translate-x-[3px] -translate-y-[3px] rounded-[4px] bg-ink/10" />
            <span aria-hidden className="absolute size-4 translate-x-[1.5px] -translate-y-[1.5px] rounded-[4px] bg-ink/15" />
            <span className="relative">{isTab(first) && <Favicon src={state.live[first.id]?.favicon ?? first.favicon} url={first.url} />}</span>
          </span>
          <span className="flex-1 truncate font-medium">{entry.label}</span>
          {unread > 0 && <Unread n={unread} />}
          <span className="shrink-0 text-[11px] text-ink-3 tabular-nums">{entry.ids.length}</span>
          {!holdsActive && <ChevronRight size={13} aria-hidden className={`shrink-0 text-ink-3 ${open ? "rotate-90" : ""}`} />}
        </button>
        {open && (
          <m.ul initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.16, ease: EASE_OUT }} className="relative">
            <span aria-hidden className="absolute top-1 bottom-1 left-4 w-px bg-line" />
            {entry.ids.map((id) => row(id, "today", space.today.indexOf(id), 1))}
          </m.ul>
        )}
      </li>
    );
  };

  const favorites = setup.layout.favorites;
  const right = setup.layout.sidebar === "right";
  // The Mac's window buttons sit over the top-left corner: the rail starts below them, and the
  // top bar leaves room for what's left of them past the rail.
  const macPad = state.platform === "darwin" && (!right || floating);
  const activeLive = state.activeTabId ? state.live[state.activeTabId] : undefined;
  const activeItem = state.activeTabId ? library.items[state.activeTabId] : undefined;
  const address = activeLive?.url ?? (isTab(activeItem) ? activeItem.url : "");
  const [sitePanel, setSitePanel] = useState(false);
  const aside = useRef<HTMLElement>(null);
  useSpaceSwipe(aside, false);
  const todayCount = space.today.filter(awake).length;

  const favoriteDrop = {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
      e.preventDefault();
      if (drop?.zone !== "favorites") setDrop({ zone: "favorites", index: library.favorites.length });
    },
    onDrop,
  };

  if (rail) {
    const peek = () => void act({ type: "peekSidebar" });
    return (
      <aside ref={aside} aria-label={t("sidebar.spaces")} className={`relative flex h-full shrink-0 bg-chrome ${right ? "flex-row-reverse" : ""}`}>
        <SpaceRail right={right} onNew={peek} now={now} libraryOpen={false} onLibrary={peek} onShowAll={peek} />
      </aside>
    );
  }

  return (
    <aside
      ref={aside}
      className={`relative flex h-full ${SIDEBAR_WIDTH} shrink-0 bg-chrome ${right ? "flex-row-reverse" : ""} ${floating ? `${right ? "rounded-l-[14px]" : "rounded-r-[14px]"} shadow-2xl ring-1 ring-line` : right ? "border-l border-line" : "border-r border-line"}`}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(null);
      }}
      onDragEnd={() => {
        dragging = null;
        draggingMany = null;
        setDrop(null);
        if (!floating) void act({ type: "dragTab", id: null });
      }}
    >
      <SpaceRail right={right} onNew={() => setEditing("new")} now={now} libraryOpen={library_ !== null} onLibrary={() => setLibrary((l) => (l ? null : "downloads"))} />

      <div className="flex min-w-0 flex-1 flex-col">
        <div className={`drag flex h-11 shrink-0 items-center justify-end gap-0.5 pr-2 ${macPad && !right ? "pl-[36px]" : macPad ? "pl-[84px]" : "pl-2"}`}>
          <IconButton label={t("nav.back")} disabled={!activeLive?.canGoBack} onClick={() => void act({ type: "nav", op: "back" })}>
            <ArrowLeft size={15} />
          </IconButton>
          <IconButton label={t("nav.forward")} disabled={!activeLive?.canGoForward} onClick={() => void act({ type: "nav", op: "forward" })}>
            <ArrowRight size={15} />
          </IconButton>
          <IconButton label={t("menu.notes")} onClick={() => void act({ type: "notes", op: "toggle" })}>
            <NotebookPen size={14} className={state.notes.open ? "text-accent" : ""} />
          </IconButton>
          {activeLive && /^https?:/.test(activeLive.url) && (
            <IconButton label={t("reader.toggle")} onClick={() => void act({ type: "reader" })}>
              <BookOpen size={14} className={state.reader === state.activeTabId ? "text-accent" : ""} />
            </IconButton>
          )}
          {panes(state.split).length > 1 && (
            <IconButton label={t("split.exit")} onClick={() => void act({ type: "unsplit" })}>
              <Columns2 size={14} className="text-accent" />
            </IconButton>
          )}
          <IconButton label={activeLive?.loading ? t("nav.stop") : t("nav.reload")} disabled={!activeLive} onClick={() => void act({ type: "nav", op: activeLive?.loading ? "stop" : "reload" })}>
            {activeLive?.loading ? <X size={15} /> : <RotateCw size={14} />}
          </IconButton>
        </div>

        {setup.layout.address === "sidebar" && (
          <div className="no-drag mx-2 mb-2 flex h-9 shrink-0 items-center rounded-c bg-surface text-ink-2 ring-1 ring-line">
            {/^https?:/.test(address) && (
              <button type="button" aria-label={t("site.title")} title={t("site.title")} onClick={() => setSitePanel(true)} className="press grid h-9 w-8 shrink-0 place-items-center rounded-c pl-1 hover:text-ink">
                {address.startsWith("https:") ? <Lock size={12} aria-hidden /> : <Globe size={12} aria-hidden />}
              </button>
            )}
            <button
              type="button"
              onClick={() => void act({ type: "command", mode: address ? "edit" : "new" })}
              className={`press flex h-9 min-w-0 flex-1 items-center text-left hover:text-ink ${/^https?:/.test(address) ? "pr-3" : "px-3"}`}
            >
              <span className="truncate">{address ? hostOf(address) : t("sidebar.address")}</span>
            </button>
          </div>
        )}
        {sitePanel && /^https?:/.test(address) && <SitePanel url={address} onClose={() => setSitePanel(false)} />}
        <ExtensionsBar url={address} />

        {favorites === "list" && (library.favorites.length > 0 || drop?.zone === "favorites") && (
          <div className="mx-2 mb-1 shrink-0" {...favoriteDrop}>
            <ul>{library.favorites.map((id, i) => row(id, "favorites", i, 0))}</ul>
          </div>
        )}

        {library_ ? (
          <LibraryPanel tab={library_} onTab={setLibrary} onClose={() => setLibrary(null)} />
        ) : (
        <div className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2 pb-2" onDragOver={(e) => e.dataTransfer.types.includes(DRAG_TYPE) && e.preventDefault()}>
          <AnimatePresence initial={false} mode="popLayout" custom={enter}>
          <m.div
            key={space.id}
            custom={enter}
            variants={SPACE_SLIDE}
            initial="enter"
            animate="center"
            exit="leave"
            className="w-full"
          >
            <SpaceHeader space={space} now={now} onEdit={() => setEditing(space)} onAccountMenu={(id, y) => setAccountMenu({ id, y })} onNewFolder={() => void act({ type: "newFolder" }).then((r) => r.message && setRenaming(r.message))} />

            <ul onDragOver={(e) => {
              if (!e.dataTransfer.types.includes(DRAG_TYPE) || space.pinned.length) return;
              e.preventDefault();
              setDrop({ zone: "pinned", index: 0 });
            }} onDrop={onDrop} className="min-h-2">
              {space.pinned.map((id, i) => row(id, "pinned", i, 0))}
              <li><DropLine show={drop?.zone === "pinned" && drop.index === space.pinned.length && !drop.folderId} /></li>
            </ul>

            <div className="mt-3 mb-0.5 flex h-7 items-center gap-1.5 pl-2">
              <span className="text-[11.5px] font-semibold text-ink-3">{t("sidebar.today")}</span>
              {todayCount > 0 && <span className="text-[11px] text-ink-3 tabular-nums">{todayCount}</span>}
              <span className="flex-1" />
              {todayCount > 0 && (
                <button type="button" onClick={() => void act({ type: "clearToday" })} className="h-6 rounded-[6px] px-1.5 text-[11px] text-ink-3 hover:bg-hover hover:text-ink">
                  {t("sidebar.clear")}
                </button>
              )}
              <IconButton label={t("sidebar.newTab")} onClick={() => void act({ type: "newTab" })}>
                <Plus size={15} />
              </IconButton>
            </div>
            <ul onDragOver={(e) => {
              if (!e.dataTransfer.types.includes(DRAG_TYPE) || space.today.length) return;
              e.preventDefault();
              setDrop({ zone: "today", index: 0 });
            }} onDrop={onDrop} className="min-h-8">
              {todayEntries.map((entry) => (entry.kind === "stack" ? stackRow(entry) : row(entry.id, "today", space.today.indexOf(entry.id), 0)))}
              <li><DropLine show={drop?.zone === "today" && drop.index === space.today.length} /></li>
            </ul>
            {snoozed.length > 0 && (
              <button type="button" onClick={() => setLibrary("later")} className="mt-1 flex h-7 items-center gap-1.5 rounded-[7px] px-2 text-[11.5px] text-ink-3 hover:bg-hover hover:text-ink">
                <Clock size={12} aria-hidden /> {t("later.snoozedCount", { n: snoozed.length })}
              </button>
            )}
            {todayCount === 0 && (
              <p className="px-2 pt-1 text-[12px] leading-snug text-ink-3">
                {hours > 0 ? t("sidebar.emptyToday", { hours }) : t("sidebar.emptyTodayNever")}
              </p>
            )}
          </m.div>
          </AnimatePresence>
        </div>
        )}

        <FocusBar />
        {favorites === "grid" && (library.favorites.length > 0 || drop?.zone === "favorites") && (
          <FavoritesDock drop={drop} setDrop={setDrop} onDrop={onDrop} startDrag={startTabDrag} onMenu={(id, y) => setMenu({ id, y })} containerDrop={favoriteDrop} />
        )}
        <UpdateNotice />
      </div>

      <AnimatePresence>
        {menu && <TabMenu key="menu" id={menu.id} y={menu.y} onClose={() => setMenu(null)} onRename={() => setRenaming(menu.id)} />}
        {manyMenu !== null && (
          <ManyMenu
            key="many"
            ids={chosen()}
            y={manyMenu}
            onClose={() => setManyMenu(null)}
            onDone={(folder) => {
              setPicked([]);
              if (folder) setRenaming(folder);
            }}
          />
        )}
        {folderMenu && <FolderMenu key="folder-menu" id={folderMenu.id} y={folderMenu.y} onClose={() => setFolderMenu(null)} onRename={() => setRenaming(folderMenu.id)} />}
        {accountMenu && <AccountMenu key="account" id={accountMenu.id} y={accountMenu.y} onClose={() => setAccountMenu(null)} />}
        {editing && <SpaceEditor key="editor" space={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      </AnimatePresence>
    </aside>
  );
}

/**
 * The top of a space's list: its name, and under it the Google account it browses as and, while
 * one of its scheduled times is on, when that ends. What makes a space more than a list of tabs.
 */
function SpaceHeader({ space, now, onEdit, onAccountMenu, onNewFolder }: { space: Space; now: number; onEdit: () => void; onAccountMenu: (id: string, y: number) => void; onNewFolder: () => void }) {
  const t = useT();
  const { prefs } = useApp();
  const end = space.private ? null : slotEnd(space, new Date(now));
  const endText = end ? new Date(2000, 0, 1, Number(end.slice(0, 2)), Number(end.slice(3, 5))).toLocaleTimeString(prefs.lang === "es" ? "es-419" : "en", { hour: "numeric", minute: "2-digit" }) : "";
  return (
    <div className="mb-1 px-1 pt-0.5">
      <div className="flex items-center gap-1">
        <button type="button" onClick={onEdit} className="no-drag flex min-w-0 flex-1 items-center gap-2 rounded-[7px] px-1 py-0.5 text-left hover:bg-hover" aria-label={t("space.edit")}>
          <SpaceMark space={space} size={20} />
          <span className="truncate font-display text-[15px] font-semibold tracking-[-0.01em]">{space.name}</span>
        </button>
        <IconButton label={t("sidebar.newFolder")} onClick={onNewFolder}>
          <FolderPlus size={14} />
        </IconButton>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5 pl-[30px] text-[11.5px] text-ink-3">
        <AccountLine space={space} onMenu={onAccountMenu} />
        {end && (
          <span className="flex shrink-0 items-center gap-1 whitespace-nowrap">
            <Clock size={11} aria-hidden /> {t("sidebar.until", { time: endText })}
          </span>
        )}
      </div>
      {space.private && <p className="pt-1 pl-[30px] text-[11.5px] leading-snug text-ink-3">{t("space.privateHint")}</p>}
    </div>
  );
}

/** A space's square: its emoji or initial on its colour. */
function SpaceMark({ space, size, active = true }: { space: Space; size: number; active?: boolean }) {
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-[7px] font-semibold"
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.55),
        background: `color-mix(in srgb, ${space.tint} ${active ? 30 : 18}%, transparent)`,
        color: `color-mix(in srgb, ${space.tint} 70%, var(--ink))`,
      }}
    >
      {space.private ? <EyeOff size={Math.round(size * 0.55)} /> : space.icon || space.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/**
 * Favorites as a dock along the bottom: the sites you live in, with the unread counts they put
 * in their titles, always in the same place whatever space you're in.
 */
function FavoritesDock({ drop, setDrop, onDrop, startDrag, onMenu, containerDrop }: { drop: Drop | null; setDrop: (d: Drop) => void; onDrop: (e: DragEvent) => void; startDrag: (e: DragEvent, id: string) => void; onMenu: (id: string, y: number) => void; containerDrop: { onDragOver: (e: DragEvent) => void; onDrop: (e: DragEvent) => void } }) {
  const state = useApp();
  const t = useT();
  const { library } = state;
  return (
    <div className="mx-2 mb-2 flex shrink-0 flex-wrap gap-1 border-t border-line pt-2" {...containerDrop} role="toolbar" aria-label={t("opt.layout.favorites")}>
      {library.favorites.map((id, i) => {
        const item = library.items[id];
        if (!isTab(item)) return null;
        const live = state.live[id];
        const active = state.activeTabId === id;
        const unread = unreadCount(live?.title ?? item.title);
        const name = item.rename || live?.title || item.title;
        return (
          <button
            key={id}
            type="button"
            draggable
            title={name}
            aria-label={unread ? `${name}, ${t("tab.unread", { n: unread })}` : name}
            aria-current={active ? "page" : undefined}
            onDragStart={(e) => startDrag(e, id)}
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
              e.preventDefault();
              e.stopPropagation();
              setDrop({ zone: "favorites", index: i });
            }}
            onDrop={onDrop}
            onClick={() => void act({ type: "activate", id })}
            onContextMenu={(e) => {
              e.preventDefault();
              onMenu(id, e.clientY - 220);
            }}
            className={`press relative grid size-9 place-items-center rounded-[9px] ${active ? "bg-tint-ground" : "hover:bg-hover"} ${drop?.zone === "favorites" && drop.index === i ? "ring-2 ring-accent" : ""}`}
          >
            <Favicon src={live?.favicon ?? item.favicon} url={item.url} size={18} />
            {active && <span aria-hidden className="absolute bottom-0.5 h-[3px] w-3 rounded-full" style={{ background: "var(--tint)" }} />}
            {unread !== null && (
              <span aria-hidden className="absolute -top-0.5 -right-0.5 min-w-[16px] rounded-full bg-tint-ink px-1 text-center text-[9.5px] leading-[15px] font-semibold text-surface tabular-nums ring-2 ring-[var(--chrome)]">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Where a dragged row will land, indented to the depth it will land at (inside a folder, or not). */
function DropLine({ show, depth = 0 }: { show: boolean; depth?: number }) {
  return <div aria-hidden className={`mr-2 h-0.5 rounded-full ${show ? "bg-accent" : "bg-transparent"}`} style={{ marginLeft: 8 + depth * 14 }} />;
}

/**
 * Extensions in the sidebar: their buttons (which open their popups), and on a Chrome Web Store
 * page, the button that adds that extension to Cairn. Nothing shows when there's nothing to show.
 */
function ExtensionsBar({ url }: { url: string }) {
  const { extensions, library } = useApp();
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const storeId = webStoreId(url);
  useEffect(() => setError(null), [storeId]);
  const space = activeSpace(library);
  const buttons = extensions.on && extensions.list.length > 0 && !space.private;
  if (!buttons && !storeId) return null;
  const added = storeId ? extensions.list.some((e) => e.id === storeId) : false;
  const busy = storeId !== null && extensions.busy === storeId;
  return (
    <div className="no-drag mx-2 mb-2 shrink-0">
      {storeId && (
        <button
          type="button"
          disabled={added || busy}
          onClick={() => {
            if (!extensions.on) return void act({ type: "view", view: "settings" });
            setError(null);
            void act({ type: "addExtension", id: storeId }).then((r) => setError(r.ok ? null : (r.message ?? null)));
          }}
          className="press flex h-8 w-full items-center justify-center gap-1.5 rounded-c bg-accent px-3 text-[12.5px] font-semibold text-on-accent disabled:bg-hover disabled:text-ink-2"
        >
          {added ? <Check size={13} aria-hidden /> : <Puzzle size={13} aria-hidden />}
          {added ? t("ext.installed") : busy ? t("ext.adding") : extensions.on ? t("ext.addThis") : t("ext.turnOn")}
        </button>
      )}
      {error && (
        <p className="mt-1 px-1 text-[11.5px] text-ink-2" role="alert">
          {error}
        </p>
      )}
      {buttons &&
        createElement("browser-action-list", {
          partition: accountOf(library, space).partition,
          alignment: "bottom right",
          "aria-label": t("ext.toolbar"),
          class: `flex flex-wrap gap-0.5 ${storeId ? "mt-2" : ""}`,
        })}
    </div>
  );
}

export function IconButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className="no-drag press grid size-7 place-items-center rounded-[7px] text-ink-2 hover:bg-hover hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent">
      {children}
    </button>
  );
}

function RenameInput({ value, onDone }: { value: string; onDone: (name: string | null) => void }) {
  const [text, setText] = useState(value);
  return (
    <input
      autoFocus
      value={text}
      onChange={(e) => setText(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onBlur={() => onDone(text)}
      onKeyDown={(e) => {
        if (e.key === "Enter") onDone(text);
        if (e.key === "Escape") onDone(null);
      }}
      className="h-6 min-w-0 flex-1 rounded-[5px] bg-surface px-1.5 outline-none ring-2 ring-accent"
    />
  );
}

/**
 * A newer release. On Windows and the Linux AppImage it's already downloaded, so this restarts
 * into it; on the Mac and the .deb, which can't update themselves yet, it links to the download.
 */
function UpdateNotice() {
  const { update } = useApp();
  const t = useT();
  if (!update) return null;
  return (
    <div className="mx-2 mb-2 flex items-center gap-2 rounded-[8px] bg-surface px-2.5 py-2 text-[12.5px] ring-1 ring-line" role="status">
      <ArrowDownToLine size={14} className="shrink-0 text-accent" aria-hidden />
      <span className="min-w-0 flex-1 truncate font-medium text-ink">{t(update.ready ? "update.ready" : "update.available", { version: update.version })}</span>
      {update.ready ? (
        <button type="button" className="press shrink-0 font-semibold text-accent hover:underline" onClick={() => void act({ type: "installUpdate" })}>
          {t("update.restart")}
        </button>
      ) : (
        <button type="button" className="press shrink-0 font-semibold text-accent hover:underline" onClick={() => void act({ type: "open", input: update.url, where: "new" })}>
          {t("update.download")}
        </button>
      )}
      <IconButton label={t("update.dismiss")} onClick={() => void act({ type: "dismissUpdate" })}>
        <X size={13} />
      </IconButton>
    </div>
  );
}

/** While a focus session runs: how long is left, and a way to end it early. */
function FocusBar() {
  const { library } = useApp();
  const t = useT();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  if (!focusOn(library, new Date(now)) || !library.focus) return null;
  const left = Math.max(1, Math.ceil((Date.parse(library.focus.until) - now) / 60_000));
  return (
    <div className="mx-2 mb-1 flex h-8 shrink-0 items-center gap-2 rounded-[8px] bg-tint-ground px-2.5 text-[12px] text-tint-ink">
      <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden />
      <span className="min-w-0 flex-1 truncate font-semibold">{t("focus.left", { n: left })}</span>
      <button type="button" onClick={() => void act({ type: "focus", minutes: null })} className="press rounded-[6px] px-1.5 py-0.5 font-semibold hover:bg-hover">
        {t("focus.end")}
      </button>
    </div>
  );
}

/**
 * Two fingers sideways over the sidebar switch spaces. Chromium keeps sending one gesture's wheel
 * events (momentum included) to the element it started on, even after a space switch has removed
 * that element from the page, and a removed element's events never reach the sidebar. So the
 * handler goes on each gesture's own starting element, where it keeps hearing them.
 */
function useSpaceSwipe(ref: { current: HTMLElement | null }, namesScroll: boolean) {
  const scrolls = useRef(namesScroll);
  scrolls.current = namesScroll;
  useEffect(() => {
    const g = { x: 0, done: false, last: 0, at: 0, timer: 0 };
    const armed = new WeakSet<EventTarget>();
    const onWheel = (e: Event) => {
      const { deltaX, deltaY } = e as WheelEvent;
      const now = Date.now();
      clearTimeout(g.timer);
      g.timer = window.setTimeout(() => Object.assign(g, { x: 0, done: false, last: 0 }), 140);
      // A fresh push while the last swipe's momentum is still fading starts a new swipe.
      if (g.done && now - g.at > 320 && Math.abs(deltaX) > Math.max(6, g.last * 2)) Object.assign(g, { x: 0, done: false });
      g.last = Math.abs(deltaX);
      if (g.done || Math.abs(deltaX) <= Math.abs(deltaY)) return;
      g.x += deltaX;
      if (Math.abs(g.x) < 50) return;
      Object.assign(g, { done: true, at: now });
      void act({ type: "cycleSpace", dir: g.x > 0 ? 1 : -1, by: "swipe" });
    };
    // Runs first for every wheel event that starts inside the sidebar, and arms its target.
    const arm = (e: WheelEvent) => {
      const target = e.target as Element | null;
      if (!target || !ref.current?.contains(target) || armed.has(target)) return;
      if (scrolls.current && target.closest('[role="tablist"]')) return;
      armed.add(target);
      target.addEventListener("wheel", onWheel, { passive: true });
    };
    window.addEventListener("wheel", arm, { capture: true, passive: true });
    return () => {
      window.removeEventListener("wheel", arm, { capture: true });
      clearTimeout(g.timer);
    };
  }, [ref]);
}

/** The space's list slides in from the side it lives on and the old one slides out the other way. */
const SPACE_SLIDE = {
  enter: ({ dir }: { dir: number }) => ({ x: dir * 64, opacity: dir ? 0 : 1 }),
  center: ({ dir }: { dir: number }) => ({ x: 0, opacity: 1, transition: dir ? SPRING_SOFT : { duration: 0 } }),
  leave: ({ dir }: { dir: number }) => ({ x: dir * -64, opacity: 0, transition: dir ? { ...SPRING_SOFT, opacity: { duration: 0.08 } } : { duration: 0 } }),
};

/**
 * Spaces down the sidebar's outer edge: one square each, in its colour, the space you're in
 * marked on the edge. The space whose scheduled time is on now wears a small clock. Below them,
 * a new space, downloads and settings.
 */
function SpaceRail({ right, onNew, now, libraryOpen, onLibrary, onShowAll }: { right: boolean; onNew: () => void; now: number; libraryOpen: boolean; onLibrary: () => void; onShowAll?: () => void }) {
  const { library, setup, switchCause } = useApp();
  const chipMoves = switchCause !== undefined && Date.now() - switchCause.at < 800;
  const t = useT();
  const names = setup.layout.spaceSwitcher === "names";
  const focus = focusOn(library, new Date(now));
  const scheduled = scheduledSpace(library, new Date(now));
  const [over, setOver] = useState<string | null>(null);
  const move = (id: string, to: number) =>
    void act({ type: "moveSpace", id, to }).then(() => document.querySelector<HTMLElement>(`[data-space="${id}"]`)?.focus());
  return (
    <nav aria-label={t("sidebar.spaces")} className={`drag flex w-11 shrink-0 flex-col items-center bg-chrome-deep pt-11 pb-2 ${right ? "border-l" : "border-r"} border-line`}>
      {onShowAll && (
        <div className="no-drag pb-1.5">
          <IconButton label={t("sidebar.showAll")} onClick={onShowAll}>
            {right ? <PanelRightOpen size={15} /> : <PanelLeftOpen size={15} />}
          </IconButton>
        </div>
      )}
      <div className="no-drag flex min-h-0 w-full flex-1 flex-col items-center gap-1.5 overflow-y-auto pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-orientation="vertical" aria-label={t("sidebar.spaces")}>
        {library.spaces.map((s, i) => {
          const active = s.id === library.activeSpaceId;
          return (
            <button
              key={s.id}
              data-space={s.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-disabled={focus !== null && focus.id !== s.id}
              aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
              title={`${s.name}${scheduled?.id === s.id ? ` · ${t("space.scheduledNow")}` : ""}\n${t("space.reorder")}`}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(SPACE_DRAG, s.id);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(e) => {
                // A space being reordered, or a tab or folder dropped on another space to move it there.
                const tab = e.dataTransfer.types.includes(DRAG_TYPE) && dragging !== null && spaceOf(library, dragging) !== undefined && spaceOf(library, dragging)?.id !== s.id;
                if (!e.dataTransfer.types.includes(SPACE_DRAG) && !tab) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                setOver(s.id);
              }}
              onDragLeave={() => setOver((o) => (o === s.id ? null : o))}
              onDragEnd={() => setOver(null)}
              onDrop={(e) => {
                const item = e.dataTransfer.getData(DRAG_TYPE);
                if (item) {
                  setOver(null);
                  e.preventDefault();
                  e.stopPropagation();
                  void act({ type: "moveToSpace", ids: draggingMany ?? [item], space: s.id });
                  draggingMany = null;
                  return;
                }
                const id = e.dataTransfer.getData(SPACE_DRAG);
                setOver(null);
                if (!id || id === s.id) return;
                e.preventDefault();
                move(id, i);
              }}
              onKeyDown={(e) => {
                if (!e.altKey || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
                e.preventDefault();
                move(s.id, i + (e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 1));
              }}
              onClick={() => void act({ type: "switchSpace", id: s.id })}
              className={`press relative flex w-full flex-col items-center gap-0.5 ${focus && focus.id !== s.id ? "opacity-35" : ""}`}
            >
              {active && (
                <m.span
                  aria-hidden
                  layoutId="space-mark"
                  transition={chipMoves ? SPRING : { duration: 0 }}
                  className={`absolute top-1.5 h-5 w-[3px] rounded-full ${right ? "right-0" : "left-0"}`}
                  style={{ background: s.tint }}
                />
              )}
              <span className={`relative grid size-8 place-items-center rounded-[9px] ${active ? "" : "hover:bg-hover"} ${over === s.id ? "ring-2 ring-accent" : ""}`}>
                <SpaceMark space={s} size={active ? 28 : 24} active={active} />
                {scheduled?.id === s.id && (
                  <span aria-hidden className="absolute -right-0.5 -bottom-0.5 grid size-3.5 place-items-center rounded-full bg-chrome-deep text-ink-2">
                    <Clock size={9} strokeWidth={2.5} />
                  </span>
                )}
              </span>
              {names ? <span className={`max-w-10 truncate text-[10px] leading-tight ${active ? "font-semibold text-ink" : "text-ink-3"}`}>{s.name}</span> : <span className="sr-only">{s.name}</span>}
            </button>
          );
        })}
        <IconButton label={t("sidebar.newSpace")} onClick={onNew}>
          <Plus size={15} />
        </IconButton>
      </div>
      <div className="no-drag flex flex-col items-center gap-0.5 pt-2">
        <LibraryButton open={libraryOpen} onClick={onLibrary} />
        <IconButton label={t("sidebar.settings")} onClick={() => void act({ type: "view", view: "settings" })}>
          <Settings2 size={15} />
        </IconButton>
      </div>
    </nav>
  );
}

type LibraryTab = "downloads" | "captures" | "later" | "archive";

/** The rail's Library button: a ring around it while files are coming in. */
function LibraryButton({ open, onClick }: { open: boolean; onClick: () => void }) {
  const { downloads } = useApp();
  const t = useT();
  const active = downloads.filter((d) => d.state === "progressing");
  const known = active.filter((d) => d.total > 0);
  const progress = known.length ? known.reduce((s, d) => s + d.received, 0) / known.reduce((s, d) => s + d.total, 0) : 0;
  return (
    <button
      type="button"
      aria-label={t("library.title")}
      aria-pressed={open}
      title={t("library.title")}
      onClick={onClick}
      className={`press relative grid size-7 shrink-0 place-items-center rounded-[7px] hover:bg-hover hover:text-ink ${open ? "bg-active text-ink" : "text-ink-2"}`}
    >
      <LibraryIcon size={15} />
      {active.length > 0 && (
        <svg className="pointer-events-none absolute inset-0 -rotate-90" viewBox="0 0 28 28" aria-hidden>
          <circle cx="14" cy="14" r="12" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" pathLength={1} strokeDasharray={`${Math.max(0.04, progress)} 1`} />
        </svg>
      )}
    </button>
  );
}

/** "3 min ago", "yesterday": how long since. */
function useAgo(): (at: number) => string {
  const { prefs } = useApp();
  const rtf = new Intl.RelativeTimeFormat(prefs.lang === "es" ? "es-419" : "en", { numeric: "auto" });
  return (at: number) => {
    const s = Math.round((at - Date.now()) / 1000);
    const a = Math.abs(s);
    if (a < 60) return rtf.format(0, "second");
    if (a < 3600) return rtf.format(Math.round(s / 60), "minute");
    if (a < 86_400) return rtf.format(Math.round(s / 3600), "hour");
    return rtf.format(Math.round(s / 86_400), "day");
  };
}

/** A file's picture from cairn://files, or a plain page when it has none. */
function FileThumb({ src, image }: { src: string; image: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={`grid size-8 shrink-0 place-items-center overflow-hidden rounded-[7px] ${image ? "bg-hover" : ""}`}>
      {failed ? <FileIcon size={17} className="text-ink-3" aria-hidden /> : <img src={src} alt="" draggable={false} onError={() => setFailed(true)} className={image ? "size-8 object-cover" : "size-7 object-contain"} />}
    </span>
  );
}

/**
 * The Library: what you've downloaded (kept across restarts), the captures you've taken, and
 * the tabs the archive tidied away. Files drag straight out into other apps.
 */
function LibraryPanel({ tab, onTab, onClose }: { tab: LibraryTab; onTab: (t: LibraryTab) => void; onClose: () => void }) {
  const state = useApp();
  const t = useT();
  const ago = useAgo();
  const [query, setQuery] = useState("");
  // The sidebar is narrow beside the space rail: four names never fit, so the open section shows its
  // name and the others just their icon (named on hover and to screen readers).
  const tabs: { id: LibraryTab; label: string; Icon: typeof Clock }[] = [
    { id: "downloads", label: t("library.downloads"), Icon: ArrowDownToLine },
    { id: "captures", label: t("library.captures"), Icon: Camera },
    { id: "later", label: t("library.later"), Icon: Clock },
    { id: "archive", label: t("library.archive"), Icon: ArchiveIcon },
  ];
  const archive = state.library.archive.filter((a) => !query || `${a.title} ${a.url}`.toLowerCase().includes(query.toLowerCase())).slice(0, 150);
  const empty = (text: string) => <p className="px-2 pt-2 text-[12px] leading-snug text-ink-3">{text}</p>;
  return (
    <div className="flex min-h-0 flex-1 flex-col" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="flex items-center gap-1 px-2 pb-2">
        <IconButton label={t("library.close")} onClick={onClose}>
          <ArrowLeft size={15} />
        </IconButton>
        <span className="flex-1 font-display text-[15px] font-semibold tracking-[-0.01em]">{t("library.title")}</span>
        {state.activeTabId && (
          <button type="button" onClick={() => void act({ type: "capture" })} className="press flex h-7 items-center gap-1.5 rounded-[7px] px-2 text-[12px] font-medium text-ink-2 hover:bg-hover hover:text-ink" title={t("capture.hint")}>
            <Camera size={14} aria-hidden /> {t("library.capture")}
          </button>
        )}
      </div>
      <div className="mx-2 mb-2 flex shrink-0 gap-0.5 rounded-[9px] bg-hover p-0.5" role="tablist" aria-label={t("library.title")}>
        {tabs.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={tab === x.id}
            aria-label={x.label}
            title={x.label}
            onClick={() => onTab(x.id)}
            className={`press relative h-7 rounded-[7px] text-[12px] ${tab === x.id ? "min-w-0 flex-1 px-2 font-semibold text-ink" : "w-8 shrink-0 text-ink-2 hover:text-ink"}`}
          >
            {tab === x.id && <m.span layoutId="library-tab" transition={SPRING} aria-hidden className="absolute inset-0 rounded-[7px] bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.08)]" />}
            <span className="relative flex min-w-0 items-center justify-center gap-1.5">
              <x.Icon size={13} aria-hidden className="shrink-0" />
              {tab === x.id && <span className="truncate">{x.label}</span>}
            </span>
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {tab === "downloads" &&
          (state.downloads.length === 0 ? (
            empty(t("library.noDownloads"))
          ) : (
            <>
              <ul>
                {state.downloads.map((d) => {
                  const done = d.state === "completed" && !d.missing;
                  const share = d.total > 0 ? Math.min(1, d.received / d.total) : 0;
                  return (
                    <li
                      key={d.id}
                      draggable={done}
                      title={done ? t("library.dragHint") : undefined}
                      onDragStart={(e) => {
                        e.preventDefault();
                        void act({ type: "dragFile", kind: "download", id: String(d.id) });
                      }}
                      className="group flex items-center gap-2.5 rounded-c px-1.5 py-1.5 hover:bg-hover"
                    >
                      <FileThumb src={`cairn://files/download/${d.id}`} image={d.image} />
                      <button type="button" disabled={!done} onClick={() => void act({ type: "download", id: d.id, op: "open" })} className="min-w-0 flex-1 text-left disabled:cursor-default">
                        <span className={`block truncate text-[13px] ${d.missing ? "text-ink-3 line-through" : ""}`}>{d.name}</span>
                        <span className="block truncate text-[11.5px] text-ink-3 tabular-nums">
                          {d.state === "progressing"
                            ? d.total > 0
                              ? `${formatBytes(d.received)} / ${formatBytes(d.total)}`
                              : formatBytes(d.received)
                            : d.missing
                              ? t("library.missing")
                              : d.state === "completed"
                                ? `${formatBytes(d.received)} · ${ago(d.at)}`
                                : d.state === "cancelled"
                                  ? t("downloads.cancelled")
                                  : t("downloads.failed")}
                        </span>
                        {d.state === "progressing" && (
                          <span className="mt-1 block h-[3px] overflow-hidden rounded-full bg-hover">
                            <span className="block h-full origin-left rounded-full bg-accent" style={{ transform: `scaleX(${Math.max(0.03, share)})` }} />
                          </span>
                        )}
                      </button>
                      {d.state === "progressing" ? (
                        <IconButton label={t("downloads.cancel")} onClick={() => void act({ type: "download", id: d.id, op: "cancel" })}>
                          <X size={14} />
                        </IconButton>
                      ) : (
                        done && (
                          <span className="invisible group-hover:visible">
                            <IconButton label={t("downloads.reveal")} onClick={() => void act({ type: "download", id: d.id, op: "reveal" })}>
                              <FolderOpen size={14} />
                            </IconButton>
                          </span>
                        )
                      )}
                    </li>
                  );
                })}
              </ul>
              <button type="button" onClick={() => void act({ type: "clearDownloads" })} className="mt-1 h-7 rounded-[7px] px-2 text-[12px] text-ink-3 hover:bg-hover hover:text-ink">
                {t("downloads.clear")}
              </button>
            </>
          ))}

        {tab === "captures" && <ScreenshotsCard />}
        {tab === "captures" &&
          (state.captures.length === 0 ? (
            !state.screenshots && empty(t("library.noCaptures"))
          ) : (
            <ul className="grid grid-cols-2 gap-2">
              {state.captures.map((c) => (
                <li key={c.id} className="group relative">
                  <button
                    type="button"
                    draggable
                    title={t("library.dragHint")}
                    onDragStart={(e) => {
                      e.preventDefault();
                      void act({ type: "dragFile", kind: "capture", id: c.id });
                    }}
                    onClick={() => void act({ type: "captureFile", id: c.id, op: "open" })}
                    className="press block aspect-[4/3] w-full overflow-hidden rounded-[8px] bg-surface ring-1 ring-line"
                  >
                    <CaptureThumb src={c.system ? `cairn://files/shot/${c.id}` : `cairn://files/capture/${encodeURIComponent(c.name)}`} />
                  </button>
                  <span className="mt-1 block truncate px-0.5 text-[11px] text-ink-3">{ago(c.at)}</span>
                  <span className="invisible absolute top-1 right-1 flex gap-0.5 rounded-[7px] bg-surface/95 p-0.5 shadow-sm ring-1 ring-line group-hover:visible">
                    <SmallAction label={t("library.copy")} onClick={() => void act({ type: "captureFile", id: c.id, op: "copy" })}>
                      <Copy size={12} />
                    </SmallAction>
                    <SmallAction label={t("downloads.reveal")} onClick={() => void act({ type: "captureFile", id: c.id, op: "reveal" })}>
                      <FolderOpen size={12} />
                    </SmallAction>
                    <SmallAction label={t("library.delete")} onClick={() => void act({ type: "captureFile", id: c.id, op: "delete" })}>
                      <Trash2 size={12} />
                    </SmallAction>
                  </span>
                </li>
              ))}
            </ul>
          ))}

        {tab === "later" && <LaterTab />}

        {tab === "archive" &&
          (state.library.archive.length === 0 ? (
            empty(t("library.noArchive"))
          ) : (
            <>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("library.search")}
                aria-label={t("library.search")}
                className="mb-1.5 h-8 w-full rounded-[8px] bg-surface px-2.5 text-[12.5px] ring-1 ring-line outline-none focus:ring-2 focus:ring-accent"
              />
              <ul>
                {archive.map((a, i) => (
                  <li key={`${a.url}-${a.archivedAt}-${i}`}>
                    <button type="button" onClick={() => void act({ type: "open", input: a.url, where: "new" })} className="flex w-full items-center gap-2.5 rounded-c px-1.5 py-1.5 text-left hover:bg-hover">
                      <Favicon url={a.url} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px]">{a.title || hostOf(a.url)}</span>
                        <span className="block truncate text-[11.5px] text-ink-3">
                          {a.spaceName} · {ago(Date.parse(a.archivedAt))}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ))}
      </div>
    </div>
  );
}

function CaptureThumb({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <Camera size={18} aria-hidden className="m-auto h-full text-ink-3" />;
  return <img src={src} alt="" draggable={false} onError={() => setFailed(true)} className="size-full object-cover object-top" />;
}

/**
 * Screenshots taken with the system keys (⌘⇧4 on a Mac) shown beside Cairn's own captures.
 * Off until asked for: on a Mac, reading the folder they land in makes macOS ask once.
 */
function ScreenshotsCard() {
  const state = useApp();
  const t = useT();
  const shots = state.screenshots;
  const mac = state.platform === "darwin";
  if (!shots) {
    return (
      <div className="mb-3 rounded-[10px] bg-surface p-3 ring-1 ring-line">
        <p className="text-[13px] font-semibold">{t("shots.title")}</p>
        <p className="mt-1 text-[12px] leading-snug text-ink-2">{t("shots.body")}</p>
        {mac && <p className="mt-1 text-[12px] leading-snug text-ink-3">{t("shots.mac")}</p>}
        <button type="button" onClick={() => void act({ type: "screenshots", on: { copy: true } })} className="press mt-2.5 h-7 rounded-[7px] bg-accent px-3 text-[12px] font-semibold text-on-accent">
          {t("shots.on")}
        </button>
      </div>
    );
  }
  return (
    <div className="mb-2 px-0.5">
      {shots.denied ? (
        <div className="mb-2 rounded-[10px] bg-surface p-3 ring-1 ring-line">
          <p className="text-[12px] leading-snug text-ink-2">{t("shots.denied")}</p>
          {mac && (
            <button type="button" onClick={() => void act({ type: "filesPrivacy" })} className="press mt-2 h-7 rounded-[7px] px-2 text-[12px] font-medium text-ink ring-1 ring-line hover:bg-hover">
              {t("shots.allow")}
            </button>
          )}
        </div>
      ) : (
        <p className="truncate text-[11.5px] text-ink-3" title={shots.dir}>
          {t("shots.from", { dir: shots.dir.replace(/^\/Users\/[^/]+/, "~") })}
        </p>
      )}
      <div className="flex items-center justify-between gap-2">
        <label className="flex items-center gap-1.5 py-1 text-[12px] whitespace-nowrap text-ink-2">
          <input type="checkbox" checked={shots.copy} onChange={(e) => void act({ type: "screenshots", on: { copy: e.target.checked } })} className="accent-[var(--accent)]" />
          {t("shots.copy")}
        </label>
        <button type="button" onClick={() => void act({ type: "screenshots", on: null })} className="h-6 rounded-[6px] px-1.5 text-[11.5px] text-ink-3 hover:bg-hover hover:text-ink">
          {t("shots.off")}
        </button>
      </div>
    </div>
  );
}

function SmallAction({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="press grid size-6 place-items-center rounded-[5px] text-ink-2 hover:bg-hover hover:text-ink">
      {children}
    </button>
  );
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

const PERMISSION_LABELS: Record<string, MessageKey> = {
  media: "site.perm.media",
  geolocation: "site.perm.geolocation",
  notifications: "site.perm.notifications",
  "clipboard-read": "site.perm.clipboard-read",
  midi: "site.perm.midi",
  midiSysex: "site.perm.midi",
};

/** Everything Cairn knows about the current site, in one place: permissions, ads, its stored data. */
function SitePanel({ url, onClose }: { url: string; onClose: () => void }) {
  const { prefs, setup } = useApp();
  const t = useT();
  const [cleared, setCleared] = useState("");
  const origin = new URL(url).origin;
  const host = new URL(url).hostname.replace(/^www\./, "");
  const perms = Object.entries(prefs.permissions).filter(([k]) => k.startsWith(`${origin} `));
  const rule = setup.sites.find((r) => r.match === host);
  const adsBlocked = setup.behavior.blockAds && rule?.ads !== false;
  const setAds = (block: boolean) => {
    const others = setup.sites.filter((r) => r.match !== host);
    const { ads: _drop, ...rest }: SiteRule = rule ?? { match: host };
    const next: SiteRule = block ? rest : { ...rest, ads: false };
    const keep = next.css || next.zoom || next.ads === false;
    void act({ type: "setSites", sites: keep ? [...others, next] : others });
  };
  return (
    <Popover y={96} onClose={onClose}>
      <div className="px-2.5 pt-2 pb-1">
        <p className="truncate text-[13px] font-semibold">{host}</p>
        <p className="text-[11.5px] text-ink-3">{t("site.title")}</p>
      </div>
      <p className="px-2.5 pt-2 text-[11.5px] font-semibold text-ink-3">{t("site.permissions")}</p>
      {perms.length === 0 ? (
        <p className="px-2.5 py-1.5 text-[12.5px] text-ink-3">{t("site.noPermissions")}</p>
      ) : (
        <ul>
          {perms.map(([key, allowed]) => {
            const name = key.slice(origin.length + 1);
            return (
              <li key={key} className="flex items-center gap-2 px-2.5 py-1">
                <span className="min-w-0 flex-1 truncate text-[12.5px]">{PERMISSION_LABELS[name] ? t(PERMISSION_LABELS[name]) : name}</span>
                <span className={`text-[11.5px] ${allowed ? "text-ink-2" : "text-ink-3"}`}>{allowed ? t("site.allowed") : t("site.blocked")}</span>
                <button type="button" onClick={() => void act({ type: "resetPermission", key })} className="press rounded-[6px] px-1.5 py-0.5 text-[11.5px] text-accent hover:bg-hover">
                  {t("site.reset")}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {setup.behavior.blockAds && (
        <label className="mt-1 flex h-8 cursor-pointer items-center gap-2 rounded-[8px] px-2.5 text-[12.5px] hover:bg-hover">
          <input type="checkbox" checked={adsBlocked} onChange={(e) => setAds(e.target.checked)} className="accent-[var(--accent)]" />
          {t("site.blockAds")}
        </label>
      )}
      <button
        type="button"
        onClick={() => void act({ type: "clearSiteData", origin }).then((r) => setCleared(r.message ?? ""))}
        className="mt-1 flex w-full flex-col items-start rounded-[8px] px-2.5 py-1.5 text-left hover:bg-hover"
      >
        <span className="text-[12.5px] text-[#c0392b]">{cleared || t("site.clearData")}</span>
        <span className="text-[11.5px] text-ink-3">{t("site.clearDataHint")}</span>
      </button>
    </Popover>
  );
}

function Popover({ y, onClose, children, anchor = "point" }: { y?: number; onClose: () => void; children: ReactNode; anchor?: "point" | "bottom" }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
    };
  }, [onClose]);
  // Opens at the pointer, moved up as far as it needs to stay on screen.
  const [height, setHeight] = useState(240);
  useLayoutEffect(() => {
    if (ref.current) setHeight(ref.current.offsetHeight);
  });
  const top = anchor === "point" && y !== undefined ? Math.max(12, Math.min(y, window.innerHeight - height - 12)) : undefined;
  return (
    <m.div
      ref={ref}
      role="menu"
      {...POP}
      style={{ ...(anchor === "bottom" ? { bottom: 48 } : { top }), transformOrigin: anchor === "bottom" ? "50% 100%" : "50% 0%" }}
      className="absolute left-2 right-2 z-20 max-h-[calc(100vh-24px)] overflow-y-auto rounded-[12px] bg-surface p-1 shadow-xl ring-1 ring-line"
    >
      {children}
    </m.div>
  );
}

function MenuItem({ onClick, children, danger }: { onClick: () => void; children: ReactNode; danger?: boolean }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className={`flex h-8 w-full items-center rounded-[8px] px-2.5 text-left hover:bg-hover ${danger ? "text-[#c0392b]" : ""}`}>
      {children}
    </button>
  );
}

/** A folder's right-click menu: rename it, or remove it (keeping its tabs, or closing them with it). */
function FolderMenu({ id, y, onClose, onRename }: { id: string; y: number; onClose: () => void; onRename: () => void }) {
  const { library } = useApp();
  const t = useT();
  const [moving, setMoving] = useState(false);
  const folder = library.items[id];
  if (folder?.kind !== "folder") return null;
  if (moving) {
    return (
      <Popover y={y} onClose={onClose}>
        <SpaceChoices ids={[id]} onBack={() => setMoving(false)} onDone={onClose} />
      </Popover>
    );
  }
  const count = tabsIn(library, [id]).length;
  const go = (fn: () => void) => () => {
    fn();
    onClose();
  };
  return (
    <Popover y={y} onClose={onClose}>
      <MenuItem onClick={go(onRename)}>{t("folder.rename")}</MenuItem>
      {library.spaces.length > 1 && <MenuItem onClick={() => setMoving(true)}>{t("space.moveTo")}…</MenuItem>}
      <MenuItem onClick={go(() => void act({ type: "deleteFolder", id, keepTabs: true }))}>{t("folder.ungroup")}</MenuItem>
      <MenuItem danger onClick={go(() => void act({ type: "deleteFolder", id, keepTabs: false }))}>
        {count > 1 ? t("folder.deleteCount", { n: count }) : t("folder.delete")}
      </MenuItem>
    </Popover>
  );
}

/** The other spaces a tab or folder can move to, from its right-click menu. */
function SpaceChoices({ ids, onBack, onDone }: { ids: string[]; onBack: () => void; onDone: () => void }) {
  const { library } = useApp();
  const t = useT();
  const here = spaceOf(library, ids[0]);
  return (
    <div>
      <div className="flex items-center gap-1 px-1 pb-1">
        <button type="button" aria-label={t("library.close")} onClick={onBack} className="press grid size-7 place-items-center rounded-[7px] text-ink-2 hover:bg-hover hover:text-ink">
          <ArrowLeft size={14} />
        </button>
        <span className="text-[12px] font-semibold text-ink-2">{t("space.moveTo")}</span>
      </div>
      {library.spaces
        .filter((s) => s.id !== here?.id)
        .map((s) => (
          <MenuItem
            key={s.id}
            onClick={() => {
              void act({ type: "moveToSpace", ids, space: s.id });
              onDone();
            }}
          >
            <span className="mr-2">
              <SpaceMark space={s} size={20} />
            </span>
            <span className="flex-1 truncate">{s.name}</span>
          </MenuItem>
        ))}
      <p className="px-2.5 pt-1 pb-1.5 text-[11.5px] text-ink-3">{t("space.moveHint")}</p>
    </div>
  );
}

/** How a picked row looks: the space's colour, lightly, with a ring so it reads apart from the open tab. */
const PICKED = "bg-tint-ground/60 ring-1 ring-inset ring-accent/50";

/** The menu for several picked tabs and folders. */
function ManyMenu({ ids, y, onClose, onDone }: { ids: string[]; y: number; onClose: () => void; onDone: (folder?: string) => void }) {
  const { library } = useApp();
  const t = useT();
  const [moving, setMoving] = useState(false);
  const tabs = ids.filter((id) => isTab(library.items[id]));
  const space = activeSpace(library);
  const onlyTabs = tabs.length === ids.length;
  const finish = (folder?: string) => {
    onDone(folder);
    onClose();
  };
  if (moving) {
    return (
      <Popover y={y} onClose={onClose}>
        <SpaceChoices ids={ids} onBack={() => setMoving(false)} onDone={() => finish()} />
      </Popover>
    );
  }
  return (
    <Popover y={y} onClose={onClose}>
      <p className="px-2.5 pt-1.5 pb-1 text-[12px] font-semibold text-ink-2">{t("many.count", { n: ids.length })}</p>
      {library.spaces.length > 1 && <MenuItem onClick={() => setMoving(true)}>{t("space.moveTo")}…</MenuItem>}
      <MenuItem onClick={() => void act({ type: "many", op: "folder", ids }).then((r) => finish(r.message))}>{t("many.folder")}</MenuItem>
      {onlyTabs && tabs.every((id) => space.today.includes(id)) && <MenuItem onClick={() => void act({ type: "many", op: "pin", ids }).then(() => finish())}>{t("many.pin")}</MenuItem>}
      {onlyTabs && tabs.every((id) => !space.today.includes(id)) && <MenuItem onClick={() => void act({ type: "many", op: "unpin", ids }).then(() => finish())}>{t("many.unpin")}</MenuItem>}
      {tabs.length > 0 && (
        <MenuItem danger onClick={() => void act({ type: "many", op: "close", ids }).then(() => finish())}>
          {t("many.close", { n: tabs.length })}
        </MenuItem>
      )}
    </Popover>
  );
}

function TabMenu({ id, y, onClose, onRename }: { id: string; y: number; onClose: () => void; onRename: () => void }) {
  const { library, activeTabId, split, prefs } = useApp();
  const t = useT();
  const [later, setLater] = useState<"remind" | "snooze" | null>(null);
  const [moving, setMoving] = useState(false);
  const item = library.items[id];
  const space = activeSpace(library);
  if (!isTab(item)) return null;
  if (moving) {
    return (
      <Popover y={y} onClose={onClose}>
        <SpaceChoices ids={[id]} onBack={() => setMoving(false)} onDone={onClose} />
      </Popover>
    );
  }
  if (later) {
    return (
      <Popover y={y} onClose={onClose}>
        <LaterChoices id={id} op={later} onBack={() => setLater(null)} onDone={onClose} />
      </Popover>
    );
  }
  const web = /^https?:/.test(item.url);
  const synced = !!(prefs.sync || prefs.drive);
  const isFav = library.favorites.includes(id);
  const isToday = space.today.includes(id);
  const run = (fn: () => void) => () => {
    fn();
    onClose();
  };
  return (
    <Popover y={y} onClose={onClose}>
      {!isFav && <MenuItem onClick={run(() => void act({ type: isToday ? "pin" : "unpin", id }))}>{isToday ? t("tab.pin") : t("tab.unpin")}</MenuItem>}
      <MenuItem onClick={run(() => void act({ type: isFav ? "unfavorite" : "favorite", id }))}>{isFav ? t("tab.unfavorite") : t("tab.favorite")}</MenuItem>
      {!isToday && <MenuItem onClick={run(onRename)}>{t("tab.rename")}</MenuItem>}
      {panes(split).includes(id) ? (
        <MenuItem onClick={run(() => void act({ type: "unsplit" }))}>{t("tab.unsplit")}</MenuItem>
      ) : (
        activeTabId && activeTabId !== id && <MenuItem onClick={run(() => void act({ type: "split", id }))}>{t("tab.split")}</MenuItem>
      )}
      {!space.private && (
        <>
          <MenuItem onClick={() => setLater("remind")}>
            <span className="flex-1">{t("later.remind")}…</span>
            {(item.remindAt || item.remindSpace) && <Check size={13} className="text-accent" aria-hidden />}
          </MenuItem>
          <MenuItem onClick={() => setLater("snooze")}>{t("later.snooze")}…</MenuItem>
          {web && <MenuItem onClick={run(() => void act({ type: "watchPage", id }))}>{t("tab.watch")}</MenuItem>}
          {web && synced && <MenuItem onClick={run(() => void act({ type: "sendToPhone", id }))}>{t("tab.sendToPhone")}</MenuItem>}
        </>
      )}
      {!isFav && library.spaces.length > 1 && <MenuItem onClick={() => setMoving(true)}>{t("space.moveTo")}…</MenuItem>}
      <MenuItem onClick={run(() => void act({ type: "duplicate", id }))}>{t("tab.duplicate")}</MenuItem>
      <MenuItem onClick={run(() => void act({ type: "copyLink", id }))}>{t("tab.copyLink")}</MenuItem>
      <MenuItem onClick={run(() => void act({ type: "close", id }))}>{t("tab.close")}</MenuItem>
    </Popover>
  );
}

function SpaceEditor({ space, onClose }: { space: Space | null; onClose: () => void }) {
  const { library } = useApp();
  const t = useT();
  const [name, setName] = useState(space?.name ?? "");
  const [icon, setIcon] = useState(space?.icon ?? "");
  const [tint, setTint] = useState(space?.tint ?? SPACE_TINTS[library.spaces.length % SPACE_TINTS.length]);
  const [account, setAccount] = useState(space ? accountOf(library, space).id : MAIN_ACCOUNT);
  const [error, setError] = useState("");
  const [more, setMore] = useState(false);
  const [routes, setRoutes] = useState((space?.routes ?? []).join("\n"));
  const [schedule, setSchedule] = useState<ScheduleSlot[]>(space?.schedule ?? []);
  const [textSize, setTextSize] = useState(space?.textSize ?? 1);
  const [quiet, setQuiet] = useState(space?.quiet === true);
  const save = () => {
    void act(space ? { type: "editSpace", id: space.id, name, icon, tint, account } : { type: "newSpace", name, icon, tint, account });
    if (space && !space.private) void act({ type: "spaceExtras", id: space.id, routes: routes.split(/[\n,]+/).map((r) => r.trim()).filter(Boolean), schedule, textSize, quiet });
    onClose();
  };
  return (
    <Popover onClose={onClose} anchor="bottom">
      <form
        className="grid gap-2 p-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="flex gap-1.5">
          <input aria-label={t("space.icon")} placeholder="🙂" value={icon} onChange={(e) => setIcon(e.target.value)} className="h-8 w-10 rounded-[8px] bg-hover text-center outline-none focus:ring-2 focus:ring-accent" />
          <input autoFocus aria-label={t("space.name")} placeholder={t("space.name")} value={name} onChange={(e) => setName(e.target.value)} className="h-8 min-w-0 flex-1 rounded-[8px] bg-hover px-2 outline-none focus:ring-2 focus:ring-accent" />
        </div>
        <div className="flex justify-between px-0.5" role="radiogroup" aria-label="Tint">
          {SPACE_TINTS.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={tint === c} aria-label={c} onClick={() => setTint(c)} className={`press size-5 rounded-full ${tint === c ? "ring-2 ring-ink ring-offset-2 ring-offset-[var(--surface)]" : ""}`} style={{ background: c }} />
          ))}
        </div>
        {!space?.private && (
          <fieldset className="grid gap-0.5">
            <legend className="px-1 pb-1 text-[11.5px] font-semibold text-ink-2">{t("account.label")}</legend>
            {[...library.accounts.map((a) => ({ id: a.id, label: accountName(a, t), sub: a.email ?? t("account.notSignedIn") })), { id: "new", label: t("account.new"), sub: t("account.newHint") }].map((o) => (
              <label key={o.id} className={`flex cursor-pointer items-center gap-2 rounded-[8px] px-1.5 py-1 ${account === o.id ? "bg-active" : "hover:bg-hover"}`}>
                <input type="radio" name="account" checked={account === o.id} onChange={() => setAccount(o.id)} className="accent-[var(--accent)]" />
                <span className="min-w-0">
                  <span className="block truncate text-[12.5px]">{o.label}</span>
                  <span className="block truncate text-[11px] text-ink-3">{o.sub}</span>
                </span>
              </label>
            ))}
            <p className="px-1 pt-1 text-[11px] leading-snug text-ink-3">{t("account.hint")}</p>
          </fieldset>
        )}
        {space && !space.private && (
          <div className="grid gap-2">
            <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="flex items-center gap-1 rounded-[6px] px-1 text-left text-[11.5px] font-semibold text-ink-2 hover:text-ink">
              <ChevronRight size={12} className={more ? "rotate-90" : ""} aria-hidden /> {t("space.more")}
            </button>
            {more && (
              <>
                <label className="grid gap-1 px-1">
                  <span className="text-[11.5px] font-semibold text-ink-2">{t("space.routes")}</span>
                  <textarea value={routes} onChange={(e) => setRoutes(e.target.value)} rows={3} placeholder={"docs.google.com\ncanvas.school.edu"} className="resize-none rounded-[8px] bg-hover px-2 py-1.5 font-mono text-[11.5px] outline-none focus:ring-2 focus:ring-accent" />
                  <span className="text-[11px] leading-snug text-ink-3">{t("space.routesHint")}</span>
                </label>
                <ScheduleEditor slots={schedule} onChange={setSchedule} />
                <label className="flex items-start gap-2 px-1">
                  <input type="checkbox" checked={quiet} onChange={(e) => setQuiet(e.target.checked)} className="mt-0.5 accent-[var(--accent)]" />
                  <span className="grid gap-0.5">
                    <span className="text-[11.5px] font-semibold text-ink-2">{t("space.quiet")}</span>
                    <span className="text-[11px] leading-snug text-ink-3">{t("space.quietHint")}</span>
                  </span>
                </label>
                <div className="grid gap-1 px-1">
                  <span className="text-[11.5px] font-semibold text-ink-2">{t("space.textSize")}</span>
                  <div className="flex gap-0.5 rounded-[8px] bg-hover p-0.5" role="radiogroup" aria-label={t("space.textSize")}>
                    {TEXT_SIZES.map((z) => (
                      <button key={z} type="button" role="radio" aria-checked={textSize === z} onClick={() => setTextSize(z)} className={`press h-7 flex-1 rounded-[6px] text-[11.5px] ${textSize === z ? "bg-surface font-semibold shadow-[0_1px_2px_rgb(0_0_0/0.08)]" : "text-ink-2"}`}>
                        {Math.round(z * 100)}%
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
        {error && <p className="px-1 text-[12px] text-[#c0392b]">{error}</p>}
        <div className="flex gap-1.5">
          {space && (
            <button
              type="button"
              onClick={() =>
                void act({ type: "deleteSpace", id: space.id }).then((r) => {
                  if (r.ok) onClose();
                  else setError(r.message ?? "");
                })
              }
              className="press h-8 rounded-[8px] px-2.5 text-[#c0392b] hover:bg-hover"
            >
              {t("space.delete")}
            </button>
          )}
          <button type="submit" className="press ml-auto h-8 rounded-[8px] bg-accent px-3 font-semibold text-on-accent">
            {space ? t("space.save") : t("space.create")}
          </button>
        </div>
      </form>
    </Popover>
  );
}

/** Weekly times when a space comes forward by itself: a class, a shift. */
function ScheduleEditor({ slots, onChange }: { slots: ScheduleSlot[]; onChange: (s: ScheduleSlot[]) => void }) {
  const t = useT();
  const days = t("schedule.days").split(",");
  const update = (i: number, patch: Partial<ScheduleSlot>) => onChange(slots.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  return (
    <div className="grid gap-1 px-1">
      <span className="text-[11.5px] font-semibold text-ink-2">{t("schedule.title")}</span>
      {slots.map((slot, i) => (
        <div key={i} className="grid gap-1 rounded-[8px] bg-hover p-1.5">
          <div className="flex gap-0.5" role="group" aria-label={t("schedule.daysLabel")}>
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const on = slot.days.includes(d);
              return (
                <button key={d} type="button" aria-pressed={on} aria-label={days[d]} onClick={() => update(i, { days: on ? slot.days.filter((x) => x !== d) : [...slot.days, d] })} className={`press h-6 flex-1 rounded-[5px] text-[10.5px] font-semibold ${on ? "bg-accent text-on-accent" : "text-ink-3 hover:bg-hover"}`}>
                  {days[d].slice(0, 1)}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-1 text-[11.5px]">
            <input type="time" value={slot.start} onChange={(e) => update(i, { start: e.target.value })} aria-label={t("schedule.start")} className="h-7 min-w-0 flex-1 rounded-[6px] bg-surface px-1 outline-none focus:ring-2 focus:ring-accent" />
            <span className="text-ink-3">–</span>
            <input type="time" value={slot.end} onChange={(e) => update(i, { end: e.target.value })} aria-label={t("schedule.end")} className="h-7 min-w-0 flex-1 rounded-[6px] bg-surface px-1 outline-none focus:ring-2 focus:ring-accent" />
            <button type="button" onClick={() => onChange(slots.filter((_, j) => j !== i))} aria-label={t("schedule.remove")} className="press grid size-7 place-items-center rounded-[6px] text-ink-3 hover:bg-hover hover:text-ink">
              <X size={13} />
            </button>
          </div>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...slots, { days: [1, 2, 3, 4, 5], start: "09:00", end: "10:00" }])} className="press flex h-7 items-center gap-1 rounded-[6px] px-1 text-[11.5px] text-ink-2 hover:bg-hover hover:text-ink">
        <Plus size={13} aria-hidden /> {t("schedule.add")}
      </button>
      <span className="text-[11px] leading-snug text-ink-3">{t("schedule.hint")}</span>
    </div>
  );
}

/** An account's name as shown: the main one is translated unless you renamed it. */
export function accountName(a: Account, t: ReturnType<typeof useT>): string {
  return a.id === MAIN_ACCOUNT && a.name === "Main" ? t("account.main") : a.name;
}

/**
 * Under the space name: which Google account this space browses as (click it to switch), or a
 * nudge to sign in to Google there. Hidden while every space uses the one main account and it's unknown.
 */
function AccountLine({ space, onMenu }: { space: Space; onMenu: (accountId: string, y: number) => void }) {
  const { library } = useApp();
  const t = useT();
  if (space.private) return null;
  const account = accountOf(library, space);
  if (account.email) {
    return (
      <button
        type="button"
        aria-haspopup="menu"
        onClick={(e) => onMenu(account.id, e.currentTarget.getBoundingClientRect().bottom + 4)}
        title={t("account.usingTitle", { name: accountName(account, t) })}
        className="no-drag group flex min-w-0 items-center gap-1.5 rounded-full py-0.5 pr-1 text-[11.5px] text-ink-3 hover:text-ink-2"
      >
        <GoogleG /> <span className="truncate">{account.email}</span>
        <ChevronDown size={11} aria-hidden className="shrink-0 opacity-0 group-hover:opacity-100" />
      </button>
    );
  }
  if (library.accounts.length < 2) return null;
  return (
    <button type="button" onClick={() => void act({ type: "account", op: "signIn", id: account.id })} className="no-drag press -ml-1 inline-flex h-6 min-w-0 items-center gap-1.5 rounded-full bg-hover px-2 text-[11.5px] font-medium text-ink-2 hover:text-ink">
      <GoogleG /> {t("account.signInAs", { name: accountName(account, t) })}
    </button>
  );
}

/** The signed-in account's menu: sign in as someone else, or see every account. */
function AccountMenu({ id, y, onClose }: { id: string; y: number; onClose: () => void }) {
  const { library } = useApp();
  const t = useT();
  const account = library.accounts.find((a) => a.id === id);
  if (!account) return null;
  const run = (fn: () => void) => () => {
    fn();
    onClose();
  };
  return (
    <Popover y={y} onClose={onClose}>
      <p className="truncate px-2.5 pb-1 pt-1.5 text-[11.5px] text-ink-3">{account.email}</p>
      <MenuItem onClick={run(() => void act({ type: "account", op: "signIn", id }))}>{t("account.switchGoogle")}</MenuItem>
      <MenuItem onClick={run(() => void act({ type: "view", view: "settings" }))}>{t("account.title")}</MenuItem>
    </Popover>
  );
}

/** Google's "G", drawn small, for the sign-in nudge. */
function GoogleG() {
  return (
    <svg width="11" height="11" viewBox="0 0 48 48" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 7l7.2 5.6c4.2-3.9 7.1-9.6 7.1-17.1z" />
      <path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-2.9-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.2-5.6c-2 1.4-4.7 2.3-8.7 2.3-6.2 0-11.5-4.1-13.4-9.8l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}
