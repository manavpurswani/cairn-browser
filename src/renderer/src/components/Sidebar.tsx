import { AnimatePresence, m } from "framer-motion";
import { POP, SPRING, SPRING_SOFT } from "../motion";
import { ArrowDownToLine, ArrowLeft, ArrowRight, BookOpen, Check, ChevronDown, ChevronRight, Columns2, EyeOff, Folder, FolderPlus, Globe, Lock, Plus, Puzzle, RotateCw, Settings2, Volume2, VolumeX, X } from "lucide-react";
import { createElement, useEffect, useRef, useState } from "react";
import type { DragEvent, ReactNode } from "react";
import type { MessageKey } from "../../../shared/i18n";
import type { SiteRule } from "../../../shared/setup";
import { accountOf, activeSpace, focusOn, isTab, MAIN_ACCOUNT, SPACE_TINTS, TEXT_SIZES } from "../../../shared/library";
import type { Account, ScheduleSlot, Space } from "../../../shared/library";
import { panes } from "../../../shared/split";
import { webStoreId } from "../../../shared/extensions";
import { act, hostOf, useApp, useT } from "../use-cairn";
import { Favicon } from "./Favicon";

type Zone = "favorites" | "pinned" | "today";
interface Drop {
  zone: Zone;
  index: number;
  folderId?: string;
  into?: boolean;
}

export const DRAG_TYPE = "application/x-cairn-item";
/** A space chip being dragged along the switcher to reorder spaces. */
const SPACE_DRAG = "application/x-cairn-space";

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

