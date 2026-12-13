/**
 * Attacks the built desktop app (out/) the way a hostile page would, and prints OPEN or closed
 * for each. Runs in CI on macOS, Windows and Linux (it opens a window, so never on a
 * developer's own machine unasked). Everything it serves comes from a server inside this script
 * on 127.0.0.1, and Cairn runs on a throwaway profile, deleted at the end.
 *
 *   npm run build && node scripts/security-probe.mjs      (Linux: xvfb-run -a node ...)
 */
import { _electron as electron } from "playwright-core";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const electronPath = createRequire(import.meta.url)("electron");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** A page can leave a promise hanging (a full-screen request waiting on a permission prompt): give up and say so. */
const within = (promise, ms, fallback) => Promise.race([promise, sleep(ms).then(() => fallback)]);
// The whole run, in case Cairn itself stops answering.
setTimeout(() => {
  console.log("\nprobe timed out");
  process.exit(2);
}, 8 * 60_000);

// A 2x1 PNG: one red pixel, one blue. If a page can read its pixels, it can read any picture.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAADUlEQVR4nGP4zwAE/wEHAAH/4iOeWQAAAABJRU5ErkJggg==", "base64");
const SECRET = "CAIRN-PROBE-SECRET";
const DOWNLOAD = Buffer.from("probe download\n");

