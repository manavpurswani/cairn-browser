/**
 * Runs Chrome extensions in the built desktop app (out/) and reports what works. CI only: it opens
 * windows, so never on a developer's own machine unasked. Cairn runs on a throwaway profile, deleted at the end.
 *
 * 1. Cairn's own test extension (test/fixtures/extension): page script, background worker, storage,
 *    the toolbar button and its popup, a right-click item, and none of it in the private space.
 *    Also tab basics that need the real app: Duplicate, the tab menu's Copy link, and Peek.
 *    Any failure here fails the run.
 * 2. Popular extensions straight from the Chrome Web Store: whether each installs (signature checked),
 *    starts and draws its popup. A report; only an install failure of the first two fails the run.
 *
 *   npm run build && node scripts/extensions-probe.mjs      (Linux: xvfb-run -a node ...)
 */
import { _electron as electron } from "playwright-core";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const electronPath = createRequire(import.meta.url)("electron");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const within = (promise, ms, fallback) => Promise.race([promise, sleep(ms).then(() => fallback)]);
setTimeout(() => {
  console.log("\nextensions probe timed out");
  process.exit(2);
}, 12 * 60_000);

/** Extensions people ask for, by Web Store ID. The first two must install. */
const STORE = [
  ["Bitwarden", "nngceckbapebfimnlniiiahkandclblb"],
  ["Dark Reader", "eimadpbcbfnmbkopoojfekhnkhdbieeh"],
  ["1Password", "aeblfdkhhhdcdjpifhhbdiojplfjncoa"],
  ["Proton Pass", "ghmbeldphafepmbegfdlkpapadhbakde"],
  ["LastPass", "hdokiejnpimakedhajhdlcegeplioahd"],
  ["Grammarly", "kbfnbcaeplbcioakkpcpgfkobkghlhen"],
  ["uBlock Origin Lite", "ddkjiahejlhfcafbddmgiahcphecmpfh"],
  ["Google Translate", "aapbdbdomjkkjkaonfhkkikfgjllcleb"],
  ["Vimium", "dbepggeogbaibhgnhhndojpepiihcmeb"],
  ["React Developer Tools", "fmkadmapgofadopljbjfkapdkoienihi"],
  ["Raindrop.io", "ldgfbffkinooeloadekpmfoklnobpien"],
  ["Notion Web Clipper", "knheggckgoiihginacbkhaalnibhilkk"],
];

const server = createServer((_req, res) => res.writeHead(200, { "Content-Type": "text/html" }).end("<!doctype html><title>Probe page</title><p>Probe</p>"));
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const page = `http://127.0.0.1:${server.address().port}/page`;

