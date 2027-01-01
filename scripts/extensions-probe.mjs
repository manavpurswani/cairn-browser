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
  ["LanguageTool", "oldceeleldhonbafppcapldpdifcinji"],
  ["uBlock Origin Lite", "ddkjiahejlhfcafbddmgiahcphecmpfh"],
  ["Google Translate", "aapbdbdomjkkjkaonfhkkikfgjllcleb"],
  ["Vimium", "dbepggeogbaibhgnhhndojpepiihcmeb"],
  ["React Developer Tools", "fmkadmapgofadopljbjfkapdkoienihi"],
  ["Raindrop.io", "ldgfbffkinooeloadekpmfoklnobpien"],
  ["Notion Web Clipper", "knheggckgoiihginacbkhaalnibhilkk"],
];

// /watch changes when the probe says so (a watched page); /form has a box to type in.
let watchValue = "12";
const server = createServer((req, res) => {
  // A college portal's sign-in (Slate, used by MIT and Berkeley): the first stop sets a session
  // cookie and redirects to "&cookie=1", which shows an error if that cookie didn't come back.
  // Each case has its own path, so their cookies stay apart.
  const slate = req.url?.match(/^\/slate(\w)\/(frm|login)/);
  if (slate) {
    const [, k, step] = slate;
    const base = `/slate${k}`;
    if (step === "frm") {
      res.writeHead(302, { Location: `${base}/login?r=1`, "Set-Cookie": [`_node=n; Path=${base}/; HttpOnly`, `_hash=h; Path=${base}/; Max-Age=86400; HttpOnly`] }).end();
    } else if (!req.url.includes("cookie=1")) {
      res.writeHead(307, { Location: `${base}/login?r=1&cookie=1`, "Set-Cookie": `_cookie_test=1; Path=${base}/; HttpOnly` }).end();
    } else {
      const ok = /(^|; )_cookie_test=1/.test(req.headers.cookie ?? "");
      res.writeHead(ok ? 200 : 400, { "Content-Type": "text/html" }).end(`<!doctype html><title>${ok ? "Login" : "Error"}</title><p>${ok ? "Sign in" : "This browser does not appear to be configured to accept cookies."}</p>`);
    }
    return;
  }
  // A file to download: not a picture, so the Library asks for its file icon.
  if (req.url?.startsWith("/probe.pdf")) {
    res.writeHead(200, { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="probe.pdf"' }).end("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
    return;
  }
  const body = req.url?.startsWith("/watch")
    ? `<!doctype html><title>Watched</title><main><h1>Price list</h1><p>Today's price is ${watchValue} pounds, and it changes now and then.</p></main>`
    : req.url?.startsWith("/grabby")
      ? // Takes every key for itself, as Google Docs does with ⇧⌘E (centre text).
        "<!doctype html><title>Grabby</title><p>Keys</p><script>addEventListener('keydown', (e) => { e.preventDefault(); e.stopImmediatePropagation(); document.body.dataset.got = (document.body.dataset.got || '') + e.key; }, true)</script>"
      : req.url?.startsWith("/docslike")
      ? // Takes ⌘F / Ctrl+F in a frame of its own and opens its own find, as Google Docs does.
        "<!doctype html><title>Docs-like</title><iframe srcdoc=\"<p>inner</p><script>addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); parent.document.body.dataset.own = 'find'; } })</script>\"></iframe>"
      : req.url?.startsWith("/indent")
      ? // Uses ⌘[ / Ctrl+[ to indent and ⇧⌘C to count words, as Google Docs does, and has a box to paste into.
        "<!doctype html><title>Indent</title><div id=box contenteditable>x</div><script>addEventListener('keydown', (e) => { const k = e.key.toLowerCase(); if ((e.metaKey || e.ctrlKey) && (k === '[' || (e.shiftKey && k === 'c'))) { e.preventDefault(); document.body.dataset.got = (document.body.dataset.got || '') + (k === '[' ? 'indent ' : 'words '); } })</script>"
      : req.url?.startsWith("/form")
      ? "<!doctype html><title>Form</title><form><label>Message <textarea id=msg name=msg></textarea></label></form>"
      : "<!doctype html><title>Probe page</title><p>Probe</p>";
  res.writeHead(200, { "Content-Type": "text/html" }).end(body);
});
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
// Errors thrown while Cairn quits (src/main/index.ts logs them instead of showing dialogs).
const quitErrors = [];
app.process().stderr?.on("data", (d) => quitErrors.push(...`${d}`.split("\n").filter((l) => l.includes("Cairn: error while quitting")).map((l) => l.slice(0, 1500))));
const quitSteps = [];
app.process().stderr?.on("data", (d) => quitSteps.push(...`${d}`.split("\n").filter((l) => l.includes("Cairn: quit step")).map((l) => `${Date.now() % 100000} ${l.replace(/.*Cairn: quit step /, "").trim()}`)));
app.process().stderr?.on("data", (d) => appLog.push(...`${d}`.split("\n").filter((l) => /preload|service.?worker|crx|extension/i.test(l)).map((l) => l.slice(0, l.includes("Cairn: extension") ? 1200 : 300))));
/** What Cairn's preload said about an extension's APIs (src/preload/extension-report.ts). */
const preloadSaid = (id) => appLog.filter((l) => l.includes(`Cairn: extension ${id}`)).slice(0, 3);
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
    session.fromPartition("persist:cairn").serviceWorkers.on("console-message", (_e, d) => globalThis.__swLog.push(`${d.sourceUrl ?? ""} ${d.message}`.slice(0, 400)));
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
    const m = await inContents(tab, `({ content: document.documentElement.dataset.cairnContent, worker: document.documentElement.dataset.cairnWorker, alarms: document.documentElement.dataset.cairnAlarms })`);
    return m?.worker ? m : null;
  }, 50);
  check("page script runs", marks?.content === "ran");
  check("page script reaches the background worker", marks?.worker === "worker answered", marks?.worker);
  check("the worker can set alarms (chrome.alarms)", marks?.alarms === "cairn-probe", JSON.stringify(marks?.alarms ?? null));
  // What the library's preload gave the worker (it logs chrome's keys as it starts).
  console.log(`      ${(await main(() => globalThis.__swLog.filter((l) => l.includes("chrome has")))).join(" | ") || "worker logged no API list"}`);
  for (const l of appLog.filter((x) => x.includes("Cairn: extension")).slice(0, 4)) console.log(`      ${l}`);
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
    const apis = await inContents(popup, `document.body.dataset.apis`);
    check("popup can open tabs (chrome.tabs.create)", typeof apis === "string" && apis.startsWith("tabs.create function"), apis);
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
  // Closing a pinned tab removes it from the sidebar (it used to only put its page to sleep).
  await main((_e, i) => globalThis.__cairnAct({ type: "close", id: i }), peekId);
  const pinnedGone = await main((_e, i) => !globalThis.__cairnState().library.items[i] && !globalThis.__cairnState().library.spaces.some((s) => s.pinned.includes(i)), peekId);
  check("closing a pinned tab removes it", pinnedGone === true);

  // The Library's Capture button, then Enter: the whole page, saved to the Library's own folder.
  const capsBefore = await main(() => globalThis.__cairnState().captures.length);
  const shot = await main(() => globalThis.__cairnAct({ type: "captureArea", rect: null }));
  const capsAfter = await main(() => globalThis.__cairnState().captures.length);
  check("a capture is saved to the Library", shot?.ok === true && capsAfter === capsBefore + 1 && existsSync(join(profile, "Captures", shot.message ?? "-")), shot?.message ?? JSON.stringify(shot));

  /* ---------- Everyday features: they need the real app too ---------- */
  await main(() => {
    globalThis.__cairnNotified.length = 0;
  });
  const notified = () => main(() => globalThis.__cairnNotified.map((n) => n.title));
  const findTab = (u) => main((_e, x) => Object.values(globalThis.__cairnState().library.items).find((i) => i.kind === "tab" && i.url?.startsWith(x))?.id ?? null, u);

  // A reminder a moment from now, and a snoozed tab: both come due on the next tick (every 15 s).
  await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "new" }), `${page}?remind`);
  await waitFor(() => findContents(`${page}?remind`));
  const remindId = await findTab(`${page}?remind`);
  await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "new" }), `${page}?snooze`);
  await waitFor(() => findContents(`${page}?snooze`));
  const snoozeId = await findTab(`${page}?snooze`);
  const setR = await main((_e, i) => globalThis.__cairnAct({ type: "later", id: i, op: "remind", at: Date.now() + 1500 }), remindId);
  const setS = await main((_e, i) => globalThis.__cairnAct({ type: "later", id: i, op: "snooze", at: Date.now() + 1500 }), snoozeId);
  const asleep = await main((_e, i) => typeof globalThis.__cairnState().library.items[i]?.snoozeUntil === "number" && globalThis.__cairnState().activeTabId !== i, snoozeId);
  const laterState = () => main((_e, [r, z]) => {
    const st = globalThis.__cairnState();
    const pick = (i) => (st.library.items[i] ? { remindAt: st.library.items[i].remindAt ?? null, snoozeUntil: st.library.items[i].snoozeUntil ?? null } : "gone");
    return { remind: pick(r), snooze: pick(z), active: st.activeTabId === z ? "snoozed tab" : st.activeTabId === r ? "remind tab" : st.activeTabId, now: Date.now() };
  }, [remindId, snoozeId]);
  check("a reminder and a snooze can be set", setR?.ok !== false && setS?.ok !== false && asleep === true, JSON.stringify({ setR, setS, asleep, ...(await laterState()) }));
  const fired = await waitFor(async () => {
    const titles = await notified();
    return titles.length >= 2 ? titles : null;
  }, 100, 250);
  const awake = await main((_e, i) => globalThis.__cairnState().library.items[i]?.snoozeUntil === undefined, snoozeId);
  check("the reminder notifies and the snoozed tab comes back", fired !== null && awake === true, JSON.stringify({ fired, awake, notified: await notified(), ...(await laterState()) }));

  // A download lands in the Library and says so, and the Library showing it doesn't take the app
  // down (app.getFileIcon crashed Cairn on macOS 26 as soon as the Library listed a PDF).
  await main(() => {
    globalThis.__cairnNotified.length = 0;
  });
  const fileUrl = page.replace(/\/page$/, "/probe.pdf");
  await main((e, [from, u]) => e.webContents.getAllWebContents().find((w) => w.getURL().startsWith(from))?.downloadURL(u), [`${page}?remind`, fileUrl]);
  const download = await waitFor(() => main(() => globalThis.__cairnState().downloads.find((d) => d.name.startsWith("probe") && d.state === "completed") ?? null), 100, 200);
  const announced = await waitFor(async () => ((await notified()).length ? await notified() : null), 40, 250);
  const thumb = download ? await ui.evaluate((id) => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve("icon");
    img.onerror = () => resolve("plain");
    img.src = `cairn://files/download/${id}`;
  }), download.id) : null;
  await new Promise((r) => setTimeout(r, 1500));
  const alive = await main(() => 1).catch(() => 0);
  check("a download is announced, and the Library shows it without crashing", download !== null && announced !== null && thumb !== null && alive === 1, JSON.stringify({ download, announced, thumb, alive }));

  // Find in every open tab.
  await main(() => globalThis.__cairnAct({ type: "openFindAll" }));
  // A slow runner's background pages can miss one search's time limit: search again until two answer.
  const hits = await waitFor(async () => {
    await main(() => globalThis.__cairnAct({ type: "findAll", query: "Probe" }));
    const o = await waitFor(async () => {
      const x = await main(() => globalThis.__cairnState().overlay);
      return x?.kind === "findAll" && !x.busy ? x : null;
    }, 30, 200);
    const found = o?.results.filter((h) => h.count > 0) ?? [];
    return found.length >= 2 ? o.results : null;
  }, 6, 500);
  check("find in all tabs finds the text in open pages", (hits?.filter((h) => h.count > 0).length ?? 0) >= 2, `${hits?.length ?? 0} result(s)`);
  await main(() => globalThis.__cairnAct({ type: "closeOverlay" }));

  // Notes over the page: the panel opens, and a note written in it is kept and searchable.
  await main(() => globalThis.__cairnAct({ type: "notes", op: "toggle" }));
  const notesUi = await waitFor(() => app.windows().find((w) => w.url().includes("surface=notes")) ?? null, 50);
  const book = await main(() => globalThis.__cairnState().notes.book);
  check("notes open over the page", notesUi !== null && book !== null, JSON.stringify(book?.scope ?? null));
  if (book) {
    const written = { ...book, pages: [{ ...book.pages[0], blocks: [{ id: "probe1", type: "text", text: "Quartz notes from the probe" }] }] };
    await main((_e, b) => globalThis.__cairnAct({ type: "notes", op: "save", book: b }), written);
    await main(() => globalThis.__cairnAct({ type: "command", mode: "new" }));
    await main(() => globalThis.__cairnAct({ type: "query", query: "quartz" }));
    const found = await waitFor(() => main(() => globalThis.__cairnState().noteHits.length), 15);
    check("a note is kept and found from the command bar", (found ?? 0) >= 1 && (await main(() => globalThis.__cairnState().notes.list.length)) >= 1, `${found ?? 0} hit(s)`);
    await main(() => globalThis.__cairnAct({ type: "closeOverlay" }));
  }
  await main(() => globalThis.__cairnAct({ type: "notes", op: "close" }));

  // Cairn's shortcuts beat the page's: a page that takes every key still can't keep ⇧⌘E (notes).
  const grabby = page.replace("/page", "/grabby");
  await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "new" }), grabby);
  await waitFor(() => findContents(grabby));
  await waitFor(() => main(({ webContents }, u) => webContents.getAllWebContents().some((w) => w.getURL() === u && !w.isLoading()) || null, grabby));
  await main(({ webContents }, u) => {
    const w = webContents.getAllWebContents().find((x) => x.getURL() === u);
    w.focus();
    const mods = process.platform === "darwin" ? ["meta", "shift"] : ["control", "shift"];
    w.sendInputEvent({ type: "keyDown", keyCode: "E", modifiers: mods });
    w.sendInputEvent({ type: "keyUp", keyCode: "E", modifiers: mods });
  }, grabby);
  const claimed = await waitFor(() => main(() => globalThis.__cairnState().notes.book), 25);
  const pageGot = await main(({ webContents }, u) => webContents.getAllWebContents().find((w) => w.getURL() === u)?.executeJavaScript("document.body.dataset.got ?? ''"), grabby);
  check("Cairn's shortcut works on a page that takes every key", claimed !== null && !/e/i.test(pageGot ?? ""), JSON.stringify({ notes: claimed !== null, pageGot }));
  await main(() => globalThis.__cairnAct({ type: "notes", op: "close" }));

  // Find goes to the page first (as in Chrome): a page that handles ⌘F keeps it, Docs-style
  // pages that take it in a frame keep it, and a page that leaves it alone gets Cairn's find bar.
  const pressFind = (u, inFrame) => main(({ webContents }, [url, frame]) => {
    const w = webContents.getAllWebContents().find((x) => x.getURL() === url);
    w.focus();
    if (frame) void w.executeJavaScript("document.querySelector('iframe').contentWindow.focus()");
    setTimeout(() => {
      const mods = process.platform === "darwin" ? ["meta"] : ["control"];
      w.sendInputEvent({ type: "keyDown", keyCode: "F", modifiers: mods });
      w.sendInputEvent({ type: "keyUp", keyCode: "F", modifiers: mods });
    }, frame ? 300 : 0);
  }, [u, inFrame]);
  const findOpen = () => main(() => globalThis.__cairnState().overlay?.kind === "find");
  await main(() => globalThis.__cairnAct({ type: "closeOverlay" }));
  await pressFind(grabby, false);
  await sleep(1200);
  const grabbyFind = await findOpen();
  const grabbyGot = await main(({ webContents }, u) => webContents.getAllWebContents().find((w) => w.getURL() === u)?.executeJavaScript("document.body.dataset.got ?? ''"), grabby);
  check("a page that handles ⌘F keeps it, and Cairn's find bar stays shut", !grabbyFind && /f/i.test(grabbyGot ?? ""), JSON.stringify({ grabbyFind, grabbyGot }));
  const docslike = page.replace("/page", "/docslike");
  await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "new" }), docslike);
  await waitFor(() => main(({ webContents }, u) => webContents.getAllWebContents().some((w) => w.getURL() === u && !w.isLoading()) || null, docslike));
  await sleep(300);
  await pressFind(docslike, true);
  await sleep(1500);
  const docsFind = await findOpen();
  const own = await main(({ webContents }, u) => webContents.getAllWebContents().find((w) => w.getURL() === u)?.executeJavaScript("document.body.dataset.own ?? ''"), docslike);
  check("a Docs-style page opens its own find from a frame, and Cairn's stays shut", !docsFind && own === "find", JSON.stringify({ docsFind, own }));
  await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "new" }), page + "?plainfind");
  await waitFor(() => main(({ webContents }, u) => webContents.getAllWebContents().some((w) => w.getURL() === u && !w.isLoading()) || null, page + "?plainfind"));
  await sleep(300);
  await pressFind(page + "?plainfind", false);
  const plainFind = await waitFor(findOpen, 25);
  check("on a page that leaves ⌘F alone, Cairn's find bar opens", plainFind === true, JSON.stringify({ plainFind }));
  await main(() => globalThis.__cairnAct({ type: "closeOverlay" }));

  // Docs' own keys reach the page first, as in Chrome: ⌘[ indents there instead of going back,
  // ⇧⌘C counts words instead of copying the address. On a page that leaves them alone, Cairn's
  // commands run, once each: ⌘[ goes back one page, not two.
  const press = (u, key, shift = false) => main(({ webContents }, [url, k, s]) => {
    const w = webContents.getAllWebContents().find((x) => x.getURL() === url);
    if (!w) return false;
    w.focus();
    const mods = [process.platform === "darwin" ? "meta" : "control", ...(s ? ["shift"] : [])];
    w.sendInputEvent({ type: "keyDown", keyCode: k, modifiers: mods });
    w.sendInputEvent({ type: "keyUp", keyCode: k, modifiers: mods });
    return true;
  }, [u, key, shift]);
  const loaded = (u) => waitFor(() => main(({ webContents }, x) => webContents.getAllWebContents().some((w) => w.getURL() === x && !w.isLoading()) || null, u), 50);
  const indent = page.replace("/page", "/indent");
  await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "new" }), indent);
  await loaded(indent);
  await main(async ({ clipboard }) => void (await clipboard.writeText("before")));
  await press(indent, "[");
  await press(indent, "C", true);
  await sleep(1500);
  const docsKeys = await main(async ({ webContents, clipboard }, u) => ({ open: webContents.getAllWebContents().some((w) => w.getURL() === u), got: null, clip: await clipboard.readText() }), indent);
  docsKeys.got = await main(({ webContents }, u) => webContents.getAllWebContents().find((w) => w.getURL() === u)?.executeJavaScript("document.body.dataset.got ?? ''"), indent);
  check("Docs-style pages keep ⌘[ and ⇧⌘C (indent, word count)", docsKeys.open && /indent/.test(docsKeys.got ?? "") && /words/.test(docsKeys.got ?? "") && docsKeys.clip === "before", JSON.stringify(docsKeys));
  // Paste and Match Style: ⇧⌘V on a Mac, as in Chrome, and it pastes plain text.
  const pasteItems = await main(({ Menu }) => {
    const out = [];
    const walk = (items) => items.forEach((i) => (i.submenu ? walk(i.submenu.items) : String(i.role).toLowerCase() === "pasteandmatchstyle" && out.push(String(i.accelerator ?? ""))));
    walk(Menu.getApplicationMenu()?.items ?? []);
    return out;
  });
  await main(async ({ webContents, clipboard, ClipboardItem }, u) => {
    // This Electron's clipboard is the async, web-style one (ClipboardItem, promises).
    await clipboard.write([new ClipboardItem({ "text/plain": "Bold words", "text/html": "<b>Bold words</b>" })]);
    const w = webContents.getAllWebContents().find((x) => x.getURL() === u);
    w.focus();
    return w.executeJavaScript("const b = document.getElementById('box'); b.textContent = ''; b.focus(); true");
  }, indent);
  await main(({ webContents }, u) => webContents.getAllWebContents().find((x) => x.getURL() === u)?.pasteAndMatchStyle(), indent);
  await sleep(500);
  const pasted = await main(({ webContents }, u) => webContents.getAllWebContents().find((x) => x.getURL() === u)?.executeJavaScript("document.getElementById('box').innerHTML"), indent);
  const macKeys = process.platform !== "darwin" || (pasteItems.includes("Cmd+Shift+V") && pasteItems.includes("Cmd+Alt+Shift+V"));
  check("Paste and Match Style has Chrome's keys and pastes plain text", macKeys && /Bold words/.test(pasted ?? "") && !/<b>/i.test(pasted ?? ""), JSON.stringify({ pasteItems, pasted }));
  // A page that leaves ⌘[ alone: back one page, not two.
  const hop = (n) => `${page}?hop=${n}`;
  await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "new" }), hop(1));
  await loaded(hop(1));
  for (const n of [2, 3]) {
    await main(({ webContents }, [from, to]) => webContents.getAllWebContents().find((w) => w.getURL() === from)?.loadURL(to), [hop(n - 1), hop(n)]);
    await loaded(hop(n));
  }
  await press(hop(3), "[");
  await sleep(1500);
  const backTo = await main(({ webContents }, us) => us.find((u) => webContents.getAllWebContents().some((w) => w.getURL() === u)) ?? null, [hop(2), hop(1), hop(3)]);
  check("⌘[ on a page that leaves it alone goes back one page", backTo === hop(2), JSON.stringify({ backTo }));
  await main(async ({ clipboard }) => void (await clipboard.writeText("before")));
  await press(hop(2), "C", true);
  const copiedUrl = await waitFor(() => main(async ({ clipboard }) => { const text = await clipboard.readText(); return text !== "before" ? text : null; }), 25);
  check("⇧⌘C on a page that leaves it alone copies the address", copiedUrl === hop(2), JSON.stringify({ copiedUrl }));

  // In Google Docs, Sheets and Slides, ⇧⌘E (centre) and ⌘D (fill down) reach the editor first;
  // ⇧⌘F and ⌘S stay Cairn's. The Docs address is served locally, for this check only.
  const docUrl = "https://docs.google.com/document/d/cairn-probe/edit";
  const editorHtml = "<!doctype html><title>Doc</title><div contenteditable id=ed>text</div><script>document.getElementById('ed').focus(); addEventListener('keydown', (e) => { if (!(e.metaKey || e.ctrlKey)) return; const k = e.key.toLowerCase(); document.body.dataset.got = (document.body.dataset.got || '') + (e.shiftKey ? 'shift-' : '') + k + ' '; if (k === 'e' || k === 'd' || k === 's' || k === 'f') e.preventDefault(); }, true)</script>";
  await main(({ session, net }, [partition, url, html]) => {
    session.fromPartition(partition).protocol.handle("https", (req) => (req.url.startsWith(url) ? new Response(html, { headers: { "content-type": "text/html" } }) : net.fetch(req, { bypassCustomProtocolHandlers: true })));
  }, ["persist:cairn", docUrl, editorHtml]);
  await main(() => globalThis.__cairnAct({ type: "notes", op: "close" }));
  await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "new" }), docUrl);
  await loaded(docUrl);
  const docTab = await waitFor(() => findTab(docUrl), 25);
  const compactBefore = await main(() => globalThis.__cairnState().setup.layout.compact);
  await press(docUrl, "E", true);
  await press(docUrl, "D");
  await press(docUrl, "S");
  await press(docUrl, "F", true);
  await sleep(1500);
  const editor = await main((_e, [u, id]) => {
    const st = globalThis.__cairnState();
    return { notes: st.notes.book !== null, pinned: st.library.spaces.some((x) => x.pinned.includes(id)), compact: st.setup.layout.compact, overlay: st.overlay?.kind ?? null };
  }, [docUrl, docTab]);
  editor.got = await main(({ webContents }, u) => webContents.getAllWebContents().find((w) => w.getURL() === u)?.executeJavaScript("document.body.dataset.got ?? ''"), docUrl);
  check("in Google Docs, ⇧⌘E and ⌘D reach the editor; ⇧⌘F and ⌘S stay Cairn's", !editor.notes && !editor.pinned && /shift-e/.test(editor.got) && /\bd\b/.test(editor.got) && !/\bs\b/.test(editor.got) && !/shift-f/.test(editor.got) && editor.compact !== compactBefore && editor.overlay === "findAll", JSON.stringify({ ...editor, compactBefore }));
  await main(() => globalThis.__cairnAct({ type: "closeOverlay" }));
  if (editor.compact !== compactBefore) await press(docUrl, "S");
  await main((_e, i) => globalThis.__cairnAct({ type: "close", id: i }), docTab);
  await main(({ session }, partition) => session.fromPartition(partition).protocol.unhandle("https"), "persist:cairn");

  // Closing the tab on screen goes back where you came from: the tab that opened it, else the tab
  // you were on before it. Never the top of the space. Closing another tab leaves you where you are.
  const activeId = () => main(() => globalThis.__cairnState().activeTabId);
  const openNew = async (u) => {
    await main((_e, x) => globalThis.__cairnAct({ type: "open", input: x, where: "new" }), u);
    await loaded(u);
    return waitFor(() => findTab(u), 25);
  };
  const ct1 = await openNew(`${page}?close=t1`);
  const ct2 = await openNew(`${page}?close=t2`);
  const ct3 = await openNew(`${page}?close=t3`);
  await main((_e, i) => globalThis.__cairnAct({ type: "activate", id: i }), ct1);
  const freshTab = await openNew(`${page}?close=fresh`);
  await main((_e, i) => globalThis.__cairnAct({ type: "close", id: i }), freshTab);
  const afterFresh = await activeId();
  check("closing a new tab goes back to the tab you were on", afterFresh === ct1, JSON.stringify({ afterFresh, ct1, top: ct3 }));
  // A link in ct2 opens a tab; you look at ct1 and come back; ⌘W on it goes to ct2, the tab it came from.
  await main((_e, i) => globalThis.__cairnAct({ type: "activate", id: i }), ct2);
  await main(({ webContents }, [from, to]) => webContents.getAllWebContents().find((w) => w.getURL() === from)?.executeJavaScript(`window.open(${JSON.stringify(to)}, "_blank"); true`, true), [`${page}?close=t2`, `${page}?close=child`]);
  await loaded(`${page}?close=child`);
  const linked = await waitFor(() => findTab(`${page}?close=child`), 25);
  const linkParent = await main((_e, i) => globalThis.__cairnState().library.items[i]?.parent ?? null, linked);
  await main((_e, i) => globalThis.__cairnAct({ type: "activate", id: i }), ct1);
  await main((_e, i) => globalThis.__cairnAct({ type: "activate", id: i }), linked);
  // ⌘W closes an open card or panel first, as in Chrome: start with none.
  await main(() => globalThis.__cairnAct({ type: "closeOverlay" }));
  await main(({ Menu }) => {
    const walk = (items) => items.flatMap((i) => (i.submenu ? walk(i.submenu.items) : [i]));
    walk(Menu.getApplicationMenu()?.items ?? []).find((i) => String(i.accelerator ?? "") === "CmdOrCtrl+W")?.click();
  });
  const afterLink = await waitFor(async () => ((await activeId()) !== linked ? activeId() : null), 25);
  check("⌘W on a tab a link opened goes back to that link's tab", linkParent === ct2 && afterLink === ct2, JSON.stringify({ linkParent, ct2, afterLink }));
  // A page that closes itself (window.close()) goes back to the tab that opened it: you're on ct3,
  // its link opens a tab, and that page closes itself.
  await main((_e, i) => globalThis.__cairnAct({ type: "activate", id: i }), ct3);
  await main(({ webContents }, [from, to]) => webContents.getAllWebContents().find((w) => w.getURL() === from)?.executeJavaScript(`window.open(${JSON.stringify(to)}, "_blank"); true`, true), [`${page}?close=t3`, `${page}?close=self`]);
  await loaded(`${page}?close=self`);
  const selfTab = await waitFor(() => findTab(`${page}?close=self`), 25);
  const selfShown = (await activeId()) === selfTab;
  await main(({ webContents }, u) => webContents.getAllWebContents().find((w) => w.getURL() === u)?.executeJavaScript("window.close(); true", true), `${page}?close=self`);
  const selfGone = await waitFor(() => main((_e, i) => (globalThis.__cairnState().library.items[i] ? null : true), selfTab), 25);
  const afterSelf = await activeId();
  check("a page that closes itself closes its tab and goes back to the tab that opened it", selfGone === true && afterSelf === ct3, JSON.stringify({ selfShown, selfGone, afterSelf, ct3 }));
  // Closing a tab that isn't on screen changes nothing on screen.
  await main((_e, i) => globalThis.__cairnAct({ type: "close", id: i }), ct1);
  const afterOther = await activeId();
  check("closing a tab that isn't on screen keeps you where you are", afterOther === ct3, JSON.stringify({ afterOther, ct3 }));

  // A window too narrow for the whole sidebar (a small window, or display zoom at 200%) keeps only
  // the rail of spaces, and the page takes the room; wide again, the whole sidebar comes back.
  const pageX = () => main(() => {
    const w = globalThis.__cairnWin();
    const st = globalThis.__cairnState();
    const views = w.contentView.children.map((v) => ({ url: v.webContents?.getURL().slice(0, 60) ?? "", ...v.getBounds() }));
    const page = views.find((v) => v.url.startsWith("http") && v.width > 200);
    return { narrow: st.narrow, x: page?.x ?? -1, window: w.getContentBounds().width, visible: w.isVisible(), views: page ? undefined : views };
  });
  const sizeTo = (width) => main((_e, wd) => globalThis.__cairnWin().setContentSize(wd, 700), width);
  const wideBefore = await pageX();
  await sizeTo(720);
  const thin = await waitFor(async () => { const p = await pageX(); return p.narrow ? p : null; }, 25);
  await sizeTo(1200);
  const wideAgain = await waitFor(async () => { const p = await pageX(); return p.narrow === false ? p : null; }, 25);
  check("a narrow window keeps only the rail of spaces, and the page moves up to it", Boolean(thin) && thin.x === 44 && wideAgain?.x === 288, JSON.stringify({ wideBefore, thin, wideAgain }));

  // Ctrl+Tab moves to another tab from inside a page, on a Mac too (where the menu's own key is ⌘⌥↓).
  const fromTab = await main(() => globalThis.__cairnState().activeTabId);
  await main(({ webContents }, url) => {
    const w = webContents.getAllWebContents().find((x) => x.getURL() === url);
    w.focus();
    w.sendInputEvent({ type: "keyDown", keyCode: "Tab", modifiers: ["control"] });
    w.sendInputEvent({ type: "keyUp", keyCode: "Tab", modifiers: ["control"] });
  }, page + "?plainfind");
  const toTab = await waitFor(() => main((_e, from) => { const id = globalThis.__cairnState().activeTabId; return id && id !== from ? id : null; }, fromTab), 25);
  check("Ctrl+Tab in a page moves to another tab", Boolean(toTab), JSON.stringify({ fromTab, toTab }));

  // Watch a page: the first check sets what it looks like, the next one notices a change.
  const watched = page.replace("/page", "/watch");
  await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "new" }), watched);
  await waitFor(() => findContents(watched));
  const watchTab = await findTab(watched);
  const started = await main((_e, i) => globalThis.__cairnAct({ type: "watchPage", id: i }), watchTab);
  const baseline = await waitFor(async () => {
    const w = await main(() => globalThis.__cairnState().watches[0]);
    return w?.checkedAt ? w : null;
  }, 100, 250);
  watchValue = "19";
  if (baseline) await main((_e, i) => globalThis.__cairnAct({ type: "watch", op: "check", id: i }), baseline.id);
  const changed = await waitFor(async () => {
    const w = await main(() => globalThis.__cairnState().watches[0]);
    return w?.changedAt ? w : null;
  }, 50, 250);
  check("a watched page's change is noticed", started?.ok === true && changed !== null && /19/.test(changed.change), JSON.stringify({ started, baseline: baseline?.error, change: changed?.change ?? null }));
  if (baseline) await main((_e, i) => globalThis.__cairnAct({ type: "watch", op: "stop", id: i }), baseline.id);

  // Typed text is kept: words typed into a box (trusted input, through the DevTools protocol).
  const form = page.replace("/page", "/form");
  await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "new" }), form);
  const formTab = await waitFor(() => findContents(form));
  const typed = await main(async ({ webContents }, i) => {
    const w = webContents.fromId(i);
    if (!w) return "no page";
    try {
      if (!w.debugger.isAttached()) w.debugger.attach("1.3");
      await w.debugger.sendCommand("Runtime.evaluate", { expression: "document.getElementById('msg').focus()" });
      await w.debugger.sendCommand("Input.insertText", { text: "A long message I would hate to lose when the tab closes." });
      w.debugger.detach();
      return "typed";
    } catch (e) {
      return `cdp: ${e?.message ?? e}`;
    }
  }, formTab);
  const kept = await waitFor(async () => {
    const d = await main(() => globalThis.__cairnState().drafts);
    return d.length ? d : null;
  }, 25);
  check("text typed into a page is kept", kept?.[0]?.words >= 10, `${typed}; ${JSON.stringify(kept?.[0] ?? null)}`);

  // Pinch to zoom on a trackpad, through the DevTools protocol: a touchpad pinch ("mouse" source),
  // which every OS delivers as a pinch gesture into the page's visual zoom. (Ctrl+scroll with a
  // mouse wheel is Cairn's zoom-changed handler; DevTools can't send the wheel ticks that fire it.)
  const scale = await main(async ({ webContents }, i) => {
    const w = webContents.fromId(i);
    if (!w) return "no page";
    try {
      if (!w.debugger.isAttached()) w.debugger.attach("1.3");
      await w.debugger.sendCommand("Input.synthesizePinchGesture", { x: 200, y: 200, scaleFactor: 2, gestureSourceType: "mouse" });
      const r = await w.debugger.sendCommand("Runtime.evaluate", { expression: "visualViewport.scale", returnByValue: true });
      w.debugger.detach();
      return r?.result?.value;
    } catch (e) {
      return `cdp: ${e?.message ?? e}`;
    }
  }, formTab);
  check("pinching zooms the page", typeof scale === "number" && scale > 1.05, `${scale}; zoom events: ${JSON.stringify(await main(() => globalThis.__cairnZoom))}`);

  // Typing and closing the tab at once (⌘W straight after the last key) still keeps the text.
  const fast = page.replace("/page", "/form-fast");
  await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "new" }), fast);
  const fastContents = await waitFor(() => findContents(fast));
  const fastTab = await findTab(fast);
  const closedFast = await main(async ({ webContents }, [i, tab]) => {
    const w = webContents.fromId(i);
    if (!w) return "no page";
    try {
      if (!w.debugger.isAttached()) w.debugger.attach("1.3");
      await w.debugger.sendCommand("Runtime.evaluate", { expression: "document.getElementById('msg').focus()" });
      await w.debugger.sendCommand("Input.insertText", { text: "Typed in a hurry and closed the very next moment, before any pause." });
      w.debugger.detach();
      await globalThis.__cairnAct({ type: "close", id: tab });
      return "closed";
    } catch (e) {
      return `cdp: ${e?.message ?? e}`;
    }
  }, [fastContents, fastTab]);
  const keptFast = await waitFor(async () => (await main(() => globalThis.__cairnState().drafts)).find((d) => d.url.includes("/form-fast")) ?? null, 20, 250);
  check("text typed just before closing the tab is kept", keptFast?.words >= 10, `${closedFast}; ${JSON.stringify(keptFast)}`);

  // Moving a tab to another space from its right-click menu: the tab you're on goes with you, keeps
  // its page and back history, and browses as that space's login (another account's cookies).
  const home = await main(() => globalThis.__cairnState().library.activeSpaceId);
  await main(() => globalThis.__cairnAct({ type: "newSpace", name: "Moved", icon: "", tint: "#2f6fdf", account: "new" }));
  const moved = await main(() => globalThis.__cairnState().library.activeSpaceId);
  await main((_e, id) => globalThis.__cairnAct({ type: "switchSpace", id }), home);
  await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "new" }), `${page}?move1`);
  const moveContents = await waitFor(() => findContents(`${page}?move1`));
  await inContents(moveContents, "document.cookie = 'probe=home; max-age=3600; path=/'");
  await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "current" }), `${page}?move2`);
  await waitFor(() => findContents(`${page}?move2`));
  const moveTab = await main(() => globalThis.__cairnState().activeTabId);
  let menuMoved = true;
  try {
    await ui.locator('[aria-current="page"]').first().click({ button: "right", timeout: 5000 });
    await ui.getByRole("menuitem", { name: /Move to space/ }).click({ timeout: 5000 });
    await ui.getByRole("menuitem", { name: "Moved" }).click({ timeout: 5000 });
  } catch (e) {
    menuMoved = String(e).slice(0, 200);
  }
  const followed = await waitFor(async () => {
    const s = await main(() => globalThis.__cairnState());
    const there = s.library.spaces.find((x) => x.id === moved)?.today.includes(moveTab);
    return there && s.library.activeSpaceId === moved && s.activeTabId === moveTab ? s : null;
  }, 25);
  const page2 = await waitFor(() => findContents(`${page}?move2`), 25);
  const after2 = page2 ? await inContents(page2, "JSON.stringify({ cookie: document.cookie, back: history.length })") : null;
  const seen = after2 && after2 !== "timed out" ? JSON.parse(after2) : null;
  check("a tab moves to another space from its menu, and you go with it", menuMoved === true && followed !== null, JSON.stringify({ menuMoved, followed: followed !== null }));
  check("the moved tab keeps its page and history, as that space's login", seen !== null && !seen.cookie.includes("probe=home") && seen.back >= 2, JSON.stringify(seen ?? after2));
  // A tab you're not on just leaves; you stay where you are.
  await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "new" }), `${page}?move3`);
  await waitFor(() => findContents(`${page}?move3`));
  await main((_e, [id, space]) => globalThis.__cairnAct({ type: "moveToSpace", ids: [id], space }), [moveTab, home]);
  const stayed = await main(() => globalThis.__cairnState());
  check("moving a tab you're not on keeps you where you are", stayed.library.activeSpaceId === moved && stayed.library.spaces.find((x) => x.id === home)?.today.includes(moveTab) === true);

  // A college portal's sign-in, reached from another site as a link in Docs or Gmail is: in a tab,
  // in a Peek card made a tab, and in a card opened into a space with another login. Its cookie
  // check failed in Cairn for MIT and Berkeley.
  const portal = (k) => `${page.replace("127.0.0.1", "localhost").replace("/page", `/slate${k}/frm`)}`;
  const titleAt = (part) =>
    waitFor(() => main(({ webContents }, p) => {
      const w = webContents.getAllWebContents().find((x) => x.getURL().includes(p) && x.getURL().includes("cookie=1") && !x.isLoading());
      return w ? w.getTitle() : null;
    }, part), 40, 250);
  await main((_e, id) => globalThis.__cairnAct({ type: "switchSpace", id }), home);
  await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "new" }), portal("A"));
  const direct = await titleAt("/slateA/");
  check("a college portal's sign-in works in a tab", direct === "Login", String(direct));
  const from = `${page}?portals`;
  await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "new" }), from);
  await waitFor(() => findContents(from));
  const fromId = await main(() => globalThis.__cairnState().activeTabId);
  await main((_e, i) => globalThis.__cairnAct({ type: "pin", id: i }), fromId);
  const peekPortal = async (k) => {
    await main((_e, i) => globalThis.__cairnAct({ type: "activate", id: i }), fromId);
    await sleep(400);
    const contents = await waitFor(() => findContents(from));
    await main(async ({ webContents }, [i, u]) => {
      const w = webContents.fromId(i);
      const code = `(() => { const a = document.createElement("a"); a.href = ${JSON.stringify(u)}; a.target = "_blank"; document.body.append(a); a.click(); return true; })()`;
      try {
        if (!w.debugger.isAttached()) w.debugger.attach("1.3");
        await w.debugger.sendCommand("Runtime.evaluate", { expression: code, userGesture: true, returnByValue: true });
        w.debugger.detach();
      } catch {
        // reported below as no card
      }
    }, [contents, portal(k)]);
    return waitFor(async () => {
      const o = await main(() => globalThis.__cairnState().overlay);
      return o?.kind === "peek" && o.url.includes("cookie=1") && o.title ? o.title : null;
    }, 40, 250);
  };
  const inCard = await peekPortal("B");
  const cardPage = await main(({ webContents }) => webContents.getAllWebContents().find((w) => w.getURL().includes("/slateB/"))?.id ?? null);
  await main(() => globalThis.__cairnAct({ type: "peekOpen" }));
  const asTabTitle = await titleAt("/slateB/");
  const keptPages = await main(({ webContents }) => webContents.getAllWebContents().filter((w) => w.getURL().includes("/slateB/")).map((w) => w.id));
  check("a college portal's sign-in works in Peek and stays signed in as a tab", inCard === "Login" && asTabTitle === "Login", JSON.stringify({ inCard, asTabTitle }));
  check("Open as tab keeps the card's page instead of loading it again", keptPages.length === 1 && keptPages[0] === cardPage, JSON.stringify({ cardPage, keptPages }));
  const otherCard = await peekPortal("C");
  await main((_e, space) => globalThis.__cairnAct({ type: "peekOpen", space }), moved);
  const otherTitle = await titleAt("/slateC/");
  const otherSpace = await main(() => globalThis.__cairnState().library.activeSpaceId);
  check("opened into a space with another login, it starts the sign-in again there", otherCard === "Login" && otherTitle === "Login" && otherSpace === moved, JSON.stringify({ otherCard, otherTitle, inMoved: otherSpace === moved }));

  // Several tabs picked at once: ⇧-click a range, ⌘-click (Ctrl) one back out, then the group's menu
  // puts the rest in a new folder; the folder then moves to another space with everything in it.
  const multi = [];
  for (const k of [1, 2, 3]) {
    await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "new" }), `${page}?multi${k}`);
    await waitFor(() => findContents(`${page}?multi${k}`));
    multi.push(await main(() => globalThis.__cairnState().activeTabId));
  }
  const toggleKey = process.platform === "darwin" ? "Meta" : "Control";
  let picking = true;
  let pickedRows = 0;
  try {
    await ui.locator(`[data-tab="${multi[0]}"]`).click({ timeout: 5000 });
    await ui.locator(`[data-tab="${multi[2]}"]`).click({ modifiers: ["Shift"], timeout: 5000 });
    await ui.locator(`[data-tab="${multi[1]}"]`).click({ modifiers: [toggleKey], timeout: 5000 });
    pickedRows = await ui.locator("[data-picked]").count();
    await ui.locator(`[data-tab="${multi[0]}"]`).click({ button: "right", timeout: 5000 });
    await ui.getByRole("menuitem", { name: "New folder with these" }).click({ timeout: 5000 });
  } catch (e) {
    picking = String(e).slice(0, 200);
  }
  const grouped = await waitFor(() => main((_e, ids) => {
    const s = globalThis.__cairnState();
    const f = Object.values(s.library.items).find((i) => i.kind === "folder" && i.children.length === 2 && ids.every((id) => i.children.includes(id)));
    return f ? f.id : null;
  }, [multi[0], multi[2]]), 25);
  check("⇧-click and ⌘-click pick tabs, and the picks go into a new folder", picking === true && pickedRows === 2 && grouped !== null, JSON.stringify({ picking, pickedRows, grouped }));
  if (grouped) {
    await ui.keyboard.press("Escape");
    await main((_e, [ids, space]) => globalThis.__cairnAct({ type: "moveToSpace", ids, space }), [[grouped, multi[1]], home]);
    const homeHas = await main((_e, [f, t]) => {
      const s = globalThis.__cairnState().library.spaces.find((x) => x.pinned.includes(f));
      return s ? { space: s.id, tab: s.today.includes(t) } : null;
    }, [grouped, multi[1]]);
    check("a picked folder and tab move to another space together", homeHas?.space === home && homeHas.tab === true, JSON.stringify(homeHas));
  }

  // The private space never gets extensions.
  await main(() => globalThis.__cairnAct({ type: "privateSpace" }));
  const privateCount = await main(({ session }) => session.fromPartition("cairn-private").extensions.getAllExtensions().length);
  check("private space has no extensions", privateCount === 0, `${privateCount}`);

  /* ---------- 2. The Chrome Web Store ---------- */
  // Back to a normal space: the private one's toolbar is empty.
  await main(() => {
    const sp = globalThis.__cairnState().library.spaces.find((x) => !x.private);
    return globalThis.__cairnAct({ type: "switchSpace", id: sp.id });
  });
  await main(() => globalThis.__cairnAct({ type: "open", input: "about:blank", where: "new" }));
  await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "current" }), page);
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
    const info = await within(main(async ({ session, BrowserWindow }, i) => {
      const s = session.fromPartition("persist:cairn");
      const ext = s.extensions.getExtension(i);
      if (!ext) return { loaded: false };
      const injection = globalThis.__swLog.filter((l) => l.includes(i) && /injectExtensionAPIs|preload-error/.test(l)).slice(0, 3);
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
        // Some popups close their own window (window.close()) when they have nothing to show.
        popupText = win.isDestroyed() ? "(closed itself)" : await win.webContents.executeJavaScript("document.body?.innerText.replace(/\\s+/g, ' ').trim().slice(0, 80) ?? ''").catch(() => null);
        if (!win.isDestroyed()) win.destroy();
      }
      return { loaded: true, version: ext.version, kind: m.background?.type ?? "classic", injection, worker: m.background?.service_worker ? running : "none", popup: popupPath ? popupText : "no popup", errors: errors.slice(0, 3) };
    }, storeId).catch((e) => ({ loaded: true, errors: [`probe: ${e?.message ?? e}`] })), 30_000, { loaded: true, errors: ["probe: timed out"] });
    // The sidebar's button, as you see it: its icon, or a letter when Cairn couldn't serve one.
    const button = await ui.evaluate(async (i) => {
      for (let n = 0; n < 20; n++) {
        const el = document.querySelector("browser-action-list")?.shadowRoot?.getElementById(i);
        if (el && (el.classList.contains("no-icon") || el.style.backgroundImage)) return el.classList.contains("no-icon") ? `LETTER ${el.dataset.letter ?? ""}` : "icon";
        await new Promise((r) => setTimeout(r, 250));
      }
      return document.querySelector("browser-action-list")?.shadowRoot?.getElementById(i) ? "no image yet" : "NO BUTTON";
    }, storeId);
    // When it's a letter: the address the button asks for, and what it answers to the sidebar page
    // and to the main process, say whose fault it is.
    let served = "";
    if (button !== "icon") {
      const asked = await ui.evaluate(async (i) => {
        const list = document.querySelector("browser-action-list");
        const el = list?.shadowRoot?.getElementById(i);
        const url = `crx://extension-icon/${i}/32/2?${new URLSearchParams({ tabId: `${el?.tab ?? -1}`, partition: list?.getAttribute("partition") || "_self" })}`;
        const page = await fetch(url).then(
          async (r) => `${r.status} ${r.headers.get("content-type") ?? ""} ${(await r.arrayBuffer()).byteLength} bytes`,
          (e) => `fetch failed: ${e.message}`,
        );
        const img = await new Promise((r) => {
          const im = new Image();
          im.onload = () => r(`loads ${im.naturalWidth}x${im.naturalHeight}`);
          im.onerror = () => r("ERROR");
          im.src = url;
        });
        return { url, page, img };
      }, storeId);
      const fromMain = await main(async ({ session }, u) => session.defaultSession.fetch(u).then(async (r) => `${r.status} ${(await r.arrayBuffer()).byteLength} bytes`, (e) => `fetch failed: ${e.message}`), asked.url);
      served = `${asked.url} · page fetch ${asked.page} · <img> ${asked.img} · main ${fromMain}`;
    }
    const workerLog = await main((_e, i) => (globalThis.__swLog ?? []).filter((l) => l.includes(i)).slice(-4), storeId);
    console.log(`  ${name}: button ${button}${served ? ` (${served})` : ""}${workerLog.length ? ` · worker said: ${workerLog.join(" | ")}` : ""}`);
    if (storeId === "oldceeleldhonbafppcapldpdifcinji") {
      // It checks no text until you accept its privacy policy, on the page it opens when it hears
      // chrome.runtime.onInstalled (Cairn sends that: Electron doesn't).
      let welcome = [];
      for (let n = 0; n < 16 && !welcome.length; n++) {
        welcome = await main(({ webContents }) => webContents.getAllWebContents().map((w) => w.getURL()).filter((u) => u.includes("languagetool.org/webextension/welcome")));
        if (!welcome.length) await sleep(500);
      }
      check("LanguageTool opens its welcome page when added", welcome.length > 0, welcome[0] ?? "no tab");
      check("LanguageTool's button shows its icon", button === "icon", button);
      // Press it, as you would: its popup should open and stay open.
      await ui.evaluate((i) => document.querySelector("browser-action-list")?.shadowRoot?.getElementById(i)?.click(), storeId);
      await sleep(2500);
      const popup = await main(({ webContents }, i) => webContents.getAllWebContents().filter((w) => w.getURL().startsWith(`chrome-extension://${i}/popup`)).map((w) => (w.isDestroyed() ? "destroyed" : w.getURL().split("/").pop())), storeId);
      check("LanguageTool's popup opens from its button", popup.length > 0, JSON.stringify(popup));
      // Removing it (Settings → Extensions → Remove): gone from every space, and its folder deleted.
      await main((_e, i) => globalThis.__cairnAct({ type: "removeExtension", id: i }), storeId);
      await sleep(1000);
      const loaded = await main(({ session }, i) => (session.fromPartition("persist:cairn").extensions.getExtension(i) ? "still loaded" : ""), storeId);
      const stillThere = await ui.evaluate((i) => (document.querySelector("browser-action-list")?.shadowRoot?.getElementById(i) ? "button still there" : ""), storeId);
      check("an extension can be removed", !loaded && !stillThere, [loaded, stillThere].filter(Boolean).join(", ") || "gone");
    }
    console.log(`  ${name}: installed ${info.version ?? "?"} in ${secs}s · ${info.kind} worker ${info.worker === true ? "running" : info.worker === false ? "NOT running" : "none"} · popup ${info.popup === "no popup" ? "none" : info.popup ? `"${info.popup}"` : "EMPTY"}${info.errors?.length ? ` · errors: ${info.errors.join(" | ")}` : ""}${info.injection?.length ? ` · preload: ${info.injection.join(" | ")}` : ""}`);
    for (const l of preloadSaid(storeId)) console.log(`      ${l}`);
  }

  /* ---------- Last, since it crashes a page process on purpose ---------- */
  // A page whose process died while you were elsewhere comes back when you return to it
  // (it used to stay on Cairn's "stopped" page, or frozen, until a reload).
  // Its own site, so its process isn't shared with the other test pages (Linux shares one per site).
  const deadUrl = `${page.replace("127.0.0.1", "localhost")}?dead`;
  await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "new" }), deadUrl);
  await waitFor(() => findContents(deadUrl));
  const deadId = await findTab(deadUrl);
  await main(({ webContents }, u) => webContents.getAllWebContents().find((w) => w.getURL().startsWith(u))?.forcefullyCrashRenderer(), deadUrl);
  const died = await waitFor(() => main(({ webContents }, [u, i]) => (globalThis.__cairnState().live?.[i]?.crashed || webContents.getAllWebContents().some((w) => w.getURL().startsWith(u) && w.isCrashed()) ? true : null), [deadUrl, deadId]), 120, 250);
  await main((_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "new" }), `${page}?elsewhere`);
  await waitFor(() => findContents(`${page}?elsewhere`));
  await main((_e, i) => globalThis.__cairnAct({ type: "activate", id: i }), deadId);
  const revived = await waitFor(
    () => main(({ webContents }, [u, i]) => (!globalThis.__cairnState().live?.[i]?.crashed && webContents.getAllWebContents().some((w) => w.getURL().startsWith(u) && !w.isCrashed() && !w.isLoading()) ? true : null), [deadUrl, deadId]),
    60,
    250,
  );
  if (died !== true && process.platform === "linux") {
    // Electron's forced crash doesn't take on the Linux runners; Mac and Windows prove this check.
    console.log(`skip  a page that died in the background comes back (the page couldn't be crashed here)`);
  } else check("a page that died in the background comes back when you return to it", died === true && revived === true, JSON.stringify({ died, revived }));
} catch (e) {
  failures.push(`probe crashed: ${e instanceof Error ? e.message : e}`);
  console.log(`FAIL  probe crashed: ${e instanceof Error ? e.stack : e}`);
} finally {
  // Quit as a person does (⌘Q), with every tab and extension of the run still open: no errors on the way out.
  // One account signs out on quit, so the quit goes through that path too (it used to leave Cairn running).
  await within(
    main(() => {
      const a = globalThis.__cairnState().library.accounts.find((x) => x.id !== "main");
      return a ? globalThis.__cairnAct({ type: "account", op: "forget", id: a.id, on: true }) : null;
    }).catch(() => undefined),
    5_000,
    undefined,
  );
  // The tabs kept on disk before quitting: quitting must not take any of them away.
  const keptBefore = await within(
    main(() => {
      const lib = globalThis.__cairnState().library;
      return lib.spaces.filter((s) => !s.private).flatMap((s) => [...s.pinned, ...s.today]);
    }).catch(() => []),
    5_000,
    [],
  );
  const exited = new Promise((r) => app.process().once("exit", r));
  const tail = [];
  app.process().stderr?.on("data", (d) => tail.push(...`${d}`.split("\n").filter((l) => l.trim()).map((l) => l.slice(0, 240))));
  await within(
    main(({ app: a }) => {
      setTimeout(() => a.quit(), 50);
      return true;
    }).catch((e) => String(e)),
    5_000,
    undefined,
  );
  const quit = await within(exited.then(() => true), 30_000, false);
  await sleep(300);
  // When it doesn't quit: what's still open, to say why.
  const alive = quit
    ? null
    : await within(
        main(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => `${w.isDestroyed() ? "destroyed" : `${w.isVisible() ? "shown" : "hidden"} ${w.webContents.getURL().slice(0, 80)}`}`)).catch((e) => String(e).slice(0, 200)),
        5_000,
        "no answer",
      );
  let keptAfter = null;
  try {
    const onDisk = JSON.parse((await import("node:fs")).readFileSync(join(profile, "library.json"), "utf8"));
    keptAfter = onDisk.spaces.flatMap((s) => [...s.pinned, ...s.today]);
  } catch (e) {
    keptAfter = String(e).slice(0, 120);
  }
  const lost = Array.isArray(keptAfter) ? keptBefore.filter((id) => !keptAfter.includes(id)) : keptBefore;
  check("quitting keeps every tab", keptBefore.length > 0 && lost.length === 0, `${keptBefore.length} before, ${lost.length} lost${Array.isArray(keptAfter) ? "" : `; ${keptAfter}`}`);
  check(
    "quitting with tabs open shows no errors",
    quit && quitErrors.length === 0,
    `${quit ? "quit" : "didn't quit within 30 s"}; steps: ${JSON.stringify(quitSteps)}; ${quitErrors.length} error(s)${quitErrors[0] ? `: ${quitErrors.slice(0, 3).join(" || ")}` : ""}${alive ? `; windows: ${JSON.stringify(alive)}; last output: ${JSON.stringify(tail.slice(-8))}` : ""}`,
  );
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
