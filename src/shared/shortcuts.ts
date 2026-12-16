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
  { id: "nextTab", key: "Ctrl+Tab", mac: "Cmd+Alt+Down" },
  { id: "prevTab", key: "Ctrl+Shift+Tab", mac: "Cmd+Alt+Up" },
  { id: "nextSpace", key: "Ctrl+Right" },
  { id: "prevSpace", key: "Ctrl+Left" },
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
