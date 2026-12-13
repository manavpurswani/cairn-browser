/**
 * What a local (file://) page may load.
 *
 * Cairn's builds leave Electron's GrantFileProtocolExtraPrivileges fuse at its default,
 * because castLabs only VMP-signs (for Netflix and other Widevine streaming) builds whose fuses
 * are in its supported set, and turning this one off is not. With the fuse on, a downloaded HTML
 * file opened in a tab is all-powerful: it could read any file on the computer, read pixels of
 * any picture, and read other sites past their CORS rules (your router, a local server, any site
 * that sends cookies cross-site). Chrome gives local pages none of that, so Cairn takes it away
 * at the request level:
 *
 * - from other files, a local page may show only images, styles, scripts, fonts and media, and
 *   only from its own folder and the folders inside it;
 * - it may not fetch, frame or open a socket to a website at all;
 * - what it may load from the web (a font, a script from a CDN) goes without cookies.
 *
 * A local page still opens, shows its own pictures, and follows links.
 */
const SHOWN = new Set(["mainFrame", "stylesheet", "script", "image", "font", "media"]);

export type FileVerdict = "allow" | "cancel" | "anonymous";

const isFile = (url: string | undefined): url is string => !!url && /^file:/i.test(url);

/** The folder a file URL is in, as a path ending in "/". */
function folder(url: string): string | null {
  try {
    const path = new URL(url).pathname;
    return path.slice(0, path.lastIndexOf("/") + 1);
  } catch {
    return null;
  }
}

/** Whether target sits in page's folder or below it (no climbing out with %2e%2e: URL parsing has resolved those). */
function inFolder(target: string, page: string): boolean {
  const dir = folder(page);
  try {
    return dir !== null && new URL(target).pathname.startsWith(dir);
  } catch {
    return false;
  }
}

/**
 * url: what's being loaded. resourceType: Electron's kind of request. page: the URL of the frame
 * asking for it (undefined if unknown).
 */
export function fileGuard(url: string, resourceType: string, page: string | undefined): FileVerdict {
  if (resourceType === "mainFrame") return "allow";
  if (isFile(url)) {
    if (!SHOWN.has(resourceType)) return "cancel";
    // A web page can't load file:// at all (Chromium stops it); a local page only from its own folder.
    return !isFile(page) || inFolder(url, page) ? "allow" : "cancel";
  }
  if (!isFile(page)) return "allow";
  return SHOWN.has(resourceType) ? "anonymous" : "cancel";
}