export function Sidebar({ floating = false }: { floating?: boolean }) {
  const state = useApp();
  const t = useT();
  const { library, setup } = state;
  const space = activeSpace(library);
  const [drop, setDrop] = useState<Drop | null>(null);
  const [menu, setMenu] = useState<{ id: string; y: number } | null>(null);
  const [accountMenu, setAccountMenu] = useState<{ id: string; y: number } | null>(null);
  const [editing, setEditing] = useState<Space | "new" | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const prevSpace = useRef(space.id);
  const direction = useRef(1);
  const lists = useLists();
  /** A tab drag: reorders in the sidebar, or (not from the floating sidebar) drops onto the page to split it. */
  const startTabDrag = (e: DragEvent, id: string) => {
    e.dataTransfer.setData(DRAG_TYPE, id);
    e.dataTransfer.effectAllowed = "move";
    if (!floating) void act({ type: "dragTab", id });
  };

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

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    const id = e.dataTransfer.getData(DRAG_TYPE);
    const target = drop;
    setDrop(null);
    if (!id || !target) return;
    let index = target.index;
    if (target.into && target.folderId) {
      void act({ type: "move", id, to: "pinned", index: 0, folderId: target.folderId });
      return;
    }
    const list = lists(target.zone, target.folderId);
    const from = list.indexOf(id);
    if (from >= 0 && from < index) index -= 1;
    void act({ type: "move", id, to: target.zone, index, folderId: target.folderId });
  };

  const dropProps = (zone: Zone, index: number, folderId?: string) => ({
    onDragOver: (e: DragEvent<HTMLElement>) => {
      if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
      e.preventDefault();
      const rect = e.currentTarget.getBoundingClientRect();
      const after = e.clientY > rect.top + rect.height / 2;
      setDrop({ zone, index: after ? index + 1 : index, folderId });
    },
    onDrop,
  });

  const row = (id: string, zone: Zone, index: number, depth: number, folderId?: string): ReactNode => {
    const item = library.items[id];
    if (!item) return null;
    if (item.kind === "folder") {
      const inside = drop?.into && drop.folderId === id;
      return (
        <li key={id}>
          <DropLine show={drop?.zone === zone && drop.index === index && drop.folderId === folderId && !drop.into} />
          <div
            draggable
            onDragStart={(e) => e.dataTransfer.setData(DRAG_TYPE, id)}
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
              e.preventDefault();
              const rect = e.currentTarget.getBoundingClientRect();
              const y = (e.clientY - rect.top) / rect.height;
              if (y > 0.25 && y < 0.75) setDrop({ zone, index, folderId: id, into: true });
              else setDrop({ zone, index: y >= 0.75 ? index + 1 : index, folderId });
            }}
            onDrop={onDrop}
            onClick={() => void act({ type: "toggleFolder", id })}
            onDoubleClick={() => setRenaming(id)}
            className={`row flex cursor-default items-center gap-2 rounded-c pr-2 text-ink-2 hover:bg-hover ${inside ? "bg-hover ring-2 ring-accent/60" : ""}`}
            style={{ paddingLeft: 8 + depth * 14 }}
          >
            <ChevronRight size={13} className={item.open ? "rotate-90" : ""} aria-hidden />
            <Folder size={15} aria-hidden />
            {renaming === id ? <RenameInput value={item.name} onDone={(name) => { setRenaming(null); if (name !== null) void act({ type: "rename", id, name }); }} /> : <span className="flex-1 truncate font-medium">{item.name}</span>}
          </div>
          {item.open && <ul>{item.children.map((c, i) => row(c, "pinned", i, depth + 1, id))}{item.children.length === 0 && <li className="row flex items-center text-ink-3" style={{ paddingLeft: 36 + depth * 14 }}>…</li>}</ul>}
        </li>
      );
    }
    const live = state.live[id];
    const active = state.activeTabId === id;
    const partner = !active && panes(state.split).includes(id);
    const title = item.rename || live?.title || item.title || hostOf(item.url);
    return (
      <li key={id}>
        <DropLine show={drop?.zone === zone && drop.index === index && drop.folderId === folderId && !drop.into} />
        <div
          role="button"
          tabIndex={0}
          aria-current={active ? "page" : undefined}
          draggable
          onDragStart={(e) => startTabDrag(e, id)}
          {...dropProps(zone, index, folderId)}
          onClick={() => void act({ type: "activate", id })}
          onKeyDown={(e) => e.key === "Enter" && void act({ type: "activate", id })}
          onAuxClick={(e) => e.button === 1 && void act({ type: "close", id })}
          onDoubleClick={() => zone !== "today" && setRenaming(id)}
          onContextMenu={(e) => {
            e.preventDefault();
            setMenu({ id, y: e.clientY });
          }}
          className={`row group flex cursor-default items-center gap-2 rounded-c pr-1 ${active ? "bg-active shadow-[0_1px_2px_rgb(0_0_0/0.08)]" : partner ? "bg-hover" : "hover:bg-hover"} ${zone !== "today" && !live ? "text-ink-2" : ""}`}
          style={{ paddingLeft: 8 + depth * 14 }}
        >
          <Favicon src={live?.favicon ?? item.favicon} url={item.url} />
          {renaming === id ? (
            <RenameInput value={item.rename || item.title} onDone={(name) => { setRenaming(null); if (name !== null) void act({ type: "rename", id, name }); }} />
          ) : (
            <span className="flex-1 truncate">{title}</span>
          )}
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
      </li>
    );
  };

  const favorites = setup.layout.favorites;
  const macPad = state.platform === "darwin" && (setup.layout.sidebar === "left" || floating);
  const activeLive = state.activeTabId ? state.live[state.activeTabId] : undefined;
  const activeItem = state.activeTabId ? library.items[state.activeTabId] : undefined;
  const address = activeLive?.url ?? (isTab(activeItem) ? activeItem.url : "");
  const [sitePanel, setSitePanel] = useState(false);
  const aside = useRef<HTMLElement>(null);
  useSpaceSwipe(aside, setup.layout.spaceSwitcher === "names");

  return (
    <aside
      ref={aside}
      className={`relative flex h-full w-[264px] shrink-0 flex-col bg-chrome ${floating ? "rounded-r-[14px] shadow-2xl ring-1 ring-line" : ""}`}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(null);
      }}
      onDragEnd={() => {
        setDrop(null);
        if (!floating) void act({ type: "dragTab", id: null });
      }}
    >
      <div className={`drag flex h-11 shrink-0 items-center justify-end gap-0.5 pr-2 ${macPad ? "pl-[84px]" : "pl-2"}`}>
        <IconButton label={t("nav.back")} disabled={!activeLive?.canGoBack} onClick={() => void act({ type: "nav", op: "back" })}>
          <ArrowLeft size={15} />
        </IconButton>
        <IconButton label={t("nav.forward")} disabled={!activeLive?.canGoForward} onClick={() => void act({ type: "nav", op: "forward" })}>
          <ArrowRight size={15} />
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
        <div className="no-drag mx-2 mb-2 flex h-9 shrink-0 items-center rounded-c bg-hover text-ink-2">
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

      {favorites !== "off" && (library.favorites.length > 0 || drop?.zone === "favorites") && (
        <div
          className={`mx-2 mb-1 shrink-0 ${favorites === "grid" ? "grid grid-cols-4 gap-1.5" : ""}`}
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
            e.preventDefault();
            if (drop?.zone !== "favorites") setDrop({ zone: "favorites", index: library.favorites.length });
          }}
          onDrop={onDrop}
        >
          {favorites === "grid"
            ? library.favorites.map((id, i) => {
                const item = library.items[id];
                if (!isTab(item)) return null;
                const live = state.live[id];
                const active = state.activeTabId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    draggable
                    title={item.rename || live?.title || item.title}
                    onDragStart={(e) => startTabDrag(e, id)}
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
                      setMenu({ id, y: e.clientY });
                    }}
                    className={`press grid h-11 place-items-center rounded-c ${active ? "bg-active shadow-[0_1px_2px_rgb(0_0_0/0.08)]" : "bg-hover hover:bg-active"} ${drop?.zone === "favorites" && drop.index === i ? "ring-2 ring-accent" : ""}`}
                  >
                    <Favicon src={live?.favicon ?? item.favicon} url={item.url} size={18} />
                  </button>
                );
              })
            : <ul>{library.favorites.map((id, i) => row(id, "favorites", i, 0))}</ul>}
        </div>
      )}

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
          <div className="row mt-1 flex items-center gap-1.5 px-2">
            <button type="button" onClick={() => setEditing(space)} className="no-drag flex min-w-0 flex-1 items-center gap-1.5 rounded-[6px] text-left font-semibold text-ink-2 hover:text-ink" aria-label={t("space.edit")}>
              {space.private ? <EyeOff size={14} aria-hidden className="shrink-0" /> : space.icon && <span aria-hidden>{space.icon}</span>}
              <span className="truncate">{space.name}</span>
            </button>
            <IconButton label={t("sidebar.newFolder")} onClick={() => void act({ type: "newFolder" }).then((r) => r.message && setRenaming(r.message))}>
              <FolderPlus size={14} />
            </IconButton>
          </div>
          {space.private && <p className="px-2 pb-1 text-[11.5px] leading-snug text-ink-3">{t("space.privateHint")}</p>}
          <div className="px-1">
            <AccountLine space={space} onMenu={(id, y) => setAccountMenu({ id, y })} />
          </div>

          <ul onDragOver={(e) => {
            if (!e.dataTransfer.types.includes(DRAG_TYPE) || space.pinned.length) return;
            e.preventDefault();
            setDrop({ zone: "pinned", index: 0 });
          }} onDrop={onDrop} className="min-h-2">
            {space.pinned.map((id, i) => row(id, "pinned", i, 0))}
            <li><DropLine show={drop?.zone === "pinned" && drop.index === space.pinned.length && !drop.folderId} /></li>
          </ul>

          <div className="mx-2 my-2 flex items-center gap-2">
            <div className="h-px flex-1 bg-line" />
            <span className="text-[11px] font-medium text-ink-3">{t("sidebar.today")}</span>
            <div className="h-px flex-1 bg-line" />
            {space.today.length > 0 && (
              <button type="button" onClick={() => void act({ type: "clearToday" })} className="rounded-[6px] px-1.5 text-[11px] text-ink-3 hover:bg-hover hover:text-ink">
                {t("sidebar.clear")}
              </button>
            )}
          </div>

          <button type="button" onClick={() => void act({ type: "newTab" })} className="row press flex w-full items-center gap-2 rounded-c px-2 text-ink-2 hover:bg-hover hover:text-ink">
            <Plus size={15} aria-hidden />
            {t("sidebar.newTab")}
          </button>
          <ul onDragOver={(e) => {
            if (!e.dataTransfer.types.includes(DRAG_TYPE) || space.today.length) return;
            e.preventDefault();
            setDrop({ zone: "today", index: 0 });
          }} onDrop={onDrop} className="min-h-8">
            {space.today.map((id, i) => row(id, "today", i, 0))}
            <li><DropLine show={drop?.zone === "today" && drop.index === space.today.length} /></li>
          </ul>
          {space.today.length === 0 && (
            <p className="px-2 pt-1 text-[12px] leading-snug text-ink-3">
              {setup.behavior.archiveAfterHours > 0 ? t("sidebar.emptyToday", { hours: setup.behavior.archiveAfterHours }) : t("sidebar.emptyTodayNever")}
            </p>
          )}
        </m.div>
        </AnimatePresence>
      </div>

      <UpdateNotice />
      <SpaceSwitcher onNew={() => setEditing("new")} />

      <AnimatePresence>
        {menu && <TabMenu key="menu" id={menu.id} y={menu.y} onClose={() => setMenu(null)} onRename={() => setRenaming(menu.id)} />}
        {accountMenu && <AccountMenu key="account" id={accountMenu.id} y={accountMenu.y} onClose={() => setAccountMenu(null)} />}
        {editing && <SpaceEditor key="editor" space={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      </AnimatePresence>
    </aside>
  );
}

