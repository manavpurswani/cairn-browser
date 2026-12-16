/**
 * What Cairn remembers about a page, from inside it: text you type into its fields (so a crash
 * or a closed tab doesn't lose it) and how far down you've read. Runs in each tab's top frame,
 * in the preload's isolated world: the page can't see or call it, and only real typing
 * (isTrusted) counts. Never passwords, card numbers or codes (fieldAllowed), and the main
 * process drops everything from private spaces.
 */
import { ipcRenderer } from "electron";
import { fieldAllowed, worthKeeping } from "../shared/drafts";

const EDITABLE = '[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"]';

/** The outermost editable area an element sits in (rich-text editors nest them). */
function editingHost(el: Element): HTMLElement | null {
  let host: HTMLElement | null = null;
  for (let n: Element | null = el; n; n = n.parentElement) if (n instanceof HTMLElement && n.isContentEditable && n.matches(EDITABLE)) host = n;
  return host;
}

/** How to find the field again; kept in step with LOCATE_JS in src/main/page-scripts.ts. */
function describe(el: HTMLElement, frameIndex: number | null): string | null {
  if (frameIndex !== null) return `iframe@${frameIndex}`;
  const tag = el.tagName.toLowerCase();
  if (el.id && !/\d{4,}|[:{]/.test(el.id)) return `#${CSS.escape(el.id)}`;
  const name = el.getAttribute("name");
  if (name && (tag === "input" || tag === "textarea")) return `${tag}[name="${CSS.escape(name)}"]`;
  if (el.isContentEditable) {
    const all = [...document.querySelectorAll(EDITABLE)].filter((e) => !e.parentElement?.closest(EDITABLE));
    const i = all.indexOf(el);
    return i >= 0 ? `ce@${i}` : null;
  }
  const i = [...document.querySelectorAll(tag)].indexOf(el);
  return i >= 0 ? `${tag}@${i}` : null;
}

function labelOf(el: HTMLElement): string {
  const doc = el.ownerDocument;
  const byId = el.id ? doc.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent : null;
  return (el.getAttribute("aria-label") || byId || el.closest("label")?.textContent || el.getAttribute("placeholder") || el.getAttribute("name") || "").replace(/\s+/g, " ").trim().slice(0, 80);
}

function textOf(el: HTMLElement): string {
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : el.innerText;
}

/** Typing not yet reported, by field: sent after a short pause, or at once when the page goes away. */
const pending = new Map<string, { timer: ReturnType<typeof setTimeout>; send: () => void }>();

function flush(): void {
  for (const { timer, send } of pending.values()) {
    clearTimeout(timer);
    send();
  }
  pending.clear();
}

function onInput(e: Event, frameIndex: number | null): void {
  if (!e.isTrusted) return;
  const target = e.target as HTMLElement | null;
  if (!target || !(target instanceof HTMLElement)) return;
  const el = frameIndex !== null ? (target.ownerDocument.body as HTMLElement) : target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement ? target : editingHost(target);
  if (!el) return;
  const info = {
    tag: el.tagName,
    type: el instanceof HTMLInputElement ? el.type : undefined,
    name: el.getAttribute("name") ?? undefined,
    id: el.id || undefined,
    autocomplete: el.getAttribute("autocomplete") ?? undefined,
    label: labelOf(el),
    editable: frameIndex !== null || el.isContentEditable,
  };
  if (!fieldAllowed(info)) return;
  const field = describe(el, frameIndex);
  if (!field) return;
  clearTimeout(pending.get(field)?.timer);
  const send = (): void => {
    pending.delete(field);
    const text = textOf(el);
    ipcRenderer.send("cairn:draft", { field, label: info.label, text: worthKeeping(text) ? text : "" });
  };
  pending.set(field, { timer: setTimeout(send, 700), send });
}

/** A form sent: what was typed in it has gone where it was going. */
function onSubmit(e: Event): void {
  const form = e.target;
  if (!(form instanceof HTMLFormElement)) return;
  const fields: string[] = [];
  for (const el of form.querySelectorAll("input, textarea")) {
    const f = describe(el as HTMLElement, null);
    if (f) fields.push(f);
  }
  if (fields.length) ipcRenderer.send("cairn:draft-sent", fields);
}

let scrollTimer: ReturnType<typeof setTimeout> | null = null;
function onScroll(): void {
  if (scrollTimer) return;
  scrollTimer = setTimeout(() => {
    scrollTimer = null;
    const root = document.scrollingElement ?? document.documentElement;
    ipcRenderer.send("cairn:scroll", { y: Math.round(window.scrollY), max: Math.max(0, root.scrollHeight - window.innerHeight), view: window.innerHeight });
  }, 800);
}

// Closing a tab asks first, so what you typed in the last moment isn't lost (Cairn waits a
// moment for the answer). Answered in every top frame, so pages that keep nothing don't hold it up.
if (window.top === window) {
  ipcRenderer.on("cairn:flush", () => {
    flush();
    ipcRenderer.send("cairn:flushed");
  });
}

// Web pages only: never extension pages, Cairn's own UI or files.
if (window.top === window && /^https?:$/.test(location.protocol)) {
  // Leaving the page (reload, a link, going back) or the field: report now, not after the pause.
  window.addEventListener("pagehide", flush);
  document.addEventListener("focusout", flush, true);
  document.addEventListener("input", (e) => onInput(e, null), true);
  document.addEventListener("submit", onSubmit, true);
  window.addEventListener("scroll", onScroll, { passive: true });
  // Rich-text editors that live in a frame of the page's own site (many school and forum
  // editors do): their typing doesn't reach this document, so listen in the frame too.
  const frames = new WeakSet<Document>();
  document.addEventListener(
    "focusin",
    (e) => {
      if (!(e.target instanceof HTMLIFrameElement)) return;
      const frame = e.target;
      let doc: Document | null = null;
      try {
        doc = frame.contentDocument;
      } catch {
        return;
      }
      if (!doc || frames.has(doc)) return;
      frames.add(doc);
      doc.addEventListener("input", (ev) => onInput(ev, [...document.querySelectorAll("iframe")].indexOf(frame)), true);
    },
    true,
  );
}
