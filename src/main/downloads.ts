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

/** Where a download came from, safe to write next to the file: no user name or password, and no data:/blob: contents. */
export function downloadSource(url: string): string {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "about:internet";
    u.username = "";
    u.password = "";
    return u.href;
  } catch {
    return "about:internet";
  }
}

/** The Windows "this came from the internet" mark, as Chrome and Edge write it. SmartScreen and Office read it. */
export function zoneIdentifier(url: string): string {
  return `[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=${downloadSource(url)}\r\n`;
}

/** Mark a finished download as coming from the internet, the way each system expects. Best effort: a failure leaves the file usable. */
export function markDownloaded(path: string, url: string, run: (cmd: string, args: string[], done: (err: Error | null) => void) => void, write: (path: string, text: string) => void): void {
  if (process.platform === "darwin") {
    // Safari and Chrome do this, so macOS checks the file on first open.
    const stamp = Math.floor(Date.now() / 1000).toString(16);
    run("xattr", ["-w", "com.apple.quarantine", `0083;${stamp};Cairn;`, path], () => undefined);
  } else if (process.platform === "win32") {
    try {
      write(`${path}:Zone.Identifier`, zoneIdentifier(url));
    } catch {
      // Not NTFS (a FAT USB stick, a network share): there's nowhere to put the mark.
    }
  } else {
    // freedesktop.org's origin attribute, which file managers show and some scanners read.
    const source = downloadSource(url);
    run("setfattr", ["-n", "user.xdg.origin.url", "-v", source, path], (err) => {
      if (err) run("python3", ["-c", "import os,sys; os.setxattr(sys.argv[1], 'user.xdg.origin.url', sys.argv[2].encode())", path, source], () => undefined);
    });
  }
}