function DropLine({ show }: { show: boolean }) {
  return <div aria-hidden className={`mx-2 h-0.5 rounded-full ${show ? "bg-accent" : "bg-transparent"}`} />;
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

function SpaceSwitcher({ onNew }: { onNew: () => void }) {
  const { library, setup, switchCause } = useApp();
  const chipMoves = switchCause !== undefined && Date.now() - switchCause.at < 800;
  const t = useT();
  const names = setup.layout.spaceSwitcher === "names";
  const focus = focusOn(library, new Date());
  const [over, setOver] = useState<string | null>(null);
  const move = (id: string, to: number) =>
    void act({ type: "moveSpace", id, to }).then(() => document.querySelector<HTMLElement>(`[data-space="${id}"]`)?.focus());
  return (
    <>
    <FocusBar />
    <div className="flex h-11 shrink-0 items-center gap-1 border-t border-line px-2">
      <div className={`flex min-w-0 flex-1 items-center gap-1 ${names ? "overflow-x-auto [scrollbar-width:none] [mask-image:linear-gradient(to_right,black_82%,transparent)] [&::-webkit-scrollbar]:hidden" : "flex-wrap"}`} role="tablist" aria-label="Spaces">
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
              aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
              title={`${s.name}\n${t("space.reorder")}`}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(SPACE_DRAG, s.id);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes(SPACE_DRAG)) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                setOver(s.id);
              }}
              onDragLeave={() => setOver((o) => (o === s.id ? null : o))}
              onDragEnd={() => setOver(null)}
              onDrop={(e) => {
                const id = e.dataTransfer.getData(SPACE_DRAG);
                setOver(null);
                if (!id || id === s.id) return;
                e.preventDefault();
                move(id, i);
              }}
              onKeyDown={(e) => {
                if (!e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
                e.preventDefault();
                move(s.id, i + (e.key === "ArrowLeft" ? -1 : 1));
              }}
              onClick={() => void act({ type: "switchSpace", id: s.id })}
              className={`press relative isolate flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-[8px] text-[12px] ${names ? "pl-1 pr-2.5" : "w-8"} ${active ? "font-semibold text-ink" : "text-ink-2 hover:bg-hover"} ${focus && focus.id !== s.id ? "opacity-35" : ""} ${over === s.id ? "ring-2 ring-accent" : ""}`}
            >
              {active && (
                <m.span
                  aria-hidden
                  layoutId="space-chip"
                  transition={chipMoves ? SPRING : { duration: 0 }}
                  className="absolute inset-0 -z-10 rounded-[8px] bg-active shadow-[0_1px_2px_rgb(0_0_0/0.08)]"
                />
              )}
              <span
                aria-hidden
                className={`relative grid size-[22px] shrink-0 place-items-center rounded-[6px] text-[12px] font-semibold ${active ? "" : "opacity-75"}`}
                style={{ background: `color-mix(in srgb, ${s.tint} ${active ? 34 : 22}%, transparent)`, color: `color-mix(in srgb, ${s.tint} 70%, var(--ink))` }}
              >
                {s.private ? "·" : s.icon || s.name.slice(0, 1).toUpperCase()}
              </span>
              {names && <span className="relative max-w-24 truncate">{s.name}</span>}
              {!names && <span className="sr-only">{s.name}</span>}
            </button>
          );
        })}
      </div>
      <DownloadsButton />
      <IconButton label={t("sidebar.newSpace")} onClick={onNew}>
        <Plus size={15} />
      </IconButton>
      <IconButton label={t("sidebar.settings")} onClick={() => void act({ type: "view", view: "settings" })}>
        <Settings2 size={15} />
      </IconButton>
    </div>
    </>
  );
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

