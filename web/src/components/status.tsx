import type { AppState } from "../types";

// One short, standard label per creator, the same everywhere.
const STATUS: Record<string, [string, string]> = {
  offered: ["Waiting", "wait"], awaiting_creator: ["Waiting", "wait"], revised_pending_approval: ["Draft", "wait"],
  countered: ["Counter", "counter"], question_open: ["Question", "question"], needs_clarification: ["Unclear", "unclear"],
  needs_reconfirmation: ["Check yes", "unclear"], confirmed: ["Agreed ✓", "agreed"], declined: ["Declined", "declined"],
};

export function creatorStatus(s: AppState, id: string): [string, string] {
  const d = s.deals[id];
  if (!d) return ["Not contacted", "none"];
  const last = [...s.inbox].reverse().find((m) => m.creator_id === id);
  if (last && s.readings[id]?.text !== last.text && !s.heard?.[id]?.includes(last.text) && d.deal.status !== "confirmed") return ["New reply", "new"];
  if (s.silent?.includes(id)) return ["No reply", "declined"];
  if (s.nudged?.[id] && (d.deal.status === "offered" || d.deal.status === "awaiting_creator")) return ["Followed up", "wait"];
  return STATUS[d.deal.status] ?? ["Waiting", "wait"];
}

export function StatusTag({ s, id }: { s: AppState; id: string }) {
  const [text, kind] = creatorStatus(s, id);
  return <span className={`tag stt stt-${kind}`}>{text}</span>;
}
