// Chromium cookie files for tests, with invented sites and values only.
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

export const hashed = (host: string, value: string) => Buffer.concat([createHash("sha256").update(host).digest(), Buffer.from(value)]);
export const macEncrypt = (plain: Buffer, key: Buffer) => {
  const c = createCipheriv("aes-128-cbc", key, Buffer.alloc(16, 0x20));
  return Buffer.concat([Buffer.from("v10"), c.update(plain), c.final()]);
};
export const winEncrypt = (plain: Buffer, key: Buffer, tag = "v10") => {
  const nonce = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, nonce);
  const body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([Buffer.from(tag), nonce, body, c.getAuthTag()]);
};
/** Chromium's time: microseconds since 1601. */
export const chromeTime = (unixSeconds: number) => BigInt(Math.round(unixSeconds + 11644473600)) * 1000000n;

export interface Fixture { host: string; name: string; value?: string; encrypted?: Buffer; path?: string; expires?: number; secure?: boolean; httpOnly?: boolean; persistent?: boolean; sameSite?: number; partition?: string }
export function cookieDb(path: string, version: number, rows: Fixture[]) {
  const db = new DatabaseSync(path);
  db.exec("CREATE TABLE meta(key LONGVARCHAR NOT NULL UNIQUE PRIMARY KEY, value LONGVARCHAR)");
  db.prepare("INSERT INTO meta (key, value) VALUES ('version', ?)").run(String(version));
  db.exec("CREATE TABLE cookies(creation_utc INTEGER NOT NULL, host_key TEXT NOT NULL, top_frame_site_key TEXT NOT NULL, name TEXT NOT NULL, value TEXT NOT NULL, encrypted_value BLOB NOT NULL, path TEXT NOT NULL, expires_utc INTEGER NOT NULL, is_secure INTEGER NOT NULL, is_httponly INTEGER NOT NULL, last_access_utc INTEGER NOT NULL, has_expires INTEGER NOT NULL, is_persistent INTEGER NOT NULL, priority INTEGER NOT NULL, samesite INTEGER NOT NULL, source_scheme INTEGER NOT NULL, source_port INTEGER NOT NULL, last_update_utc INTEGER NOT NULL, source_type INTEGER NOT NULL, has_cross_site_ancestor INTEGER NOT NULL)");
  const ins = db.prepare("INSERT INTO cookies VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 2, 443, ?, 0, 0)");
  const now = chromeTime(Date.now() / 1000);
  for (const r of rows) {
    const persistent = r.persistent !== false;
    ins.run(now, r.host, r.partition ?? "", r.name, r.value ?? "", r.encrypted ?? Buffer.alloc(0), r.path ?? "/", persistent ? chromeTime(r.expires ?? Date.now() / 1000 + 86400 * 30) : 0n, r.secure === false ? 0 : 1, r.httpOnly ? 1 : 0, now, persistent ? 1 : 0, persistent ? 1 : 0, r.sameSite ?? -1, now);
  }
  db.close();
}

