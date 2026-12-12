/**
 * Sync through Google Drive: the same two files as iCloud (setup.json and library.json), kept
 * in Cairn's own hidden folder in your Drive (appDataFolder). That folder is all Cairn can
 * see: not your files, and nothing else can see Cairn's. This is how Cairn on Android, and
 * on computers without iCloud, gets your Setup and spaces. There's no Cairn server: the app
 * talks to Google directly.
 *
 * Sign-in is Google's own page in your browser (OAuth for installed apps: a loopback address
 * and PKCE). Cairn keeps only the refresh token, encrypted with the system keychain where there
 * is one, and drops it when you turn sync off.
 */
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const REVOKE = "https://oauth2.googleapis.com/revoke";
const FILES = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";

export type SyncFile = "setup.json" | "library.json";
export const SYNC_FILES: SyncFile[] = ["setup.json", "library.json"];

/** Google's "Desktop app" client, built in at release time. Not a secret for an installed app: Google says so. */
export interface DriveClientId {
  id: string;
  secret: string;
}

export function builtInClient(): DriveClientId | null {
  const id = import.meta.env.MAIN_VITE_GOOGLE_CLIENT_ID;
  const secret = import.meta.env.MAIN_VITE_GOOGLE_CLIENT_SECRET;
  return id && secret ? { id, secret } : null;
}

const base64url = (b: Buffer) => b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export function pkce(): { verifier: string; challenge: string } {
  const verifier = base64url(randomBytes(32));
  return { verifier, challenge: base64url(createHash("sha256").update(verifier).digest()) };
}

export function authUrl(client: DriveClientId, redirect: string, challenge: string, state: string): string {
  const q = new URLSearchParams({
    client_id: client.id,
    redirect_uri: redirect,
    response_type: "code",
    scope: `${DRIVE_SCOPE} openid email`,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
    access_type: "offline",
    prompt: "consent",
  });
  return `${AUTH}?${q}`;
}

/** The email in an ID token, which came straight from Google's token endpoint over TLS. Display only. */
export function emailFromIdToken(idToken: unknown): string | null {
  if (typeof idToken !== "string") return null;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8")) as { email?: unknown };
    return typeof payload.email === "string" ? payload.email : null;
  } catch {
    return null;
  }
}

const DONE_PAGE = `<!doctype html><meta charset="utf-8"><title>Cairn</title><body style="font:16px system-ui;margin:3rem;max-width:30rem">
<h1 style="font-size:1.4rem">You're signed in</h1><p>You can close this tab and go back to Cairn.</p>`;
const FAILED_PAGE = `<!doctype html><meta charset="utf-8"><title>Cairn</title><body style="font:16px system-ui;margin:3rem;max-width:30rem">
<h1 style="font-size:1.4rem">Sign-in didn't finish</h1><p>Go back to Cairn and try again.</p>`;

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * Signs in: opens Google's page in your browser, waits for it to send you back to a one-off
 * address on this computer, then trades the code for tokens. Rejects after five minutes.
 */
export async function signIn(
  client: DriveClientId,
  openBrowser: (url: string) => Promise<void>,
  fetchImpl: Fetch = fetch,
  timeoutMs = 5 * 60_000,
): Promise<{ refreshToken: string; accessToken: string; expiresAt: number; email: string | null }> {
  const { verifier, challenge } = pkce();
  const state = base64url(randomBytes(16));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const redirect = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const code = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout")), timeoutMs);
      server.on("request", (req, res) => {
        const u = new URL(req.url ?? "/", redirect);
        if (u.pathname !== "/") {
          res.writeHead(404).end();
          return;
        }
        const ok = u.searchParams.get("state") === state && u.searchParams.get("code");
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(ok ? DONE_PAGE : FAILED_PAGE);
        clearTimeout(timer);
        if (ok) resolve(u.searchParams.get("code")!);
        else reject(new Error(u.searchParams.get("error") ?? "denied"));
      });
      openBrowser(authUrl(client, redirect, challenge, state)).catch(reject);
    });
    const r = await fetchImpl(TOKEN, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code, client_id: client.id, client_secret: client.secret, redirect_uri: redirect, grant_type: "authorization_code", code_verifier: verifier }).toString(),
    });
    const t = (await r.json()) as { access_token?: string; refresh_token?: string; expires_in?: number; id_token?: string };
    if (!r.ok || !t.access_token || !t.refresh_token) throw new Error("token");
    return { refreshToken: t.refresh_token, accessToken: t.access_token, expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000, email: emailFromIdToken(t.id_token) };
  } finally {
    server.close();
  }
}

