/**
 * The notebook: a panel that floats over the page (its own view, so the page stays live
 * underneath). It edits a local copy of the notebook and saves it back a moment after you stop
 * typing; when Cairn adds to it (a quote, a capture, a point in a video) the copy reloads.
 */
import { AnimatePresence, m } from "framer-motion";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Blend, Camera, Check, ChevronDown, Clock, ExternalLink, GripHorizontal, MoreHorizontal, NotebookPen, Plus, Quote, Trash2, X } from "lucide-react";
import type { Block, Notebook, NotePage } from "../../../shared/notes";
import { clock } from "../../../shared/pages";
import { POP } from "../motion";
import { act, hostOf, useApp, useT } from "../use-cairn";

const newId = (): string => `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const SAVE_AFTER = 500;
const isMac = navigator.platform.toLowerCase().includes("mac");

export function NotesPanel() {
  const { notes } = useApp();
  const t = useT();
  const [book, setBook] = useState<Notebook | null>(notes.book);
  const [pageId, setPageId] = useState<string | null>(notes.book?.pages[0]?.id ?? null);
  const [menu, setMenu] = useState<"books" | "more" | null>(null);
  const [see, setSee] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const pending = useRef<Notebook | null>(null);

  // Take Cairn's copy when it's a different notebook, or Cairn changed this one.
  const seen = useRef({ id: notes.book?.id, rev: notes.rev });
  useEffect(() => {
    const next = notes.book;
    if (seen.current.id === next?.id && seen.current.rev === notes.rev) return;
    const sameBook = seen.current.id === next?.id;
    seen.current = { id: next?.id, rev: notes.rev };
    pending.current = null;
    setBook(next);
    setPageId((p) => (sameBook && next?.pages.some((pg) => pg.id === p) ? p : (next?.pages[0]?.id ?? null)));
  }, [notes.book, notes.rev]);

  const flush = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    const b = pending.current;
    pending.current = null;
    if (b) void act({ type: "notes", op: "save", book: b });
  }, []);
  useEffect(() => {
    window.addEventListener("blur", flush);
    window.addEventListener("beforeunload", flush);
    return () => {
      window.removeEventListener("blur", flush);
      window.removeEventListener("beforeunload", flush);
    };
  }, [flush]);

  const change = useCallback(
    (fn: (b: Notebook) => Notebook) => {
      setBook((prev) => {
        if (!prev) return prev;
        const next = { ...fn(prev), updated: Date.now() };
        pending.current = next;
        if (timer.current) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(flush, SAVE_AFTER);
        return next;
      });
    },
    [flush],
  );

  // Hold Alt (Option) to look through the panel at the page.
  useEffect(() => {
    const down = (e: KeyboardEvent) => e.key === "Alt" && setSee(true);
    const up = (e: KeyboardEvent) => e.key === "Alt" && setSee(false);
    const off = () => setSee(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", off);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", off);
    };
  }, []);

  const page = book?.pages.find((p) => p.id === pageId) ?? book?.pages[0] ?? null;
  const setPage = (fn: (p: NotePage) => NotePage) =>
    change((b) => ({
      ...b,
      pages: b.pages.map((p) => (p.id === page?.id ? fn(p) : p)),
    }));
  const setBlocks = (fn: (blocks: Block[]) => Block[]) => setPage((p) => ({ ...p, blocks: fn(p.blocks) }));

  const addPage = () => {
    const p: NotePage = {
      id: newId(),
      title: "",
      blocks: [{ id: newId(), type: "text", text: "" }],
    };
    change((b) => ({ ...b, pages: [...b.pages, p] }));
    setPageId(p.id);
    setFocusId(p.blocks[0].id);
  };
  const deletePage = (id: string) => {
    if (!book || book.pages.length < 2) return;
    const i = book.pages.findIndex((p) => p.id === id);
    const rest = book.pages.filter((p) => p.id !== id);
    change((b) => ({ ...b, pages: b.pages.filter((p) => p.id !== id) }));
    setPageId(rest[Math.max(0, i - 1)]?.id ?? null);
  };

  const opacity = see ? 0.12 : notes.opacity;
  const scopeLabel = !book
    ? t("notes.title")
    : book.scope.kind === "page"
      ? book.title || notes.pageTitle || hostOf(book.scope.url)
      : book.scope.kind === "space"
        ? t("notes.forSpace", { space: notes.spaceName })
        : book.title || t("notes.free");

  return (
    <m.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
      className="relative flex h-screen flex-col overflow-hidden rounded-[14px] text-ink ring-1 ring-line"
      style={{
        background: `color-mix(in oklab, var(--surface) ${Math.round(opacity * 100)}%, transparent)`,
      }}
    >
      <Header label={scopeLabel} menu={menu} setMenu={setMenu} book={book} onFlush={flush} />
      {book && (
        <PageTabs
          pages={book.pages}
          current={page?.id ?? null}
          onPick={(id) => setPageId(id)}
          onAdd={addPage}
          onRename={(id, title) =>
            change((b) => ({
              ...b,
              pages: b.pages.map((p) => (p.id === id ? { ...p, title } : p)),
            }))
          }
          onDelete={deletePage}
        />
      )}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-2 pb-4 select-text">
        {page ? <Blocks page={page} setBlocks={setBlocks} focusId={focusId} onFocused={() => setFocusId(null)} setFocusId={setFocusId} /> : <p className="px-1 py-6 text-[13px] text-ink-3">{t("notes.empty")}</p>}
      </div>
      <Footer />
      <SeeThrough />
      <Resize />
    </m.div>
  );
}

/** A pointer drag that reports how far it moved since the last step (screen pixels, since the panel moves under it). */
function useDrag(onStep: (dx: number, dy: number) => void) {
  const last = useRef<{ x: number; y: number } | null>(null);
  return {
    onPointerDown: (e: ReactPointerEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("button,input,textarea")) return;
      last.current = { x: e.screenX, y: e.screenY };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: ReactPointerEvent) => {
      const l = last.current;
      if (!l) return;
      const dx = e.screenX - l.x;
      const dy = e.screenY - l.y;
      if (!dx && !dy) return;
      last.current = { x: e.screenX, y: e.screenY };
      onStep(dx, dy);
    },
    onPointerUp: () => {
      last.current = null;
    },
    onPointerCancel: () => {
      last.current = null;
    },
  };
}

function Header({ label, menu, setMenu, book, onFlush }: { label: string; menu: "books" | "more" | null; setMenu: (m: "books" | "more" | null) => void; book: Notebook | null; onFlush: () => void }) {
  const t = useT();
  const { notes } = useApp();
  const drag = useDrag((dx, dy) => void act({ type: "notes", op: "move", dx, dy }));
  return (
    <div {...drag} title={t("notes.move")} className="relative flex h-10 shrink-0 cursor-grab items-center gap-1 border-b border-line px-2 active:cursor-grabbing">
      <button
        type="button"
        onClick={() => setMenu(menu === "books" ? null : "books")}
        className="press flex h-7 min-w-0 items-center gap-1.5 rounded-[8px] px-2 text-[13px] font-semibold hover:bg-hover"
        aria-haspopup="menu"
        aria-expanded={menu === "books"}
      >
        <NotebookPen size={14} aria-hidden className="shrink-0 text-ink-2" />
        <span className="truncate">{label}</span>
        <ChevronDown size={13} aria-hidden className="shrink-0 text-ink-3" />
      </button>
      <div className="flex-1" />
      <IconButton label={t("notes.capture")} onClick={() => void act({ type: "notes", op: "capture" })}>
        <Camera size={15} />
      </IconButton>
      {notes.video && (
        <IconButton label={t("notes.time")} onClick={() => void act({ type: "notes", op: "time" })}>
          <Clock size={15} />
        </IconButton>
      )}
      <IconButton label={t("notes.more")} onClick={() => setMenu(menu === "more" ? null : "more")}>
        <MoreHorizontal size={15} />
      </IconButton>
      <IconButton
        label={t("notes.close")}
        onClick={() => {
          onFlush();
          void act({ type: "notes", op: "close" });
        }}
      >
        <X size={15} />
      </IconButton>
      <AnimatePresence>
        {menu === "books" && (
          <Menu onClose={() => setMenu(null)} align="left">
            <BookList onDone={() => setMenu(null)} onFlush={onFlush} />
          </Menu>
        )}
        {menu === "more" && book && (
          <Menu onClose={() => setMenu(null)} align="right">
            <MoreMenu book={book} onDone={() => setMenu(null)} onFlush={onFlush} />
          </Menu>
        )}
      </AnimatePresence>
    </div>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick} className="press grid size-7 shrink-0 place-items-center rounded-[8px] text-ink-2 hover:bg-hover hover:text-ink">
      {children}
    </button>
  );
}

function Menu({ onClose, align, children }: { onClose: () => void; align: "left" | "right"; children: ReactNode }) {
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
  return (
    <m.div
      ref={ref}
      role="menu"
      {...POP}
      style={{ transformOrigin: align === "left" ? "0% 0%" : "100% 0%" }}
      className={`absolute top-9 z-30 max-h-[min(360px,calc(100vh-56px))] w-[min(280px,calc(100vw-16px))] cursor-default overflow-y-auto rounded-[12px] bg-surface p-1 text-[13px] shadow-xl ring-1 ring-line ${align === "left" ? "left-2" : "right-2"}`}
    >
      {children}
    </m.div>
  );
}

function Item({ onClick, children, danger, active }: { onClick: () => void; children: ReactNode; danger?: boolean; active?: boolean }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`flex min-h-8 w-full items-center gap-2 rounded-[8px] px-2.5 py-1 text-left hover:bg-hover ${danger ? "text-[#c0392b]" : ""} ${active ? "bg-hover" : ""}`}
    >
      {children}
    </button>
  );
}

function BookList({ onDone, onFlush }: { onDone: () => void; onFlush: () => void }) {
  const { notes } = useApp();
  const t = useT();
  const go = (fn: () => void) => () => {
    onFlush();
    fn();
    onDone();
  };
  const current = notes.book?.id;
  return (
    <>
      {notes.scope?.kind === "page" && (
        <Item onClick={go(() => void act({ type: "notes", op: "follow" }))} active={!notes.pinned}>
          <span className="truncate">{t("notes.forPage")}</span>
          <span className="ml-auto truncate text-[12px] text-ink-3">{hostOf(notes.scope.url)}</span>
        </Item>
      )}
      <Item onClick={go(() => void act({ type: "notes", op: "space" }))}>{t("notes.forSpace", { space: notes.spaceName })}</Item>
      <Item onClick={go(() => void act({ type: "notes", op: "new" }))}>
        <Plus size={14} aria-hidden className="text-ink-2" /> {t("notes.newFree")}
      </Item>
      {notes.list.length > 0 && <div className="mx-2 my-1 h-px bg-line" />}
      {notes.list.length > 0 && <p className="px-2.5 pt-1 pb-0.5 text-[11px] font-medium text-ink-3">{t("notes.all")}</p>}
      {notes.list.map((b) => (
        <Item key={b.id} onClick={go(() => void act({ type: "notes", op: "show", id: b.id }))} active={b.id === current}>
          <span className="min-w-0 flex-1">
            <span className="block truncate">{b.title || t("notes.untitled")}</span>
            {b.preview && <span className="block truncate text-[12px] text-ink-3">{b.preview}</span>}
          </span>
          {b.id === current && <Check size={14} aria-hidden className="shrink-0 text-accent" />}
        </Item>
      ))}
    </>
  );
}

function MoreMenu({ book, onDone, onFlush }: { book: Notebook; onDone: () => void; onFlush: () => void }) {
  const t = useT();
  const go = (fn: () => void) => () => {
    onFlush();
    fn();
    onDone();
  };
  return (
    <>
      <Item onClick={go(() => void act({ type: "notes", op: "copy", id: book.id }))}>{t("notes.copyMd")}</Item>
      <Item onClick={go(() => void act({ type: "notes", op: "exportMd", id: book.id }))}>{t("notes.exportMd")}</Item>
      <Item onClick={go(() => void act({ type: "notes", op: "exportPdf", id: book.id }))}>{t("notes.exportPdf")}</Item>
      <div className="mx-2 my-1 h-px bg-line" />
      <Item danger onClick={go(() => void act({ type: "notes", op: "delete", id: book.id }))}>
        <Trash2 size={14} aria-hidden /> {t("notes.delete")}
      </Item>
    </>
  );
}

function PageTabs({
  pages,
  current,
  onPick,
  onAdd,
  onRename,
  onDelete,
}: {
  pages: NotePage[];
  current: string | null;
  onPick: (id: string) => void;
  onAdd: () => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
}) {
  const t = useT();
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <div role="tablist" className="flex h-9 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-line px-2" style={{ scrollbarWidth: "none" }}>
      {pages.map((p, i) => {
        const on = p.id === current;
        const name = p.title || (pages.length > 1 ? `${t("notes.untitled")} ${i + 1}` : t("notes.untitled"));
        return editing === p.id ? (
          <input
            key={p.id}
            autoFocus
            defaultValue={p.title}
            placeholder={t("notes.pageTitle")}
            maxLength={120}
            onBlur={(e) => {
              onRename(p.id, e.target.value.trim());
              setEditing(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              if (e.key === "Escape") setEditing(null);
            }}
            className="h-6 w-28 shrink-0 rounded-[6px] bg-hover px-1.5 text-[12px] outline-none ring-1 ring-accent"
          />
        ) : (
          <div key={p.id} className={`group flex h-6 shrink-0 items-center rounded-[6px] ${on ? "bg-active text-ink shadow-sm" : "text-ink-2 hover:bg-hover"}`}>
            <button type="button" role="tab" aria-selected={on} onClick={() => onPick(p.id)} onDoubleClick={() => setEditing(p.id)} className="max-w-[9rem] truncate px-2 text-[12px] font-medium">
              {name}
            </button>
            {on && pages.length > 1 && (
              <button
                type="button"
                aria-label={t("notes.deletePage")}
                title={t("notes.deletePage")}
                onClick={() => onDelete(p.id)}
                className="mr-1 grid size-4 place-items-center rounded-[4px] text-ink-3 opacity-0 group-hover:opacity-100 hover:bg-hover hover:text-ink"
              >
                <X size={11} />
              </button>
            )}
          </div>
        );
      })}
      <button type="button" aria-label={t("notes.newPage")} title={t("notes.newPage")} onClick={onAdd} className="press grid size-6 shrink-0 place-items-center rounded-[6px] text-ink-3 hover:bg-hover hover:text-ink">
        <Plus size={13} />
      </button>
    </div>
  );
}

/** A textarea that grows with what's in it. */
function Grow({
  value,
  onChange,
  className,
  placeholder,
  onKeyDown,
  refFn,
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  className: string;
  placeholder?: string;
  onKeyDown?: (e: ReactKeyboardEvent<HTMLTextAreaElement>) => void;
  refFn?: (el: HTMLTextAreaElement | null) => void;
  ariaLabel?: string;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={(el) => {
        ref.current = el;
        refFn?.(el);
      }}
      rows={1}
      value={value}
      placeholder={placeholder}
      aria-label={ariaLabel}
      spellCheck
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      className={`block w-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-ink-3 ${className}`}
    />
  );
}

function Blocks({
  page,
  setBlocks,
  focusId,
  onFocused,
  setFocusId,
}: {
  page: NotePage;
  setBlocks: (fn: (b: Block[]) => Block[]) => void;
  focusId: string | null;
  onFocused: () => void;
  setFocusId: (id: string) => void;
}) {
  const t = useT();
  const refs = useRef(new Map<string, HTMLTextAreaElement>());
  const caretEnd = useRef(true);
  useEffect(() => {
    if (!focusId) return;
    const el = refs.current.get(focusId);
    if (!el) return;
    el.focus();
    const at = caretEnd.current ? el.value.length : 0;
    el.setSelectionRange(at, at);
    caretEnd.current = true;
    onFocused();
  }, [focusId, onFocused]);

  const blocks = page.blocks.length ? page.blocks : null;
  const update = (id: string, patch: Partial<Block>) => setBlocks((bs) => bs.map((b) => (b.id === id ? ({ ...b, ...patch } as Block) : b)));
  const insertAfter = (id: string | null, block: Block) => {
    setBlocks((bs) => {
      if (!id) return [...bs, block];
      const i = bs.findIndex((b) => b.id === id);
      return [...bs.slice(0, i + 1), block, ...bs.slice(i + 1)];
    });
    caretEnd.current = false;
    setFocusId(block.id);
  };
  const remove = (id: string) => {
    const i = page.blocks.findIndex((b) => b.id === id);
    const prev = page.blocks
      .slice(0, i)
      .reverse()
      .find((b) => b.type === "text" || b.type === "h" || b.type === "todo" || b.type === "time");
    setBlocks((bs) => bs.filter((b) => b.id !== id));
    if (prev) setFocusId(prev.id);
  };

  /** Typing in a line: "# " makes it a heading, "[] " a to-do; Enter starts the next line; Backspace on an empty line removes it. */
  const keys = (b: Block) => (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      const rest = el.value.slice(el.selectionEnd);
      const head = el.value.slice(0, el.selectionStart);
      if (b.type === "todo" && !el.value) {
        update(b.id, { type: "text" } as Partial<Block>);
        return;
      }
      if (rest) update(b.id, { text: head } as Partial<Block>);
      const next: Block = b.type === "todo" ? { id: newId(), type: "todo", text: rest, done: false } : { id: newId(), type: "text", text: rest };
      insertAfter(b.id, next);
      return;
    }
    if (e.key === "Backspace" && el.selectionStart === 0 && el.selectionEnd === 0) {
      if (b.type === "h" || b.type === "todo") {
        e.preventDefault();
        update(b.id, { type: "text" } as Partial<Block>);
        return;
      }
      if (!el.value && page.blocks.length > 1) {
        e.preventDefault();
        remove(b.id);
      }
      return;
    }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      const atEdge = e.key === "ArrowUp" ? el.selectionStart === 0 : el.selectionEnd === el.value.length;
      if (!atEdge) return;
      const order = page.blocks.filter((x) => refs.current.has(x.id));
      const i = order.findIndex((x) => x.id === b.id);
      const to = order[i + (e.key === "ArrowUp" ? -1 : 1)];
      if (to) {
        e.preventDefault();
        caretEnd.current = e.key === "ArrowUp";
        setFocusId(to.id);
      }
    }
  };
  const typed = (b: Block) => (v: string) => {
    if (b.type === "text" && /^#{1,3} /.test(v))
      return update(b.id, {
        type: "h",
        text: v.replace(/^#{1,3} /, ""),
      } as Partial<Block>);
    if (b.type === "text" && /^\[ ?\] /.test(v))
      return update(b.id, {
        type: "todo",
        text: v.replace(/^\[ ?\] /, ""),
        done: false,
      } as Partial<Block>);
    update(b.id, { text: v } as Partial<Block>);
  };
  const reg = (id: string) => (el: HTMLTextAreaElement | null) => {
    if (el) refs.current.set(id, el);
    else refs.current.delete(id);
  };

  if (!blocks) {
    return (
      <button type="button" onClick={() => insertAfter(null, { id: newId(), type: "text", text: "" })} className="w-full px-1 py-2 text-left text-[14px] text-ink-3">
        {t("notes.placeholder")}
      </button>
    );
  }
  const only = blocks.length === 1 && blocks[0].type === "text" && !blocks[0].text;
  return (
    <div className="flex flex-col gap-0.5">
      {blocks.map((b) => (
        <div key={b.id} className="group relative">
          {b.type === "text" && (
            <Grow refFn={reg(b.id)} value={b.text} onChange={typed(b)} onKeyDown={keys(b)} placeholder={only ? t("notes.placeholder") : undefined} className="px-1 py-[3px] text-[14px] leading-[1.5]" />
          )}
          {b.type === "h" && <Grow refFn={reg(b.id)} value={b.text} onChange={typed(b)} onKeyDown={keys(b)} className="px-1 pt-2.5 pb-1 font-display text-[17px] font-semibold leading-[1.3] tracking-[-0.01em]" />}
          {b.type === "todo" && (
            <div className="flex items-start gap-2 px-1">
              <button
                type="button"
                role="checkbox"
                aria-checked={b.done}
                aria-label={b.text || t("notes.untitled")}
                onClick={() => update(b.id, { done: !b.done } as Partial<Block>)}
                className={`mt-[5px] grid size-[15px] shrink-0 place-items-center rounded-[4px] ring-1 ${b.done ? "bg-accent text-on-accent ring-accent" : "ring-ink-3 hover:ring-ink-2"}`}
              >
                {b.done && <Check size={11} strokeWidth={3} aria-hidden />}
              </button>
              <Grow refFn={reg(b.id)} value={b.text} onChange={typed(b)} onKeyDown={keys(b)} className={`py-[3px] text-[14px] leading-[1.5] ${b.done ? "text-ink-3 line-through" : ""}`} />
            </div>
          )}
          {b.type === "quote" && (
            <figure className="my-1 flex gap-2 rounded-[8px] bg-hover py-1.5 pr-2 pl-2">
              <Quote size={13} aria-hidden className="mt-[3px] shrink-0 text-accent" />
              <div className="min-w-0 flex-1">
                <blockquote className="text-[13.5px] leading-[1.5] whitespace-pre-wrap text-ink">{b.text}</blockquote>
                <button type="button" onClick={() => void act({ type: "notes", op: "jump", url: b.url })} className="mt-1 inline-flex max-w-full items-center gap-1 truncate text-[12px] text-ink-3 hover:text-accent">
                  <ExternalLink size={11} aria-hidden className="shrink-0" />
                  <span className="truncate">{hostOf(b.url)}</span>
                </button>
              </div>
            </figure>
          )}
          {b.type === "image" && <img src={`cairn://files/capture/${encodeURIComponent(b.capture)}`} alt="" draggable={false} className="my-1 w-full rounded-[8px] ring-1 ring-line" />}
          {b.type === "time" && (
            <div className="flex items-start gap-2 px-1">
              <button
                type="button"
                onClick={() => void act({ type: "notes", op: "jump", url: b.url, t: b.t })}
                className="press mt-[3px] inline-flex h-[22px] shrink-0 items-center gap-1 rounded-[6px] bg-hover px-1.5 font-mono text-[12px] tabular-nums text-accent hover:bg-active"
              >
                <Clock size={11} aria-hidden /> {clock(b.t)}
              </button>
              <Grow refFn={reg(b.id)} value={b.text} onChange={(v) => update(b.id, { text: v } as Partial<Block>)} onKeyDown={keys(b)} className="py-[3px] text-[14px] leading-[1.5]" />
            </div>
          )}
          {(b.type === "quote" || b.type === "image") && (
            <button
              type="button"
              aria-label={t("notes.remove")}
              title={t("notes.remove")}
              onClick={() => remove(b.id)}
              className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-[6px] bg-surface text-ink-3 opacity-0 shadow-sm ring-1 ring-line group-hover:opacity-100 hover:text-ink"
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      ))}
      {/* Click below the last line to keep writing. */}
      <button
        type="button"
        tabIndex={-1}
        aria-hidden
        onClick={() => {
          const last = blocks[blocks.length - 1];
          if (last.type === "text" && !last.text) setFocusId(last.id);
          else insertAfter(last.id, { id: newId(), type: "text", text: "" });
        }}
        className="h-16 w-full cursor-text"
      />
    </div>
  );
}