/** Shows once anything has been downloaded: a ring while files are coming in, a list on click. */
function DownloadsButton() {
  const { downloads } = useApp();
  const t = useT();
  const [open, setOpen] = useState(false);
  if (!downloads.length) return null;
  const active = downloads.filter((d) => d.state === "progressing");
  const known = active.filter((d) => d.total > 0);
  const progress = known.length ? known.reduce((s, d) => s + d.received, 0) / known.reduce((s, d) => s + d.total, 0) : 0;
  return (
    <>
      <button
        type="button"
        aria-label={t("downloads.title")}
        aria-expanded={open}
        title={t("downloads.title")}
        onClick={() => setOpen((v) => !v)}
        className="press relative grid size-7 shrink-0 place-items-center rounded-[7px] text-ink-2 hover:bg-hover hover:text-ink"
      >
        <ArrowDownToLine size={15} />
        {active.length > 0 && (
          <svg className="pointer-events-none absolute inset-0 -rotate-90" viewBox="0 0 28 28" aria-hidden>
            <circle cx="14" cy="14" r="12" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" pathLength={1} strokeDasharray={`${Math.max(0.04, progress)} 1`} />
          </svg>
        )}
      </button>
      <AnimatePresence>
      {open && (
        <Popover key="downloads" onClose={() => setOpen(false)} anchor="bottom">
          <p className="px-2.5 pt-1.5 pb-1 text-[12px] font-semibold text-ink-3">{t("downloads.title")}</p>
          <ul className="max-h-72 overflow-y-auto">
            {downloads.map((d) => (
              <li key={d.id} className="flex items-center gap-2 rounded-[8px] px-2.5 py-1.5 hover:bg-hover">
                <button type="button" disabled={d.state !== "completed"} onClick={() => void act({ type: "download", id: d.id, op: "open" })} className="min-w-0 flex-1 text-left disabled:cursor-default" title={d.state === "completed" ? t("downloads.open") : undefined}>
                  <span className="block truncate text-[13px]">{d.name}</span>
                  <span className="block text-[11.5px] text-ink-3 tabular-nums">
                    {d.state === "progressing"
                      ? d.total > 0
                        ? `${formatBytes(d.received)} / ${formatBytes(d.total)}`
                        : formatBytes(d.received)
                      : d.state === "completed"
                        ? formatBytes(d.received)
                        : d.state === "cancelled"
                          ? t("downloads.cancelled")
                          : t("downloads.failed")}
                  </span>
                </button>
                {d.state === "progressing" ? (
                  <IconButton label={t("downloads.cancel")} onClick={() => void act({ type: "download", id: d.id, op: "cancel" })}>
                    <X size={14} />
                  </IconButton>
                ) : (
                  d.state === "completed" && (
                    <IconButton label={t("downloads.reveal")} onClick={() => void act({ type: "download", id: d.id, op: "reveal" })}>
                      <FolderOpenIcon />
                    </IconButton>
                  )
                )}
              </li>
            ))}
          </ul>
          <MenuItem onClick={() => void act({ type: "clearDownloads" })}>{t("downloads.clear")}</MenuItem>
        </Popover>
      )}
      </AnimatePresence>
    </>
  );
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

function FolderOpenIcon() {
  return <Folder size={14} />;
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
  const top = anchor === "point" && y !== undefined ? Math.min(y, window.innerHeight - 240) : undefined;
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

function TabMenu({ id, y, onClose, onRename }: { id: string; y: number; onClose: () => void; onRename: () => void }) {
  const { library, activeTabId, split } = useApp();
  const t = useT();
  const item = library.items[id];
  const space = activeSpace(library);
  if (!isTab(item)) return null;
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
  const save = () => {
    void act(space ? { type: "editSpace", id: space.id, name, icon, tint, account } : { type: "newSpace", name, icon, tint, account });
    if (space && !space.private) void act({ type: "spaceExtras", id: space.id, routes: routes.split(/[\n,]+/).map((r) => r.trim()).filter(Boolean), schedule, textSize });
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
        className="no-drag group mb-1 flex max-w-full items-center gap-1.5 rounded-full px-1 py-0.5 text-[11.5px] text-ink-3 hover:bg-hover hover:text-ink-2"
      >
        <GoogleG /> <span className="truncate">{account.email}</span>
        <ChevronDown size={11} aria-hidden className="shrink-0 opacity-0 group-hover:opacity-100" />
      </button>
    );
  }
  if (library.accounts.length < 2) return null;
  return (
    <button type="button" onClick={() => void act({ type: "account", op: "signIn", id: account.id })} className="no-drag press mb-1 ml-1 inline-flex h-6 items-center gap-1.5 rounded-full bg-hover px-2 text-[11.5px] font-medium text-ink-2 hover:text-ink">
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
