import { expect, it } from "vitest";
import { isPasskeyStep } from "../src/shared/passkey";

it("spots Google's passkey and security-key steps only", () => {
  expect(isPasskeyStep("https://accounts.google.com/v3/signin/challenge/pk/presend?TL=x")).toBe(true);
  expect(isPasskeyStep("https://accounts.google.com/v3/signin/challenge/pk")).toBe(true);
  expect(isPasskeyStep("https://accounts.google.com/v3/signin/challenge/sk?x=1")).toBe(true);
  expect(isPasskeyStep("https://accounts.google.com/v3/signin/challenge/pwd")).toBe(false);
  expect(isPasskeyStep("https://accounts.google.com/v3/signin/challenge/pkx")).toBe(false);
  expect(isPasskeyStep("https://evil.example/accounts.google.com/v3/signin/challenge/pk")).toBe(false);
  expect(isPasskeyStep("not a url")).toBe(false);
});
