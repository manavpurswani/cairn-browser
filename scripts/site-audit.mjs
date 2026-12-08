// Daily-driver audit: opens real sites in Cairn on a throwaway profile and
// records what each page sees, with a screenshot of every tab.
//
//   npm run build && node scripts/site-audit.mjs [check ...]
//
// Screenshots and a JSON report go to .playwright-shots/ (gitignored).
// Never signs in to anything: checks stop at the first step that needs a
// real account, so no credentials are typed.
import { _electron as electron } from "playwright";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const shots = join(root, ".playwright-shots");
mkdirSync(shots, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), "cairn-audit-"));
writeFileSync(join(profile, "prefs.json"), JSON.stringify({ lang: "en", onboarded: true, permissions: {} }));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Each check gets the tab's Playwright page and returns findings. */
const CHECKS = {
  async identity(page) {
    await page.goto("https://example.com/", { waitUntil: "domcontentloaded" });
    return page.evaluate(async () => ({
      ua: navigator.userAgent,
      brands: navigator.userAgentData?.brands,
      full: await navigator.userAgentData?.getHighEntropyValues(["fullVersionList", "platform"]).catch(() => null),
      webdriver: navigator.webdriver,
    }));
  },
  async google(page) {
    await page.goto("https://accounts.google.com/ServiceLogin?hl=en", { waitUntil: "domcontentloaded" });
    const field = page.locator("#identifierId, input[name=identifier], input[type=email]").first();
    await field.waitFor({ timeout: 20000 });
    // A made-up address: enough to reach Google's browser check, which runs before the password step.
    await field.fill("cairn.audit@example.com");
    await page.keyboard.press("Enter");
    await sleep(7000);
    const text = await page.evaluate(() => document.body.innerText.slice(0, 1500));
    return {
      url: page.url(),
      blocked: /may not be secure|browser or app/i.test(text),
      text: text.replace(/\s+/g, " ").slice(0, 400),
    };
  },
  async gmail(page) {
    await page.goto("https://mail.google.com/mail/?hl=en", { waitUntil: "domcontentloaded" });
    await sleep(4000);
    return { url: page.url(), title: await page.title() };
  },
  async docs(page) {
    await page.goto("https://docs.google.com/document/u/0/?hl=en", { waitUntil: "domcontentloaded" });
    await sleep(5000);
    const text = await page.evaluate(() => document.body.innerText.slice(0, 600));
    return { url: page.url(), title: await page.title(), unsupported: /not supported|unsupported browser|upgrade your browser/i.test(text) };
  },
  async youtube(page) {
    await page.goto("https://www.youtube.com/watch?v=jNQXAC9IVRw&hl=en", { waitUntil: "domcontentloaded" });
    await sleep(3000);
    // Consent wall in some regions.
    await page.locator("button:has-text('Reject all'), button:has-text('Accept all')").first().click({ timeout: 3000 }).catch(() => undefined);
    await page.waitForSelector("#movie_player video", { timeout: 20000 });
    await page.evaluate(() => {
      const v = document.querySelector("#movie_player video");
      v.muted = true;
      return v.play().catch(() => undefined);
    });
    await sleep(8000);
    return page.evaluate(() => {
      const v = document.querySelector("#movie_player video");
      return {
        url: location.href,
        error: v.error?.message,
        currentTime: v.currentTime,
        paused: v.paused,
        readyState: v.readyState,
        width: v.videoWidth,
        h264: MediaSource.isTypeSupported('video/mp4; codecs="avc1.42E01E"'),
        vp9: MediaSource.isTypeSupported('video/webm; codecs="vp9"'),
        av1: MediaSource.isTypeSupported('video/mp4; codecs="av01.0.05M.08"'),
        aac: MediaSource.isTypeSupported('audio/mp4; codecs="mp4a.40.2"'),
      };
    });
  },
  async meet(page) {
    await page.goto("https://meet.google.com/?hl=en", { waitUntil: "domcontentloaded" });
    await sleep(5000);
    const text = await page.evaluate(() => document.body.innerText.slice(0, 800));
    return { url: page.url(), title: await page.title(), unsupported: /not supported|unsupported|switch to/i.test(text), text: text.replace(/\s+/g, " ").slice(0, 300) };
  },
  async arc(_page, app) {
    // Imports this machine's real Arc profile into the throwaway Cairn profile; Arc's files are only read.
    const result = await app.evaluate(() => globalThis.__cairnAct({ type: "importBrowser", id: "arc", library: true, history: false, backup: false }));
    await app.evaluate(() => globalThis.__cairnAct({ type: "closeOverlay" }));
    await sleep(2500);
    const chrome = app.windows().find((w) => w.url().includes("surface=chrome"));
    await chrome?.screenshot({ path: join(shots, "arc-sidebar.png") });
    const state = await app.evaluate(() => globalThis.__cairnState());
    const lib = state.library;
    const tabs = Object.values(lib.items).filter((i) => i.kind === "tab");
    return {
      ok: result.ok,
      counts: result.counts,
      spaces: lib.spaces.length,
      favorites: lib.favorites.length,
      tabs: tabs.length,
      withFavicon: tabs.filter((t) => t.favicon).length,
      nonHttp: tabs.filter((t) => !/^https?:/.test(t.url)).map((t) => t.url.split(":")[0]),
    };
  },
  async camera(page, app) {
    // Allows camera+mic on Cairn's prompt, then checks the page actually got them and sees the permission as granted.
    await page.goto("https://example.com/", { waitUntil: "domcontentloaded" });
    const gum = page.evaluate(() =>
      navigator.mediaDevices.getUserMedia({ video: true, audio: true }).then((s) => {
        const kinds = s.getTracks().map((t) => t.kind);
        s.getTracks().forEach((t) => t.stop());
        return kinds;
      }, (e) => `${e.name}: ${e.message}`),
    );
    await sleep(1500);
    const overlay = await app.evaluate(() => globalThis.__cairnState().overlay);
    if (overlay?.kind === "permission") await app.evaluate((_e, id) => globalThis.__cairnAct({ type: "permission", id, allow: true }), overlay.id);
    const first = await Promise.race([gum, sleep(15000).then(() => "timeout")]);
    const after = await page.evaluate(async () => ({
      camera: (await navigator.permissions.query({ name: "camera" })).state,
      microphone: (await navigator.permissions.query({ name: "microphone" })).state,
      devices: (await navigator.mediaDevices.enumerateDevices()).map((d) => `${d.kind}:${d.label ? "labelled" : "blank"}`),
    }));
    const overlayAgain = await app.evaluate(() => globalThis.__cairnState().overlay);
    return { prompt: overlay?.permission, first, after, promptedAgain: overlayAgain };
  },
  async passkey(page, app) {
    // Google's passkey step can't be reached without a real account, so load its address directly
    // and check the notice follows the tab in and out of it.
    await page.goto("https://accounts.google.com/v3/signin/challenge/pk?hl=en", { waitUntil: "domcontentloaded" }).catch(() => undefined);
    await sleep(2000);
    const landed = page.url();
    // Google redirects a cold visit away from the step, so feed the step's address to the notice logic.
    if (!landed.includes("/challenge/pk")) await app.evaluate(() => globalThis.__cairnNotice("https://accounts.google.com/v3/signin/challenge/pk/presend"));
    await sleep(600);
    const during = await app.evaluate(() => globalThis.__cairnState().overlay);
    const card = app.windows().find((w) => w.url().includes("surface=overlay"));
    await card?.screenshot({ path: join(shots, "passkey-notice.png") }).catch(() => undefined);
    await page.goto("https://example.com/", { waitUntil: "domcontentloaded" });
    await sleep(800);
    const after = await app.evaluate(() => globalThis.__cairnState().overlay);
    return { landed, during, after };
  },
  async reader(page, app) {
    // Reader mode on a real article: inert view (JS off), captured as a real window; a non-article is refused.
    const act = (a) => app.evaluate((_e, x) => globalThis.__cairnAct(x), a);
    const state = () => app.evaluate(() => globalThis.__cairnState());
    await page.goto("https://example.com/", { waitUntil: "domcontentloaded" });
    const notArticle = await act({ type: "reader" });
    await page.goto("https://en.wikipedia.org/wiki/Cairn", { waitUntil: "domcontentloaded" });
    await sleep(1500);
    const on = await act({ type: "reader" });
    await sleep(1500);
    const readerTab = (await state()).reader;
    const view = await app.evaluate(({ webContents }) => {
      const w = webContents.getAllWebContents().find((x) => x.getURL().startsWith("data:text/html"));
      return w && { js: w.getLastWebPreferences()?.javascript, title: w.getTitle() };
    });
    // Render the reader page's own document in a hidden window (JS off) and capture it.
    const png = await app.evaluate(async ({ webContents, BrowserWindow }) => {
      const w = webContents.getAllWebContents().find((x) => x.getURL().startsWith("data:text/html"));
      if (!w) return null;
      const probe = new BrowserWindow({ show: false, width: 900, height: 900, webPreferences: { javascript: false, partition: "cairn-reader-probe" } });
      await probe.loadURL(w.getURL());
      await new Promise((r) => setTimeout(r, 800));
      const img = (await probe.webContents.capturePage()).toPNG().toString("base64");
      probe.destroy();
      return img;
    });
    if (png) (await import("node:fs")).writeFileSync(join(shots, "reader-view.png"), Buffer.from(png, "base64"));
    await act({ type: "reader" });
    await sleep(500);
    return { notArticle: notArticle.message, on: on.ok, readerTab: Boolean(readerTab), readerView: view, afterToggleOff: (await state()).reader };
  },
  async crash(page, app) {
    // Kill the page's process: Cairn shows its own page with Reload, and Reload brings the page back.
    const state = () => app.evaluate(() => globalThis.__cairnState());
    await page.goto("https://example.com/", { waitUntil: "domcontentloaded" });
    await app.evaluate(({ webContents }) => webContents.getAllWebContents().find((w) => w.getURL().startsWith("https://example.com"))?.forcefullyCrashRenderer());
    await sleep(1200);
    const id = (await state()).activeTabId;
    const crashed = (await state()).live[id]?.crashed;
    const chrome = app.windows().find((w) => w.url().includes("surface=chrome"));
    await chrome.screenshot({ path: join(shots, "crashed.png") });
    await chrome.click("main button:has-text(\"Reload\")");
    await sleep(2500);
    const after = (await state()).live[id];
    return { crashed, afterReload: { crashed: after?.crashed ?? false, title: after?.title } };
  },
  async pip(page, app) {
    // A video with sound pops out when you switch tabs, comes back when you return; mute toggles.
    const act = (a) => app.evaluate((_e, x) => globalThis.__cairnAct(x), a);
    const state = () => app.evaluate(() => globalThis.__cairnState());
    await page.goto("https://www.youtube.com/watch?v=jNQXAC9IVRw&hl=en", { waitUntil: "domcontentloaded" });
    await page.locator("button:has-text('Reject all'), button:has-text('Accept all')").first().click({ timeout: 3000 }).catch(() => undefined);
    await page.waitForSelector("#movie_player video", { timeout: 20000 });
    await page.evaluate(() => {
      const v = document.querySelector("#movie_player video");
      v.muted = false;
      v.volume = 0.05;
      return v.play().catch((e) => e.name);
    });
    await sleep(4000);
    const video = (await state()).activeTabId;
    const audible = (await state()).live[video]?.audible;
    await act({ type: "mute", id: video });
    await sleep(300);
    const mutedState = (await state()).live[video]?.muted;
    await act({ type: "mute", id: video });
    await act({ type: "open", input: "https://example.com/", where: "new" });
    await sleep(2500);
    const popped = await page.evaluate(() => Boolean(document.pictureInPictureElement));
    await act({ type: "activate", id: video });
    await sleep(1500);
    const back = await page.evaluate(() => Boolean(document.pictureInPictureElement));
    return { audible, mutedAfterClick: mutedState, pipAfterSwitchingAway: popped, pipAfterComingBack: back };
  },
  async peek(page, app) {
    // A link from another app opens in a preview card; Open as tab keeps it; dismissing adds nothing.
    const act = (a) => app.evaluate((_e, x) => globalThis.__cairnAct(x), a);
    const state = () => app.evaluate(() => globalThis.__cairnState());
    const fromApp = (url) => app.evaluate(({ app: a }, u) => a.emit("open-url", { preventDefault() {} }, u), url);
    await page.goto("https://example.com/", { waitUntil: "domcontentloaded" });
    const tabsBefore = (await state()).library.spaces[0].today.length;
    await fromApp("https://www.iana.org/help/example-domains");
    await sleep(3000);
    const shown = (await state()).overlay;
    const wid = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes("surface=chrome")).getMediaSourceId());
    try {
      (await import("node:child_process")).execFileSync("screencapture", ["-x", `-l${wid.split(":")[1]}`, join(shots, "peek-window.png")]);
    } catch {}
    // The card and toolbar live in the overlay; the page is a separate view inside it.
    const card = app.windows().find((w) => w.url().includes("surface=overlay"));
    await card?.screenshot({ path: join(shots, "peek-card.png") });
    const tabsDuringPeek = (await state()).library.spaces[0].today.length;
    await act({ type: "peekOpen" });
    await sleep(800);
    const afterOpen = await state();
    const kept = afterOpen.library.items[afterOpen.activeTabId]?.url;
    await fromApp("https://example.org/");
    await sleep(1500);
    await act({ type: "closeOverlay" });
    await sleep(500);
    const afterDismiss = await state();
    return {
      peekShown: shown?.kind === "peek" ? `${shown.title} @ ${shown.frame.width}x${shown.frame.height}` : shown,
      tabsAddedWhilePeeking: tabsDuringPeek - tabsBefore,
      openAsTab: kept,
      tabsAddedByDismissedPeek: afterDismiss.library.spaces[0].today.length - afterOpen.library.spaces[0].today.length,
      overlayAfterDismiss: afterDismiss.overlay,
    };
  },
  async split(page, app) {
    // Two tabs side by side; clicking the right one makes it active; opening a third leaves split view.
    const act = (a) => app.evaluate((_e, x) => globalThis.__cairnAct(x), a);
    const state = () => app.evaluate(() => globalThis.__cairnState());
    await page.goto("https://example.com/", { waitUntil: "domcontentloaded" });
    const left = (await state()).activeTabId;
    const before = new Set(app.windows());
    await act({ type: "open", input: "https://www.iana.org/help/example-domains", where: "new" });
    let right;
    for (let i = 0; i < 40 && !right; i++) {
      right = app.windows().find((w) => !before.has(w) && w.url().includes("iana"));
      if (!right) await sleep(250);
    }
    await right.waitForLoadState("domcontentloaded");
    const rightId = (await state()).activeTabId;
    await act({ type: "activate", id: left });
    await act({ type: "split", id: rightId });
    await sleep(1200);
    const bounds = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children.map((c) => c.getBounds()).filter((b) => b.width > 0 && b.y > 0));
    const id = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes("surface=chrome")).getMediaSourceId());
    const { execFileSync } = await import("node:child_process");
    try {
      execFileSync("screencapture", ["-x", `-l${id.split(":")[1]}`, join(shots, "split-view.png")]);
    } catch {}
    await right.click("body");
    await sleep(500);
    const activeAfterClick = (await state()).activeTabId === rightId ? "right" : "left";
    await act({ type: "open", input: "https://example.org/", where: "new" });
    await sleep(800);
    return { panes: bounds.map((b) => `${b.x},${b.width}`), activeAfterClick, splitAfterThirdTab: (await state()).split };
  },
  async private(page, app) {
    // A private space: no history, not on disk, its own in-memory cookies.
    const act = (a) => app.evaluate((_e, x) => globalThis.__cairnAct(x), a);
    const state = () => app.evaluate(() => globalThis.__cairnState());
    await page.goto("https://example.com/", { waitUntil: "domcontentloaded" });
    await page.evaluate(() => (document.cookie = "who=default; max-age=3600; path=/"));
    await act({ type: "privateSpace" });
    await act({ type: "closeOverlay" });
    const before = new Set(app.windows());
    await act({ type: "open", input: "https://example.com/?private", where: "new" });
    let tab;
    for (let i = 0; i < 40 && !tab; i++) {
      tab = app.windows().find((w) => !before.has(w) && w.url().includes("?private"));
      if (!tab) await sleep(250);
    }
    await tab.waitForLoadState("domcontentloaded");
    await sleep(1000);
    const privateSees = await tab.evaluate(() => document.cookie);
    await act({ type: "query", query: "?private" });
    await sleep(300);
    const historyHits = (await state()).history.length;
    await sleep(800); // debounced library write
    const { readFileSync } = await import("node:fs");
    const onDisk = readFileSync(join(profile, "library.json"), "utf8");
    const s = await state();
    return { privateSees: privateSees || "(nothing)", historyHits, privateOnDisk: onDisk.includes("?private") || onDisk.includes('"private":true'), spaceInMemory: s.library.spaces.some((x) => x.private) };
  },
  async isolation(page, app) {
    // A space with separate logins must not see the default space's cookies, and vice versa.
    const act = (a) => app.evaluate((_e, x) => globalThis.__cairnAct(x), a);
    const state = () => app.evaluate(() => globalThis.__cairnState());
    const tabPage = async (before) => {
      for (let i = 0; i < 40; i++) {
        const p = app.windows().find((w) => !before.has(w) && w.url().startsWith("https://example.com"));
        if (p) return p;
        await sleep(250);
      }
      return null;
    };
    await page.goto("https://example.com/", { waitUntil: "domcontentloaded" });
    await page.evaluate(() => (document.cookie = "who=default; max-age=3600; path=/"));
    const home = (await state()).library.activeSpaceId;
    await act({ type: "newSpace", name: "Work", icon: "", tint: "#3c6fd9", isolated: true });
    const before = new Set(app.windows());
    await act({ type: "open", input: "https://example.com/", where: "new" });
    const work = await tabPage(before);
    await work.waitForLoadState("domcontentloaded");
    const workSees = await work.evaluate(() => document.cookie);
    const workAds = await work.evaluate(() => fetch("https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js", { mode: "no-cors" }).then(() => "loaded", () => "blocked"));
    await work.evaluate(() => (document.cookie = "who=work; max-age=3600; path=/"));
    await act({ type: "switchSpace", id: home });
    await sleep(500);
    await page.reload({ waitUntil: "domcontentloaded" });
    const homeSees = await page.evaluate(() => document.cookie);
    const workSpace = (await state()).library.spaces.find((s) => s.name === "Work");
    return { workSees: workSees || "(nothing)", workAdBlocking: workAds, homeSees, workIsolated: workSpace?.isolated };
  },
  async sitepanel(page, app) {
    // Site settings: a granted permission shows and resets, the ads toggle writes a site rule, clearing data works.
    const state = () => app.evaluate(() => globalThis.__cairnState());
    await page.goto("https://example.com/", { waitUntil: "domcontentloaded" });
    void page.evaluate(() => navigator.mediaDevices.getUserMedia({ video: true }).then((s) => s.getTracks().forEach((t) => t.stop()), () => undefined)).catch(() => undefined);
    await sleep(1500);
    const prompt = (await state()).overlay;
    if (prompt?.kind === "permission") await app.evaluate((_e, id) => globalThis.__cairnAct({ type: "permission", id, allow: true }), prompt.id);
    await page.evaluate(() => {
      document.cookie = "cairn_test=1; max-age=3600; path=/";
      localStorage.setItem("cairn_test", "1");
    });
    const chrome = app.windows().find((w) => w.url().includes("surface=chrome"));
    await chrome.click('button[aria-label="Site settings"]');
    await sleep(500);
    await chrome.screenshot({ path: join(shots, "site-panel.png") });
    await chrome.click("text=Block ads on this site");
    await sleep(500);
    const rule = (await state()).setup.sites.find((r) => r.match === "example.com");
    await chrome.click("text=Clear this site's data");
    await sleep(2500);
    const stored = await page.evaluate(() => ({ cookie: document.cookie, local: localStorage.getItem("cairn_test") }));
    await chrome.click("text=Reset");
    await sleep(500);
    const perms = Object.keys((await state()).prefs.permissions);
    return { permissionPrompted: prompt?.kind, adsRule: rule, afterClear: stored, permissionsAfterReset: perms };
  },
  async downloads(page, app) {
    // Two downloads with the same name: the second must not overwrite the first. Then the panel.
    await page.goto("https://example.com/", { waitUntil: "domcontentloaded" });
    const save = () =>
      page.evaluate(() => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob(["cairn download test"], { type: "text/plain" }));
        a.download = "cairn-test.txt";
        document.body.append(a);
        a.click();
      });
    await save();
    await sleep(1500);
    await save();
    await sleep(1500);
    const list = await app.evaluate(() => globalThis.__cairnState().downloads);
    const chrome = app.windows().find((w) => w.url().includes("surface=chrome"));
    await chrome.click('button[aria-label="Downloads"]');
    await sleep(500);
    await chrome.screenshot({ path: join(shots, "downloads-panel.png") });
    return list.map((d) => `${d.name} ${d.state} ${d.received}B`);
  },
  async browsers(_page, app) {
    // Detects other browsers and imports from each into the throwaway profile. Counts only, never contents.
    const list = await app.evaluate(() => globalThis.__cairnBrowsers());
    const results = {};
    for (const b of list) {
      if (b.needsAccess) {
        results[b.name] = "needs Full Disk Access";
        continue;
      }
      const r = await app.evaluate((_e, id) => globalThis.__cairnAct({ type: "importBrowser", id, library: true, history: true, backup: false }), b.id);
      results[b.name] = `${r.ok ? "ok" : "failed"}: ${(r.message ?? "").replace(/https?:\S+/g, "<url>")}`;
    }
    await app.evaluate(() => globalThis.__cairnAct({ type: "view", view: "settings" }));
    await sleep(800);
    const chrome = app.windows().find((w) => w.url().includes("surface=chrome"));
    await chrome.click("button:has-text('Import from another browser')");
    await sleep(800);
    await chrome.screenshot({ path: join(shots, "import-dialog.png") });
    return { found: list.map((b) => `${b.name}${b.needsAccess ? " (needs access)" : ""}`), results };
  },
  async settingsui(_page, app) {
    // Screenshots of Settings sections: import, history.
    await app.evaluate(() => globalThis.__cairnAct({ type: "view", view: "settings" }));
    await sleep(1200);
    const chrome = app.windows().find((w) => w.url().includes("surface=chrome"));
    const shots_ = {};
    for (const [name, text] of [["settings-import", "Import from another browser"], ["settings-history", "Clear last hour"]]) {
      const found = await chrome.evaluate((t) => {
        const el = [...document.querySelectorAll("p,button")].find((e) => e.textContent?.includes(t));
        el?.scrollIntoView({ block: "center" });
        return Boolean(el);
      }, text);
      await sleep(400);
      await chrome.screenshot({ path: join(shots, `${name}.png`) });
      shots_[name] = found;
    }
    return shots_;
  },
  async history(page, app) {
    // Records visits, searches them, imports another browser's history (read from a copy), clears a range.
    // Reports counts only: never prints anyone's history.
    const act = (a) => app.evaluate((_e, x) => globalThis.__cairnAct(x), a);
    const hits = async (q) => (await act({ type: "query", query: q }), await sleep(300), (await app.evaluate(() => globalThis.__cairnState().history)).length);
    await page.goto("https://example.com/", { waitUntil: "domcontentloaded" });
    await sleep(800);
    const visited = await hits("example domain");
    const imported = await act({ type: "importBrowser", id: "arc", library: false, history: true, backup: false });
    const arcHits = await hits("google");
    const clearedHour = await act({ type: "clearHistory", since: "hour" });
    const afterClear = await hits("example domain");
    return { visitedFound: visited, imported: imported.message?.replace(/\d+/, "N") + ` (ok=${imported.ok})`, importedCount: Number(imported.message?.match(/(\d+) history/)?.[1] ?? 0), arcHitsForGoogle: arcHits, clearedHour: clearedHour.message, exampleAfterClear: afterClear };
  },
  async adblock(page, app) {
    // Built-in blocker: on by default, a site rule with "ads": false lets a site through, and it can be turned off.
    const ad = () => page.evaluate(() => fetch("https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js", { mode: "no-cors" }).then(() => "loaded", () => "blocked"));
    const act = (a) => app.evaluate((_e, x) => globalThis.__cairnAct(x), a);
    await page.goto("https://example.com/", { waitUntil: "domcontentloaded" });
    let byDefault = "loaded";
    for (let i = 0; i < 30 && byDefault === "loaded"; i++) {
      byDefault = await ad();
      if (byDefault === "loaded") await sleep(1000); // first launch downloads the lists
    }
    await act({ type: "setSites", sites: [{ match: "example.com", ads: false }] });
    await sleep(800);
    await page.reload({ waitUntil: "domcontentloaded" });
    const siteAllowed = await ad();
    await act({ type: "setSites", sites: [] });
    await act({ type: "setSetup", path: "behavior.blockAds", value: false });
    await sleep(800);
    await page.reload({ waitUntil: "domcontentloaded" });
    const turnedOff = await ad();
    await act({ type: "setSetup", path: "behavior.blockAds", value: true });
    await sleep(800);
    await page.reload({ waitUntil: "domcontentloaded" });
    const backOn = await ad();
    return { byDefault, siteAllowed, turnedOff, backOn };
  },
  async extensions(page, app) {
    // Experimental (CAIRN_EXTENSIONS=1): uBlock Origin Lite and Bitwarden from the Chrome Web Store.
    const adFetch = () => page.evaluate(() => fetch("https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js", { mode: "no-cors" }).then(() => "loaded", (e) => `blocked (${e.name})`));
    await page.goto("https://example.com/", { waitUntil: "domcontentloaded" });
    const before = await adFetch();
    const install = async (id) => app.evaluate((_e, x) => globalThis.__cairnInstallExtension(x).catch((e) => `install failed: ${e.message}`), id);
    const ublock = await install("ddkjiahejlhfcafbddmgiahcphecmpfh");
    const bitwarden = await install("nngceckbapebfimnlniiiahkandclblb");
    await sleep(4000);
    await page.goto("https://example.com/", { waitUntil: "domcontentloaded" });
    const after = await adFetch();
    await page.goto("chrome-extension://nngceckbapebfimnlniiiahkandclblb/popup/index.html", { waitUntil: "domcontentloaded" }).catch((e) => e.message);
    await sleep(6000);
    await page.screenshot({ path: join(shots, "bitwarden-popup.png") }).catch(() => undefined);
    const popup = await page.evaluate(() => document.body.innerText.replace(/\s+/g, " ").slice(0, 200)).catch((e) => String(e).slice(0, 200));
    return { ublock, bitwarden, adScriptBefore: before, adScriptAfter: after, bitwardenPopup: popup };
  },
  async media(page, app) {
    // Asks for the camera from a real https origin and checks Cairn's own prompt appears, then denies it.
    await page.goto("https://example.com/", { waitUntil: "domcontentloaded" });
    void page.evaluate(() => navigator.mediaDevices.getUserMedia({ video: true }).then(() => "granted", (e) => e.name)).catch(() => undefined);
    await sleep(1500);
    const overlay = await app.evaluate(() => globalThis.__cairnState?.().overlay ?? null);
    await app.evaluate(() => globalThis.__cairnAct?.({ type: "closeOverlay" }));
    return { overlay };
  },
};

const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CHECKS);
const env = { ...process.env, CAIRN_USER_DATA: profile };
delete env.ELECTRON_RENDERER_URL;
const app = await electron.launch({ args: [join(root, "out/main/index.js")], env });
await app.firstWindow();
await sleep(1500);

const report = {};
for (const name of wanted) {
  const before = new Set(app.windows());
  await app.evaluate((_e, url) => globalThis.__cairnAct({ type: "open", input: url, where: "new" }), "https://example.com/");
  let page;
  for (let i = 0; i < 40 && !page; i++) {
    page = app.windows().find((w) => !before.has(w));
    if (!page) await sleep(250);
  }
  if (!page) {
    report[name] = { error: "tab page never appeared" };
    continue;
  }
  try {
    report[name] = await CHECKS[name](page, app);
  } catch (e) {
    report[name] = { error: String(e).slice(0, 300), url: page.url() };
  }
  await page.screenshot({ path: join(shots, `${name}.png`) }).catch(() => undefined);
  console.log(name, JSON.stringify(report[name], null, 1));
}
writeFileSync(join(shots, "report.json"), JSON.stringify(report, null, 2));
await app.close();
