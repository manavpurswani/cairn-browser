import { describe, expect, it } from "vitest";
import { gmailAccount, googleEmail } from "../src/main/google-account";

describe("which Google account a space uses", () => {
  it("reads the address from Gmail's title", () => {
    expect(gmailAccount("https://mail.google.com/mail/u/0/#inbox", "Inbox (3) - manu.test@gmail.com - Gmail")).toBe("manu.test@gmail.com");
    expect(gmailAccount("https://mail.google.com/mail/u/1/#inbox", "Inbox - student@school.example.org - School Mail")).toBe("student@school.example.org");
  });

  it("trusts no other page's title", () => {
    expect(gmailAccount("https://evil.example/mail.google.com", "Inbox - someone@gmail.com - Gmail")).toBeUndefined();
    expect(gmailAccount("https://mail.google.com.evil.example/", "Inbox - someone@gmail.com - Gmail")).toBeUndefined();
    expect(gmailAccount("http://mail.google.com/", "Inbox - someone@gmail.com - Gmail")).toBeUndefined();
    expect(gmailAccount("not a url", "someone@gmail.com")).toBeUndefined();
  });

  it("finds nothing while Gmail is still loading", () => {
    expect(gmailAccount("https://mail.google.com/mail/u/0/", "Gmail")).toBeUndefined();
  });

  it("reads the first address in Google's account list", () => {
    expect(googleEmail('["gaia.l.a.r",[["gaia.l.a",1,"Manu","manu.test@gmail.com","https://lh3.googleusercontent.com/a",1,1,0]]]')).toBe("manu.test@gmail.com");
    expect(googleEmail('["gaia.l.a.r",[]]')).toBeUndefined();
  });

  it("scans a huge title with no address quickly (it used to freeze Cairn for seconds)", () => {
    const started = performance.now();
    expect(googleEmail(`${"a".repeat(100_000)}!`)).toBeUndefined();
    expect(googleEmail(`a@${"a.".repeat(50_000)}!`)).toBeDefined();
    expect(performance.now() - started).toBeLessThan(500);
  });
});
