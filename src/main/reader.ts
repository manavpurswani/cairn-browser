/**
 * Reader mode: Mozilla's Readability (Apache-2.0) runs in an isolated world of the page,
 * so the page's own scripts can't reach or alter it, and returns the article. The article
 * is shown in a separate view with JavaScript off and a CSP that only lets images load,
 * because its HTML comes from the page and must never run anywhere.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { WebContents } from "electron";

export interface Article {
  title: string;
  byline: string | null;
  siteName: string | null;
  content: string;
  length: number;
}

const ISOLATED_WORLD = 1001;
/** Shorter than this, it's a page, not an article. */
export const MIN_ARTICLE_CHARS = 500;

let source: string | null = null;
function readabilitySource(): string {
  source ??= readFileSync(createRequire(__filename).resolve("@mozilla/readability/Readability.js"), "utf8");
  return source;
}

export async function extractArticle(wc: WebContents): Promise<Article | null> {
  // One script: with several, Electron resolves with the first one's value, not the last.
  const code = `${readabilitySource()}
;(() => {
  const a = new Readability(document.cloneNode(true)).parse();
  return a && { title: a.title || document.title, byline: a.byline, siteName: a.siteName, content: a.content, length: a.length };
})()`;
  const result = (await wc.executeJavaScriptInIsolatedWorld(ISOLATED_WORLD, [{ code }])) as Article | null;
  return result && result.length >= MIN_ARTICLE_CHARS ? result : null;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

/** The reader page. Page-supplied text is escaped; the article HTML is inert (no JS, CSP: images only). */
export function readerHtml(article: Article, pageUrl: string, opts: { dark: boolean; font: "system" | "rounded" | "mono" }): string {
  const ink = opts.dark ? "#eef0f2" : "#1a1d21";
  const muted = opts.dark ? "#9aa1ab" : "#6b665e";
  const bg = opts.dark ? "#15181c" : "#f8f9fa";
  const accent = opts.dark ? "#e8846c" : "#b4432a";
  const font = { system: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif", rounded: "ui-rounded, -apple-system, system-ui, sans-serif", mono: "ui-monospace, Menlo, monospace" }[opts.font];
  const meta = [article.byline, article.siteName].filter(Boolean).map((s) => escapeHtml(String(s))).join(" · ");
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; media-src https:">
<base href="${escapeHtml(pageUrl)}">
<title>${escapeHtml(article.title)}</title>
<style>
  html { background: ${bg}; color: ${ink}; }
  body { font: 19px/1.65 Georgia, "Iowan Old Style", serif; max-width: 38rem; margin: 0 auto; padding: 56px 28px 96px; }
  h1 { font: 700 34px/1.2 ${font}; letter-spacing: -0.01em; margin: 0 0 10px; }
  .meta { font: 14px/1.4 ${font}; color: ${muted}; margin-bottom: 36px; }
  h2, h3, h4 { font-family: ${font}; line-height: 1.3; margin-top: 1.8em; }
  a { color: ${accent}; }
  img, video, figure { max-width: 100%; height: auto; }
  figcaption { font: 14px/1.4 ${font}; color: ${muted}; }
  pre, code { font: 15px/1.5 ui-monospace, Menlo, monospace; white-space: pre-wrap; }
  blockquote { margin: 1.2em 0; padding-left: 1em; border-left: 3px solid ${muted}; color: ${muted}; }
  table { border-collapse: collapse; } td, th { border: 1px solid ${muted}; padding: 4px 8px; }
</style></head><body>
<h1>${escapeHtml(article.title)}</h1>
${meta ? `<p class="meta">${meta}</p>` : ""}
${article.content}
</body></html>`;
}
