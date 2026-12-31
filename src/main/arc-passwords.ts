/**
 * Arc's saved passwords, written to a file a password manager can import (the CSV
 * Chrome exports: name,url,username,password,note).
 *
 * Arc no longer opens, so its own "Export passwords" is gone; the passwords are still in
 * Arc's Chromium "Login Data" files, encrypted with a key only this user can unlock:
 * - macOS: the "Arc Safe Storage" item in the login keychain. macOS asks the person to
 *   allow it (their login password), the same prompt any browser import shows.
 * - Windows: a key in Arc's "Local State", protected by Windows for this user (DPAPI).
 *
 * Cairn never stores, syncs or logs these passwords. They only pass through memory on the
 * way into the file the person chose, which is readable by them alone.
 */
import { execFileSync } from "node:child_process";
import { createDecipheriv, pbkdf2Sync } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export interface SavedLogin {
  url: string;
  username: string;
  password: string;
}

export interface LoginsRead {
  logins: SavedLogin[];
  /** Entries whose password couldn't be decrypted (a newer kind of encryption, or a damaged file). */
  unreadable: number;
}

/** macOS Chromium: AES-128-CBC, key from PBKDF2(keychain secret, "saltysalt", 1003, SHA-1), IV of 16 spaces, "v10" prefix. */
export function macKey(secret: string): Buffer {
  return pbkdf2Sync(secret, "saltysalt", 1003, 16, "sha1");
}

export function decryptMac(value: Uint8Array, key: Buffer): string | null {
  return decryptMacBytes(value, key)?.toString("utf8") ?? null;
}

/** The same, as bytes: a cookie's plaintext starts with 32 bytes of hash, which aren't text. */
export function decryptMacBytes(value: Uint8Array, key: Buffer): Buffer | null {
  const buf = Buffer.from(value);
  if (buf.length < 19 || buf.subarray(0, 3).toString("latin1") !== "v10") return null;
  try {
    const d = createDecipheriv("aes-128-cbc", key, Buffer.alloc(16, 0x20));
    return Buffer.concat([d.update(buf.subarray(3)), d.final()]);
  } catch {
    return null;
  }
}

/** Windows Chromium: "v10"/"v11", a 12-byte nonce, AES-256-GCM ciphertext and its 16-byte tag. "v20" (app-bound) can't be read by another app. */
export function decryptWin(value: Uint8Array, key: Buffer): string | null {
  return decryptWinBytes(value, key)?.toString("utf8") ?? null;
}

export function decryptWinBytes(value: Uint8Array, key: Buffer): Buffer | null {
  const buf = Buffer.from(value);
  const tag = buf.subarray(0, 3).toString("latin1");
  if ((tag !== "v10" && tag !== "v11") || buf.length < 3 + 12 + 16) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", key, buf.subarray(3, 15));
    d.setAuthTag(buf.subarray(buf.length - 16));
    return Buffer.concat([d.update(buf.subarray(15, buf.length - 16)), d.final()]);
  } catch {
    return null;
  }
}

