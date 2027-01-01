/**
 * Every keyboard shortcut Cairn has, by name. The Setup can change any of them
 * ("keys": { "linkHints": "CmdOrCtrl+Shift+J" }) or turn one off with "".
 */

export const SHORTCUTS = [
  { id: "newTab", key: "CmdOrCtrl+T" },
  { id: "openLocation", key: "CmdOrCtrl+L" },
  { id: "newPrivate", key: "CmdOrCtrl+Shift+N" },
  { id: "reopen", key: "CmdOrCtrl+Shift+T" },
  { id: "closeTab", key: "CmdOrCtrl+W" },
  { id: "pin", key: "CmdOrCtrl+D" },
  { id: "duplicate", key: "CmdOrCtrl+Shift+D" },
  // Arc's "Clear": today's tabs in this space go to the archive.
  { id: "clearToday", key: "CmdOrCtrl+Shift+K" },
  { id: "nextTab", key: "Ctrl+Tab", mac: "Cmd+Alt+Down" },
  { id: "prevTab", key: "Ctrl+Shift+Tab", mac: "Cmd+Alt+Up" },
  // Arc's keys. Not Ctrl+← →: in a text field that jumps a word, and on a Mac it switches desktops.
  { id: "nextSpace", key: "Ctrl+Alt+Right", mac: "Cmd+Alt+Right" },
  { id: "prevSpace", key: "Ctrl+Alt+Left", mac: "Cmd+Alt+Left" },
  { id: "linkHints", key: "CmdOrCtrl+J" },
  { id: "find", key: "CmdOrCtrl+F" },
  { id: "copyUrl", key: "CmdOrCtrl+Shift+C" },
  { id: "copyCitation", key: "CmdOrCtrl+Shift+Alt+C" },
  { id: "notes", key: "CmdOrCtrl+Shift+E" },
  { id: "findAll", key: "CmdOrCtrl+Shift+F" },
  { id: "toggleSidebar", key: "CmdOrCtrl+S" },
  { id: "reader", key: "CmdOrCtrl+Alt+R" },
  { id: "reload", key: "CmdOrCtrl+R" },
  { id: "back", key: "CmdOrCtrl+[" },
  { id: "forward", key: "CmdOrCtrl+]" },
  { id: "zoomIn", key: "CmdOrCtrl+=" },
  { id: "zoomOut", key: "CmdOrCtrl+-" },
  { id: "zoomReset", key: "CmdOrCtrl+0" },
  { id: "devtools", key: "Ctrl+Shift+I", mac: "Cmd+Alt+I" },
] as const;

export type ShortcutId = (typeof SHORTCUTS)[number]["id"];
export const SHORTCUT_IDS: readonly string[] = SHORTCUTS.map((s) => s.id);

/**
 * Shortcuts the page hears first, as in Chrome; Cairn's command runs only if the page leaves the
 * key alone. Google Docs, Sheets and Slides use these keys themselves: ⌘F opens Docs' own find,
 * ⇧⌘C counts words, ⌘[ and ⌘] change the indent (going back would leave the document).
 * Every other Cairn shortcut runs before the page sees the key, so it works on any site and on a
 * page that has stopped answering.
 */
export const PAGE_FIRST: ReadonlySet<ShortcutId> = new Set<ShortcutId>(["find", "copyUrl", "back", "forward"]);

/**
 * In Google Docs, Sheets and Slides, two more keys go to the page first, since they're everyday
 * editing there: ⇧⌘E centres text, ⌘D fills down in Sheets. Where the page leaves them alone (out
 * of the editor), Cairn's notes and pin run as everywhere else. ⇧⌘F (find in all tabs) and ⌘S (the
 * sidebar) stay Cairn's: Docs saves by itself and its compact mode is rarely used. All four are
 * also in Cairn's menus, so each command stays a click away.
 */
export const EDITOR_FIRST: ReadonlySet<ShortcutId> = new Set<ShortcutId>(["notes", "pin"]);

/** A Google Docs, Sheets or Slides file (the editors that use Cairn's keys for their own). */
export function googleEditor(url: string): boolean {
  return /^https:\/\/docs\.google\.com\/(document|spreadsheets|presentation)\//.test(url);
}

/** Whether the page hears a Cairn shortcut before Cairn does, on this page. */
export function pageHearsFirst(id: ShortcutId, url: string): boolean {
  return PAGE_FIRST.has(id) || (EDITOR_FIRST.has(id) && googleEditor(url));
}

