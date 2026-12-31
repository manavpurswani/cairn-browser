/** The application menu: every shortcut lives here, so it works whether focus is in a page or the sidebar. */
import { app, Menu, shell } from "electron";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { MenuItemConstructorOptions } from "electron";
import type { Cairn } from "./browser";
import { keyFor, macTabAliases, pasteAndMatchStyleKeys, spaceNumberKeys } from "../shared/shortcuts";
import type { ShortcutId } from "../shared/shortcuts";

export function buildMenu(c: Cairn): void {
  const t = c.t.bind(c);
  const mac = process.platform === "darwin";
  // The Setup's own keys where it has them; "" leaves the item without a shortcut.
  const k = (id: ShortcutId) => keyFor(c.keys, id, mac) || undefined;
  const spaces: MenuItemConstructorOptions[] = Array.from({ length: 9 }, (_, i) => ({
    label: `${i + 1}`,
    accelerator: `CmdOrCtrl+${i + 1}`,
    visible: false,
    click: () => c.activateNth(i + 1),
  }));
  // Written into packaged builds by scripts/notices.cjs; absent in development.
  const licences = join(process.resourcesPath, "licenses", "THIRD_PARTY_NOTICES.txt");
  const help: MenuItemConstructorOptions = {
    label: t("menu.help"),
    role: "help",
    submenu: [{ label: t("menu.licences"), enabled: existsSync(licences), click: () => void shell.showItemInFolder(licences) }],
  };
  const template: MenuItemConstructorOptions[] = [
    ...(mac
      ? [
          {
            label: app.name,
            submenu: [
              { role: "about" },
              { type: "separator" },
              { label: t("menu.settings"), accelerator: "Cmd+,", click: () => c.openSettings() },
              { type: "separator" },
              { role: "hide" },
              { role: "hideOthers" },
              { role: "unhide" },
              { type: "separator" },
              { role: "quit" },
            ] as MenuItemConstructorOptions[],
          },
        ]
      : []),
    {
      label: t("menu.file"),
      submenu: [
        { label: t("menu.newTab"), accelerator: k("newTab"), click: () => c.newTab() },
        { label: t("menu.newPrivate"), accelerator: k("newPrivate"), click: () => c.openPrivate() },
        { label: t("menu.openLocation"), accelerator: k("openLocation"), click: () => c.focusAddressOrCommand() },
        { label: t("menu.reopen"), accelerator: k("reopen"), click: () => c.reopenClosed() },
        { type: "separator" },
        { label: t("menu.closeTab"), accelerator: k("closeTab"), click: () => c.closeActive() },
        ...(mac ? [] : ([{ type: "separator" }, { label: t("menu.settings"), accelerator: "Ctrl+,", click: () => c.openSettings() }, { role: "quit" }] as MenuItemConstructorOptions[])),
      ],
    },
    {
      label: t("menu.edit"),
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        // Chrome's keys for it on a Mac (Electron's default there is only ⌥⇧⌘V); the second is hidden.
        // Elsewhere the role keeps Ctrl+Shift+V, which Chromium handles in the page.
        ...(mac
          ? pasteAndMatchStyleKeys(mac).map((key, i): MenuItemConstructorOptions => ({ role: "pasteAndMatchStyle", accelerator: key, visible: i === 0 }))
          : [{ role: "pasteAndMatchStyle" } as MenuItemConstructorOptions]),
        { role: "selectAll" },
        { type: "separator" },
        { label: t("menu.find"), accelerator: k("find"), click: () => c.openFind() },
        { label: t("menu.findAll"), accelerator: k("findAll"), click: () => void c.act({ type: "openFindAll" }) },
        { label: t("menu.copyUrl"), accelerator: k("copyUrl"), click: () => c.copyUrl() },
        { label: t("menu.copyCitation"), accelerator: k("copyCitation"), click: () => void c.cite("apa") },
        { label: t("menu.copyCitationMla"), click: () => void c.cite("mla") },
        { label: t("menu.copyCitationChicago"), click: () => void c.cite("chicago") },
      ],
    },
    {
      label: t("menu.view"),
      submenu: [
        { label: t("menu.toggleSidebar"), accelerator: k("toggleSidebar"), click: () => c.toggleCompact() },
        { label: t("menu.closeSplit"), click: () => c.closeSplit() },
        { label: t("menu.linkHints"), accelerator: k("linkHints"), click: () => c.linkHints() },
        { label: t("reader.toggle"), accelerator: k("reader"), click: () => c.readerMode() },
        { label: t("menu.notes"), accelerator: k("notes"), click: () => void c.act({ type: "notes", op: "toggle" }) },
        { type: "separator" },
        { label: t("nav.reload"), accelerator: k("reload"), click: () => c.nav("reload") },
        { label: t("nav.back"), accelerator: k("back"), click: () => c.nav("back") },
        { label: t("nav.forward"), accelerator: k("forward"), click: () => c.nav("forward") },
        { type: "separator" },
        { label: t("menu.zoomIn"), accelerator: k("zoomIn"), click: () => c.zoom(1) },
        { label: t("menu.zoomOut"), accelerator: k("zoomOut"), click: () => c.zoom(-1) },
        { label: t("menu.zoomReset"), accelerator: k("zoomReset"), click: () => c.zoom(0) },
        { type: "separator" },
        { label: t("menu.devtools"), accelerator: k("devtools"), click: () => c.devtools() },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: t("menu.tab"),
      submenu: [
        { label: t("menu.pin"), accelerator: k("pin"), click: () => c.togglePin() },
        { label: t("menu.duplicate"), accelerator: k("duplicate"), click: () => c.duplicateTab() },
        { label: t("menu.clearToday"), accelerator: k("clearToday"), click: () => c.clearUnpinned() },
        { label: t("menu.nextTab"), accelerator: k("nextTab"), click: () => c.cycleTab(1) },
        { label: t("menu.prevTab"), accelerator: k("prevTab"), click: () => c.cycleTab(-1) },
        { type: "separator" },
        { label: "→", accelerator: k("nextSpace"), visible: false, click: () => c.cycleSpace(1) },
        { label: "←", accelerator: k("prevSpace"), visible: false, click: () => c.cycleSpace(-1) },
        ...spaces,
        ...spaceNumberKeys(c.keys, process.platform).map(({ key, n }): MenuItemConstructorOptions => ({ label: key, accelerator: key, visible: false, click: () => c.switchToSpace(n) })),
        ...macTabAliases(c.keys, mac).map(({ key, id }): MenuItemConstructorOptions => ({ label: key, accelerator: key, visible: false, click: () => c.cycleTab(id === "nextTab" ? 1 : -1) })),
      ],
    },
    { label: t("menu.window"), role: "windowMenu" },
    help,
  ];
  // A page-first key the page left alone can reach a command twice: once from Cairn (the page's
  // preload says the key went unhandled) and once from the menu's own accelerator. It runs once.
  const guard = (items: MenuItemConstructorOptions[]): void => {
    for (const item of items) {
      if (Array.isArray(item.submenu)) guard(item.submenu);
      const click = item.click;
      if (click && !item.role) item.click = (mi, w, e) => void (c.menuMayRun(mi) && click(mi, w, e));
    }
  };
  guard(template);
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