export async function revoke(token: string, fetchImpl: Fetch = fetch): Promise<void> {
  try {
    await fetchImpl(`${REVOKE}?${new URLSearchParams({ token })}`, { method: "POST" });
  } catch {
    // Offline: the token still goes from this computer; Google lists the app under your account until you remove it there.
  }
}

/** A file in Cairn's Drive folder, as the last listing saw it. */
interface Remote {
  id: string;
  md5: string;
  modified: number;
}

export class DriveError extends Error {
  constructor(
    message: string,
    readonly signedOut = false,
  ) {
    super(message);
  }
}

/** Reads and writes Cairn's two files in its hidden Drive folder. */
export class DriveFiles {
  private access: { token: string; expiresAt: number } | null = null;
  private files = new Map<SyncFile, Remote>();
  private writing: Promise<void> = Promise.resolve();

  constructor(
    private readonly client: DriveClientId,
    private readonly refreshToken: string,
    private readonly fetchImpl: Fetch = fetch,
  ) {}

  private async token(): Promise<string> {
    if (this.access && this.access.expiresAt - 60_000 > Date.now()) return this.access.token;
    const r = await this.fetchImpl(TOKEN, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: this.client.id, client_secret: this.client.secret, refresh_token: this.refreshToken, grant_type: "refresh_token" }).toString(),
    });
    const t = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
    if (!r.ok || !t.access_token) throw new DriveError(t.error === "invalid_grant" ? "signed out" : `token ${r.status}`, t.error === "invalid_grant");
    this.access = { token: t.access_token, expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000 };
    return this.access.token;
  }

  private async call(url: string, init: RequestInit = {}): Promise<Response> {
    const r = await this.fetchImpl(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${await this.token()}` } });
    if (r.status === 401) this.access = null;
    if (!r.ok) throw new DriveError(`drive ${r.status}`, r.status === 401);
    return r;
  }

  /** What's in the folder now: each file's id, checksum and when it last changed. */
  async list(): Promise<Map<SyncFile, Remote>> {
    const q = new URLSearchParams({ spaces: "appDataFolder", pageSize: "100", fields: "files(id,name,md5Checksum,modifiedTime)", orderBy: "modifiedTime desc" });
    const body = (await (await this.call(`${FILES}?${q}`)).json()) as { files?: { id: string; name: string; md5Checksum?: string; modifiedTime?: string }[] };
    const out = new Map<SyncFile, Remote>();
    // Newest first: if two Macs ever made the same file at once, the newest wins.
    for (const f of body.files ?? []) {
      const name = f.name as SyncFile;
      if (SYNC_FILES.includes(name) && !out.has(name)) out.set(name, { id: f.id, md5: f.md5Checksum ?? "", modified: Date.parse(f.modifiedTime ?? "") || 0 });
    }
    this.files = out;
    return out;
  }

  async download(id: string): Promise<string> {
    return (await this.call(`${FILES}/${encodeURIComponent(id)}?alt=media`)).text();
  }

  /** Writes a file, one write at a time, making it the first time. */
  write(name: SyncFile, text: string): Promise<void> {
    const run = async () => {
      const known = this.files.get(name);
      if (known) {
        const r = await this.call(`${UPLOAD}/${encodeURIComponent(known.id)}?uploadType=media&fields=id,md5Checksum,modifiedTime`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: text,
        });
        this.remember(name, (await r.json()) as { id: string; md5Checksum?: string; modifiedTime?: string });
        return;
      }
      const boundary = `cairn${randomBytes(12).toString("hex")}`;
      const body = multipart(boundary, { name, parents: ["appDataFolder"], mimeType: "application/json" }, text);
      const r = await this.call(`${UPLOAD}?uploadType=multipart&fields=id,md5Checksum,modifiedTime`, {
        method: "POST",
        headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
        body,
      });
      this.remember(name, (await r.json()) as { id: string; md5Checksum?: string; modifiedTime?: string });
    };
    this.writing = this.writing.then(run, run);
    return this.writing;
  }

  private remember(name: SyncFile, f: { id: string; md5Checksum?: string; modifiedTime?: string }): void {
    this.files.set(name, { id: f.id, md5: f.md5Checksum ?? "", modified: Date.parse(f.modifiedTime ?? "") || Date.now() });
  }
}

export function multipart(boundary: string, metadata: object, text: string): string {
  return `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${text}\r\n--${boundary}--`;
}

/** The checksum Drive reports for a file with this text, so Cairn can tell its own writes from another device's. */
export const md5 = (text: string) => createHash("md5").update(text, "utf8").digest("hex");
