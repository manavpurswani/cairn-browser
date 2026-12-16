/**
 * A page as a reference, in APA (7th) or MLA (9th) style, as plain text ready to paste.
 * Built from what the page says about itself (its meta tags); anything it doesn't say is left out
 * the way each style asks (APA writes "n.d." for no date).
 */

export interface PageMeta {
  title: string;
  site: string;
  url: string;
  /** "Jane Doe" or "Jane Doe, John Roe"; empty when the page names nobody. */
  author: string;
  /** Any date string the page gives (ISO or otherwise); empty when none. */
  published: string;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MLA_MONTHS = ["Jan.", "Feb.", "Mar.", "Apr.", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."];

function parseDate(text: string): Date | null {
  if (!text.trim()) return null;
  const d = new Date(text);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** A group, not a person ("Contributors to Wikimedia projects", "BBC News Staff"): written as is. */
const GROUP = /\b(contributors|staff|team|editors?|editorial|newsroom|press|inc|ltd|llc|university|institute|association|foundation|society|department|office|agency|organi[sz]ation|news)\b/i;
const isGroup = (n: string) => GROUP.test(n) || n.split(/\s+/).some((w) => /^[a-z]/.test(w) && !/^(de|da|van|von|der|la|le|du|di|bin|al)$/.test(w));

function names(author: string): string[] {
  if (!author.trim() || /^https?:/i.test(author.trim())) return [];
  if (isGroup(author)) return [author.trim()];
  return author
    .split(/\s*(?:,|;|\band\b|&)\s*/)
    .map((n) => n.trim())
    .filter((n) => n && !/^https?:/i.test(n) && n.split(/\s+/).length <= 5);
}

/** "Jane Q. Doe" -> "Doe, J. Q." */
function apaName(full: string): string {
  const parts = full.split(/\s+/);
  if (parts.length === 1 || isGroup(full)) return full;
  const last = parts.pop() as string;
  return `${last}, ${parts.map((p) => `${p[0].toUpperCase()}.`).join(" ")}`;
}

/** "Jane Doe" -> "Doe, Jane" */
function mlaName(full: string): string {
  const parts = full.split(/\s+/);
  if (parts.length === 1 || isGroup(full)) return full;
  const last = parts.pop() as string;
  return `${last}, ${parts.join(" ")}`;
}

const end = (s: string) => (/[.?!]$/.test(s) ? s : `${s}.`);

export function citeApa(meta: PageMeta): string {
  const people = names(meta.author);
  const date = parseDate(meta.published);
  const when = date ? `(${date.getUTCFullYear()}, ${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()})` : "(n.d.)";
  const title = end(meta.title.trim() || meta.url);
  const site = meta.site && meta.site.toLowerCase() !== people.join(", ").toLowerCase() ? ` ${end(meta.site)}` : "";
  let who = "";
  if (people.length === 1) who = apaName(people[0]);
  else if (people.length === 2) who = `${apaName(people[0])}, & ${apaName(people[1])}`;
  else if (people.length > 2) who = `${people.slice(0, -1).map(apaName).join(", ")}, & ${apaName(people[people.length - 1])}`;
  // No author: the title moves to the author's place.
  return who ? `${end(who)} ${when}. ${title}${site} ${meta.url}` : `${title} ${when}.${site} ${meta.url}`;
}

export function citeMla(meta: PageMeta, accessed: Date): string {
  const people = names(meta.author);
  const date = parseDate(meta.published);
  let who = "";
  if (people.length === 1) who = `${end(mlaName(people[0]))} `;
  else if (people.length === 2) who = `${mlaName(people[0])}, and ${people[1]}. `;
  else if (people.length > 2) who = `${mlaName(people[0])}, et al. `;
  const title = `"${end(meta.title.trim() || meta.url)}"`;
  const day = (d: Date, utc: boolean) => (utc ? `${d.getUTCDate()} ${MLA_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` : `${d.getDate()} ${MLA_MONTHS[d.getMonth()]} ${d.getFullYear()}`);
  const parts = [meta.site, date ? day(date, true) : "", meta.url.replace(/^https?:\/\//, "")].filter(Boolean).join(", ");
  return `${who}${title} ${parts}. Accessed ${day(accessed, false)}.`;
}

/** "Jane Doe" -> "Doe, Jane" for the first author; later ones stay as written (Chicago, 17th). */
export function citeChicago(meta: PageMeta, accessed: Date): string {
  const people = names(meta.author);
  const date = parseDate(meta.published);
  let who = "";
  if (people.length === 1) who = `${end(mlaName(people[0]))} `;
  else if (people.length === 2) who = `${mlaName(people[0])}, and ${people[1]}. `;
  else if (people.length === 3) who = `${mlaName(people[0])}, ${people[1]}, and ${people[2]}. `;
  else if (people.length > 3) who = `${mlaName(people[0])} et al. `;
  const title = `"${end(meta.title.trim() || meta.url)}"`;
  // With no date of its own, a web page gives the day it was read.
  const when = date ? `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}` : `Accessed ${MONTHS[accessed.getMonth()]} ${accessed.getDate()}, ${accessed.getFullYear()}`;
  const site = meta.site ? `${end(meta.site)} ` : "";
  return `${who}${title} ${site}${when}. ${meta.url}.`;
}
