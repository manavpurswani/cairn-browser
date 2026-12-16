/**
 * The notebook: notes that float over a page while you read it. Each notebook belongs to a
 * page (it comes back when you open that page again), to a space, or to nothing in particular,
 * and holds a few pages of blocks: text, headings, to-dos, quotes that link back to the
 * passage, pictures from Capture, and points in a video.
 */
import { clock } from "./pages";

export type Block =
  | { id: string; type: "text"; text: string }
  | { id: string; type: "h"; text: string }
  | { id: string; type: "todo"; text: string; done: boolean }
  /** A passage from a page; url opens the page at it. */
  | { id: string; type: "quote"; text: string; url: string }
  /** A capture from the Library (its file name). */
  | { id: string; type: "image"; capture: string }
  /** A point in a video: t seconds into the video at url, with a note. */
  | { id: string; type: "time"; t: number; url: string; text: string };

export type BlockType = Block["type"];

export interface NotePage {
  id: string;
  title: string;
  blocks: Block[];
}

export type NoteScope = { kind: "page"; key: string; url: string } | { kind: "space"; spaceId: string } | { kind: "free" };

export interface Notebook {
  id: string;
  title: string;
  scope: NoteScope;
  pages: NotePage[];
  /** ms since 1970. */
  created: number;
  updated: number;
}

export interface NoteSummary {
  id: string;
  title: string;
  scope: NoteScope;
  pages: number;
  updated: number;
  /** The first words, for the list. */
  preview: string;
}

export const LIMITS = { books: 1000, pages: 40, blocks: 3000, text: 20_000 } as const;

const str = (v: unknown, max: number): string | null => (typeof v === "string" ? v.slice(0, max) : null);
const id = (v: unknown): string | null => (typeof v === "string" && /^[\w-]{1,64}$/.test(v) ? v : null);

