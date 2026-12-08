/** Download file names: never overwrite a file that's already there. */
import { extname } from "node:path";

/** "report.pdf" → "report (1).pdf", "report (2).pdf", … until `taken` says no. Strips path parts. */
export function uniqueName(name: string, taken: (candidate: string) => boolean): string {
  const clean = name.replace(/[/\\:]/g, "_").replace(/^\.+/, "").trim() || "download";
  if (!taken(clean)) return clean;
  const ext = extname(clean);
  const stem = ext ? clean.slice(0, -ext.length) : clean;
  for (let i = 1; i < 10_000; i++) {
    const candidate = `${stem} (${i})${ext}`;
    if (!taken(candidate)) return candidate;
  }
  return `${stem} (${Date.now()})${ext}`;
}
