/**
 * What a local (file://) page may load from other local files.
 *
 * Cairn's builds leave Electron's GrantFileProtocolExtraPrivileges fuse at its default,
 * because castLabs only VMP-signs (for Netflix and other Widevine streaming) builds whose fuses
 * are in its supported set, and turning this one off is not. With the fuse on, a downloaded
 * HTML file opened in a tab could fetch() or frame any other file on the Mac. Chrome blocks
 * that, so Cairn does too: a local file still opens, and may show its own images, styles,
 * scripts, fonts and media, but other files can't be read into the page.
 */
const SHOWN = new Set(["mainFrame", "stylesheet", "script", "image", "font", "media"]);

export function fileReadBlocked(url: string, resourceType: string): boolean {
  return /^file:/i.test(url) && !SHOWN.has(resourceType);
}
