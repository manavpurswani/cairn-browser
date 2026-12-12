/** Which local dev servers are running: the ports frameworks use by default, checked in parallel. */
import { Socket } from "node:net";
import { request } from "node:http";

export const DEV_PORTS = [3000, 3001, 3002, 3003, 3333, 4000, 4200, 4321, 4173, 5000, 5001, 5173, 5174, 5175, 5500, 6006, 7000, 8000, 8001, 8008, 8080, 8081, 8443, 8787, 8888, 9000, 9090];

function answers(port: number, host: string, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const s = new Socket();
    const finish = (ok: boolean) => {
      s.destroy();
      resolve(ok);
    };
    s.setTimeout(ms);
    s.once("connect", () => finish(true));
    s.once("timeout", () => finish(false));
    s.once("error", () => finish(false));
    s.connect(port, host);
  });
}

/** The macOS AirPlay receiver listens on 5000 and 7000; it isn't a dev server. */
function isAirPlay(port: number, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const req = request({ host: "localhost", port, method: "HEAD", path: "/", timeout: ms }, (res) => {
      res.resume();
      resolve(/airtunes|airplay/i.test(String(res.headers.server ?? "")));
    });
    req.on("timeout", () => req.destroy());
    req.on("error", () => resolve(false));
    req.end();
  });
}

/** Open ports on this computer only (127.0.0.1 and ::1). Nothing leaves the machine. */
export async function devPorts(ms = 250): Promise<number[]> {
  const open = await Promise.all(DEV_PORTS.map(async (p) => ((await answers(p, "127.0.0.1", ms)) || (await answers(p, "::1", ms)) ? p : 0)));
  const real = await Promise.all(open.filter(Boolean).map(async (p) => ((p === 5000 || p === 7000) && (await isAirPlay(p, 600)) ? 0 : p)));
  return real.filter(Boolean);
}
