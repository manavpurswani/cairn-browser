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
