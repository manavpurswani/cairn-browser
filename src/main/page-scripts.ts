/**
 * Scripts Cairn runs inside a page, each in its own isolated world: they see the page's
 * DOM but not its JavaScript, and the page can't see or call them.
 */

/** Worlds Cairn uses; Electron reserves 0 (the page) and lower numbers for itself. */
export const WORLD = { hints: 1201, json: 1202, meta: 1203, fullscreen: 1204, memory: 1205, news: 1206, watch: 1207, find: 1208, video: 1209 } as const;

/**
 * Link hints: every link, button and field on screen gets a short label; typing it clicks
 * (or focuses) that element. Shift opens a link in a new tab, Escape cancels. Run again to close.
 */
export const LINK_HINTS = `(() => {
  const ID = "cairn-link-hints";
  if (window.__cairnHints) { window.__cairnHints(); return "off"; }
  const sel = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=option],[onclick],[contenteditable=""],[contenteditable=true],[tabindex]:not([tabindex="-1"])';
  const vw = innerWidth, vh = innerHeight, found = [], seen = new Set();
  for (const el of document.querySelectorAll(sel)) {
    if (seen.has(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 3 || r.height < 3 || r.bottom < 0 || r.right < 0 || r.top > vh || r.left > vw) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0) continue;
    const top = document.elementFromPoint(Math.min(vw - 1, Math.max(0, r.left + r.width / 2)), Math.min(vh - 1, Math.max(0, r.top + Math.min(r.height / 2, 10))));
    if (top && top !== el && !el.contains(top) && !top.contains(el)) continue;
    let p = el.parentElement; while (p) { seen.add(p); p = p.parentElement; }
    found.push({ el, x: Math.max(0, r.left), y: Math.max(0, r.top) });
    if (found.length >= 700) break;
  }
  if (!found.length) return "none";
  const ABC = "sadfjklewcmpgh";
  let len = 1; while (ABC.length ** len < found.length) len++;
  const label = (i) => { let s = ""; for (let k = 0; k < len; k++) { s = ABC[i % ABC.length] + s; i = Math.floor(i / ABC.length); } return s; };
  const host = document.createElement("div");
  host.id = ID;
  host.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483647";
  const root = host.attachShadow({ mode: "closed" });
  const css = "b{position:fixed;font:700 11px/1 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.04em;text-transform:uppercase;padding:3px 4px;border-radius:4px;background:#1d1b19;color:#fff;box-shadow:0 1px 3px rgba(0,0,0,.35);white-space:nowrap}i{font-style:normal;color:#d4573b}";
  // Constructed stylesheets aren't inline styles, so a strict Content-Security-Policy can't block them.
  try { const sheet = new CSSStyleSheet(); sheet.replaceSync(css); root.adoptedStyleSheets = [sheet]; } catch { const st = document.createElement("style"); st.textContent = css; root.append(st); }
  const hints = found.map((f, i) => {
    const node = document.createElement("b");
    const typed = document.createElement("i");
    const rest = document.createElement("span");
    rest.textContent = label(i);
    node.append(typed, rest);
    node.style.left = Math.min(f.x, vw - 28) + "px";
    node.style.top = Math.min(f.y, vh - 16) + "px";
    root.append(node);
    return { el: f.el, label: label(i), node, typed, rest };
  });
  (document.body || document.documentElement).append(host);
  let typed = "";
  const done = () => {
    host.remove();
    removeEventListener("keydown", onKey, true);
    removeEventListener("keyup", swallow, true);
    removeEventListener("keypress", swallow, true);
    removeEventListener("scroll", done, true);
    removeEventListener("blur", done);
    removeEventListener("mousedown", done, true);
    delete window.__cairnHints;
  };
  const swallow = (e) => { if (!e.metaKey && !e.ctrlKey) { e.preventDefault(); e.stopImmediatePropagation(); } };
  const activate = (el, newTab) => {
    const tag = el.tagName;
    const field = (tag === "INPUT" && !/^(button|submit|reset|checkbox|radio|file|image|color|range)$/i.test(el.type)) || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
    if (field) { el.focus(); return; }
    if (newTab && el.href) { window.open(el.href, "_blank"); return; }
    el.focus({ preventScroll: true });
    el.click();
  };
  const onKey = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.key === "Escape") return done();
    if (e.key === "Backspace") typed = typed.slice(0, -1);
    else if (e.key.length === 1) typed += e.key.toLowerCase();
    else return;
    let left = 0;
    for (const h of hints) {
      const on = h.label.startsWith(typed);
      h.node.style.display = on ? "" : "none";
      if (on) { left++; h.typed.textContent = typed; h.rest.textContent = h.label.slice(typed.length); }
    }
    const hit = hints.find((h) => h.label === typed);
    if (hit) { done(); activate(hit.el, e.shiftKey); }
    else if (!left) done();
  };
  addEventListener("keydown", onKey, true);
  addEventListener("keyup", swallow, true);
  addEventListener("keypress", swallow, true);
  addEventListener("scroll", done, true);
  addEventListener("blur", done);
  addEventListener("mousedown", done, true);
  window.__cairnHints = done;
  return "on";
})()`;