/**
 * Paste and Match Style, with Chrome's keys: ⇧⌘V on a Mac, and ⌥⇧⌘V as well (Electron's own
 * default is only ⌥⇧⌘V, so ⇧⌘V did nothing in Google Docs). Elsewhere Chromium handles
 * Ctrl+Shift+V in the page itself.
 */
export function pasteAndMatchStyleKeys(mac: boolean): string[] {
  return mac ? ["Cmd+Shift+V", "Cmd+Alt+Shift+V"] : ["Ctrl+Shift+V"];
}

const MOD = "(?:CmdOrCtrl|Cmd|Ctrl|Alt|Shift)";
const KEY = "(?:[A-Z0-9]|F(?:[1-9]|1[0-9]|2[0-4])|Up|Down|Left|Right|Space|Tab|Backspace|Delete|Enter|Home|End|PageUp|PageDown|[\\[\\]=\\-,./;'`\\\\])";
/** An Electron accelerator Cairn accepts: at least one modifier (or a function key) and one key. */
export const ACCELERATOR = new RegExp(`^(?:(?:${MOD}\\+)+${KEY}|F(?:[1-9]|1[0-9]|2[0-4]))$`);

export function defaultKey(id: string, mac: boolean): string {
  const s = SHORTCUTS.find((x) => x.id === id);
  if (!s) return "";
  return mac && "mac" in s ? s.mac : s.key;
}

/** The accelerator in use: the Setup's own, or the default. "" means off. */
export function keyFor(keys: Record<string, string>, id: ShortcutId, mac: boolean): string {
  return id in keys ? keys[id] : defaultKey(id, mac);
}

/**
 * Ctrl+Tab and Ctrl+Shift+Tab move between tabs in every Mac browser, so on a Mac they work
 * here too, beside the Setup's own next and previous keys. Left out when a key is already
 * set to one of them, so the Setup always wins.
 */
export function macTabAliases(keys: Record<string, string>, mac: boolean): { key: string; id: "nextTab" | "prevTab" }[] {
  if (!mac) return [];
  const taken = new Set(SHORTCUTS.map((s) => keyFor(keys, s.id, mac)).filter(Boolean).map((k) => normalAccelerator(k, mac)));
  return ([["Ctrl+Tab", "nextTab"], ["Ctrl+Shift+Tab", "prevTab"]] as const).filter(([key]) => !taken.has(normalAccelerator(key, mac))).map(([key, id]) => ({ key, id }));
}

/**
 * Space 1 to 9 with Arc's keys: Ctrl+1 to Ctrl+9 on a Mac, Alt+1 to Alt+9 on Windows. Not on
 * Linux, where Alt and a digit already switch tabs in Chrome and Firefox. Left out when a key is
 * already set to one of them.
 */
export function spaceNumberKeys(keys: Record<string, string>, platform: string): { key: string; n: number }[] {
  const mac = platform === "darwin";
  if (!mac && platform !== "win32") return [];
  const taken = new Set(SHORTCUTS.map((s) => keyFor(keys, s.id, mac)).filter(Boolean).map((k) => normalAccelerator(k, mac)));
  return Array.from({ length: 9 }, (_, i) => ({ key: `${mac ? "Ctrl" : "Alt"}+${i + 1}`, n: i + 1 })).filter(({ key }) => !taken.has(normalAccelerator(key, mac)));
}

/** "CmdOrCtrl+Shift+T" as people read it: "⇧⌘T" on a Mac, "Ctrl+Shift+T" elsewhere. */
export function showKey(accel: string, mac: boolean): string {
  if (!accel) return "";
  const parts = accel.split("+");
  const key = parts.pop() as string;
  const pretty: Record<string, string> = { Up: "↑", Down: "↓", Left: "←", Right: "→", Enter: "↵", Backspace: "⌫", Delete: "⌦", Tab: "⇥", Space: "Space" };
  if (!mac) return [...parts.map((p) => (p === "CmdOrCtrl" || p === "Cmd" ? "Ctrl" : p)), key].join("+");
  const order = ["Ctrl", "Alt", "Shift", "Cmd"];
  const sym: Record<string, string> = { Ctrl: "⌃", Alt: "⌥", Shift: "⇧", Cmd: "⌘" };
  const mods = parts.map((p) => (p === "CmdOrCtrl" ? "Cmd" : p)).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return mods.map((m) => sym[m]).join("") + (pretty[key] ?? key);
}

