import { nativeImage, net } from "electron";
import { bitmapIsDark, svgIsDark } from "../shared/icon-tone";

const MAX_BYTES = 256 * 1024;

/** Fetches a favicon once and says whether it's dark all over. Any failure counts as "not dark". */
export async function iconIsDark(url: string): Promise<boolean> {
  try {
    let bytes: Buffer;
    let type = "";
    if (url.startsWith("data:")) {
      const comma = url.indexOf(",");
      type = url.slice(5, comma);
      const body = url.slice(comma + 1);
      bytes = type.includes(";base64") ? Buffer.from(body, "base64") : Buffer.from(decodeURIComponent(body));
    } else if (/^https?:\/\//.test(url)) {
      const res = await net.fetch(url, { credentials: "omit" } as RequestInit);
      if (!res.ok) return false;
      type = res.headers.get("content-type") ?? "";
      bytes = Buffer.from(await res.arrayBuffer());
    } else return false;
    if (bytes.length > MAX_BYTES) return false;
    const head = bytes.subarray(0, 256).toString("utf8");
    if (type.includes("svg") || /^\s*(<\?xml|<svg)/i.test(head)) return svgIsDark(bytes.toString("utf8"));
    const image = nativeImage.createFromBuffer(bytes);
    if (image.isEmpty()) return false;
    return bitmapIsDark(image.resize({ width: 16, height: 16, quality: "good" }).toBitmap());
  } catch {
    return false;
  }
}