function Footer() {
  const { notes } = useApp();
  const t = useT();
  if (!notes.pinned || notes.scope?.kind !== "page") return null;
  return (
    <button
      type="button"
      onClick={() => void act({ type: "notes", op: "follow" })}
      className="mx-2 mb-2 flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-[8px] bg-hover text-[12px] font-medium text-ink-2 hover:bg-active hover:text-ink"
    >
      {t("notes.follow")}
    </button>
  );
}

/** How see-through the panel is, always at hand along its bottom edge (beside the resize corner). */
function SeeThrough() {
  const t = useT();
  const { notes } = useApp();
  const hint = t("notes.hold", { key: isMac ? "⌥" : "Alt" });
  return (
    <div className="flex h-8 shrink-0 items-center gap-2 border-t border-line pr-7 pl-3 text-ink-3" title={hint}>
      <Blend size={13} aria-hidden />
      <input
        type="range"
        min={35}
        max={100}
        step={1}
        defaultValue={Math.round(notes.opacity * 100)}
        onChange={(e) => void act({ type: "notes", op: "opacity", value: Number(e.target.value) / 100 })}
        className="h-1 min-w-0 flex-1 accent-[var(--accent)]"
        aria-label={t("notes.opacity")}
        aria-describedby="notes-see-through-hint"
      />
      <span className="w-8 text-right text-[11px] tabular-nums">{Math.round(notes.opacity * 100)}%</span>
      <span id="notes-see-through-hint" className="sr-only">
        {hint}
      </span>
    </div>
  );
}

function Resize() {
  const t = useT();
  const drag = useDrag((dx, dy) => void act({ type: "notes", op: "resize", dx, dy }));
  return (
    <div {...drag} title={t("notes.resize")} aria-hidden className="absolute right-0 bottom-0 grid size-5 cursor-nwse-resize place-items-center text-ink-3">
      <GripHorizontal size={11} className="-rotate-45" />
    </div>
  );
}