/** A key press (from a keydown event) as an accelerator, or null while only modifiers are down. */
export function acceleratorFrom(e: { key: string; code: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }, mac: boolean): string | null {
  if (["Meta", "Control", "Alt", "Shift"].includes(e.key)) return null;
  const named: Record<string, string> = { ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", " ": "Space", Enter: "Enter", Tab: "Tab", Backspace: "Backspace", Delete: "Delete", Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown" };
  let key = named[e.key];
  if (!key) {
    // e.code keeps the physical key when Option changes the character (⌥J types ∆).
    if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
    else if (/^Digit\d$/.test(e.code)) key = e.code.slice(5);
    else if (/^F\d{1,2}$/.test(e.key)) key = e.key;
    else key = ({ BracketLeft: "[", BracketRight: "]", Equal: "=", Minus: "-", Comma: ",", Period: ".", Slash: "/", Semicolon: ";", Quote: "'", Backquote: "`", Backslash: "\\" } as Record<string, string>)[e.code] ?? "";
  }
  if (!key) return null;
  const mods: string[] = [];
  if (mac ? e.metaKey : e.ctrlKey) mods.push("CmdOrCtrl");
  if (mac && e.ctrlKey) mods.push("Ctrl");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  const accel = [...mods, key].join("+");
  return ACCELERATOR.test(accel) ? accel : null;
}

/** What Electron's before-input-event says about a key press (the parts Cairn reads). */
export interface KeyInput {
  type: string;
  key: string;
  code: string;
  meta: boolean;
  control: boolean;
  alt: boolean;
  shift: boolean;
}

const CODE_KEYS: Record<string, string> = { BracketLeft: "[", BracketRight: "]", Equal: "=", Minus: "-", Comma: ",", Period: ".", Slash: "/", Semicolon: ";", Quote: "'", Backquote: "`", Backslash: "\\" };
const NAMED_KEYS: Record<string, string> = { ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", " ": "Space", Enter: "Enter", Tab: "Tab", Backspace: "Backspace", Delete: "Delete", Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown", Escape: "Esc" };

/**
 * A key press as "Cmd+Shift+E" (modifiers in a fixed order: Cmd, Ctrl, Alt, Shift), or null when it
 * can't be a shortcut: no modifier other than Shift, and not a function key. Typing stays cheap.
 */
export function pressedAccelerator(input: KeyInput, mac: boolean): string | null {
  if (input.type !== "keyDown" || ["Meta", "Control", "Alt", "Shift"].includes(input.key)) return null;
  const fn = /^F\d{1,2}$/.test(input.key);
  if (!fn && !input.meta && !input.control && !input.alt) return null;
  let key = NAMED_KEYS[input.key];
  if (!key) {
    // The physical key: Option changes the character (⌥J types ∆), Shift turns = into +.
    if (/^Key[A-Z]$/.test(input.code)) key = input.code.slice(3);
    else if (/^Digit\d$/.test(input.code)) key = input.code.slice(5);
    else if (fn) key = input.key;
    else key = CODE_KEYS[input.code] ?? "";
  }
  if (!key) return null;
  const mods: string[] = [];
  if (mac ? input.meta : input.control) mods.push(mac ? "Cmd" : "Ctrl");
  if (mac && input.control) mods.push("Ctrl");
  if (input.alt) mods.push("Alt");
  if (input.shift) mods.push("Shift");
  if (!mac && input.meta) mods.push("Super");
  return [...mods, key].join("+");
}

/** A menu accelerator in the same form as pressedAccelerator ("CmdOrCtrl+Shift+E" → "Cmd+Shift+E" on a Mac). */
export function normalAccelerator(accel: string, mac: boolean): string {
  const parts = accel.split("+");
  const key = parts.pop() ?? "";
  const alias: Record<string, string> = {
    CmdOrCtrl: mac ? "Cmd" : "Ctrl",
    CommandOrControl: mac ? "Cmd" : "Ctrl",
    Command: "Cmd",
    Cmd: "Cmd",
    Control: "Ctrl",
    Ctrl: "Ctrl",
    Option: "Alt",
    Alt: "Alt",
    AltGr: "Alt",
    Shift: "Shift",
    // Super and Meta are ⌘ on a Mac, the Windows key elsewhere.
    Super: mac ? "Cmd" : "Super",
    Meta: mac ? "Cmd" : "Super",
  };
  const order = ["Cmd", "Ctrl", "Alt", "Shift", "Super"];
  const mods = [...new Set(parts.map((p) => alias[p] ?? p))].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const k = key.length === 1 ? key.toUpperCase() : key === "Escape" ? "Esc" : key;
  return [...mods, k].join("+");
}