export function newNoteId(): string {
  return `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function readBlock(raw: unknown): Block | null {
  if (!raw || typeof raw !== "object") return null;
  const b = raw as Record<string, unknown>;
  const bid = id(b.id);
  if (!bid) return null;
  const text = str(b.text, LIMITS.text) ?? "";
  switch (b.type) {
    case "text":
    case "h":
      return { id: bid, type: b.type, text };
    case "todo":
      return { id: bid, type: "todo", text, done: b.done === true };
    case "quote": {
      const url = str(b.url, 4000);
      return url && /^https?:\/\//i.test(url) ? { id: bid, type: "quote", text, url } : null;
    }
    case "image": {
      const capture = str(b.capture, 200);
      return capture && !/[/\\]/.test(capture) ? { id: bid, type: "image", capture } : null;
    }
    case "time": {
      const url = str(b.url, 4000);
      const t = typeof b.t === "number" && Number.isFinite(b.t) && b.t >= 0 ? Math.floor(b.t) : null;
      return url && /^https?:\/\//i.test(url) && t !== null ? { id: bid, type: "time", t, url, text } : null;
    }
    default:
      return null;
  }
}

function readScope(raw: unknown): NoteScope | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  if (s.kind === "free") return { kind: "free" };
  if (s.kind === "space") return id(s.spaceId) ? { kind: "space", spaceId: s.spaceId as string } : null;
  if (s.kind === "page") {
    const key = str(s.key, 4000);
    const url = str(s.url, 4000);
    return key && url && /^https?:\/\//i.test(url) ? { kind: "page", key, url } : null;
  }
  return null;
}

/** One notebook as the notes surface sends it: anything malformed is dropped. */
export function readNotebook(raw: unknown): Notebook | null {
  if (!raw || typeof raw !== "object") return null;
  const n = raw as Record<string, unknown>;
  const bid = id(n.id);
  const scope = readScope(n.scope);
  if (!bid || !scope || !Array.isArray(n.pages)) return null;
  const pages: NotePage[] = [];
  let blocks = 0;
  for (const p of n.pages.slice(0, LIMITS.pages)) {
    if (!p || typeof p !== "object") continue;
    const page = p as Record<string, unknown>;
    const pid = id(page.id);
    if (!pid || !Array.isArray(page.blocks)) continue;
    const list: Block[] = [];
    for (const b of page.blocks) {
      if (blocks >= LIMITS.blocks) break;
      const block = readBlock(b);
      if (block) {
        list.push(block);
        blocks++;
      }
    }
    pages.push({ id: pid, title: str(page.title, 120) ?? "", blocks: list });
  }
  if (!pages.length) return null;
  const now = Date.now();
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : now);
  return { id: bid, title: str(n.title, 200) ?? "", scope, pages, created: num(n.created), updated: num(n.updated) };
}

export function readNotes(raw: unknown): Notebook[] {
  const list = raw && typeof raw === "object" && Array.isArray((raw as { books?: unknown }).books) ? (raw as { books: unknown[] }).books : [];
  const seen = new Set<string>();
  const out: Notebook[] = [];
  for (const b of list) {
    const book = readNotebook(b);
    if (!book || seen.has(book.id)) continue;
    seen.add(book.id);
    out.push(book);
    if (out.length >= LIMITS.books) break;
  }
  return out;
}

/** A fresh notebook with one empty page. */
export function blankNotebook(scope: NoteScope, title: string, now = Date.now()): Notebook {
  return { id: newNoteId(), title, scope, pages: [{ id: newNoteId(), title: "", blocks: [{ id: newNoteId(), type: "text", text: "" }] }], created: now, updated: now };
}

/** Whether a notebook has anything in it worth keeping. */
export function isEmpty(book: Notebook): boolean {
  return book.pages.every((p) => p.blocks.every((b) => (b.type === "text" || b.type === "h" || b.type === "todo" ? !b.text.trim() : false)));
}

function blockText(b: Block): string {
  return b.type === "image" ? "" : b.text;
}

export function summarize(book: Notebook): NoteSummary {
  const preview = book.pages
    .flatMap((p) => p.blocks.map(blockText))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return { id: book.id, title: book.title, scope: book.scope, pages: book.pages.length, updated: book.updated, preview };
}

export interface NoteHit {
  bookId: string;
  pageId: string;
  title: string;
  snippet: string;
  url?: string;
}

/** Notes containing every word of `query`, best (title matches, then newest) first. */
export function searchNotes(books: Notebook[], query: string, max = 12): NoteHit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits: (NoteHit & { score: number })[] = [];
  for (const book of books) {
    for (const page of book.pages) {
      const body = page.blocks.map(blockText).join("\n");
      const hay = `${book.title}\n${page.title}\n${body}`.toLowerCase();
      if (!words.every((w) => hay.includes(w))) continue;
      const at = body.toLowerCase().indexOf(words[0]);
      const snippet = (at >= 0 ? body.slice(Math.max(0, at - 30), at + 90) : body.slice(0, 120)).replace(/\s+/g, " ").trim();
      const inTitle = words.some((w) => `${book.title} ${page.title}`.toLowerCase().includes(w));
      hits.push({ bookId: book.id, pageId: page.id, title: [book.title, page.title].filter(Boolean).join(" · "), snippet, url: book.scope.kind === "page" ? book.scope.url : undefined, score: (inTitle ? 1e13 : 0) + book.updated });
    }
  }
  return hits
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map(({ score: _score, ...hit }) => hit);
}

/** A notebook as Markdown, for export or pasting elsewhere. captureUrl: how a picture is linked. */
export function toMarkdown(book: Notebook, captureUrl: (name: string) => string = (n) => n): string {
  const out: string[] = [`# ${book.title || "Notes"}`];
  if (book.scope.kind === "page") out.push("", book.scope.url);
  for (const page of book.pages) {
    if (book.pages.length > 1 || page.title) out.push("", `## ${page.title || "Untitled"}`);
    out.push("");
    for (const b of page.blocks) {
      if (b.type === "text") out.push(b.text, "");
      else if (b.type === "h") out.push(`### ${b.text}`, "");
      else if (b.type === "todo") out.push(`- [${b.done ? "x" : " "}] ${b.text}`);
      else if (b.type === "quote") out.push(...b.text.split("\n").map((l) => `> ${l}`), `> [Source](${b.url})`, "");
      else if (b.type === "image") out.push(`![](${captureUrl(b.capture)})`, "");
      else out.push(`- [${clock(b.t)}](${b.url}) ${b.text}`.trimEnd());
    }
  }
  return `${out.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
}

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
const safeUrl = (u: string) => (/^https?:\/\//i.test(u) ? esc(u) : "#");

/** A notebook as a printable page (for PDF). image: a capture as a data: URL ("" leaves it out). Everything is escaped. */
export function notesHtml(book: Notebook, image: (name: string) => string): string {
  const parts: string[] = [`<h1>${esc(book.title || "Notes")}</h1>`];
  if (book.scope.kind === "page") parts.push(`<p class="src"><a href="${safeUrl(book.scope.url)}">${esc(book.scope.url)}</a></p>`);
  for (const page of book.pages) {
    if (book.pages.length > 1 || page.title) parts.push(`<h2>${esc(page.title || "Untitled")}</h2>`);
    for (const b of page.blocks) {
      if (b.type === "text") parts.push(b.text.trim() ? `<p>${esc(b.text).replace(/\n/g, "<br>")}</p>` : "");
      else if (b.type === "h") parts.push(`<h3>${esc(b.text)}</h3>`);
      else if (b.type === "todo") parts.push(`<p class="todo">${b.done ? "☑" : "☐"} ${esc(b.text)}</p>`);
      else if (b.type === "quote") parts.push(`<blockquote>${esc(b.text).replace(/\n/g, "<br>")}<br><a href="${safeUrl(b.url)}">Source</a></blockquote>`);
      else if (b.type === "image") {
        const src = image(b.capture);
        if (src.startsWith("data:image/png;base64,")) parts.push(`<img src="${src}" alt="">`);
      } else parts.push(`<p><a href="${safeUrl(b.url)}">${clock(b.t)}</a> ${esc(b.text)}</p>`);
    }
  }
  const css = "body{font:14px/1.55 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#1d1b19;max-width:680px;margin:32px auto}h1{font-size:24px;margin:0 0 4px}h2{font-size:18px;margin:28px 0 8px}h3{font-size:15px;margin:18px 0 6px}.src{color:#77716b;font-size:12px}blockquote{margin:10px 0;padding:6px 12px;border-left:3px solid #d4573b;color:#3a3633}a{color:#b44a32}img{max-width:100%;border-radius:6px;margin:8px 0}.todo{margin:4px 0}";
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>${esc(book.title || "Notes")}</title><style>${css}</style></head><body>${parts.join("")}</body></html>`;
}