const work = mkdtempSync(join(tmpdir(), "cairn-ext-probe-"));
const profile = join(work, "profile");
mkdirSync(profile);
const failures = [];
const check = (name, ok, detail = "") => {
  if (!ok) failures.push(name);
  console.log(`${ok ? "ok  " : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};

const app = await electron.launch({ executablePath: electronPath, args: [join(ROOT, "out", "main", "index.js")], env: { ...process.env, CAIRN_USER_DATA: profile, ELECTRON_ENABLE_LOGGING: "1" }, timeout: 60_000 });
// Electron's own log (preload and service-worker errors), printed when a check needs explaining.
const appLog = [];
app.process().stderr?.on("data", (d) => appLog.push(...`${d}`.split("\n").filter((l) => /preload|service.?worker|crx|extension/i.test(l)).map((l) => l.slice(0, 300))));
const main = (fn, arg) => app.evaluate(fn, arg);
const findContents = (prefix) => main(({ webContents }, p) => webContents.getAllWebContents().find((w) => w.getURL().startsWith(p) && !w.isLoading())?.id ?? null, prefix);
const inContents = (id, code) => within(main(({ webContents }, [i, c]) => webContents.fromId(i)?.executeJavaScript(c, true), [id, code]), 10_000, "timed out");
async function waitFor(fn, tries = 50, ms = 200) {
  for (let i = 0; i < tries; i++) {
    const v = await fn();
    if (v) return v;
    await sleep(ms);
  }
  return null;
}

try {
  await app.firstWindow();
  await main(() => new Promise((r) => (globalThis.__cairnAct ? r() : setTimeout(r, 1000))));
  // The window's UI (the sidebar), not the overlay that shares the window or a tab.
  const ui = await waitFor(() => app.windows().find((w) => w.url().includes("surface=chrome")) ?? null, 50);
  if (!ui) throw new Error("Cairn's UI page never appeared");
  // What extensions' background workers print, to explain a failure.
  await main(({ session }) => {
    globalThis.__swLog = [];
    session.fromPartition("persist:cairn").on("preload-error", (_e, path, error) => globalThis.__swLog.push(`preload-error ${path}: ${error}`.slice(0, 400)));
    session.fromPartition("persist:cairn").serviceWorkers.on("console-message", (_e, d) => globalThis.__swLog.push(`${d.message}`.slice(0, 400)));
  });
  await main(() => globalThis.__cairnAct({ type: "view", view: "browser" }));
  await main(() => globalThis.__cairnAct({ type: "extensions", on: true }));
  check("extensions turn on", (await main(() => globalThis.__cairnState().extensions.on)) === true);

  /* ---------- 1. Cairn's own test extension ---------- */
  const id = await main((_e, p) => globalThis.__cairnExtensions.loadUnpacked(p), join(ROOT, "test", "fixtures", "extension"));
  check("test extension loads", typeof id === "string" && id.length === 32, String(id));
  await sleep(1500);

  await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "new" }), page);
  const tab = await waitFor(() => findContents(page));
  check("page opens", tab !== null);
  const marks = await waitFor(async () => {
    const m = await inContents(tab, `({ content: document.documentElement.dataset.cairnContent, worker: document.documentElement.dataset.cairnWorker })`);
    return m?.worker ? m : null;
  }, 50);
  check("page script runs", marks?.content === "ran");
  check("page script reaches the background worker", marks?.worker === "worker answered", marks?.worker);
  if (marks?.worker !== "worker answered") {
    const seen = await inContents(tab, `JSON.stringify(document.documentElement.dataset)`);
    const log = await main(() => globalThis.__swLog.filter((l) => l.includes("cairn-probe")));
    console.log(`      page marks: ${seen}\n      worker said: ${JSON.stringify(log)}`);
  }

  const items = await waitFor(async () => {
    const labels = await main((_e, u) => globalThis.__cairnExtensions.menu(u), page);
    return labels.includes("Cairn test item") ? labels : null;
  }, 25);
  // Known gap on Linux: Electron registers electron-chrome-extensions' service-worker preload there
  // but never runs it (no preload-error either), so background workers lack chrome.contextMenus and
  // the library's other additions. Reported, not failed, on Linux until that's fixed upstream.
  if (process.platform === "linux" && items === null) console.log("known  right-click menu item (Linux: the background-worker preload doesn't run)");
  else check("right-click menu gets the extension's item", items !== null);
  if (!items) {
    const labels = await main((_e, u) => globalThis.__cairnExtensions.menu(u), page);
    const urls = await main(({ webContents }) => webContents.getAllWebContents().map((w) => w.getURL()).filter((u) => u.startsWith("http")));
    const log = await main(() => globalThis.__swLog.slice(0, 40));
    const preloads = await main(({ session }) => session.fromPartition("persist:cairn").getPreloadScripts().map((p) => `${p.type} ${p.filePath}`));
    console.log(`      menu labels: ${JSON.stringify(labels)}\n      tabs: ${JSON.stringify(urls)}\n      worker said: ${JSON.stringify(log)}\n      preloads: ${JSON.stringify(preloads)}\n      electron log: ${JSON.stringify(appLog.slice(-30))}`);
  }

  // The toolbar button, in Cairn's sidebar: press it and its popup opens.
  const buttons = await waitFor(() => ui.evaluate(() => document.querySelector("browser-action-list")?.shadowRoot?.querySelectorAll(".action").length ?? 0), 50);
  check("toolbar button shows in the sidebar", (buttons ?? 0) >= 1, `${buttons ?? 0} button(s)`);
  if (!buttons) {
    const why = await ui.evaluate(async () => {
      const el = document.querySelector("browser-action-list");
      const state = await globalThis.browserAction?.getState?.(el?.getAttribute("partition") ?? "").catch((e) => String(e));
      return { lists: document.querySelectorAll("browser-action-list").length, partition: el?.getAttribute("partition"), defined: !!customElements.get("browser-action-list"), state: JSON.stringify(state)?.slice(0, 300) };
    });
    console.log(`      toolbar: ${JSON.stringify(why)}`);
  }
  await ui.evaluate(() => document.querySelector("browser-action-list")?.shadowRoot?.querySelector(".action")?.click());
  const popup = await waitFor(() => findContents(`chrome-extension://${id}/popup.html`), 50);
  check("toolbar button opens its popup", popup !== null);
  if (popup) {
    const seen = await waitFor(async () => {
      const d = await inContents(popup, `({ tab: document.body.dataset.tab, last: document.body.dataset.last })`);
      return d?.tab && d?.last ? d : null;
    }, 25);
    check("popup sees the active tab", seen?.tab === page, seen?.tab);
    check("popup reads what the worker stored", seen?.last === page, seen?.last);
  }

  // Not extensions, but they need the real app too: duplicating a tab keeps its back history,
  // and the tab menu's "Copy link" really reaches the clipboard (it once failed silently).
  const second = `${page}?second`;
  await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "current" }), second);
  await waitFor(() => findContents(second));
  const before = await main(() => globalThis.__cairnState().activeTabId);
  await main(() => globalThis.__cairnAct({ type: "duplicate" }));
  const copies = await waitFor(async () => {
    const found = await main(({ webContents }, u) => webContents.getAllWebContents().filter((w) => w.getURL() === u && !w.isLoading()).map((w) => w.navigationHistory.canGoBack()), second);
    return found.length >= 2 ? found : null;
  }, 50);
  const after = await main(() => globalThis.__cairnState().activeTabId);
  check("duplicating a tab opens a copy and shows it", copies !== null && after !== before, `${copies?.length ?? 0} tab(s)`);
  check("the copy keeps the back history", copies?.every(Boolean) === true);
  await main(({ clipboard }) => clipboard.writeText("nothing yet"));
  await main((_e, id) => globalThis.__cairnAct({ type: "copyLink", id }), before);
  await sleep(300);
  const copied = await main(({ clipboard }) => clipboard.readText());
  check("the tab menu's Copy link copies the address", copied === second, JSON.stringify(copied));

  // Peek: a pinned tab's link to another site opens in a card, a today tab's in a new tab.
  // localhost and 127.0.0.1 count as two sites.
  const peekFrom = `${page}?peek`;
  const elsewhere = (n) => page.replace("127.0.0.1", "localhost").replace("/page", `/other${n}`);
  await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "new" }), peekFrom);
  const peekTab = await waitFor(() => findContents(peekFrom));
  await inContents(peekTab, `window.open(${JSON.stringify(elsewhere(1))}); true`);
  const asTab = await waitFor(() => main(({ webContents }, u) => webContents.getAllWebContents().some((w) => w.getURL().startsWith(u)), elsewhere(1)), 25);
  const overlayAfterToday = await main(() => globalThis.__cairnState().overlay?.kind ?? null);
  check("a today tab's link to another site opens a tab", asTab === true && overlayAfterToday !== "peek", `overlay ${overlayAfterToday}`);
  const peekId = await main((_e, u) => {
    const s = globalThis.__cairnState();
    return Object.values(s.library.items).find((i) => i.kind === "tab" && i.url?.startsWith(u))?.id ?? null;
  }, peekFrom);
  const childParent = await main((_e, u) => {
    const s = globalThis.__cairnState();
    return Object.values(s.library.items).find((i) => i.kind === "tab" && i.url?.startsWith(u))?.parent ?? null;
  }, elsewhere(1));
  check("a link's tab sits under the tab it came from", childParent !== null && childParent === peekId, String(childParent));
  await main((_e, i) => globalThis.__cairnAct({ type: "pin", id: i }), peekId);
  // Back to that tab: the first link moved you to the new one, and a page in the background can't open windows.
  await main((_e, i) => globalThis.__cairnAct({ type: "activate", id: i }), peekId);
  await sleep(500);
  const pinnedTab = await waitFor(() => findContents(peekFrom));
  // A click on a target=_blank link, as a trusted user gesture through the DevTools protocol:
  // Chromium's popup blocker lets a scripted window.open through only once.
  const clicked = await main(async ({ webContents }, [i, u]) => {
    const w = webContents.fromId(i);
    if (!w) return "no page";
    const code = `(() => { const a = document.createElement("a"); a.href = ${JSON.stringify(u)}; a.target = "_blank"; document.body.append(a); a.click(); return { visible: document.visibilityState, focus: document.hasFocus(), active: navigator.userActivation?.isActive ?? null }; })()`;
    try {
      if (!w.debugger.isAttached()) w.debugger.attach("1.3");
      const r = await w.debugger.sendCommand("Runtime.evaluate", { expression: code, userGesture: true, returnByValue: true });
      w.debugger.detach();
      return r?.result?.value ?? r;
    } catch (e) {
      return `cdp: ${e?.message ?? e}`;
    }
  }, [pinnedTab, elsewhere(2)]);
  const peeked = await waitFor(async () => {
    const o = await main(() => globalThis.__cairnState().overlay);
    return o?.kind === "peek" ? o : null;
  }, 25);
  check("a pinned tab's link to another site opens in Peek", peeked?.url?.startsWith(elsewhere(2)) === true, JSON.stringify(peeked?.url ?? null));
  if (!peeked) {
    const why = await main(({ BrowserWindow, webContents }, [i, u]) => {
      const s = globalThis.__cairnState();
      const space = s.library.spaces.find((x) => x.pinned.includes(i) || x.today.includes(i));
      return {
        zone: space ? (space.pinned.includes(i) ? "pinned" : "today") : "none",
        url: s.library.items[i]?.url,
        overlay: s.overlay?.kind ?? null,
        windows: BrowserWindow.getAllWindows().length,
        contents: webContents.getAllWebContents().map((w) => `${w.getType()} ${w.getURL().slice(0, 80)}`),
        dispositions: globalThis.__cairnOpens ?? [],
        u,
      };
    }, [peekId, peekFrom]);
    console.log(`      ${JSON.stringify({ ...why, before: peekTab, after: pinnedTab, clicked })}`);
  }
  await main(() => globalThis.__cairnAct({ type: "closeOverlay" }));

  // The Library's Capture button, then Enter: the whole page, saved to the Library's own folder.
  const capsBefore = await main(() => globalThis.__cairnState().captures.length);
  const shot = await main(() => globalThis.__cairnAct({ type: "captureArea", rect: null }));
  const capsAfter = await main(() => globalThis.__cairnState().captures.length);
  check("a capture is saved to the Library", shot?.ok === true && capsAfter === capsBefore + 1 && existsSync(join(profile, "Captures", shot.message ?? "-")), shot?.message ?? JSON.stringify(shot));

  // The private space never gets extensions.
  await main(() => globalThis.__cairnAct({ type: "privateSpace" }));
  const privateCount = await main(({ session }) => session.fromPartition("cairn-private").extensions.getAllExtensions().length);
  check("private space has no extensions", privateCount === 0, `${privateCount}`);

  /* ---------- 2. The Chrome Web Store ---------- */
  console.log("\nChrome Web Store extensions:");
  for (const [name, storeId] of STORE) {
    const started = Date.now();
    const r = await within(main((_e, i) => globalThis.__cairnExtensions.install(i), storeId), 120_000, { ok: false, message: "timed out" });
    const secs = ((Date.now() - started) / 1000).toFixed(1);
    if (!r?.ok) {
      console.log(`  ${name}: install FAILED (${r?.message ?? "?"})`);
      if (storeId === STORE[0][1] || storeId === STORE[1][1]) failures.push(`${name} installs`);
      continue;
    }
    await sleep(2500);
    const info = await main(async ({ session, BrowserWindow }, i) => {
      const s = session.fromPartition("persist:cairn");
      const ext = s.extensions.getExtension(i);
      if (!ext) return { loaded: false };
      const m = ext.manifest;
      const running = Object.values(s.serviceWorkers.getAllRunning()).some((w) => w.scope?.startsWith(`chrome-extension://${i}/`));
      const popupPath = m.action?.default_popup;
      let popupText = null;
      const errors = [];
      if (popupPath) {
        const win = new BrowserWindow({ show: false, width: 400, height: 600, webPreferences: { session: s, sandbox: true, contextIsolation: true } });
        win.webContents.on("console-message", (e) => {
          if (e.level === "error") errors.push(String(e.message).slice(0, 160));
        });
        await win.loadURL(`chrome-extension://${i}/${popupPath.replace(/^\//, "")}`).catch((e) => errors.push(`load: ${e.message}`));
        await new Promise((r) => setTimeout(r, 4000));
        popupText = await win.webContents.executeJavaScript("document.body?.innerText.replace(/\\s+/g, ' ').trim().slice(0, 80) ?? ''").catch(() => null);
        win.destroy();
      }
      return { loaded: true, version: ext.version, worker: m.background?.service_worker ? running : "none", popup: popupPath ? popupText : "no popup", errors: errors.slice(0, 3) };
    }, storeId);
    console.log(`  ${name}: installed ${info.version ?? "?"} in ${secs}s · worker ${info.worker === true ? "running" : info.worker === false ? "NOT running" : "none"} · popup ${info.popup === "no popup" ? "none" : info.popup ? `"${info.popup}"` : "EMPTY"}${info.errors?.length ? ` · errors: ${info.errors.join(" | ")}` : ""}`);
  }
} catch (e) {
  failures.push(`probe crashed: ${e instanceof Error ? e.message : e}`);
  console.log(`FAIL  probe crashed: ${e instanceof Error ? e.stack : e}`);
} finally {
  await within(app.close(), 15_000, undefined);
  server.close();
  try {
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  } catch {
    // Windows can hold a cache file a little after Cairn quits; the runner is thrown away anyway.
  }
}

console.log(failures.length ? `\n${failures.length} failed: ${failures.join(", ")}` : "\nall extension checks passed");
process.exit(failures.length ? 1 : 0);
