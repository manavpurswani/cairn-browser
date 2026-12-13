import { app } from "electron";
import type { AppUpdater } from "electron-updater";

/**
 * Self-updating, where a build can do it safely: the Windows installer and the Linux AppImage.
 * The update comes from the same GitHub release a person would download by hand, over HTTPS, and
 * electron-updater checks its SHA-512 against the release's latest.yml before using it. (Once the
 * Windows build is code-signed, set nsis publisherName too, and it checks the signature as well.)
 *
 * The Mac and the .deb keep the "new version is out" notice (updates.ts): macOS's updater
 * (Squirrel) refuses ad-hoc signed apps, and a .deb can only be installed with a root password.
 * The Mac joins in once it's signed with a Developer ID.
 */
export function canSelfUpdate(): boolean {
  if (!app.isPackaged) return false;
  return process.platform === "win32" || (process.platform === "linux" && !!process.env.APPIMAGE);
}

export interface SelfUpdate {
  /** Asks GitHub for a newer release and downloads it in the background. Never throws. */
  check(): Promise<void>;
  /** Quits, installs the downloaded update and opens Cairn again. */
  install(): void;
}

/**
 * ready: a newer version is downloaded and verified, and installs on restart (or on quit).
 * failed: checking or downloading didn't work, so the caller falls back to the notice.
 */
export async function selfUpdate(ready: (version: string) => void, failed: (error: unknown) => void): Promise<SelfUpdate> {
  // electron-updater is CommonJS and exposes autoUpdater through a getter, which Node's import()
  // doesn't list as a named export: it's on the module's exports, which import() calls default.
  const mod = (await import("electron-updater")) as { autoUpdater?: AppUpdater; default?: { autoUpdater?: AppUpdater } };
  const autoUpdater = mod.autoUpdater ?? mod.default?.autoUpdater;
  if (!autoUpdater) throw new Error("electron-updater has no autoUpdater");
  autoUpdater.logger = null;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;
  autoUpdater.allowDowngrade = false;
  // CI's update test: a feed on this computer offering a pretend newer version of this very build.
  // Only ever a local address, so the setting can't point a real install at someone else's server.
  const feed = process.env.CAIRN_SMOKE_TEST === "update" ? process.env.CAIRN_UPDATE_FEED : undefined;
  if (feed && /^http:\/\/127\.0\.0\.1:\d+\/$/.test(feed)) {
    autoUpdater.setFeedURL({ provider: "generic", url: feed });
    autoUpdater.autoInstallOnAppQuit = false;
  }
  autoUpdater.on("update-downloaded", (info) => ready(info.version));
  autoUpdater.on("error", (e) => failed(e));
  return {
    check: async () => {
      try {
        await autoUpdater.checkForUpdates();
      } catch (e) {
        failed(e);
      }
    },
    // Silent install (no installer windows), then open Cairn again.
    install: () => autoUpdater.quitAndInstall(true, true),
  };
}
