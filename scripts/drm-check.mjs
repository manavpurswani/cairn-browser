// DRM check on a normal launch. Playwright's Electron launcher adds --disable-component-update,
// which stops Widevine from loading (and its connectOverCDP hangs on Electron), so this starts
// Cairn itself with only a debugging port open and speaks raw CDP to the pages.
//
//   npm run build && node scripts/drm-check.mjs
//
// The first run on a fresh profile downloads Widevine (~10 MB) from Google's component updater.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import electronPath from "electron";

const root = fileURLToPath(new URL("..", import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = process.env.AUDIT_PROFILE || mkdtempSync(join(tmpdir(), "cairn-drm-"));
writeFileSync(join(profile, "prefs.json"), JSON.stringify({ lang: "en", onboarded: true, permissions: {} }));

// Sintel with a Widevine licence from Google's public test server, played with Shaka Player
// (cdnjs) inside an ordinary https page: licence, decrypt and playback in one go.
const STREAM = "https://example.com/";
const PLAY = `(async () => {
  await new Promise((ok, fail) => { const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/shaka-player/4.7.11/shaka-player.compiled.js"; s.onload = ok; s.onerror = fail; document.head.append(s); });
  const v = document.createElement("video"); v.muted = true; v.width = 320; document.body.append(v);
  const player = new shaka.Player(); await player.attach(v);
  player.configure({ drm: { servers: { "com.widevine.alpha": "https://cwip-shaka-proxy.appspot.com/no_auth" } } });
  await player.load("https://storage.googleapis.com/shaka-demo-assets/sintel-widevine/dash.mpd");
  await v.play();
  return "loaded";
})().catch((e) => "load failed: " + (e && (e.code || e.message)))`;
// Port 0: Chromium picks a free port and writes it to DevToolsActivePort in the profile.
const child = spawn(electronPath, [join(root, "out/main/index.js"), "--remote-debugging-port=0"], {
  env: { ...process.env, CAIRN_USER_DATA: profile },
  stdio: "ignore",
});
let exited = null;
child.on("exit", (code, signal) => (exited = { code, signal }));
// Never leave a Cairn running behind, even if this script is interrupted.
for (const sig of ["exit", "SIGINT", "SIGTERM"]) process.on(sig, () => !exited && child.kill());

let PORT = 0;
for (let i = 0; i < 60 && !PORT; i++) {
  const file = join(profile, "DevToolsActivePort");
  if (existsSync(file)) PORT = Number(readFileSync(file, "utf8").split("\n")[0]);
  else await sleep(500);
}

async function targets() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/list`).catch(() => null);
  return res ? res.json() : [];
}

/** Evaluates an expression in a page target and returns its value (promises are awaited). */
async function evaluate(target, expression) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  const reply = new Promise((resolve) => {
    ws.onmessage = (m) => {
      const msg = JSON.parse(m.data);
      if (msg.id === 1) resolve(msg);
    };
  });
  ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }));
  const msg = await Promise.race([reply, sleep(30000).then(() => ({ error: "timeout" }))]);
  ws.close();
  return msg.result?.result?.value ?? msg.result?.exceptionDetails?.text ?? msg.error;
}

async function waitFor(pred, tries = 60) {
  for (let i = 0; i < tries; i++) {
    const t = (await targets()).find(pred);
    if (t) return t;
    await sleep(500);
  }
  return null;
}

const result = { widevine: null, playback: null, exited: null };
try {
  const ui = await waitFor((t) => t.url.includes("surface=chrome"));
  if (!ui) throw new Error("Cairn's window never appeared");
  await evaluate(ui, `window.cairn.act({ type: "open", input: ${JSON.stringify(STREAM)}, where: "new" }).then(() => true)`);
  const page = await waitFor((t) => t.type === "page" && t.url.includes("example.com"));
  if (!page) throw new Error("the stream tab never appeared");
  const probe = `navigator.requestMediaKeySystemAccess("com.widevine.alpha", [{ initDataTypes: ["cenc"], videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.42E01E"' }] }]).then(() => "available", (e) => e.name)`;
  for (let i = 0; i < 60; i++) {
    result.widevine = await evaluate(page, probe);
    if (result.widevine === "available") break;
    await sleep(1000);
  }
  result.load = await evaluate(page, PLAY);
  await sleep(12000);
  result.playback = await evaluate(
    page,
    `(() => { const v = document.querySelector("video"); return v && { currentTime: v.currentTime, paused: v.paused, readyState: v.readyState, width: v.videoWidth, encrypted: !!v.mediaKeys, error: v.error ? v.error.message : null }; })()`,
  );
} catch (e) {
  result.error = String(e).slice(0, 300);
}
result.exited = exited;
console.log(JSON.stringify(result, null, 1));
process.exit(0);
