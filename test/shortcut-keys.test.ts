import { describe, expect, it } from "vitest";
import { normalAccelerator, pressedAccelerator, SHORTCUTS, type KeyInput } from "../src/shared/shortcuts";

const press = (over: Partial<KeyInput>): KeyInput => ({ type: "keyDown", key: "e", code: "KeyE", meta: false, control: false, alt: false, shift: false, ...over });

describe("Cairn's shortcuts beat the page's", () => {
  it("reads ⇧⌘E on a Mac and Ctrl+Shift+E elsewhere as the notes shortcut", () => {
    expect(pressedAccelerator(press({ key: "E", meta: true, shift: true }), true)).toBe(normalAccelerator("CmdOrCtrl+Shift+E", true));
    expect(pressedAccelerator(press({ key: "E", control: true, shift: true }), false)).toBe(normalAccelerator("CmdOrCtrl+Shift+E", false));
  });

  it("leaves typing alone: no modifier, or Shift alone, is never a shortcut", () => {
    expect(pressedAccelerator(press({}), true)).toBeNull();
    expect(pressedAccelerator(press({ key: "E", shift: true }), true)).toBeNull();
    expect(pressedAccelerator(press({ type: "keyUp", meta: true }), true)).toBeNull();
    expect(pressedAccelerator(press({ key: "Meta", code: "MetaLeft", meta: true }), true)).toBeNull();
  });

  it("reads the physical key when Option or Shift change the character", () => {
    expect(pressedAccelerator(press({ key: "∂", code: "KeyD", meta: true, alt: true }), true)).toBe("Cmd+Alt+D");
    expect(pressedAccelerator(press({ key: "+", code: "Equal", meta: true, shift: true }), true)).toBe("Cmd+Shift+=");
    expect(pressedAccelerator(press({ key: "=", code: "Equal", meta: true }), true)).toBe(normalAccelerator("CmdOrCtrl+=", true));
    expect(pressedAccelerator(press({ key: "[", code: "BracketLeft", meta: true }), true)).toBe(normalAccelerator("CmdOrCtrl+[", true));
  });

  it("tells ⌘ from Ctrl on a Mac", () => {
    expect(pressedAccelerator(press({ key: "Tab", code: "Tab", control: true }), true)).toBe(normalAccelerator("Ctrl+Tab", true));
    expect(pressedAccelerator(press({ key: "ArrowDown", code: "ArrowDown", meta: true, alt: true }), true)).toBe(normalAccelerator("Cmd+Alt+Down", true));
    expect(pressedAccelerator(press({ key: "Tab", code: "Tab", meta: true }), true)).not.toBe(normalAccelerator("Ctrl+Tab", true));
  });

  it("writes accelerators the same way whatever order the modifiers come in", () => {
    expect(normalAccelerator("Shift+CmdOrCtrl+e", true)).toBe("Cmd+Shift+E");
    expect(normalAccelerator("CommandOrControl+Alt+R", false)).toBe("Ctrl+Alt+R");
    expect(normalAccelerator("Super+K", true)).toBe("Cmd+K");
  });

  it("matches a press for every default shortcut, on every OS", () => {
    for (const mac of [true, false]) {
      for (const s of SHORTCUTS) {
        const accel = normalAccelerator(mac && "mac" in s ? s.mac : s.key, mac);
        const parts = accel.split("+");
        const key = parts.pop() as string;
        const code = /^[A-Z]$/.test(key) ? `Key${key}` : /^\d$/.test(key) ? `Digit${key}` : ({ "[": "BracketLeft", "]": "BracketRight", "=": "Equal", "-": "Minus" } as Record<string, string>)[key] ?? key;
        const named = ({ Up: "ArrowUp", Down: "ArrowDown", Left: "ArrowLeft", Right: "ArrowRight", Tab: "Tab" } as Record<string, string>)[key] ?? key.toLowerCase();
        const input = press({ key: named, code, meta: parts.includes("Cmd"), control: parts.includes("Ctrl"), alt: parts.includes("Alt"), shift: parts.includes("Shift") });
        expect(pressedAccelerator(input, mac), `${s.id} on ${mac ? "Mac" : "Windows/Linux"}`).toBe(accel);
      }
    }
  });
});

