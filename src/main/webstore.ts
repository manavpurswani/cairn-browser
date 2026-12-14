/**
 * Extensions from the Chrome Web Store: download, check, unpack and look for updates.
 * Cairn talks to Google's extension servers only to install or update an extension you added.
 */
import { mkdir, rename, rm, writeFile, readFile } from "node:fs/promises";
import { dirname, join, normalize, sep } from "node:path";
import { randomUUID } from "node:crypto";
import yauzl from "yauzl";
import { readCrx, isExtensionId } from "./crx";

const UPDATE_URL = "https://clients2.google.com/service/update2/crx";
/** Cairn's Chromium version, which Google uses to pick a compatible build. */
const chromeVersion = (): string => process.versions.chrome ?? "142.0.0.0";

/** Bitwarden, one of the biggest, is about 35 MB packed. */
export const MAX_PACKAGE = 200 * 1024 * 1024;
export const MAX_UNPACKED = 600 * 1024 * 1024;
export const MAX_FILES = 30_000;

export function downloadUrl(id: string): string {
  const u = new URL(UPDATE_URL);
  u.searchParams.set("response", "redirect");
  u.searchParams.set("acceptformat", "crx3");
  u.searchParams.set("prodversion", chromeVersion());
  u.searchParams.set("x", `id=${id}&installsource=ondemand&uc`);
  return u.toString();
}

export function updateCheckUrl(id: string, version: string): string {
  const u = new URL(UPDATE_URL);
  u.searchParams.set("response", "updatecheck");
  u.searchParams.set("acceptformat", "crx3");
  u.searchParams.set("prodversion", chromeVersion());
  u.searchParams.set("x", `id=${id}&v=${version}&uc`);
  return u.toString();
}

/** Chrome's version strings: one to four dot-separated numbers. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

export const isVersion = (v: unknown): v is string => typeof v === "string" && /^\d{1,9}(\.\d{1,9}){0,3}$/.test(v);

/** The newer version Google offers for an extension, from its update-check answer, or null. */
export function parseUpdateCheck(xml: string, id: string): { version: string; url: string } | null {
  const app = new RegExp(`<app[^>]*appid="${id}"[^>]*>([\\s\\S]*?)</app>`).exec(xml);
  const check = app && /<updatecheck\b([^>]*)\/?>/.exec(app[1]);
  if (!check) return null;
  const attr = (name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(check[1])?.[1];
  const version = attr("version");
  const url = attr("codebase")?.replace(/&amp;/g, "&");
  if (attr("status") !== "ok" || !isVersion(version) || !url || !url.startsWith("https://")) return null;
  return { version, url };
}

async function fetchCapped(url: string): Promise<Buffer> {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok || !res.body) throw new Error(`download failed (${res.status})`);
  if (!res.url.startsWith("https://")) throw new Error("download left HTTPS");
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.length;
    if (size > MAX_PACKAGE) throw new Error("extension is too large");
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

/** A zip entry's path, made safe to write under a folder, or null if it would land outside it. */
export function safeEntryPath(name: string): string | null {
  if (!name || name.includes("\0") || name.includes("\\") || name.startsWith("/") || /^[a-z]:/i.test(name)) return null;
  const parts = name.split("/").filter((p) => p !== "" && p !== ".");
  if (!parts.length || parts.some((p) => p === "..")) return null;
  return parts.join(sep);
}

/** Unpacks a zip into dir: plain files only (no links, no special permissions), with size and count limits. */
export function unzip(archive: Buffer, dir: string): Promise<void> {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(archive, { lazyEntries: true, validateEntrySizes: true, decodeStrings: true }, (err, zip) => {
      if (err || !zip) return reject(err ?? new Error("unreadable zip"));
      const seen = new Set<string>();
      let files = 0;
      let total = 0;
      const fail = (e: unknown) => {
        zip.close();
        reject(e instanceof Error ? e : new Error(String(e)));
      };
      zip.on("error", fail);
      zip.on("end", () => resolve());
      zip.on("entry", (entry: yauzl.Entry) => {
        const rel = safeEntryPath(entry.fileName);
        if (!rel) return fail(new Error(`unsafe path in package: ${entry.fileName.slice(0, 80)}`));
        const key = rel.toLowerCase();
        if (seen.has(key)) return fail(new Error("package lists a file twice"));
        seen.add(key);
        if (++files > MAX_FILES) return fail(new Error("package has too many files"));
        const kind = (entry.externalFileAttributes >>> 16) & 0o170000;
        if (kind === 0o120000) return fail(new Error("package contains a link"));
        const target = normalize(join(dir, rel));
        if (!target.startsWith(normalize(dir) + sep)) return fail(new Error("unsafe path in package"));
        if (entry.fileName.endsWith("/")) {
          mkdir(target, { recursive: true }).then(() => zip.readEntry(), fail);
          return;
        }
        total += entry.uncompressedSize;
        if (total > MAX_UNPACKED) return fail(new Error("extension is too large unpacked"));
        zip.openReadStream(entry, (e, stream) => {
          if (e || !stream) return fail(e ?? new Error("unreadable entry"));
          const chunks: Buffer[] = [];
          stream.on("data", (c: Buffer) => chunks.push(c));
          stream.on("error", fail);
          stream.on("end", () => {
            mkdir(dirname(target), { recursive: true })
              .then(() => writeFile(target, Buffer.concat(chunks), { mode: 0o644 }))
              .then(() => zip.readEntry(), fail);
          });
        });
      });
      zip.readEntry();
    });
  });
}

export interface Unpacked {
  id: string;
  version: string;
  path: string;
  manifest: Record<string, unknown>;
}

/**
 * Downloads an extension (or the given package URL), checks it came from the Chrome Web Store with
 * the ID asked for, and unpacks it into a fresh folder under root. Nothing is loaded yet.
 */
export async function fetchExtension(id: string, root: string, url = downloadUrl(id)): Promise<Unpacked> {
  if (!isExtensionId(id)) throw new Error("not an extension ID");
  const crx = readCrx(await fetchCapped(url));
  if (crx.id !== id) throw new Error("the package is for a different extension");
  const dir = join(root, id, `.incoming-${randomUUID()}`);
  try {
    await mkdir(dir, { recursive: true });
    await unzip(crx.archive, dir);
    const manifest = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8")) as Record<string, unknown>;
    if (manifest.manifest_version !== 3) throw new Error("only Manifest V3 extensions are supported");
    if (!isVersion(manifest.version)) throw new Error("extension has no valid version");
    // The key keeps the ID the same once unpacked, as Chrome does.
    manifest.key = crx.publicKey.toString("base64");
    await writeFile(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
    const path = join(root, id, manifest.version);
    await rm(path, { recursive: true, force: true });
    await rename(dir, path);
    return { id, version: manifest.version, path, manifest };
  } catch (e) {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    throw e;
  }
}

/** Asks Google whether a newer version exists. */
export async function checkForUpdate(id: string, version: string): Promise<{ version: string; url: string } | null> {
  const res = await fetch(updateCheckUrl(id, version));
  if (!res.ok) return null;
  const offer = parseUpdateCheck(await res.text(), id);
  return offer && compareVersions(offer.version, version) > 0 ? offer : null;
}

