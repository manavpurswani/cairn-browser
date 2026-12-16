/**
 * What Cairn remembers about pages, on this computer only: text typed into them (drafts.json,
 * a week at most), how far you'd read (positions.json) and, for pages you keep, what they
 * said last time as hashes (seen.json). Nothing here syncs, and private spaces add nothing.
 */
import { join } from "node:path";
import { debouncedWriter, readJson } from "./store";
import { DRAFT_LIMITS, draftId, readDrafts, wordCount } from "../shared/drafts";
import type { Draft } from "../shared/drafts";
import { AWAY_MS, newBlocks, SEEN_LIMITS, worthTelling } from "../shared/news";
import type { DraftInfo } from "../shared/state";

interface Position {
  y: number;
  /** How far through, 0 to 1. */
  ratio: number;
  at: number;
}

interface Seen {
  hashes: string[];
  at: number;
}

const POSITIONS = 600;

export class PageMemory {
  private drafts: Draft[];
  private positions: Record<string, Position>;
  private seen: Record<string, Seen>;
  private readonly draftWriter;
  private readonly positionWriter;
  private readonly seenWriter;

  constructor(dataDir: string) {
    const now = Date.now();
    this.drafts = readDrafts(readJson(join(dataDir, "drafts.json")), now);
    const pos = readJson(join(dataDir, "positions.json"));
    this.positions = pos && typeof pos === "object" ? (pos as Record<string, Position>) : {};
    const seen = readJson(join(dataDir, "seen.json"));
    this.seen = seen && typeof seen === "object" ? (seen as Record<string, Seen>) : {};
    this.draftWriter = debouncedWriter(join(dataDir, "drafts.json"), 1500);
    this.positionWriter = debouncedWriter(join(dataDir, "positions.json"), 3000);
    this.seenWriter = debouncedWriter(join(dataDir, "seen.json"), 3000);
  }

  flush(): void {
    this.draftWriter.flush();
    this.positionWriter.flush();
    this.seenWriter.flush();
  }

  /* ---------- Drafts ---------- */

  /** Keeps (or, for empty text, forgets) what's typed in one field. Returns whether the list changed. */
  keepDraft(key: string, url: string, field: string, label: string, text: string): boolean {
    const id = draftId(key, field);
    const i = this.drafts.findIndex((d) => d.id === id);
    if (!text.trim()) {
      if (i < 0) return false;
      this.drafts.splice(i, 1);
    } else {
      const draft: Draft = { id, key, url, field: field.slice(0, 400), label: label.slice(0, 120), text: text.slice(0, DRAFT_LIMITS.text), at: Date.now() };
      if (i >= 0) this.drafts.splice(i, 1);
      this.drafts.unshift(draft);
      this.drafts.length = Math.min(this.drafts.length, DRAFT_LIMITS.count);
    }
    this.saveDrafts();
    return true;
  }

  /** A form was sent: its fields' drafts have done their job. */
  sent(key: string, fields: string[]): boolean {
    const ids = new Set(fields.map((f) => draftId(key, f)));
    const before = this.drafts.length;
    this.drafts = this.drafts.filter((d) => !ids.has(d.id));
    if (this.drafts.length === before) return false;
    this.saveDrafts();
    return true;
  }

  draft(id: string): Draft | undefined {
    return this.drafts.find((d) => d.id === id);
  }

  forgetDraft(id: string): void {
    this.drafts = this.drafts.filter((d) => d.id !== id);
    this.saveDrafts();
  }

  /** Drafts for a page, typed before `before` (so not the ones from the visit going on now). */
  draftsFor(key: string, before: number): Draft[] {
    return this.drafts.filter((d) => d.key === key && d.at < before);
  }

  draftInfo(): DraftInfo[] {
    return this.drafts.map((d) => ({ id: d.id, url: d.url, label: d.label, words: wordCount(d.text), at: d.at }));
  }

  private saveDrafts(): void {
    this.draftWriter.write(JSON.stringify(this.drafts));
  }

  /* ---------- Reading position ---------- */

  /** Remembers how far down a long page you are. view: the window's height. */
  keepPosition(key: string, y: number, max: number, view: number): number | null {
    // Only long reads: a page shorter than three screens has nowhere to get lost in.
    if (max < view * 2 || !Number.isFinite(y) || y < 0) return null;
    const ratio = Math.min(1, y / max);
    this.positions[key] = { y: Math.round(y), ratio, at: Date.now() };
    const keys = Object.keys(this.positions);
    if (keys.length > POSITIONS) {
      keys.sort((a, b) => this.positions[a].at - this.positions[b].at);
      for (const k of keys.slice(0, keys.length - POSITIONS)) delete this.positions[k];
    }
    this.positionWriter.write(JSON.stringify(this.positions));
    return ratio;
  }

  /** Where you'd got to on a page, when it's worth offering to go back there. */
  position(key: string): Position | null {
    const p = this.positions[key];
    if (!p || typeof p.y !== "number" || typeof p.ratio !== "number") return null;
    if (p.y < 600 || p.ratio < 0.05 || p.ratio > 0.95) return null;
    if (Date.now() - p.at > 60 * 86_400_000) return null;
    return p;
  }

  /* ---------- What's new ---------- */

  /**
   * Compares a kept page's blocks with last time, and remembers them for next time. Returns the
   * new ones and when you were last here, when they're worth telling you about.
   */
  compare(key: string, hashes: string[]): { fresh: string[]; since: number } | null {
    const before = this.seen[key];
    this.seen[key] = { hashes: hashes.slice(0, SEEN_LIMITS.blocks), at: Date.now() };
    const keys = Object.keys(this.seen);
    if (keys.length > SEEN_LIMITS.pages) {
      keys.sort((a, b) => this.seen[a].at - this.seen[b].at);
      for (const k of keys.slice(0, keys.length - SEEN_LIMITS.pages)) delete this.seen[k];
    }
    this.seenWriter.write(JSON.stringify(this.seen));
    if (!before || !Array.isArray(before.hashes) || Date.now() - before.at < AWAY_MS) return null;
    const fresh = newBlocks(before.hashes, hashes);
    return worthTelling(fresh.length, hashes.length) ? { fresh, since: before.at } : null;
  }
}
