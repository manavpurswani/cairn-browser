/**
 * Where notebooks are kept: notes.json in the profile, on this computer. The notes surface
 * sends a whole notebook each time it changes (after a short pause); this keeps the newest,
 * drops empty ones nobody wrote in, and answers searches.
 */
import { join } from "node:path";
import { debouncedWriter, readJson } from "./store";
import { isEmpty, readNotebook, readNotes, searchNotes, summarize } from "../shared/notes";
import type { Notebook, NoteHit, NoteScope, NoteSummary } from "../shared/notes";

export class NotesStore {
  private books: Notebook[];
  private readonly writer;

  constructor(dataDir: string) {
    this.books = readNotes(readJson(join(dataDir, "notes.json")));
    this.writer = debouncedWriter(join(dataDir, "notes.json"), 800);
  }

  flush(): void {
    this.writer.flush();
  }

  get(id: string): Notebook | undefined {
    return this.books.find((b) => b.id === id);
  }

  /** The notebook for a page, or for a space. */
  find(scope: NoteScope): Notebook | undefined {
    return this.books.find((b) => (scope.kind === "page" ? b.scope.kind === "page" && b.scope.key === scope.key : scope.kind === "space" ? b.scope.kind === "space" && b.scope.spaceId === scope.spaceId : false));
  }

  /** Saves a notebook the surface sent. Returns the stored copy, or null if it wasn't valid. */
  put(raw: unknown): Notebook | null {
    const book = readNotebook(raw);
    if (!book) return null;
    book.updated = Date.now();
    const i = this.books.findIndex((b) => b.id === book.id);
    if (i >= 0) this.books.splice(i, 1);
    // An untouched page notebook isn't kept: opening the notes on a page shouldn't leave one behind.
    if (!isEmpty(book) || book.scope.kind !== "page") this.books.unshift(book);
    this.save();
    return book;
  }

  /** Adds a notebook as is (one Cairn made: a quote, a capture, a point in a video). */
  add(book: Notebook): void {
    this.books = this.books.filter((b) => b.id !== book.id);
    book.updated = Date.now();
    this.books.unshift(book);
    this.save();
  }

  remove(id: string): void {
    this.books = this.books.filter((b) => b.id !== id);
    this.save();
  }

  list(): NoteSummary[] {
    return this.books.slice(0, 300).map(summarize);
  }

  search(query: string, max?: number): NoteHit[] {
    return searchNotes(this.books, query, max);
  }

  private save(): void {
    this.writer.write(JSON.stringify({ books: this.books }));
  }
}
