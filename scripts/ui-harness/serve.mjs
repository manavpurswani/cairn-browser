/**
 * Serves the built UI (out/renderer) with the stand-in bridge from mock.ts, for headless
 * checks: `node scripts/ui-harness/serve.mjs [port]`, or import { serve } from a script.
 * Open http://127.0.0.1:<port>/?mock={"start":"onboarding"} (options in mock.ts).
 */
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(here, "../../out/renderer");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png" };

export async function serve(port = 4401) {
  const bundle = await build({ entryPoints: [join(here, "mock.ts")], bundle: true, write: false, format: "iife", platform: "browser", target: "chrome120", define: { "process.platform": '"darwin"' } });
  const mock = bundle.outputFiles[0].text;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    if (url.pathname === "/__mock.js") {
      res.writeHead(200, { "content-type": "text/javascript" });
      return res.end(mock);
    }
    const path = normalize(join(root, url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname)));
    if (!path.startsWith(root)) return res.writeHead(403).end();
    try {
      let body = await readFile(path);
      if (path.endsWith("index.html")) body = Buffer.from(body.toString().replace("<head>", '<head><script src="/__mock.js"></script>'));
      res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  return { server, url: (opts = {}) => `http://127.0.0.1:${port}/?${opts.surface ? `surface=${opts.surface}&` : ""}mock=${encodeURIComponent(JSON.stringify(opts))}` };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const { url } = await serve(Number(process.argv[2] ?? 4401));
  console.log(url({ start: "onboarding" }));
}
