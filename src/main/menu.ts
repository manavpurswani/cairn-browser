/** The application menu: every shortcut lives here, so it works whether focus is in a page or the sidebar. */
import { app, Menu } from "electron";
import type { MenuItemConstructorOptions } from "electron";
import type { Cairn } from "./browser";

export function buildMenu(c: Cairn): void {
  const t = c.t.bind(c);
  const mac = process.platform === "darwin";
  const spaces: MenuItemConstructorOptions[] = Array.from({ length: 9 }, (_, i) => ({
    label: `${i + 1}`,
    accelerator: `CmdOrCtrl+${i + 1}`,
    visible: false,
    click: () => c.activateNth(i + 1),
  }));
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
        { label: t("menu.newTab"), accelerator: "CmdOrCtrl+T", click: () => c.newTab() },
        { label: t("menu.newPrivate"), accelerator: "CmdOrCtrl+Shift+N", click: () => c.openPrivate() },
        { label: t("menu.openLocation"), accelerator: "CmdOrCtrl+L", click: () => c.focusAddressOrCommand() },
        { label: t("menu.reopen"), accelerator: "CmdOrCtrl+Shift+T", click: () => c.reopenClosed() },
        { type: "separator" },
        { label: t("menu.closeTab"), accelerator: "CmdOrCtrl+W", click: () => c.closeActive() },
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
        { role: "pasteAndMatchStyle" },
        { role: "selectAll" },
        { type: "separator" },
        { label: t("menu.find"), accelerator: "CmdOrCtrl+F", click: () => c.openFind() },
        { label: t("menu.copyUrl"), accelerator: "CmdOrCtrl+Shift+C", click: () => c.copyUrl() },
      ],
    },
    {
      label: t("menu.view"),
      submenu: [
        { label: t("menu.toggleSidebar"), accelerator: "CmdOrCtrl+S", click: () => c.toggleCompact() },
        { label: t("menu.closeSplit"), click: () => c.closeSplit() },
        { label: t("reader.toggle"), accelerator: "CmdOrCtrl+Alt+R", click: () => c.readerMode() },
        { type: "separator" },
        { label: t("nav.reload"), accelerator: "CmdOrCtrl+R", click: () => c.nav("reload") },
        { label: t("nav.back"), accelerator: "CmdOrCtrl+[", click: () => c.nav("back") },
        { label: t("nav.forward"), accelerator: "CmdOrCtrl+]", click: () => c.nav("forward") },
        { type: "separator" },
        { label: t("menu.zoomIn"), accelerator: "CmdOrCtrl+=", click: () => c.zoom(1) },
        { label: t("menu.zoomOut"), accelerator: "CmdOrCtrl+-", click: () => c.zoom(-1) },
        { label: t("menu.zoomReset"), accelerator: "CmdOrCtrl+0", click: () => c.zoom(0) },
        { type: "separator" },
        { label: t("menu.devtools"), accelerator: mac ? "Cmd+Alt+I" : "Ctrl+Shift+I", click: () => c.devtools() },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: t("menu.tab"),
      submenu: [
        { label: t("menu.pin"), accelerator: "CmdOrCtrl+D", click: () => c.togglePin() },
        { label: t("menu.nextTab"), accelerator: mac ? "Cmd+Alt+Down" : "Ctrl+Tab", click: () => c.cycleTab(1) },
        { label: t("menu.prevTab"), accelerator: mac ? "Cmd+Alt+Up" : "Ctrl+Shift+Tab", click: () => c.cycleTab(-1) },
        { type: "separator" },
        { label: "→", accelerator: "Ctrl+Right", visible: false, click: () => c.cycleSpace(1) },
        { label: "←", accelerator: "Ctrl+Left", visible: false, click: () => c.cycleSpace(-1) },
        ...spaces,
      ],
    },
    { label: t("menu.window"), role: "windowMenu" },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
