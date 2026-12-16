/**
 * Pages you watch for changes: every so often Cairn loads each one in a hidden page, signed in
 * as the space you watched it from, reads the part you picked, and tells you when it says
 * something new. One page at a time, never while offline, and nothing is shown or played.
 */
import { join } from "node:path";
import { net, WebContentsView } from "electron";
import { debouncedWriter, readJson } from "./store";
import { WORLD, watchRead } from "./page-scripts";
import { nextDue, normalizeWatched, readWatches, WATCH_DEFAULT, WATCH_EVERY, WATCH_LIMITS, whatChanged } from "../shared/watch";
import type { Watch } from "../shared/watch";
import type { WatchInfo } from "../shared/state";

export interface WatcherHost {
  /** The partition an account browses in, or null when it's gone. */
  partitionOf(account: string): string | null;
  /** Makes sure a partition's session is set up the way tabs have it (blocking, user agent). */
  prepare(partition: string): void;
  changed(watch: Watch): void;
  emit(): void;
}

/** How long a check waits after the page has loaded, for pages that fill themselves in. */
const SETTLE_MS = 2500;
const LOAD_TIMEOUT_MS = 30_000;

export class Watcher {
  private watches: Watch[];
  private readonly writer;
  private timer: NodeJS.Timeout | null = null;
  private busy = false;

  constructor(dataDir: string, private readonly host: WatcherHost) {
    this.watches = readWatches(readJson(join(dataDir, "watches.json")));
    this.writer = debouncedWriter(join(dataDir, "watches.json"), 800);
  }

  start(): void {
    if (!this.timer) this.timer = setInterval(() => void this.tick(), 60_000);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.writer.flush();
  }

  info(): WatchInfo[] {
    return this.watches.map((w) => ({ id: w.id, url: w.url, label: w.label, every: w.every, checkedAt: w.checkedAt, changedAt: w.changedAt, seen: w.seen, error: w.error !== null, change: w.change }));
  }

  get(id: string): Watch | undefined {
    return this.watches.find((w) => w.id === id);
  }

  isWatched(url: string): boolean {
    return this.watches.some((w) => w.url === url);
  }

  /**
   * Starts watching; null when there are already as many as Cairn keeps. The first check runs
   * at once and only notes what the part says: a hidden page can lay text out a little
   * differently from your tab, and that shouldn't count as a change.
   */
  add(url: string, account: string, selector: string | null, label: string): Watch | null {
    if (this.watches.length >= WATCH_LIMITS.count) return null;
    const existing = this.watches.find((w) => w.url === url && w.selector === selector);
    if (existing) return existing;
    const watch: Watch = { id: `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, url, account, selector, label: label.slice(0, 160), text: "", every: WATCH_DEFAULT, checkedAt: 0, changedAt: null, seen: true, change: "", error: null };
    this.watches.unshift(watch);
    this.save();
    void this.check(watch);
    return watch;
  }

  remove(id: string): void {
    this.watches = this.watches.filter((w) => w.id !== id);
    this.save();
  }

  setEvery(id: string, every: number): void {
    const w = this.get(id);
    if (!w || !(WATCH_EVERY as readonly number[]).includes(every)) return;
    w.every = every;
    this.save();
  }

  markSeen(id: string): void {
    const w = this.get(id);
    if (!w || w.seen) return;
    w.seen = true;
    this.save();
  }

  /** Checks one now, whatever its schedule. */
  async checkNow(id: string): Promise<void> {
    const w = this.get(id);
    if (w) await this.check(w);
  }

  private save(): void {
    this.writer.write(JSON.stringify(this.watches));
    this.host.emit();
  }

  private async tick(): Promise<void> {
    if (this.busy || !net.isOnline()) return;
    const due = nextDue(this.watches, Date.now());
    if (due) await this.check(due);
  }

  private async check(w: Watch): Promise<void> {
    if (this.busy) return;
    const partition = this.host.partitionOf(w.account);
    if (!partition) {
      w.error = "account";
      w.checkedAt = Date.now();
      return this.save();
    }
    this.busy = true;
    this.host.prepare(partition);
    const view = new WebContentsView({ webPreferences: { partition, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false } });
    const wc = view.webContents;
    wc.setAudioMuted(true);
    wc.setWindowOpenHandler(() => ({ action: "deny" }));
    view.setBounds({ x: 0, y: 0, width: 1280, height: 900 });
    try {
      await Promise.race([wc.loadURL(w.url), new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), LOAD_TIMEOUT_MS))]);
      await new Promise((r) => setTimeout(r, SETTLE_MS));
      const raw = (await wc.executeJavaScriptInIsolatedWorld(WORLD.watch, [{ code: watchRead(w.selector) }])) as unknown;
      w.checkedAt = Date.now();
      if (typeof raw !== "string") {
        w.error = "missing";
      } else {
        w.error = null;
        const text = normalizeWatched(raw);
        if (!w.text) w.text = text;
        else if (text && text !== w.text) {
          w.change = whatChanged(w.text, text);
          w.text = text;
          w.changedAt = Date.now();
          w.seen = false;
          this.host.changed(w);
        }
      }
    } catch {
      w.checkedAt = Date.now();
      w.error = "load";
    } finally {
      this.busy = false;
      if (!wc.isDestroyed()) wc.close();
      this.save();
    }
  }
}