/** What a page says about itself, for citations: title, site, author, date. */
/**
 * A field Cairn kept text from, found again by how src/preload/memory.ts described it:
 * "#id", "tag[name=…]", "tag@n" (the nth of its kind), "ce@n" (the nth editable area) or
 * "iframe@n" (the body of the nth same-site frame, as rich-text editors use).
 */
const LOCATE_JS = `function locate(field) {
  const at = /^(\\w+)@(\\d+)$/.exec(field);
  if (!at) { try { return document.querySelector(field); } catch { return null; } }
  const [, kind, n] = at;
  if (kind === "ce") return [...document.querySelectorAll('[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"]')].filter((e) => !e.parentElement || !e.parentElement.closest('[contenteditable=""],[contenteditable="true"]'))[Number(n)] || null;
  if (kind === "iframe") { const f = document.querySelectorAll("iframe")[Number(n)]; try { return f && f.contentDocument ? f.contentDocument.body : null; } catch { return null; } }
  return document.querySelectorAll(kind)[Number(n)] || null;
}`;

const textOf = `function textOf(el) { return el ? ("value" in el && typeof el.value === "string" ? el.value : el.innerText || "") : ""; }`;

/** Whether a kept draft's field is on the page, and empty (so the text was lost). */
export function fieldState(field: string): string {
  return `(() => { ${LOCATE_JS}; ${textOf}; const el = locate(${JSON.stringify(field)}); return el ? { found: true, empty: !textOf(el).trim() } : { found: false, empty: true }; })()`;
}

/** Puts text back in a field: typed in, so the page's own editor notices. True when it took. */
export function fieldRestore(field: string, text: string): string {
  return `(() => { ${LOCATE_JS}; ${textOf};
    const el = locate(${JSON.stringify(field)});
    if (!el) return false;
    const text = ${JSON.stringify(text)};
    const doc = el.ownerDocument;
    el.focus();
    try {
      if ("value" in el && typeof el.value === "string") { el.select(); } else { const r = doc.createRange(); r.selectNodeContents(el); const s = doc.getSelection(); s.removeAllRanges(); s.addRange(r); }
      if (doc.execCommand("insertText", false, text) && textOf(el).includes(text.slice(0, 40))) return true;
    } catch {}
    if ("value" in el) {
      const proto = Object.getPrototypeOf(el);
      const set = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      set ? set.call(el, text) : (el.value = text);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    }
    el.innerText = text;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  })()`;
}

/** Scrolls the page to y, gently. */
export function scrollTo(y: number): string {
  return `window.scrollTo({ top: ${Math.max(0, Math.round(y))}, behavior: "smooth" })`;
}

