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

