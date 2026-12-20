import type { Terms } from "./types";

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];

export const money = (c: number | null | undefined) =>
  c === null || c === undefined ? "Unknown" : `$${(c / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
export const word = (n: number | null | undefined) => (n === null || n === undefined ? "?" : WORDS[n] ?? String(n));
export const followers = (n: number) => (n >= 1_000_000 ? `${(n / 1e6).toFixed(1)}M` : `${Math.round(n / 1000)}K`);
export const date = (iso: string | null | undefined) =>
  !iso ? "Unknown" : new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
export const shortDate = (iso: string | null | undefined) =>
  !iso ? "Unknown" : new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
export const days = (n: number | null | undefined) => (n === null || n === undefined ? "Unknown" : n === 0 ? "None" : `${n} days`);
export const plural = (n: number | null | undefined, w: string) => (n === 1 ? w : `${w}s`);
export const qty = (n: number | null | undefined, w: string) => (n === null || n === undefined ? "Unknown" : `${n} ${plural(n, w)}`);
export const usage = (u: string | null | undefined) => (!u ? "Unknown" : u === "organic" ? "Organic only" : "Paid usage");
export const pad = (n: number) => String(n).padStart(2, "0");

export const TERM_ROWS: { key: keyof Terms; label: string }[] = [
  { key: "fee_cents", label: "Fee" },
  { key: "deliverables", label: "Deliverables" },
  { key: "usage", label: "Usage rights" },
  { key: "exclusivity_days", label: "Exclusivity" },
  { key: "deadline", label: "Deadline" },
];

export function termValue(t: Terms | null | undefined, key: keyof Terms, format = "Reel"): string {
  if (!t) return "Unknown";
  switch (key) {
    case "fee_cents": return money(t.fee_cents);
    case "deliverables": return qty(t.deliverables, format);
    case "usage": return usage(t.usage);
    case "exclusivity_days": return days(t.exclusivity_days);
    case "deadline": return date(t.deadline);
  }
}

export const toCents = (dollars: string) => {
  const v = dollars.replace(/[$,\s]/g, "");
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};
export const toInt = (s: string) => (s.trim() === "" ? null : Number.isFinite(Number(s)) ? Math.round(Number(s)) : null);
