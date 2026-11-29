/** Files on disk: atomic writes (temp file then rename), and a debounced watcher for the Setup file. */
import { existsSync, mkdirSync, readFileSync, renameSync, watch, writeFileSync } from "node:fs";
import type { FSWatcher } from "node:fs";
import { dirname, join } from "node:path";

export function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
}

export function writeAtomic(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = join(dirname(path), `.${Date.now()}.${process.pid}.tmp`);
  writeFileSync(tmp, text, "utf8");
  renameSync(tmp, path);
}

/** Debounces bursts of saves to one write. */
export function debouncedWriter(path: string, ms = 400): { write: (text: string) => void; flush: () => void } {
  let timer: NodeJS.Timeout | null = null;
  let pending: string | null = null;
  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (pending !== null) writeAtomic(path, pending);
    pending = null;
  };
  return {
    write(text) {
      pending = text;
      if (timer) clearTimeout(timer);
      timer = setTimeout(flush, ms);
    },
    flush,
  };
}

/**
 * Watches a file that someone may edit by hand or sync from another device.
 * Calls back with the new text only when it differs from what we last wrote.
 */
export function watchFile(path: string, lastWritten: () => string, onChange: (text: string) => void): () => void {
  let watcher: FSWatcher | null = null;
  let timer: NodeJS.Timeout | null = null;
  const check = () => {
    if (!existsSync(path)) return;
    let text: string;
    try {
      text = readFileSync(path, "utf8");
    } catch {
      return;
    }
    if (text !== lastWritten()) onChange(text);
  };
  try {
    // Watch the folder: editors and sync tools replace files rather than writing in place.
    watcher = watch(dirname(path), (_event, name) => {
      if (name && !path.endsWith(name.toString())) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(check, 250);
    });
  } catch {
    watcher = null;
  }
  return () => {
    watcher?.close();
    if (timer) clearTimeout(timer);
  };
}
