// Mirrors matchpoint/models.py and the API responses.
export type Usage = "organic" | "paid";
export type Label = "Yes" | "No" | "Counteroffer" | "Question" | "Unclear";
export type Trust = "sure" | "please_check" | "needs_human";
export type Role = "manager" | "brand" | "creator";
export type Screen = "home" | "brief" | "reply" | "yes";
export type Preference = "fewest" | "budget" | "scope";

export interface Terms {
  fee_cents: number | null;
  deliverables: number | null;
  usage: Usage | null;
  exclusivity_days: number | null;
  deadline: string | null;
}
export interface BrandLimits {
  ceiling_cents: number | null;
  min_deliverables: number | null;
  min_exclusivity_days: number | null;
  allowed_usage: Usage[];
  latest_deadline: string | null;
}
export interface Brief {
  id: string; brand: string; campaign: string; goal: string | null; category: string;
  platform: string; format: string; niches: string[]; locations: string[];
  min_audience: number | null; max_audience: number | null;
  budget_scope: "per_creator" | "campaign_total"; campaign_budget_cents: number | null;
  creators_wanted: number | null; creative_requirements: string[]; product: string | null;
  offer: Terms; limits: BrandLimits;
}
export interface Creator {
  id: string; name: string; handle: string; niches: string[]; platforms: string[]; formats: string[];
  city: string; state: string; followers: number; floor_per_deliverable_cents: number | null;
  blocked_categories: string[]; max_exclusivity_days: number | null; usage_ok: Usage[];
  busy_until: string | null; current_exclusivity: string | null; bio: string | null;
}
export interface SampleReply { id: string; offer_version: number; text: string; expected?: string | null; }
export interface Thread { id: string; brief_id: string; creator_id: string; replies: SampleReply[]; }
export interface Kit { briefs: Brief[]; creators: Creator[]; threads: Thread[]; }

export interface Span { quote: string; start: number; end: number; }
export interface AskedQuestion { text: string; about: string; }
export interface CheckedPackage { terms: Terms; stated: Terms; source: "creator" | "system"; evidence: Span[]; }
export interface Reading {
  reply_id: string | null; label: Label; also: Label[]; trust: Trust; trust_reasons: string[];
  evidence: Span[]; conflicts: Span[]; packages: CheckedPackage[]; global_changes: Terms;
  creator_max_exclusivity_days: number | null; questions: AskedQuestion[]; stale: boolean;
  next_action: string; source: "ai" | "fixture" | "keywords" | "ai_only"; dropped_quotes: string[]; ignored_from?: number | null;
  ai_label?: Label | null;
}
export interface Eligibility {
  creator_id: string; eligible: boolean; exclusions: string[]; flags: string[];
  floor_for_offer_cents: number | null; gap_cents: number | null;
}
export interface Ranked { creator_id: string; rank: number; score: number; reason: string; matched_niches: string[]; eligibility: Eligibility; }
export interface Shortlist {
  brief_id: string; eligible: Ranked[]; excluded: { creator_id: string; reasons: string[]; followers: number }[];
  spotlight: { creator_id: string; reason: string; backup_id: string; backup_reason: string } | null;
  not_relevant: number; declined: string[];
}
export interface Option {
  id: string; name: string; source: "creator" | "system"; terms: Terms; stated: Terms; changed: string[];
  added_cost_cents: number | null; feasible: boolean; violations: string[]; unknowns: string[]; notes?: string[];
  headroom_cents: number | null; summary: string; evidence: Span[];
}
export interface Suggestion { text: string; who_decides: "brand" | "creator" | "manager"; terms: Terms | null; }
export interface SolveResult {
  options: Option[]; recommended: string | null; preference: Preference; explanation: string;
  no_deal: boolean; conflicts: string[]; suggestions: Suggestion[];
}
export interface Draft { text: string; answered: string[]; unanswered: string[]; blocked: boolean; block_reasons: string[]; sent?: boolean; }
export interface OfferVersion { version: number; terms: Terms; note: string; }
export interface DealEvent { kind: string; detail: string; version: number | null; }
export interface Deal {
  brief_id: string; creator_id: string; creator_name: string; versions: OfferVersion[]; status: string;
  confirmed_version: number | null; pending_terms: Terms | null; history: DealEvent[];
}
export interface DealOut { deal: Deal; label: string; who_acts: string; }

export interface InboxReply { id: string; creator_id: string; text: string; offer_version: number; from_creator_view: boolean; }
export interface Approval { id: string; creator_id: string; text: string; kind: "raise_ceiling" | "fewer_creators" | "notice"; amount_cents: number; status: "open" | "approved" | "declined" | "noted"; }

export interface Pick { creator_id: string; rank: number; score: number; expected_cents: number; reason: string; flags: string[]; }
export interface Lineup {
  picks: Pick[]; kept: string[]; backups: Pick[]; wanted: number; budget_cents: number | null;
  committed_cents: number; total_cents: number; groups_checked: number; feasible: boolean; explanation: string;
}
export interface Correction { creator_id: string; from: Label; to: Label; text: string; }

export interface Memory {
  creator_id: string; kind: "stated_limit" | "agreed_deal"; term: string; value: number | null; terms: Terms | null;
  text: string; source: string; quote: string | null; recorded_on: string; expires_on: string;
}

export interface Limits { ceiling_cents: number | null; min_deliverables: number | null; min_exclusivity_days: number | null; }

export interface AppState {
  role: Role | null;
  screen: Screen;
  kit: Kit | null;
  briefId: string;
  creatorId: string;
  deals: Record<string, DealOut>;
  readings: Record<string, { reading: Reading; text: string; replyVersion: number; seconds?: number }>;
  heard?: Record<string, string[]>;  // every reply text already read, per creator
  inbox: InboxReply[];
  approvals: Approval[];
  limits: Limits | null;          // manager's working limits in Find My Yes
  preference: Preference;
  chosen: Record<string, Terms>;   // option chosen per creator
  drafts: Record<string, Draft>;
  declined: string[];
  contacted: string[];
  screenShare: boolean;
  me: string;                      // which creator is signed in, in the creator view
  posted: boolean;                 // the brand has posted the campaign to OVO
  memory: Memory[];
  corrections: Correction[];       // the manager overrode a reading ("Correct this")
  nudged: Record<string, string>;  // creator id -> date a follow-up was sent
  silent: string[];                // marked "No reply": the spot is treated as open
  log: string[];
}
