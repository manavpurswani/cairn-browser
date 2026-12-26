/**
 * Two-finger swipes on a page go back and forward, as in Safari and Chrome. Runs in each tab's
 * top frame, in the preload's isolated world: pages can't reach it, and wheel events a page
 * makes up (isTrusted false) are ignored. A swipe only navigates when nothing under the pointer
 * can scroll that way, and a gesture that scrolled something never navigates, even when its
 * momentum reaches the edge.
 */
import { ipcRenderer } from "electron";

const DISTANCE = 140;

function canScrollX(target: EventTarget | null, dx: number): boolean {
  let el: Element | null = target instanceof Element ? target : document.scrollingElement;
  for (; el; el = el.parentElement) {
    const root = el === document.scrollingElement;
    if (!root && !/(auto|scroll|overlay)/.test(getComputedStyle(el).overflowX)) continue;
    if (el.scrollWidth <= el.clientWidth + 1) continue;
    if (dx < 0 ? el.scrollLeft > 0 : el.scrollLeft + el.clientWidth < el.scrollWidth - 1) return true;
  }
  return false;
}

// Find (⌘F, or whatever it's set to) reaches the page first, as in Chrome. Google Docs and other
// apps that draw their own text handle it and open their own find; when a page leaves it alone,
// Cairn's find bar opens. Every frame listens, since Docs takes keys in a frame of its own. Only
// real key presses with ⌘ or Ctrl count, and only which key it was is sent, never any text.
window.addEventListener(
  "keydown",
  (e) => {
    if (!e.isTrusted || e.repeat || !(e.metaKey || e.ctrlKey) || /^(Meta|Control|Shift|Alt)$/.test(e.key)) return;
    // Wait until every listener on the page has had the key, then look.
    window.setTimeout(() => {
      if (!e.defaultPrevented) ipcRenderer.send("cairn:key-unhandled", e.code);
    }, 0);
  },
  true,
);

if (window.top === window) {
  let travelled = 0;
  let started = false;
  let done = false;
  let quiet = 0;
  window.addEventListener(
    "wheel",
    (e) => {
      if (!e.isTrusted || e.ctrlKey) return; // ctrlKey: a pinch, which zooms
      window.clearTimeout(quiet);
      quiet = window.setTimeout(() => {
        travelled = 0;
        started = false;
        done = false;
      }, 250);
      const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.5;
      if (!started) {
        started = true;
        if (!sideways) done = true; // a gesture that starts as a scroll stays one
      }
      if (done || !sideways) return;
      if (canScrollX(e.target, e.deltaX)) {
        done = true;
        return;
      }
      travelled += e.deltaX;
      if (Math.abs(travelled) < DISTANCE) return;
      done = true;
      ipcRenderer.send("cairn:swipe", travelled < 0 ? -1 : 1);
    },
    { passive: true, capture: true },
  );
}
