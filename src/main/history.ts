/**
 * Local browsing history: one SQLite file in the profile, never sent anywhere.
 * One row per address with its title, visit count and last visit. Clearing a time
 * range removes every page last visited in it (slightly more than Chrome would,
 * never less), which is the safe direction for "forget the last hour".
 */
import { copyFileSync, existsSync, readdirSync, unlinkSync } from "node:fs";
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

  /** Merges Chromium-format History databases (Arc's profiles). Returns how many pages were added or updated. */
  importChromium(files: string[]): number {
    const merge = this.db.prepare(
      `INSERT INTO pages (url, title, visits, last_visit) VALUES (?, ?, ?, ?)
       ON CONFLICT(url) DO UPDATE SET visits = pages.visits + excluded.visits,
         last_visit = MAX(pages.last_visit, excluded.last_visit),
         title = CASE WHEN pages.title = '' THEN excluded.title ELSE pages.title END`,
    );
    let n = 0;
    files.forEach((file, i) => {
      // Arc may hold the file open: read a copy.
      const copy = join(tmpdir(), `cairn-history-${process.pid}-${i}-${Date.now()}`);
      try {
        copyFileSync(file, copy);
        const src = new DatabaseSync(copy, { readOnly: true });
        const rows = src
          .prepare(`SELECT url, title, visit_count, ${CHROMIUM_MS_SQL} AS last_ms FROM urls WHERE hidden = 0 AND last_visit_time > 0 ORDER BY last_visit_time DESC LIMIT 100000`)
          .all() as { url: string; title: string; visit_count: number; last_ms: number }[];
        src.close();
        this.db.exec("BEGIN");
        for (const r of rows) {
          if (!rememberable(r.url)) continue;
          merge.run(r.url, (r.title ?? "").slice(0, 300), Math.max(1, r.visit_count), r.last_ms);
          n++;
        }
        this.db.exec("COMMIT");
      } catch {
        // Locked, corrupt or a newer schema: skip this profile.
        try {
          this.db.exec("ROLLBACK");
        } catch {
          /* no transaction open */
        }
      } finally {
        try {
          unlinkSync(copy);
        } catch {
          /* already gone */
        }
      }
    });
    return n;
  }

  close(): void {
    this.db.close();
  }
}

/** Arc's Chromium History files, one per Arc profile. */
export function arcHistoryFiles(arcDir: string): string[] {
  const userData = join(arcDir, "User Data");
  try {
    return readdirSync(userData)
      .filter((n) => n === "Default" || n.startsWith("Profile "))
      .map((n) => join(userData, n, "History"))
      .filter((f) => existsSync(f));
  } catch {
    return [];
  }
}
