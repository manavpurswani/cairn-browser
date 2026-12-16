/**
 * The preload for extension pages and background workers, in place of electron-chrome-extensions'
 * own (src/main/extensions.ts swaps them): chrome.alarms and runtime.onInstalled first, then the library's APIs, which
 * freeze `chrome` when they're done. One bundle, so that order always holds.
 */
import "./extension-alarms";
import "./extension-installed";
import "electron-chrome-extensions/preload";
