/** cairn://app/<path>: Cairn's own UI files, served from one folder and nothing outside it. */
import { join, normalize, sep } from "node:path";

export function rendererFile(url: string, rendererDir: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "cairn:" || u.host !== "app") return null;
  let path: string;
  try {
    path = decodeURIComponent(u.pathname);
  } catch {
    return null;
  }
  if (path.includes("\0")) return null;
  const root = normalize(rendererDir);
  const file = normalize(join(root, path));
  return file.startsWith(root + sep) ? file : null;
}
