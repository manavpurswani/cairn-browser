/**
 * Local browsing history: one SQLite file in the profile, never sent anywhere.
 * One row per address with its title, visit count and last visit. Clearing a time
 * range removes every page last visited in it (slightly more than Chrome would,
 * never less), which is the safe direction for "forget the last hour".
 */
import { copyFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { StatementSync } from "node:sqlite";

export interface HistoryHit {
  url: string;
  title: string;
  lastVisit: number;
  visits: number;
}

/**
 * Chromium stores times as microseconds since 1601-01-01, too big for a JS number, so the
 * conversion to milliseconds since 1970 happens in SQL before the value reaches JavaScript.
 */
const CHROMIUM_MS_SQL = "(last_visit_time / 1000) - 11644473600000";
const MAX_IMPORT = 100_000;

/** Only real web pages are remembered; nothing with credentials in the address. */
export function rememberable(url: string): boolean {
  try {
    const u = new URL(url);
    return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password && url.length <= 2048;
  } catch {
    return false;
  }
}

export class History {
  private readonly db: DatabaseSync;
  private readonly upsert: StatementSync;
  private readonly retitle: StatementSync;
  private readonly find: StatementSync;
  private readonly recent: StatementSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS pages (
        url TEXT PRIMARY KEY,
        title TEXT NOT NULL DEFAULT '',
        visits INTEGER NOT NULL DEFAULT 1,
        last_visit INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS pages_last_visit ON pages(last_visit);
    `);
    this.upsert = this.db.prepare(
      `INSERT INTO pages (url, title, visits, last_visit) VALUES (?, ?, 1, ?)
       ON CONFLICT(url) DO UPDATE SET visits = visits + 1, last_visit = excluded.last_visit,
         title = CASE WHEN excluded.title <> '' THEN excluded.title ELSE pages.title END`,
    );
    this.retitle = this.db.prepare("UPDATE pages SET title = ? WHERE url = ?");
    // Ranked: title or address match, then how often and how recently.
    this.find = this.db.prepare(
      `SELECT url, title, last_visit AS lastVisit, visits FROM pages
       WHERE url LIKE ? ESCAPE '\\' OR title LIKE ? ESCAPE '\\'
       ORDER BY (visits * 1.0) / (1 + (? - last_visit) / 86400000.0) DESC LIMIT ?`,
    );
    this.recent = this.db.prepare("SELECT url, title, last_visit AS lastVisit, visits FROM pages ORDER BY last_visit DESC LIMIT ? OFFSET ?");
  }

  visit(url: string, title: string, at = Date.now()): void {
    if (rememberable(url)) this.upsert.run(url, title.slice(0, 300), at);
  }

  title(url: string, title: string): void {
    if (rememberable(url) && title) this.retitle.run(title.slice(0, 300), url);
  }

  search(query: string, limit = 6, now = Date.now()): HistoryHit[] {
    const q = query.trim();
    if (!q) return [];
    const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    return this.find.all(like, like, now, limit) as unknown as HistoryHit[];
  }

  list(limit = 200, offset = 0): HistoryHit[] {
    return this.recent.all(limit, offset) as unknown as HistoryHit[];
  }

  /** Forget pages last visited at or after `since` (0 = everything). */
  clear(since = 0): number {
    return Number(this.db.prepare("DELETE FROM pages WHERE last_visit >= ?").run(since).changes);
  }

  remove(url: string): void {
    this.db.prepare("DELETE FROM pages WHERE url = ?").run(url);
  }

  count(): number {
    return Number((this.db.prepare("SELECT COUNT(*) AS n FROM pages").get() as { n: number }).n);
  }

  /** Merges history rows from another browser. Returns how many pages were added or updated. */
  importRows(rows: Iterable<HistoryHit>): number {
    const merge = this.db.prepare(
      `INSERT INTO pages (url, title, visits, last_visit) VALUES (?, ?, ?, ?)
       ON CONFLICT(url) DO UPDATE SET visits = pages.visits + excluded.visits,
         last_visit = MAX(pages.last_visit, excluded.last_visit),
         title = CASE WHEN pages.title = '' THEN excluded.title ELSE pages.title END`,
    );
    let n = 0;
    this.db.exec("BEGIN");
    try {
      for (const r of rows) {
        if (!rememberable(r.url) || !Number.isFinite(r.lastVisit) || r.lastVisit <= 0) continue;
        merge.run(r.url, (r.title ?? "").slice(0, 300), Math.max(1, Math.floor(r.visits) || 1), Math.round(r.lastVisit));
        n++;
      }
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
    return n;
  }

  /** Chrome-family History databases (Chrome, Brave, Edge, and others built on Chromium). */
  importChromium(files: string[]): number {
    // Times are microseconds since 1601, beyond Number.MAX_SAFE_INTEGER: convert in SQL.
    return this.importEach(files, (db) =>
      db.prepare(`SELECT url, title, visit_count AS visits, ${CHROMIUM_MS_SQL} AS lastVisit FROM urls WHERE hidden = 0 AND last_visit_time > 0 ORDER BY last_visit_time DESC LIMIT ${MAX_IMPORT}`).all(),
    );
  }

  /** Firefox places.sqlite. */
  importFirefox(files: string[]): number {
    return this.importEach(files, (db) =>
      db.prepare(`SELECT url, IFNULL(title, '') AS title, visit_count AS visits, last_visit_date / 1000 AS lastVisit FROM moz_places WHERE last_visit_date IS NOT NULL AND hidden = 0 ORDER BY last_visit_date DESC LIMIT ${MAX_IMPORT}`).all(),
    );
  }

  /** Safari History.db (times are seconds since 2001-01-01). */
  importSafari(files: string[]): number {
    return this.importEach(files, (db) =>
      db
        .prepare(
          `SELECT i.url AS url, i.visit_count AS visits, (MAX(v.visit_time) + 978307200) * 1000 AS lastVisit,
             (SELECT IFNULL(title, '') FROM history_visits WHERE history_item = i.id ORDER BY visit_time DESC LIMIT 1) AS title
           FROM history_items i JOIN history_visits v ON v.history_item = i.id GROUP BY i.id ORDER BY lastVisit DESC LIMIT ${MAX_IMPORT}`,
        )
        .all(),
    );
  }

  /** Reads each database from a copy (the other browser may hold it open). Throws if none could be read. */
  private importEach(files: string[], read: (db: DatabaseSync) => unknown[]): number {
    let n = 0;
    let lastError: unknown = null;
    let readAny = false;
    files.forEach((file, i) => {
      const copy = join(tmpdir(), `cairn-history-${process.pid}-${i}-${Date.now()}`);
      try {
        copyFileSync(file, copy);
        const src = new DatabaseSync(copy, { readOnly: true });
        const rows = read(src) as HistoryHit[];
        src.close();
        readAny = true;
        n += this.importRows(rows);
      } catch (e) {
        lastError = e;
      } finally {
        try {
          unlinkSync(copy);
        } catch {
          /* already gone */
        }
      }
    });
    if (!readAny && lastError) throw lastError;
    return n;
  }

  close(): void {
    this.db.close();
  }
}
