import { generateKeyPairSync, sign, createHash } from "node:crypto";
import { mkdtempSync, readFileSync, existsSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ app: { getPath: () => tmpdir(), getLocale: () => "en-US" }, BrowserWindow: class {} }));
vi.mock("electron-chrome-extensions", () => ({ ElectronChromeExtensions: class {} }));

const { readCrx, idFromKey, isExtensionId } = await import("../src/main/crx");
const { compareVersions, parseUpdateCheck, safeEntryPath, unzip } = await import("../src/main/webstore");
const { harden, senderUrl, displayName, installedIn, asksForMore } = await import("../src/main/extensions");
const { webStoreId, fromExtension, describePermissions } = await import("../src/shared/extensions");

const temp = mkdtempSync(join(tmpdir(), "cairn-ext-"));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

/* ---------- a tiny zip writer, so tests can build packages ---------- */

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b: Buffer) => {
  let c = 0xffffffff;
  for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function zip(entries: { name: string; data?: string; mode?: number }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name);
    const raw = Buffer.from(e.data ?? "");
    const packed = deflateRawSync(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(raw), 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x0314, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc32(raw), 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(((e.mode ?? 0o100644) << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, packed);
    centrals.push(central, name);
    offset += local.length + name.length + packed.length;
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

/* ---------- a tiny CRX3 writer ---------- */

const varint = (n: number) => {
  const out: number[] = [];
  while (n > 127) {
    out.push((n & 0x7f) | 0x80);
    n = Math.floor(n / 128);
  }
  out.push(n);
  return Buffer.from(out);
};
const field = (no: number, value: Buffer) => Buffer.concat([varint(no * 8 + 2), varint(value.length), value]);

function crx(archive: Buffer, opts: { declareId?: Buffer; tamper?: boolean } = {}) {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const der = publicKey.export({ type: "spki", format: "der" });
  const id = createHash("sha256").update(der).digest().subarray(0, 16);
  const signed = field(1, opts.declareId ?? id);
  const len = Buffer.alloc(4);
  len.writeUInt32LE(signed.length);
  const data = Buffer.concat([Buffer.from("CRX3 SignedData\x00", "latin1"), len, signed, archive]);
  const signature = sign("sha256", data, privateKey);
  const header = Buffer.concat([field(2, Buffer.concat([field(1, der), field(2, signature)])), field(10000, signed)]);
  const top = Buffer.alloc(12);
  top.write("Cr24", 0, "latin1");
  top.writeUInt32LE(3, 4);
  top.writeUInt32LE(header.length, 8);
  const body = Buffer.from(archive);
  if (opts.tamper) body[body.length - 1] ^= 1;
  return { buf: Buffer.concat([top, header, body]), id: idFromKey(der) };
}

describe("extension packages", () => {
  const archive = zip([{ name: "manifest.json", data: '{"manifest_version":3,"name":"T","version":"1.0"}' }]);

  it("reads a package whose developer signature matches its ID", () => {
    const { buf, id } = crx(archive);
    const read = readCrx(buf, { webStore: false });
    expect(read.id).toBe(id);
    expect(isExtensionId(read.id)).toBe(true);
    expect(read.archive.equals(archive)).toBe(true);
  });

  it("refuses a package the Chrome Web Store didn't sign", () => {
    expect(() => readCrx(crx(archive).buf)).toThrow(/Chrome Web Store/);
  });

  it("refuses a package changed after signing", () => {
    expect(() => readCrx(crx(archive, { tamper: true }).buf, { webStore: false })).toThrow(/signature/);
  });

  it("refuses a package that claims another extension's ID", () => {
    expect(() => readCrx(crx(archive, { declareId: Buffer.alloc(16, 7) }).buf, { webStore: false })).toThrow(/signature/);
  });

  it("refuses things that aren't packages", () => {
    expect(() => readCrx(Buffer.from("PK\x03\x04 not a crx"))).toThrow();
    expect(() => readCrx(Buffer.alloc(4))).toThrow();
  });
});

describe("unpacking", () => {
  it("writes plain files into the folder", async () => {
    const dir = join(temp, "ok");
    mkdirSync(dir);
    await unzip(zip([{ name: "manifest.json", data: "{}" }, { name: "js/", mode: 0o40755 }, { name: "js/a.js", data: "1" }]), dir);
    expect(readFileSync(join(dir, "js", "a.js"), "utf8")).toBe("1");
  });

  it("refuses paths that climb out of the folder", async () => {
    const dir = join(temp, "climb");
    mkdirSync(dir);
    await expect(unzip(zip([{ name: "../evil.js", data: "x" }]), dir)).rejects.toThrow();
    expect(existsSync(join(temp, "evil.js"))).toBe(false);
  });

  it("refuses links and files listed twice", async () => {
    const a = join(temp, "link");
    mkdirSync(a);
    await expect(unzip(zip([{ name: "l", data: "/etc/passwd", mode: 0o120777 }]), a)).rejects.toThrow(/link/);
    const b = join(temp, "dup");
    mkdirSync(b);
    await expect(unzip(zip([{ name: "a.js", data: "1" }, { name: "A.js", data: "2" }]), b)).rejects.toThrow(/twice/);
  });

  it("only accepts relative paths", () => {
    expect(safeEntryPath("a/b.js")).toBe(join("a", "b.js"));
    expect(safeEntryPath("./a.js")).toBe("a.js");
    for (const bad of ["/abs", "a/../../b", "..", "C:/x", "a\\b", ""]) expect(safeEntryPath(bad)).toBeNull();
  });
});

describe("updates", () => {
  it("compares versions part by part", () => {
    expect(compareVersions("1.10.0", "1.9.9")).toBe(1);
    expect(compareVersions("2.0", "2.0.0.0")).toBe(0);
    expect(compareVersions("4.9.135", "4.9.136")).toBe(-1);
  });

  it("reads Google's update answer", () => {
    const id = "eimadpbcbfnmbkopoojfekhnkhdbieeh";
    const xml = `<gupdate><app appid="${id}" status="ok"><updatecheck codebase="https://clients2.googleusercontent.com/crx/blobs/x.crx?a=1&amp;b=2" version="4.9.136" status="ok"/></app></gupdate>`;
    expect(parseUpdateCheck(xml, id)).toEqual({ version: "4.9.136", url: "https://clients2.googleusercontent.com/crx/blobs/x.crx?a=1&b=2" });
    expect(parseUpdateCheck(xml.replace('status="ok"/', 'status="noupdate"/'), id)).toBeNull();
    expect(parseUpdateCheck(xml.replace("https://", "http://"), id)).toBeNull();
    expect(parseUpdateCheck(xml, "a".repeat(32))).toBeNull();
  });

  it("holds an update that asks for more than before", () => {
    const before = { permissions: ["storage"], host_permissions: ["https://a.com/*"] };
    expect(asksForMore(before, { permissions: ["storage"], host_permissions: ["https://a.com/*"] })).toBe(false);
    expect(asksForMore(before, { permissions: ["storage", "cookies"], host_permissions: ["https://a.com/*"] })).toBe(true);
    expect(asksForMore(before, { permissions: ["storage"], content_scripts: [{ matches: ["<all_urls>"] }] })).toBe(true);
  });

  it("finds the newest installed version of each extension", () => {
    const dir = join(temp, "Extensions");
    const id = "a".repeat(32);
    for (const v of ["1.2.0", "1.10.0"]) {
      mkdirSync(join(dir, id, v), { recursive: true });
      writeFileSync(join(dir, id, v, "manifest.json"), "{}");
    }
    mkdirSync(join(dir, id, ".incoming-x"), { recursive: true });
    mkdirSync(join(dir, "not-an-id"), { recursive: true });
    expect(installedIn(dir)).toEqual([{ id, version: "1.10.0", path: join(dir, id, "1.10.0") }]);
  });
});

describe("who's asking", () => {
  const A = "a".repeat(32);
  const B = "b".repeat(32);

  it("knows an extension's own pages and worker", () => {
    expect(fromExtension(`chrome-extension://${A}/popup.html`, A)).toBe(true);
    expect(fromExtension(`chrome-extension://${B}/popup.html`, A)).toBe(false);
    expect(fromExtension(`https://${A}.com/`, A)).toBe(false);
    expect(fromExtension(undefined, A)).toBe(false);
    expect(fromExtension(`chrome-extension://${A}/`, "x")).toBe(false);
    expect(senderUrl({ type: "service-worker", serviceWorker: { scope: `chrome-extension://${A}/` } })).toBe(`chrome-extension://${A}/`);
    expect(senderUrl({ type: "frame", senderFrame: { url: `chrome-extension://${A}/p.html` } })).toBe(`chrome-extension://${A}/p.html`);
  });

  it("stops one extension calling Cairn as another", async () => {
    const calls: string[] = [];
    const listeners: string[] = [];
    const router = {
      onExtensionMessage: async (_e: unknown, id: string | undefined, name: unknown) => void calls.push(`${id}:${name}`),
      addListener: (_l: unknown, id: string, name: string) => void listeners.push(`${id}:${name}`),
    };
    harden(router);
    const from = (url: string) => ({ type: "frame", senderFrame: { url } });
    await router.onExtensionMessage(from(`chrome-extension://${A}/popup.html`), A, "tabs.query");
    await expect(router.onExtensionMessage(from(`chrome-extension://${B}/popup.html`), A, "cookies.getAll")).rejects.toThrow();
    await expect(router.onExtensionMessage(from("https://evil.example/"), A, "cookies.getAll")).rejects.toThrow();
    await router.onExtensionMessage(from("cairn://app/"), undefined, "browserAction.getState");
    expect(calls).toEqual([`${A}:tabs.query`, "undefined:browserAction.getState"]);
    router.addListener({ type: "frame", host: { getURL: () => `chrome-extension://${B}/x.html` } as never }, A, "tabs.onUpdated");
    router.addListener({ type: "frame", host: { getURL: () => `chrome-extension://${A}/x.html` } as never }, A, "tabs.onUpdated");
    expect(listeners).toEqual([`${A}:tabs.onUpdated`]);
  });
});

describe("the Web Store and permissions", () => {
  it("finds the extension a Web Store page is about", () => {
    const id = "nngceckbapebfimnlniiiahkandclblb";
    expect(webStoreId(`https://chromewebstore.google.com/detail/bitwarden-password-manager/${id}`)).toBe(id);
    expect(webStoreId(`https://chromewebstore.google.com/detail/${id}?hl=es`)).toBe(id);
    expect(webStoreId(`https://chrome.google.com/webstore/detail/x/${id}`)).toBe(id);
    expect(webStoreId(`https://chromewebstore.google.com.evil.com/detail/x/${id}`)).toBeNull();
    expect(webStoreId(`http://chromewebstore.google.com/detail/x/${id}`)).toBeNull();
    expect(webStoreId("https://chromewebstore.google.com/")).toBeNull();
  });

  it("names what an extension asks for", () => {
    expect(describePermissions({ host_permissions: ["<all_urls>"], permissions: ["storage", "cookies", "tabs"] })).toEqual(["allSites", "cookies", "tabs"]);
    expect(describePermissions({ content_scripts: [{ matches: ["https://mail.example/*"] }] })).toEqual(["someSites"]);
    expect(describePermissions({ permissions: ["storage", "alarms"] })).toEqual([]);
  });

  it("fills in a translated name", () => {
    const dir = join(temp, "named");
    mkdirSync(join(dir, "_locales", "en"), { recursive: true });
    writeFileSync(join(dir, "_locales", "en", "messages.json"), JSON.stringify({ extName: { message: "Bitwarden Password Manager" } }));
    expect(displayName(dir, { name: "__MSG_extName__", default_locale: "en" }, "en-US")).toBe("Bitwarden Password Manager");
    expect(displayName(dir, { name: "Plain" })).toBe("Plain");
  });
});
