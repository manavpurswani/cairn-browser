import { describe, expect, it } from "vitest";
import { mayOpenExternally, popupTitle } from "../src/shared/safety";

describe("a pop-up's title bar", () => {
  it("names the site, never the page's own title", () => {
    expect(popupTitle("https://accounts.google.com/signin/v2?x=1", "Not secure")).toBe("accounts.google.com");
    expect(popupTitle("https://evil.example:8443/google-login", "Not secure")).toBe("evil.example:8443");
  });
  it("says when the site isn't secure", () => {
    expect(popupTitle("http://127.0.0.1:5000/signin", "Not secure")).toBe("Not secure: 127.0.0.1:5000");
  });
  it("is empty while there's nothing to name", () => {
    expect(popupTitle("about:blank", "Not secure")).toBe("");
    expect(popupTitle("", "Not secure")).toBe("");
  });
});

it("never lets a page hand dangerous link types to other apps", () => {
  for (const url of ["ms-msdt:/id PCWDiagnostic", "search-ms:query=x", "SHELL:startup", "vbscript:x", "ms-officecmd:{}", "ms-appinstaller:?source=x", "file:///C:/x"]) {
    expect(mayOpenExternally(url)).toBe(false);
  }
  for (const url of ["mailto:a@b.c", "zoommtg://zoom.us/join", "slack://open", "tel:+15551234"]) expect(mayOpenExternally(url)).toBe(true);
  expect(mayOpenExternally("no scheme")).toBe(false);
});
