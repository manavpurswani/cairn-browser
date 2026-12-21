import { expect, it } from "vitest";
import { browserUserAgent, isGoogleRejection, isGoogleSignIn, signInUserAgent } from "../src/main/user-agent";

const ELECTRON = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Cairn/0.1.0 Chrome/156.0.8078.109 Electron/45.5.0 Safari/537.36";
const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.8078.109 Safari/537.36";

it("sends Chrome's user agent, without Electron or Cairn in it", () => {
  expect(browserUserAgent(ELECTRON)).toBe(CHROME);
  expect(browserUserAgent(ELECTRON.replace("Cairn/0.1.0", "Cairn/45.5.0+wvcus+wvcus"))).toBe(CHROME);
  expect(browserUserAgent(CHROME)).toBe(CHROME);
});

it("tells Google's sign-in pages it's Chrome inside Electron, without Cairn's name", () => {
  const signIn = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.8078.109 Electron/45.5.0 Safari/537.36";
  expect(signInUserAgent(CHROME, "45.5.0+wvcus")).toBe(signIn);
  expect(signInUserAgent(ELECTRON, "45.5.0")).toBe(signIn);
});

it("knows Google's sign-in pages and nothing else", () => {
  expect(isGoogleSignIn("https://accounts.google.com/v3/signin/identifier?flowName=GlifWebSignIn")).toBe(true);
  expect(isGoogleSignIn("https://accounts.youtube.com/accounts/SetSID")).toBe(true);
  expect(isGoogleSignIn("https://mail.google.com/mail/")).toBe(false);
  expect(isGoogleSignIn("https://accounts.google.com.evil.example/")).toBe(false);
  expect(isGoogleSignIn("http://accounts.google.com/")).toBe(false);
  expect(isGoogleSignIn("not a url")).toBe(false);
  expect(isGoogleRejection("https://accounts.google.com/v3/signin/rejected?rrk=46")).toBe(true);
  expect(isGoogleRejection("https://accounts.google.com/v3/signin/identifier")).toBe(false);
});