const BLOCKS_JS = `function blocks(each) {
  const seen = new Set();
  let n = 0;
  for (const el of document.querySelectorAll("p, li, h1, h2, h3, h4, td, dd, blockquote, article")) {
    if (n >= 2500) break;
    if (el.closest("nav, header, footer, aside, [role=navigation], [aria-hidden=true], script, style, noscript")) continue;
    const t = (el.textContent || "").replace(/\\s+/g, " ").trim();
    if (t.length < 12 || t.length > 2000) continue;
    const h = fnv(t);
    if (seen.has(h)) continue;
    seen.add(h);
    n++;
    each(el, h);
  }
}`;

/** The page's blocks of text, as hashes (never the text), for "what's new since last time". */
export function newsBlocks(fnvJs: string): string {
  return `(() => { const fnv = ${fnvJs}; ${BLOCKS_JS}; const out = []; blocks((_el, h) => out.push(h)); return out; })()`;
}

/** Marks the blocks that are new, and scrolls to the first. Returns how many it found. */
export function newsShow(fnvJs: string, fresh: string[]): string {
  return `(() => { const fnv = ${fnvJs}; ${BLOCKS_JS};
    const want = new Set(${JSON.stringify(fresh.slice(0, 500))});
    const found = [];
    blocks((el, h) => { if (want.has(h)) found.push(el); });
    if (!found.length) return 0;
    try {
      const ranges = found.map((el) => { const r = document.createRange(); r.selectNodeContents(el); return r; });
      CSS.highlights.set("cairn-new", new Highlight(...ranges));
    } catch {
      for (const el of found) el.style.backgroundColor = "rgba(250, 190, 40, 0.32)";
    }
    found[0].scrollIntoView({ block: "center", behavior: "smooth" });
    return found.length;
  })()`;
}

/**
 * The part of the page under the pointer worth watching (a block with some text, not a stray
 * word), and a selector that finds it again on a fresh load.
 */
export function watchPick(x: number, y: number): string {
  return `(() => {
    let el = document.elementFromPoint(${Math.round(x)}, ${Math.round(y)});
    if (!el) return null;
    const text = (e) => (e.innerText || "").trim();
    while (el.parentElement && el !== document.body && (text(el).length < 2 || getComputedStyle(el).display === "inline")) el = el.parentElement;
    while (el.parentElement && el.parentElement !== document.body && text(el).length < 40 && text(el.parentElement).length < 600) el = el.parentElement;
    if (el === document.body || el === document.documentElement) return { selector: null, text: text(document.body).slice(0, 4000) };
    const path = [];
    let n = el;
    while (n && n.nodeType === 1 && n !== document.body && path.length < 14) {
      if (n.id && !/\\d{4,}|[:{]/.test(n.id)) { path.unshift("#" + CSS.escape(n.id)); break; }
      const parent = n.parentElement;
      const same = parent ? [...parent.children].filter((c) => c.tagName === n.tagName) : [];
      const tag = n.tagName.toLowerCase();
      path.unshift(same.length > 1 ? tag + ":nth-of-type(" + (same.indexOf(n) + 1) + ")" : tag);
      n = parent;
    }
    const selector = path[0] && path[0].startsWith("#") ? path.join(" > ") : "body > " + path.join(" > ");
    return { selector, text: text(el).slice(0, 4000) };
  })()`;
}

/** What the watched part (or the whole page) says now; null when it isn't there. */
export function watchRead(selector: string | null): string {
  return `(() => { const el = ${selector ? `document.querySelector(${JSON.stringify(selector)})` : "document.body"}; return el ? (el.innerText || el.textContent || "").slice(0, 20000) : null; })()`;
}

