/**
 * Chrome extension packages (CRX3), checked the way Chrome checks them before anything is unpacked:
 * the developer's signature must match the extension's ID, and the Chrome Web Store's own signature
 * must be there too, so a package that didn't come from the Web Store is refused.
 *
 * Format (Chromium components/crx_file/crx3.proto): "Cr24", version 3, header length, a CrxFileHeader
 * protobuf, then the zip. Signatures cover "CRX3 SignedData\0" + header-data length + header data + zip.
 */
import { createHash, createPublicKey, verify } from "node:crypto";

/** SHA-256 of the Chrome Web Store's publisher key (Chromium's kPublisherKeyHash in crx_verifier.cc). */
export const WEB_STORE_KEY_HASH = "61f7f2a6bfcf74cd0bc1fe2497cc9b04254c658f79f2145392867ea8366367cf";

const MAGIC = "Cr24";
const SIGNED_PREFIX = Buffer.from("CRX3 SignedData\x00", "latin1");
/** Field numbers in crx3.proto. */
const RSA_PROOFS = 2;
const ECDSA_PROOFS = 3;
const SIGNED_HEADER_DATA = 10000;

export interface Crx {
  /** The extension's ID, 32 letters a–p. */
  id: string;
  /** The developer's public key (DER, SubjectPublicKeyInfo), which becomes the manifest's "key". */
  publicKey: Buffer;
  /** The zip inside. */
  archive: Buffer;
}

/** Chrome's extension IDs: the first 16 bytes of a SHA-256, written with the letters a–p. */
export function idFromBytes(bytes: Buffer): string {
  return [...bytes.subarray(0, 16).toString("hex")].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("");
}

export function idFromKey(publicKey: Buffer): string {
  return idFromBytes(createHash("sha256").update(publicKey).digest());
}

export function isExtensionId(id: unknown): id is string {
  return typeof id === "string" && /^[a-p]{32}$/.test(id);
}

type Field = [number, Buffer | number];

/** Just enough protobuf for crx3.proto: varints and length-delimited fields. */
function fields(buf: Buffer): Field[] {
  const out: Field[] = [];
  let i = 0;
  const varint = (): number => {
    let value = 0;
    let scale = 1;
    for (let n = 0; n < 8; n++) {
      if (i >= buf.length) throw new Error("truncated");
      const byte = buf[i++];
      value += (byte & 0x7f) * scale;
      if (!(byte & 0x80)) return value;
      scale *= 128;
    }
    throw new Error("varint too long");
  };
  while (i < buf.length) {
    const key = varint();
    const field = Math.floor(key / 8);
    const wire = key % 8;
    if (wire === 0) out.push([field, varint()]);
    else if (wire === 2) {
      const len = varint();
      if (i + len > buf.length) throw new Error("truncated");
      out.push([field, buf.subarray(i, i + len)]);
      i += len;
    } else throw new Error(`unexpected wire type ${wire}`);
  }
  return out;
}

const bytesOf = (list: Field[], field: number): Buffer[] => list.filter(([f, v]) => f === field && Buffer.isBuffer(v)).map(([, v]) => v as Buffer);

function checks(publicKey: Buffer, signature: Buffer, data: Buffer): boolean {
  try {
    return verify("sha256", data, createPublicKey({ key: publicKey, format: "der", type: "spki" }), signature);
  } catch {
    return false;
  }
}

/**
 * Reads and verifies a CRX3 package. Throws unless the developer's signature matches the ID and,
 * with webStore (the default), the Chrome Web Store signed it too.
 */
export function readCrx(buf: Buffer, opts: { webStore?: boolean } = {}): Crx {
  if (buf.length < 12 || buf.toString("latin1", 0, 4) !== MAGIC) throw new Error("not a Chrome extension package");
  if (buf.readUInt32LE(4) !== 3) throw new Error("only CRX3 packages are supported");
  const headerSize = buf.readUInt32LE(8);
  if (12 + headerSize > buf.length) throw new Error("truncated package");
  const header = fields(buf.subarray(12, 12 + headerSize));
  const archive = buf.subarray(12 + headerSize);
  const [signedData] = bytesOf(header, SIGNED_HEADER_DATA);
  if (!signedData) throw new Error("package has no signed ID");
  const [crxId] = bytesOf(fields(signedData), 1);
  if (!crxId || crxId.length !== 16) throw new Error("package has no signed ID");
  const id = idFromBytes(crxId);

  const length = Buffer.alloc(4);
  length.writeUInt32LE(signedData.length);
  const data = Buffer.concat([SIGNED_PREFIX, length, signedData, archive]);
  const proofs = [...bytesOf(header, RSA_PROOFS), ...bytesOf(header, ECDSA_PROOFS)].map((p) => {
    const f = fields(p);
    return { key: bytesOf(f, 1)[0], signature: bytesOf(f, 2)[0] };
  });

  // The developer's key: its hash is the ID, and only an RSA key may be one (as in Chrome).
  const developer = bytesOf(header, RSA_PROOFS)
    .map((p) => fields(p))
    .map((f) => ({ key: bytesOf(f, 1)[0], signature: bytesOf(f, 2)[0] }))
    .find((p) => p.key && idFromKey(p.key) === id);
  if (!developer?.signature || !checks(developer.key, developer.signature, data)) throw new Error("the developer's signature doesn't match");

  if (opts.webStore !== false) {
    const store = proofs.find((p) => p.key && createHash("sha256").update(p.key).digest("hex") === WEB_STORE_KEY_HASH);
    if (!store?.signature || !checks(store.key, store.signature, data)) throw new Error("not signed by the Chrome Web Store");
  }
  return { id, publicKey: developer.key, archive };
}