describe("Ctrl+Tab on a Mac", () => {
  it("moves between tabs beside the Setup's own keys, unless a key already uses it", async () => {
    const { macTabAliases } = await import("../src/shared/shortcuts");
    expect(macTabAliases({}, true)).toEqual([{ key: "Ctrl+Tab", id: "nextTab" }, { key: "Ctrl+Shift+Tab", id: "prevTab" }]);
    expect(macTabAliases({}, false)).toEqual([]);
    expect(macTabAliases({ nextTab: "Ctrl+Tab" }, true)).toEqual([{ key: "Ctrl+Shift+Tab", id: "prevTab" }]);
    expect(macTabAliases({ notes: "Control+Shift+Tab" }, true)).toEqual([{ key: "Ctrl+Tab", id: "nextTab" }]);
  });
});


describe("default keys stay out of the way of typing", () => {
  it("never take a key that moves the caret or selects text, or that the system keeps for itself", async () => {
    const { defaultKey, SHORTCUTS, normalAccelerator } = await import("../src/shared/shortcuts");
    // Word and line jumps in a text field, and on a Mac, switching desktops (⌃← →, ⌃↑ ↓).
    const typing = { mac: ["Alt+Left", "Alt+Right", "Cmd+Left", "Cmd+Right", "Cmd+Up", "Cmd+Down", "Ctrl+Left", "Ctrl+Right", "Ctrl+Up", "Ctrl+Down", "Alt+Backspace", "Cmd+Backspace", "Cmd+A", "Cmd+C", "Cmd+V", "Cmd+X", "Cmd+Z"], other: ["Ctrl+Left", "Ctrl+Right", "Ctrl+Up", "Ctrl+Down", "Ctrl+Backspace", "Ctrl+Delete", "Ctrl+Home", "Ctrl+End", "Ctrl+A", "Ctrl+C", "Ctrl+V", "Ctrl+X", "Ctrl+Z"] };
    for (const mac of [true, false]) {
      const bad = new Set((mac ? typing.mac : typing.other).map((k) => normalAccelerator(k, mac)));
      const hits = SHORTCUTS.map((s) => [s.id, normalAccelerator(defaultKey(s.id, mac), mac)]).filter(([, k]) => bad.has(k));
      expect(hits, mac ? "mac" : "windows/linux").toEqual([]);
    }
  });
  it("switch spaces with Arc's keys", async () => {
    const { defaultKey, spaceNumberKeys } = await import("../src/shared/shortcuts");
    expect([defaultKey("nextSpace", true), defaultKey("prevSpace", true)]).toEqual(["Cmd+Alt+Right", "Cmd+Alt+Left"]);
    expect([defaultKey("nextSpace", false), defaultKey("prevSpace", false)]).toEqual(["Ctrl+Alt+Right", "Ctrl+Alt+Left"]);
    expect(spaceNumberKeys({}, "darwin").map((k) => k.key)).toEqual(["Ctrl+1", "Ctrl+2", "Ctrl+3", "Ctrl+4", "Ctrl+5", "Ctrl+6", "Ctrl+7", "Ctrl+8", "Ctrl+9"]);
    expect(spaceNumberKeys({}, "win32")[0]).toEqual({ key: "Alt+1", n: 1 });
    expect(spaceNumberKeys({}, "linux")).toEqual([]);
    // Arc's "Clear" for the unpinned tabs.
    expect([defaultKey("clearToday", true), defaultKey("clearToday", false)]).toEqual(["CmdOrCtrl+Shift+K", "CmdOrCtrl+Shift+K"]);
    // Alt codes on Windows (Alt+164 types ñ) come from the number pad, which stays the page's.
    expect(pressedAccelerator(press({ key: "1", code: "Numpad1", alt: true }), false)).not.toBe("Alt+1");
    expect(pressedAccelerator(press({ key: "1", code: "Digit1", alt: true }), false)).toBe("Alt+1");
    expect(spaceNumberKeys({ notes: "Ctrl+3" }, "darwin").map((k) => k.n)).toEqual([1, 2, 4, 5, 6, 7, 8, 9]);
  });
});

