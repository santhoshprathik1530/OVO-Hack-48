import type { AskedQuestion, Brief, BrandLimits, Creator, Deal, DealOut, Draft, Kit, Lineup, Memory, Preference, Reading, Shortlist, SolveResult, Terms } from "./types";

export class ApiError extends Error {
  constructor(message: string, public status: number, public review = false, public retry = false) { super(message); }
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/${path}`, body === undefined ? undefined : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.error || data.detail || `Request failed (${res.status})`;
    throw new ApiError(typeof msg === "string" ? msg : JSON.stringify(msg), res.status, !!data.review, !!data.retry);
  }
  return data as T;
}

export const api = {
  health: () => call<{ ok: boolean; model_configured: boolean; live_ai: boolean; fixtures: number }>("health"),
  kit: () => call<Kit>("kit"),
  shortlist: (brief: Brief, creators: Creator[], declined: string[], contacted: string[]) =>
    call<{ shortlist: Shortlist; next: Shortlist["eligible"][number] | null }>("shortlist", { brief, creators, declined, contacted }),
  lineup: (brief: Brief, creators: Creator[], keep: Record<string, number>, exclude: string[], wanted?: number) =>
    call<Lineup>("lineup", { brief, creators, keep, exclude, wanted }),
  read: (text: string, offer: Terms, format: string, reply_version: number, current_version: number) =>
    call<{ reading: Reading; cached: boolean }>("read", { text, offer, format, reply_version, current_version, mode: "auto" }),
  solve: (offer: Terms, limits: BrandLimits, reading: Reading, creator_limits: { max_exclusivity_days: number | null; usage_ok: string[] },
          preference: Preference, format: string, creator_name: string) =>
    call<SolveResult>("solve", { offer, limits, reading, creator_limits, preference, format, creator_name }),
  draft: (kind: "counter" | "question" | "clarify" | "outreach" | "confirm", brief: Brief, creator: Creator, terms: Terms,
          questions: AskedQuestion[] = [], version = 1) =>
    call<Draft>("draft", { kind, brief, creator, terms, questions, version }),
  deal: (action: string, body: Record<string, unknown>) => call<DealOut>(`deal/${action}`, body),
  parseBrief: (text: string, format: string) =>
    call<{ offer: Terms; limits: BrandLimits; unknown: string[] }>("parse-brief", { text, format }),
  memory: (body: { memory: Memory[]; creator_id: string; first_name: string; brand: string; format: string; reading?: Reading; deal?: Deal }) =>
    call<{ memory: Memory[]; learned: number }>("memory", body),
  results: () => call<Record<string, unknown>>("results"),
  arena: () => call<Record<string, unknown>>("arena"),
};
