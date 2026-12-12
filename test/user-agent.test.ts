import { expect, it } from "vitest";
import { browserUserAgent } from "../src/main/user-agent";

const ELECTRON = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Cairn/0.1.0 Chrome/156.0.8078.109 Electron/45.5.0 Safari/537.36";
const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.8078.109 Safari/537.36";

it("sends Chrome's user agent, without Electron or Cairn in it", () => {
  expect(browserUserAgent(ELECTRON)).toBe(CHROME);
  expect(browserUserAgent(ELECTRON.replace("Cairn/0.1.0", "Cairn/45.5.0+wvcus+wvcus"))).toBe(CHROME);
  expect(browserUserAgent(CHROME)).toBe(CHROME);
});
