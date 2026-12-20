import type { AppState, Brief } from "./types";

/** Where the campaign's money and spots stand. "In talks" uses each open deal's latest offer. */
export function campaignTotals(s: AppState, brief: Brief) {
  let agreed = 0, talks = 0, agreedCount = 0, talksCount = 0;
  const keep: Record<string, number> = {};
  for (const id of s.contacted) {
    const d = s.deals[id]?.deal;
    if (!d || d.status === "declined" || s.silent.includes(id)) continue;
    if (d.status === "confirmed") {
      const v = d.versions.find((x) => x.version === d.confirmed_version);
      agreed += v?.terms.fee_cents ?? 0;
      agreedCount += 1;
      keep[id] = v?.terms.fee_cents ?? 0;
    } else {
      const v = d.pending_terms ?? d.versions[d.versions.length - 1].terms;
      talks += v.fee_cents ?? 0;
      talksCount += 1;
      keep[id] = v.fee_cents ?? 0;
    }
  }
  const budget = brief.campaign_budget_cents;
  const wanted = brief.creators_wanted ?? 1;
  return { agreed, talks, agreedCount, talksCount, keep, budget, wanted, left: budget === null ? null : budget - agreed - talks,
           open: Math.max(0, wanted - agreedCount - talksCount) };
}
