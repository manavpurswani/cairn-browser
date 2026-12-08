import { expect, it } from "vitest";
import { escapeHtml, readerHtml } from "../src/main/reader";

it("escapes page-supplied text and locks the reader page down", () => {
  expect(escapeHtml(`<img src=x onerror="alert(1)">'&`)).toBe("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&#39;&amp;");
  const html = readerHtml({ title: "<script>bad()</script>", byline: "A & B", siteName: null, content: "<p>Body</p>", length: 900 }, "https://news.site/a?x=\"1\"", { dark: false, font: "system" });
  expect(html).toContain("default-src 'none'");
  expect(html).not.toContain("<script>bad()");
  expect(html).toContain("&lt;script&gt;bad()&lt;/script&gt;");
  expect(html).toContain('<base href="https://news.site/a?x=&quot;1&quot;">');
  expect(html).toContain("A &amp; B");
});