describe("Google Docs, Sheets and Slides keep their keys, as in Chrome", () => {
  // Their everyday shortcuts and the standard editing keys (Google's shortcut lists for Docs,
  // Sheets and Slides). Each one must reach the page first, or do what it does in Chrome.
  const mac = ["Cmd+Shift+V", "Cmd+Alt+Shift+V", "Cmd+K", "Cmd+Alt+M", "Cmd+Shift+7", "Cmd+Shift+8", "Cmd+/", "Cmd+Shift+C", "Cmd+Alt+0", "Cmd+Alt+1", "Cmd+Alt+2", "Cmd+Alt+3", "Cmd+Alt+4", "Cmd+Alt+5", "Cmd+Alt+6", "Cmd+Shift+X", "Cmd+B", "Cmd+I", "Cmd+U", "Cmd+Shift+.", "Cmd+Shift+,", "Cmd+Z", "Cmd+Shift+Z", "Cmd+Y", "Cmd+A", "Cmd+C", "Cmd+V", "Cmd+X", "Cmd+Alt+C", "Cmd+Alt+V", "Cmd+F", "Cmd+Shift+H", "Cmd+G", "Cmd+[", "Cmd+]", "Cmd+Shift+L", "Cmd+Shift+R", "Cmd+Shift+J", "Cmd+Enter", "Cmd+\\", "Cmd+Shift+Y"];
  const other = ["Ctrl+Shift+V", "Ctrl+K", "Ctrl+Alt+M", "Ctrl+Shift+7", "Ctrl+Shift+8", "Ctrl+/", "Ctrl+Shift+C", "Ctrl+Alt+0", "Ctrl+Alt+1", "Ctrl+Alt+2", "Ctrl+Alt+3", "Ctrl+Alt+4", "Ctrl+Alt+5", "Ctrl+Alt+6", "Alt+Shift+5", "Ctrl+B", "Ctrl+I", "Ctrl+U", "Ctrl+Shift+.", "Ctrl+Shift+,", "Ctrl+Z", "Ctrl+Shift+Z", "Ctrl+Y", "Ctrl+A", "Ctrl+C", "Ctrl+V", "Ctrl+X", "Ctrl+Alt+C", "Ctrl+Alt+V", "Ctrl+F", "Ctrl+H", "Ctrl+G", "Ctrl+[", "Ctrl+]", "Ctrl+Shift+L", "Ctrl+Shift+R", "Ctrl+Shift+J", "Ctrl+Enter", "Ctrl+\\", "Ctrl+Shift+Y"];

  it("every one reaches the page first, on every system", async () => {
    const { SHORTCUTS, defaultKey, normalAccelerator, PAGE_FIRST, spaceNumberKeys, macTabAliases } = await import("../src/shared/shortcuts");
    for (const [platform, keys] of [["darwin", mac], ["win32", other], ["linux", other]] as const) {
      const m = platform === "darwin";
      const taken = new Map<string, string>();
      for (const s of SHORTCUTS) taken.set(normalAccelerator(defaultKey(s.id, m), m), s.id);
      // Favorites (⌘1 to ⌘9), spaces by number, and Ctrl+Tab on a Mac claim keys too.
      for (let n = 1; n <= 9; n++) taken.set(normalAccelerator(`CmdOrCtrl+${n}`, m), "favorite");
      for (const { key } of spaceNumberKeys({}, platform)) taken.set(normalAccelerator(key, m), "space number");
      for (const { key } of macTabAliases({}, m)) taken.set(normalAccelerator(key, m), "tab alias");
      const blocked = keys.map((k) => [k, taken.get(normalAccelerator(k, m))]).filter(([, id]) => id && !PAGE_FIRST.has(id as never));
      expect(blocked, platform).toEqual([]);
    }
  });

  it("⇧⌘V pastes without formatting on a Mac, with Chrome's keys", async () => {
    const { pasteAndMatchStyleKeys } = await import("../src/shared/shortcuts");
    expect(pasteAndMatchStyleKeys(true)).toEqual(["Cmd+Shift+V", "Cmd+Alt+Shift+V"]);
    const { readFileSync } = await import("node:fs");
    const menu = readFileSync(new URL("../src/main/menu.ts", import.meta.url), "utf8");
    expect(menu).toMatch(/pasteAndMatchStyleKeys\(mac\)\.map\(\(key, i\)[^\n]*role: "pasteAndMatchStyle", accelerator: key/);
  });

  it("the page-first keys are Cairn's find, copy address, back and forward", async () => {
    const { PAGE_FIRST } = await import("../src/shared/shortcuts");
    expect([...PAGE_FIRST].sort()).toEqual(["back", "copyUrl", "find", "forward"]);
  });
});

describe("in Google Docs, Sheets and Slides", () => {
  const doc = "https://docs.google.com/document/d/abc/edit";
  const sheet = "https://docs.google.com/spreadsheets/d/abc/edit#gid=0";
  const slides = "https://docs.google.com/presentation/d/abc/edit";
  const other = "https://example.com/notes";

  it("⇧⌘E (centre text) and ⌘D (fill down) reach the editor first; elsewhere Cairn's notes and pin win", async () => {
    const { pageHearsFirst } = await import("../src/shared/shortcuts");
    for (const url of [doc, sheet, slides]) {
      expect(pageHearsFirst("notes", url), url).toBe(true);
      expect(pageHearsFirst("pin", url), url).toBe(true);
    }
    expect(pageHearsFirst("notes", other)).toBe(false);
    expect(pageHearsFirst("pin", other)).toBe(false);
    // Only the editors, not Google's other pages, and never a look-alike host.
    expect(pageHearsFirst("notes", "https://docs.google.com/forms/d/abc/edit")).toBe(false);
    expect(pageHearsFirst("notes", "https://docs.google.com.example.net/document/d/abc")).toBe(false);
    expect(pageHearsFirst("pin", "http://docs.google.com/document/d/abc")).toBe(false);
  });

  it("⇧⌘F (find in all tabs) and ⌘S (sidebar) stay Cairn's, and all four are in Cairn's menus", async () => {
    const { pageHearsFirst } = await import("../src/shared/shortcuts");
    for (const url of [doc, sheet, slides]) {
      expect(pageHearsFirst("findAll", url)).toBe(false);
      expect(pageHearsFirst("toggleSidebar", url)).toBe(false);
    }
    const { readFileSync } = await import("node:fs");
    const menu = readFileSync(new URL("../src/main/menu.ts", import.meta.url), "utf8");
    for (const id of ["findAll", "toggleSidebar", "notes", "pin"]) expect(menu, id).toMatch(new RegExp(`accelerator: k\\("${id}"\\)(?![^\\n]*visible: false)`));
  });

  it("the whole table: every Docs, Sheets and Slides key reaches the editor unless Cairn keeps it on purpose", async () => {
    const { SHORTCUTS, defaultKey, normalAccelerator, pageHearsFirst } = await import("../src/shared/shortcuts");
    const kept = new Set(["findAll", "toggleSidebar"]);
    const editorKeys = ["Cmd+Shift+E", "Cmd+D", "Cmd+Shift+L", "Cmd+Shift+R", "Cmd+Shift+J", "Cmd+Shift+C", "Cmd+[", "Cmd+]", "Cmd+F", "Cmd+K", "Cmd+Alt+M", "Cmd+Shift+7", "Cmd+Shift+8", "Cmd+/", "Cmd+B", "Cmd+I", "Cmd+U", "Cmd+Shift+X", "Cmd+Alt+1", "Cmd+Alt+2", "Cmd+Alt+0", "Cmd+Shift+F", "Cmd+S"];
    for (const m of [true, false]) {
      const taken = new Map(SHORTCUTS.map((s) => [normalAccelerator(defaultKey(s.id, m), m), s.id]));
      for (const key of editorKeys) {
        const k = normalAccelerator(m ? key : key.replace("Cmd", "Ctrl"), m);
        const id = taken.get(k);
        if (!id) continue;
        expect(pageHearsFirst(id, doc) || kept.has(id), `${k} → ${id}`).toBe(true);
      }
    }
  });
});
