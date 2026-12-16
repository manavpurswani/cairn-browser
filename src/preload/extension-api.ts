/**
 * The preload for extension pages and background workers, in place of electron-chrome-extensions'
 * own (src/main/extensions.ts swaps them): chrome.alarms and runtime.onInstalled first, then the
 * library's APIs, which freeze `chrome` when they're done. One bundle, so that order always holds.
 * extension-browser makes `browser` the same finished object.
 * extension-report and extension-check say in the extension's console when the library's part fails.
 */
import "./extension-report";
import "./extension-alarms";
import "./extension-installed";
import "electron-chrome-extensions/preload";
import "./extension-browser";
import "./extension-check";