/** Reads one Login Data file, from a copy (Arc may have left it locked). */
export function readLoginData(path: string, decrypt: (v: Uint8Array) => string | null): LoginsRead {
  const dir = mkdtempSync(join(tmpdir(), "cairn-logins-"));
  const copy = join(dir, "Login Data");
  const out: LoginsRead = { logins: [], unreadable: 0 };
  try {
    copyFileSync(path, copy);
    const db = new DatabaseSync(copy, { readOnly: true });
    try {
      const rows = db.prepare("SELECT origin_url AS url, username_value AS username, password_value AS value FROM logins WHERE blacklisted_by_user = 0").all() as { url: unknown; username: unknown; value: unknown }[];
      for (const row of rows) {
        if (typeof row.url !== "string" || !(row.value instanceof Uint8Array) || row.value.length === 0) continue;
        const password = decrypt(row.value);
        if (password === null) out.unreadable += 1;
        else out.logins.push({ url: row.url, username: typeof row.username === "string" ? row.username : "", password });
      }
    } finally {
      db.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return out;
}

/** Every Login Data file in Arc's profiles ("Default", "Profile 1", …), the account store included. */
export function loginFiles(arcDir: string): string[] {
  const userData = join(arcDir, "User Data");
  let profiles: string[] = [];
  try {
    profiles = readdirSync(userData).filter((n) => n === "Default" || /^Profile \d+$/.test(n));
  } catch {
    return [];
  }
  return profiles.flatMap((p) => ["Login Data", "Login Data For Account"].map((f) => join(userData, p, f))).filter((f) => existsSync(f));
}

/** The same login saved twice (two profiles, or both stores) is written once. */
export function mergeLogins(reads: LoginsRead[]): LoginsRead {
  const seen = new Set<string>();
  const logins: SavedLogin[] = [];
  let unreadable = 0;
  for (const r of reads) {
    unreadable += r.unreadable;
    for (const l of r.logins) {
      const key = JSON.stringify([l.url, l.username, l.password]);
      if (seen.has(key)) continue;
      seen.add(key);
      logins.push(l);
    }
  }
  return { logins, unreadable };
}

const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** Chrome's export format, which Apple Passwords, 1Password, Bitwarden and the others import. */
export function loginsCsv(logins: SavedLogin[]): string {
  const name = (url: string) => {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return url;
    }
  };
  return ["name,url,username,password,note", ...logins.map((l) => [name(l.url), l.url, l.username, l.password, ""].map(cell).join(","))].join("\n") + "\n";
}

/** The key that unlocks Arc's passwords and cookies on this computer. Throws "NO_KEY" if the person said no or there isn't one. */
export function arcKey(arcDir: string): { decrypt: (v: Uint8Array) => string | null; decryptBytes: (v: Uint8Array) => Buffer | null } {
  if (process.platform === "darwin") {
    let secret: string;
    try {
      secret = execFileSync("security", ["find-generic-password", "-w", "-s", "Arc Safe Storage", "-a", "Arc"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    } catch {
      throw new Error("NO_KEY");
    }
    const key = macKey(secret);
    return { decrypt: (v) => decryptMac(v, key), decryptBytes: (v) => decryptMacBytes(v, key) };
  }
  if (process.platform === "win32") {
    let wrapped: Buffer;
    try {
      const state = JSON.parse(readFileSync(join(arcDir, "User Data", "Local State"), "utf8")) as { os_crypt?: { encrypted_key?: string } };
      wrapped = Buffer.from(state.os_crypt?.encrypted_key ?? "", "base64");
    } catch {
      throw new Error("NO_KEY");
    }
    if (wrapped.subarray(0, 5).toString("latin1") !== "DPAPI") throw new Error("NO_KEY");
    let key: Buffer;
    try {
      // Windows unwraps it for this user only. The wrapped key goes in through stdin, never the command line.
      const script = "Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Unprotect($b,$null,'CurrentUser'))";
      const out = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { input: wrapped.subarray(5).toString("base64"), encoding: "utf8", stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
      key = Buffer.from(out.trim(), "base64");
    } catch {
      throw new Error("NO_KEY");
    }
    if (key.length !== 32) throw new Error("NO_KEY");
    return { decrypt: (v) => decryptWin(v, key), decryptBytes: (v) => decryptWinBytes(v, key) };
  }
  throw new Error("NO_KEY");
}

/**
 * The save dialog for the passwords file. `message` shows in the Mac's save panel; Windows and
 * Linux dialogs have no room for one, so the same line also sits under the Save button.
 */
export function passwordSaveOptions(documents: string, note: string): { defaultPath: string; message: string; filters: { name: string; extensions: string[] }[] } {
  return { defaultPath: join(documents, "Arc passwords.csv"), message: note, filters: [{ name: "CSV", extensions: ["csv"] }] };
}

/** Arc has saved passwords here (without unlocking anything). */
export function arcHasPasswords(arcDir: string | null): boolean {
  return Boolean(arcDir && loginFiles(arcDir).length);
}

/** Decrypts Arc's passwords and writes them to `target`, readable only by this user. */
export function exportArcPasswords(arcDir: string, target: string): { written: number; unreadable: number } {
  const files = loginFiles(arcDir);
  if (!files.length) return { written: 0, unreadable: 0 };
  const { decrypt } = arcKey(arcDir);
  const all = mergeLogins(files.map((f) => readLoginData(f, decrypt)));
  writeFileSync(target, loginsCsv(all.logins), { encoding: "utf8", mode: 0o600 });
  try {
    chmodSync(target, 0o600);
  } catch {
    /* Windows: the file is in the user's own folder */
  }
  return { written: all.logins.length, unreadable: all.unreadable };
}
