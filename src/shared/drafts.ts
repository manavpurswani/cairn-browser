/**
 * Text you typed into a page, kept so a crash, a closed tab or a sign-out doesn't take it
 * with it. Only free text: never passwords, card numbers, codes or anything a page marks as
 * one of those, and nothing from a private space. Kept on this computer for a week.
 */
import { fnv } from "./news";

export interface Draft {
  id: string;
  /** The page (pageKey). */
  key: string;
  url: string;
  /** How to find the field again: "#id", "textarea[name=…]", or "textarea@2" (the third one). */
  field: string;
  /** What the field is called (its label or placeholder), to say where the text came from. */
  label: string;
  text: string;
  at: number;
}

export const DRAFT_LIMITS = { count: 150, text: 50_000, days: 7 } as const;

/** Names and autocomplete values that mean the field holds something secret or financial. */
const SECRET = /pass|pwd|card|cc-|cvv|cvc|csc|otp|one-time|2fa|mfa|totp|ssn|social.?security|\bpin\b|secret|token|iban|routing|account.?num|tax.?id/i;

export interface FieldInfo {
  tag: string;
  type?: string;
  name?: string;
  id?: string;
  autocomplete?: string;
  label?: string;
  editable?: boolean;
}

/** Whether Cairn may keep what's typed in this field. */
export function fieldAllowed(f: FieldInfo): boolean {
  const tag = f.tag.toLowerCase();
  const said = `${f.name ?? ""} ${f.id ?? ""} ${f.autocomplete ?? ""} ${f.label ?? ""}`;
  if (SECRET.test(said)) return false;
  if (tag === "textarea") return true;
  if (tag === "input") return ["", "text", "search"].includes((f.type ?? "").toLowerCase());
  return f.editable === true;
}

/** Enough to be worth giving back: a few words, or a long line. */
export function worthKeeping(text: string): boolean {
  const t = text.trim();
  return t.length >= 20 || t.split(/\s+/).length >= 4;
}

export function draftId(key: string, field: string): string {
  return fnv(`${key}\n${field}`);
}

export function readDrafts(raw: unknown, now: number): Draft[] {
  if (!Array.isArray(raw)) return [];
  const cutoff = now - DRAFT_LIMITS.days * 86_400_000;
  const out: Draft[] = [];
  for (const d of raw as Partial<Draft>[]) {
    if (!d || typeof d.key !== "string" || typeof d.field !== "string" || typeof d.text !== "string" || typeof d.url !== "string" || typeof d.at !== "number") continue;
    if (d.at < cutoff || !/^https?:\/\//i.test(d.url)) continue;
    out.push({ id: draftId(d.key, d.field), key: d.key, url: d.url, field: d.field, label: typeof d.label === "string" ? d.label.slice(0, 120) : "", text: d.text.slice(0, DRAFT_LIMITS.text), at: d.at });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, DRAFT_LIMITS.count);
}

export function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}