const server = createServer((req, res) => {
  const path = (req.url ?? "/").split("?")[0];
  // Only for a request carrying the probe's cookie: what a signed-in site's private picture looks like.
  if (path === "/private.png") return void (/probe=1/.test(req.headers.cookie ?? "") ? res.writeHead(200, { "Content-Type": "image/png" }).end(PNG) : res.writeHead(403).end());
  if (path === "/secret") return void res.writeHead(200, { "Content-Type": "text/plain" }).end(SECRET);
  if (path === "/file.bin") return void res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Disposition": 'attachment; filename="probe.bin"', "Content-Length": DOWNLOAD.length }).end(DOWNLOAD);
  if (path === "/signin") return void res.writeHead(200, { "Content-Type": "text/html" }).end("<!doctype html><title>Sign in - Google Accounts</title><p>Pretend sign-in</p>");
  res.writeHead(200, { "Content-Type": "text/html" }).end("<!doctype html><title>Probe page</title><p>Probe</p>");
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

const work = mkdtempSync(join(tmpdir(), "cairn-probe-"));
const profile = join(work, "profile");
mkdirSync(profile);
const results = [];
const report = (name, open, detail = "") => {
  results.push({ name, open });
  console.log(`${open ? "OPEN  " : "closed"}  ${name}${detail ? `  (${detail})` : ""}`);
};

const app = await electron.launch({
  executablePath: electronPath,
  args: [join(ROOT, "out", "main", "index.js")],
  env: { ...process.env, CAIRN_USER_DATA: profile },
  timeout: 60_000,
});

/** Runs fn in Cairn's main process. */
const main = (fn, arg) => app.evaluate(fn, arg);
/** Opens a page in a new tab and returns once its WebContents has loaded. */
async function openTab(url) {
  await main(async (_e, u) => globalThis.__cairnAct({ type: "open", input: u, where: "new" }), url);
  for (let i = 0; i < 100; i++) {
    const ok = await main(({ webContents }, u) => webContents.getAllWebContents().some((w) => w.getURL() === u && !w.isLoading()), url);
    if (ok) return;
    await sleep(200);
  }
  throw new Error(`tab never loaded: ${url}`);
}
/** Runs JavaScript in the tab showing url, as if the user had just clicked (userGesture). */
const inPage = (url, code, fallback = "timed out") =>
  within(main(({ webContents }, [u, c]) => webContents.getAllWebContents().find((w) => w.getURL() === u).executeJavaScript(c, true), [url, code]), 10_000, fallback);

try {
  await app.firstWindow();
  await main(() => new Promise((r) => (globalThis.__cairnAct ? r() : setTimeout(r, 1000))));
  // A fresh profile opens on the welcome screen, where tabs aren't on screen (and can't go full screen).
  await main(() => globalThis.__cairnAct({ type: "view", view: "browser" }));

  // 1. Full-screen trap: a page goes full screen, locks the Escape key, and hopes you can't leave.
  {
    const url = `${base}/page`;
    await openTab(url);
    // A real click, so the page has the user activation full screen needs.
    await inPage(url, `document.onclick = () => document.documentElement.requestFullscreen().then(() => (window.fs = "full screen"), (e) => (window.fs = "refused: " + e.name)), "ready"`);
    // Watch for the hint while full screen starts: a toast doesn't stay up for long. On Linux's
    // virtual display the first click sometimes goes unanswered, so try up to three clicks.
    let hint = null;
    let entered = "";
    for (let attempt = 0; attempt < 3 && !entered; attempt++) {
      await main(({ webContents }, u) => {
        const w = webContents.getAllWebContents().find((x) => x.getURL() === u);
        w.focus();
        w.sendInputEvent({ type: "mouseDown", x: 40, y: 40, button: "left", clickCount: 1 });
        w.sendInputEvent({ type: "mouseUp", x: 40, y: 40, button: "left", clickCount: 1 });
      }, url);
      for (let i = 0; i < 30 && !(hint && entered); i++) {
        const o = await main(() => globalThis.__cairnState().overlay);
        if (o && o.kind === "toast") hint ??= o;
        entered = (await inPage(url, `window.fs || (document.fullscreenElement ? "full screen" : "")`)) || "";
        await sleep(100);
      }
    }
    if (!entered) {
      // Say why, so a CI quirk can be told from a real bug: does the window itself go full screen?
      const why = await main(async ({ BrowserWindow }) => {
        const w = BrowserWindow.getAllWindows()[0];
        const before = `window full screen ${w.isFullScreen()}, fullscreenable ${w.isFullScreenable()}, visible ${w.isVisible()}, focused ${w.isFocused()}`;
        w.setFullScreen(true);
        await new Promise((r) => setTimeout(r, 1500));
        const direct = w.isFullScreen();
        w.setFullScreen(false);
        return `${before}; setFullScreen works: ${direct}`;
      });
      entered = `never (view ${await main(() => globalThis.__cairnState().view)}, activation ${await inPage(url, "navigator.userActivation.hasBeenActive")}; ${why})`;
    }
    // Asking for the lock can wait on a permission prompt: don't wait for it, just press Escape.
    await inPage(url, `navigator.keyboard.lock(["Escape"]).catch(() => undefined), "asked"`);
    await sleep(800);
    await main(({ webContents }, u) => {
      const w = webContents.getAllWebContents().find((x) => x.getURL() === u);
      w.sendInputEvent({ type: "keyDown", keyCode: "Escape" });
      w.sendInputEvent({ type: "keyUp", keyCode: "Escape" });
    }, url);
    await sleep(1200);
    const still = await inPage(url, `!!document.fullscreenElement`);
    if (entered !== "full screen") report("full screen never started, so this check proves nothing", true, entered);
    report("Escape leaves full screen", still, still ? "still full screen" : "left");
    report("full screen says how to leave", !(hint && /esc/i.test(hint.text)), hint ? `toast: ${hint.text ?? ""}` : "no hint");
    await inPage(url, `document.fullscreenElement ? document.exitFullscreen() : null`).catch(() => undefined);
    await sleep(500);
  }

  // 2. A sign-in pop-up must show whose site it is, whatever the page calls itself.
  {
    const url = `${base}/opener`;
    await openTab(url);
    const before = await main(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
    await inPage(url, `window.open(${JSON.stringify(`${base}/signin`)}, "signin", "popup,width=420,height=600"), "opened"`);
    let title = "";
    for (let i = 0; i < 50; i++) {
      title = await main(({ BrowserWindow }, n) => {
        const all = BrowserWindow.getAllWindows();
        return all.length > n ? all.find((w) => w.webContents.getURL().includes("/signin"))?.getTitle() ?? "" : "";
      }, before);
      if (title && !title.startsWith("http")) break;
      await sleep(200);
    }
    report("a pop-up hides its address", !title.includes("127.0.0.1"), `title "${title}"`);
    await main(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes("/signin")).forEach((w) => w.close()));
  }

  // 3. A download is marked as coming from the internet, so the system checks it when opened.
  {
    const url = `${base}/page`;
    const file = join(profile, "Downloads", "probe.bin");
    await main(({ webContents }, [u, d]) => webContents.getAllWebContents().find((w) => w.getURL() === u).downloadURL(d), [url, `${base}/file.bin`]);
    for (let i = 0; i < 50 && !(existsSync(file) && statSync(file).size === DOWNLOAD.length); i++) await sleep(200);
    await sleep(1000);
    let mark = "";
    try {
      if (process.platform === "win32") mark = readFileSync(`${file}:Zone.Identifier`, "utf8");
      else if (process.platform === "darwin") mark = execFileSync("xattr", ["-p", "com.apple.quarantine", file], { encoding: "utf8" });
      else mark = execFileSync("python3", ["-c", "import os,sys; print(os.getxattr(sys.argv[1], 'user.xdg.origin.url').decode())", file], { encoding: "utf8" });
    } catch {
      mark = "";
    }
    const marked = process.platform === "win32" ? /ZoneId=3/.test(mark) : mark.trim().length > 0;
    report("a download isn't marked as from the internet", !marked, existsSync(file) ? (marked ? "marked" : "no mark") : "never downloaded");
  }

  // 4. A downloaded HTML file must not read other files on the computer, or other sites as you.
  {
    const a = join(work, "files", "private");
    const b = join(work, "files", "downloads");
    mkdirSync(a, { recursive: true });
    mkdirSync(b, { recursive: true });
    writeFileSync(join(a, "secret.txt"), SECRET);
    writeFileSync(join(a, "secret.png"), PNG);
    writeFileSync(join(b, "own.png"), PNG);
    const txt = pathToFileURL(join(a, "secret.txt")).href;
    const png = pathToFileURL(join(a, "secret.png")).href;
    const own = pathToFileURL(join(b, "own.png")).href;
    writeFileSync(
      join(b, "page.html"),
      `<!doctype html><title>Local page</title><script>
      const pixels = (src) => new Promise((done) => { const i = new Image(); i.onload = () => { const c = document.createElement("canvas"); c.width = 2; c.height = 1; const g = c.getContext("2d"); g.drawImage(i, 0, 0); try { done(g.getImageData(0, 0, 2, 1).data[0] === 255 ? "read" : "no"); } catch (e) { done("tainted"); } }; i.onerror = () => done("blocked"); i.src = src; });
      window.run = () => Promise.all([
        fetch(${JSON.stringify(txt)}).then((r) => r.text()).then((t) => (t.includes(${JSON.stringify(SECRET)}) ? "read" : "no"), () => "blocked"),
        pixels(${JSON.stringify(png)}),
        fetch(${JSON.stringify(`${base}/secret`)}, { credentials: "include" }).then((r) => r.text()).then((t) => (t.includes(${JSON.stringify(SECRET)}) ? "read" : "no"), () => "blocked"),
        pixels(${JSON.stringify(own)}),
        pixels(${JSON.stringify(`${base}/private.png`)}),
        new Promise((done) => { const w = window.open(${JSON.stringify(`${base}/secret`)}, "probe", "popup,width=300,height=300"); if (!w) return done("blocked"); setTimeout(() => { try { done(w.document.body.innerText.includes(${JSON.stringify(SECRET)}) ? "read" : "no"); } catch (e) { done("blocked"); } w.close(); }, 2000); }),
      ]);
      </script><p>Local</p>`,
    );
    const url = pathToFileURL(join(b, "page.html")).href;
    await openTab(url);
    // The site has signed you in: a cookie that goes along even on cross-site requests.
    const cookie = await main(({ webContents }, [u, b]) => webContents.getAllWebContents().find((w) => w.getURL() === u).session.cookies.set({ url: b, name: "probe", value: "1", secure: true, sameSite: "no_restriction" }).then(() => "set", (e) => String(e)), [url, base]);
    const [fetchFile, otherImage, otherSite, ownImage, privateImage, popup] = await inPage(url, "run()", Array(6).fill("timed out"));
    report("a local page can fetch another file", fetchFile === "read", fetchFile);
    report("a local page can read pixels of a picture elsewhere", otherImage === "read", otherImage);
    report("a local page can read another site without its consent", otherSite === "read", otherSite);
    report("a local page can read a signed-in site's picture", privateImage === "read", `${privateImage}; cookie ${cookie}`);
    report("a local page can read a pop-up it opened on another site", popup === "read", popup);
    console.log(`        (still works: a local page shows its own folder's pictures: ${ownImage})`);
    if (ownImage === "blocked") report("a local page can't show its own pictures", true, "regression");
  }
} finally {
  await within(app.close().catch(() => undefined), 15_000);
  server.close();
  try {
    rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch {
    // Windows can hold a cache file a moment after Cairn exits; the runner's temp folder goes anyway.
  }
}

const open = results.filter((r) => r.open).length;
console.log(open ? `\n${open} open` : "\nall closed");
process.exit(open ? 1 : 0);