/** How often the page says `query`, with a little of what's around the first matches. */
export function findText(query: string): string {
  return `(() => {
    const q = ${JSON.stringify(query.toLowerCase())};
    const text = document.body ? document.body.innerText : "";
    const low = text.toLowerCase();
    const snippets = [];
    let count = 0;
    for (let i = low.indexOf(q); i >= 0 && count < 999; i = low.indexOf(q, i + q.length)) {
      if (snippets.length < 2) snippets.push(text.slice(Math.max(0, i - 48), i + q.length + 64).replace(/\\s+/g, " ").trim());
      count++;
    }
    return { count, snippets };
  })()`;
}

/** The playing (or largest) video's position, or null when the page has none. */
export const VIDEO_TIME = `(() => {
  const vids = [...document.querySelectorAll("video")].filter((v) => v.duration > 0);
  const v = vids.find((x) => !x.paused) || vids.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
  return v ? { t: v.currentTime, duration: v.duration } : null;
})()`;

export function videoSeek(t: number): string {
  return `(() => { const v = [...document.querySelectorAll("video")].find((x) => x.duration > 0); if (!v) return false; v.currentTime = ${Math.max(0, Math.floor(t))}; v.play && v.play().catch(() => {}); return true; })()`;
}

export const PAGE_META = `(() => {
  const m = (n) => { const el = document.querySelector('meta[name="' + n + '"],meta[property="' + n + '"]'); return el && el.content ? el.content.trim() : ""; };
  let ld = null;
  try {
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      const j = JSON.parse(s.textContent || "null");
      for (const x of [].concat((j && j["@graph"]) || j || [])) if (x && (x.author || x.datePublished)) { ld = x; break; }
      if (ld) break;
    }
  } catch {}
  const ldAuthor = ld ? [].concat(ld.author || []).filter((a) => !(a && a["@type"] === "Organization" && /contributors/i.test(a.name || ""))).map((a) => (typeof a === "string" ? a : a && a.name)).filter(Boolean).join(", ") : "";
  const author = [m("citation_author"), m("author"), m("article:author"), m("parsely-author"), ldAuthor].find((a) => a && !/^https?:/i.test(a)) || "";
  return {
    title: (m("citation_title") || m("og:title") || document.title || "").slice(0, 400),
    site: (m("og:site_name") || m("application-name") || location.hostname.replace(/^www\\./, "")).slice(0, 120),
    author: author.slice(0, 300),
    published: (m("citation_publication_date") || m("article:published_time") || m("date") || m("dc.date") || (ld && ld.datePublished) || "").slice(0, 60),
  };
})()`;

/**
 * Raw JSON (an API response, a .json file) shown as a tree you can fold, with a Raw view
 * and a copy button. Pages that aren't JSON, or don't parse, are left alone.
 */
