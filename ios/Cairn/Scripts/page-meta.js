(() => {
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
    site: (m("og:site_name") || m("application-name") || location.hostname.replace(/^www\./, "")).slice(0, 120),
    author: author.slice(0, 300),
    published: (m("citation_publication_date") || m("article:published_time") || m("date") || m("dc.date") || (ld && ld.datePublished) || "").slice(0, 60),
  };
})()
