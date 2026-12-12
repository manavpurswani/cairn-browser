import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { authUrl, DriveError, DriveFiles, emailFromIdToken, md5, multipart, pkce, signIn } from "../src/main/drive";
import type { Fetch } from "../src/main/drive";

const client = { id: "client.apps.googleusercontent.com", secret: "not-really-secret" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** A small stand-in for Google: tokens, the appDataFolder listing, downloads and uploads. */
function fakeGoogle(opts: { grant?: "ok" | "revoked" } = {}) {
  const files = new Map<string, { id: string; name: string; text: string; at: string }>();
  const calls: string[] = [];
  let n = 0;
  const f: Fetch = async (url, init) => {
    const u = new URL(url);
    const method = init?.method ?? "GET";
    calls.push(`${method} ${u.pathname}`);
    if (u.pathname === "/token") {
      const body = new URLSearchParams(String(init?.body));
      if (opts.grant === "revoked") return json({ error: "invalid_grant" }, 400);
      if (body.get("grant_type") === "authorization_code") {
        const idToken = `x.${Buffer.from(JSON.stringify({ email: "manu@example.com" })).toString("base64url")}.y`;
        return json({ access_token: "at", refresh_token: "rt", expires_in: 3600, id_token: idToken });
      }
      return json({ access_token: "at2", expires_in: 3600 });
    }
    expect((init?.headers as Record<string, string>).Authorization).toMatch(/^Bearer at/);
    if (u.pathname === "/drive/v3/files" && method === "GET") {
      expect(u.searchParams.get("spaces")).toBe("appDataFolder");
      return json({ files: [...files.values()].map((x) => ({ id: x.id, name: x.name, md5Checksum: md5(x.text), modifiedTime: x.at })) });
    }
    if (u.pathname.startsWith("/drive/v3/files/") && u.searchParams.get("alt") === "media") {
      const x = [...files.values()].find((x) => x.id === decodeURIComponent(u.pathname.split("/").pop()!));
      return x ? new Response(x.text) : json({}, 404);
    }
    if (u.pathname === "/upload/drive/v3/files" && method === "POST") {
      const body = String(init?.body);
      const meta = JSON.parse(body.split("\r\n")[3]) as { name: string; parents: string[] };
      expect(meta.parents).toEqual(["appDataFolder"]);
      const text = body.split("\r\n\r\n")[2].replace(/\r\n--cairn[0-9a-f]+--$/, "");
      const id = `f${++n}`;
      files.set(id, { id, name: meta.name, text, at: new Date().toISOString() });
      return json({ id, md5Checksum: md5(text), modifiedTime: files.get(id)!.at });
    }
    if (u.pathname.startsWith("/upload/drive/v3/files/") && method === "PATCH") {
      const id = decodeURIComponent(u.pathname.split("/").pop()!);
      const x = files.get(id)!;
      x.text = String(init?.body);
      return json({ id, md5Checksum: md5(x.text), modifiedTime: new Date().toISOString() });
    }
    return json({}, 404);
  };
  return { fetch: f, files, calls };
}

describe("Google Drive sync", () => {
  it("signs in with PKCE, for Cairn's hidden folder only", () => {
    const { verifier, challenge } = pkce();
    expect(challenge).toBe(createHash("sha256").update(verifier).digest("base64url"));
    const u = new URL(authUrl(client, "http://127.0.0.1:5000", challenge, "st"));
    expect(u.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/drive.appdata openid email");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("redirect_uri")).toBe("http://127.0.0.1:5000");
    expect(u.searchParams.get("access_type")).toBe("offline");
  });

  it("finishes sign-in when Google sends the browser back to this computer", async () => {
    const google = fakeGoogle();
    const r = await signIn(client, async (url) => {
      const u = new URL(url);
      const back = new URL(u.searchParams.get("redirect_uri")!);
      expect(back.hostname).toBe("127.0.0.1");
      back.searchParams.set("code", "c0de");
      back.searchParams.set("state", u.searchParams.get("state")!);
      const page = await fetch(back);
      expect(await page.text()).toContain("You're signed in");
    }, google.fetch);
    expect(r).toMatchObject({ refreshToken: "rt", accessToken: "at", email: "manu@example.com" });
  });

  it("refuses a reply that doesn't carry its own state", async () => {
    const google = fakeGoogle();
    await expect(
      signIn(client, async (url) => {
        const back = new URL(new URL(url).searchParams.get("redirect_uri")!);
        back.searchParams.set("code", "c0de");
        back.searchParams.set("state", "someone-else");
        await fetch(back);
      }, google.fetch),
    ).rejects.toThrow();
  });

  it("writes the two files, then reads back what another device changed", async () => {
    const google = fakeGoogle();
    const drive = new DriveFiles(client, "rt", google.fetch);
    expect((await drive.list()).size).toBe(0);
    await drive.write("setup.json", '{"version":1}');
    await drive.write("library.json", '{"version":1,"spaces":[]}');
    await drive.write("setup.json", '{"version":1,"name":"Mine"}');
    expect(google.calls.filter((c) => c === "POST /upload/drive/v3/files")).toHaveLength(2);
    expect(google.calls.filter((c) => c.startsWith("PATCH"))).toHaveLength(1);
    const listed = await drive.list();
    expect([...listed.keys()].sort()).toEqual(["library.json", "setup.json"]);
    expect(listed.get("setup.json")!.md5).toBe(md5('{"version":1,"name":"Mine"}'));
    expect(await drive.download(listed.get("library.json")!.id)).toBe('{"version":1,"spaces":[]}');
  });

  it("says so when Google has ended Cairn's access", async () => {
    const drive = new DriveFiles(client, "rt", fakeGoogle({ grant: "revoked" }).fetch);
    const e = await drive.list().catch((x: unknown) => x);
    expect(e).toBeInstanceOf(DriveError);
    expect((e as DriveError).signedOut).toBe(true);
  });

  it("reads the email from Google's ID token, and nothing from junk", () => {
    expect(emailFromIdToken(`a.${Buffer.from('{"email":"a@b.c"}').toString("base64url")}.c`)).toBe("a@b.c");
    expect(emailFromIdToken("junk")).toBeNull();
    expect(emailFromIdToken(undefined)).toBeNull();
    expect(multipart("b", { name: "x" }, "{}")).toBe('--b\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{"name":"x"}\r\n--b\r\nContent-Type: application/json\r\n\r\n{}\r\n--b--');
  });
});