export function jsonViewer(labels: { tree: string; raw: string; copy: string; copied: string }): string {
  return `(() => {
  if (!/json/i.test(document.contentType || "") || window.__cairnJson || !document.body) return;
  const raw = document.body.innerText || "";
  if (!raw.trim() || raw.length > 20e6) return;
  let data;
  try { data = JSON.parse(raw); } catch { return; }
  window.__cairnJson = true;
  const L = ${JSON.stringify(labels)};
  const host = document.createElement("div");
  const root = host.attachShadow({ mode: "closed" });
  const css = \`
    :host { all: initial; display: block; font: 13px/1.55 ui-monospace, SFMono-Regular, Menlo, monospace; color: #1d1b19; background: #fbfaf8; min-height: 100vh; }
    @media (prefers-color-scheme: dark) { :host { color: #edebe8; background: #181716; } .k { color: #e8957f !important; } .s { color: #9ccf8f !important; } .n, .b { color: #8fb8f0 !important; } .bar { background: #22201e !important; border-color: #35322f !important; } button { color: #edebe8 !important; } button.on { background: #35322f !important; } }
    .bar { position: sticky; top: 0; display: flex; gap: 4px; padding: 8px 12px; background: #efedea; border-bottom: 1px solid #e0dcd6; font: 12px -apple-system, system-ui, sans-serif; z-index: 1; }
    button { font: inherit; border: 0; background: transparent; padding: 4px 10px; border-radius: 6px; cursor: pointer; color: #1d1b19; }
    button.on { background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.08); font-weight: 600; }
    .copy { margin-left: auto; }
    .view { padding: 12px 16px 40px; }
    pre { margin: 0; white-space: pre-wrap; word-break: break-word; font: inherit; }
    details > summary { cursor: pointer; list-style: none; }
    details > summary::-webkit-details-marker { display: none; }
    details > summary::before { content: "▸"; display: inline-block; width: 1em; color: #9a948c; }
    details[open] > summary::before { content: "▾"; }
    .kids { padding-left: 1.4em; border-left: 1px solid rgba(128,128,128,.18); margin-left: .35em; }
    .row { padding-left: 1em; }
    .k { color: #a8432c; } .s { color: #2f7a3d; word-break: break-word; } .n, .b { color: #2f5fb3; } .null { color: #9a948c; } .meta { color: #9a948c; }
    a { color: inherit; }
  \`;
  try { const sheet = new CSSStyleSheet(); sheet.replaceSync(css); root.adoptedStyleSheets = [sheet]; } catch { const st = document.createElement("style"); st.textContent = css; root.append(st); }
  const shell = document.createElement("div");
  shell.innerHTML = \`<div class="bar"><button class="on" data-v="tree">\${L.tree}</button><button data-v="raw">\${L.raw}</button><button class="copy">\${L.copy}</button></div><div class="view"></div>\`;
  root.append(...shell.childNodes);
  const view = root.querySelector(".view");
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const prim = (v) => {
    if (v === null) return el("span", "null", "null");
    if (typeof v === "string") {
      const s = el("span", "s");
      if (/^https?:\\/\\/\\S+$/.test(v) && v.length < 2000) { const a = el("a", "", JSON.stringify(v)); a.href = v; s.append(a); } else s.textContent = JSON.stringify(v);
      return s;
    }
    return el("span", typeof v === "number" ? "n" : "b", String(v));
  };
  const keyNode = (key) => (key === undefined ? [] : [el("span", "k", typeof key === "number" ? String(key) : JSON.stringify(key)), document.createTextNode(": ")]);
  const node = (v, key, depth) => {
    if (v === null || typeof v !== "object") { const r = el("div", "row"); r.append(...keyNode(key), prim(v)); return r; }
    const arr = Array.isArray(v);
    const entries = arr ? v.map((x, i) => [i, x]) : Object.entries(v);
    const d = el("details");
    const sum = el("summary");
    sum.append(...keyNode(key), el("span", "meta", (arr ? "[ " : "{ ") + entries.length + (arr ? " ]" : " }")));
    d.append(sum);
    const kids = el("div", "kids");
    d.append(kids);
    let built = false;
    const build = () => { if (built) return; built = true; for (const [k, x] of entries) kids.append(node(x, k, depth + 1)); };
    d.addEventListener("toggle", () => { if (d.open) build(); });
    if (depth < 2 || entries.length <= 8) { d.open = true; build(); }
    return d;
  };
  const show = (mode) => {
    root.querySelectorAll("[data-v]").forEach((b) => b.classList.toggle("on", b.dataset.v === mode));
    view.replaceChildren(mode === "raw" ? el("pre", "", raw) : node(data, undefined, 0));
  };
  root.querySelectorAll("[data-v]").forEach((b) => b.addEventListener("click", () => show(b.dataset.v)));
  const copy = root.querySelector(".copy");
  copy.addEventListener("click", () => { navigator.clipboard.writeText(JSON.stringify(data, null, 2)).then(() => { copy.textContent = L.copied; setTimeout(() => (copy.textContent = L.copy), 1400); }, () => {}); });
  document.body.replaceChildren(host);
  document.body.style.margin = "0";
  show("tree");
})()`;
}
