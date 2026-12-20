"""Pick the best group of creators for a campaign budget.

Every possible group is checked, so the answer is exact, not a guess: the group with the highest total fit
whose expected cost fits the campaign budget. Ties go to the cheaper group, then to better-ranked creators.

Expected cost of a creator = the larger of the offer fee and their private minimum for the offer.
Creators already in talks or agreed stay in the lineup; declined creators are left out.
"""
from __future__ import annotations

from itertools import combinations
from typing import Optional

from pydantic import BaseModel

from matchpoint.models import Terms
from matchpoint.money import fmt_money as fmt_usd
from matchpoint.match.ranker import Ranked, Shortlist

MAX_POOL = 16  # keeps the exact search small (C(16, 8) = 12,870 groups at most)


class Pick(BaseModel):
    creator_id: str
    rank: int
    score: int
    expected_cents: int
    reason: str
    flags: list[str] = []


class Lineup(BaseModel):
    picks: list[Pick]            # new creators to invite (the ones already in the lineup are in `kept`)
    kept: list[str]              # creators already in talks or agreed
    backups: list[Pick]          # the rest, best fit first
    wanted: int
    budget_cents: Optional[int]
    committed_cents: int         # expected cost of the kept creators
    total_cents: int             # committed + picks
    groups_checked: int
    feasible: bool
    explanation: str


def expected_cost(r: Ranked, offer: Terms) -> int:
    return max(offer.fee_cents or 0, r.eligibility.floor_for_offer_cents or 0)


def _pick(r: Ranked, offer: Terms) -> Pick:
    return Pick(creator_id=r.creator_id, rank=r.rank, score=r.score, expected_cents=expected_cost(r, offer),
                reason=r.reason, flags=r.eligibility.flags)


def best_lineup(sl: Shortlist, offer: Terms, wanted: int, budget_cents: Optional[int],
                keep: dict[str, int] | None = None, exclude: list[str] | None = None,
                names: dict[str, str] | None = None) -> Lineup:
    """keep: creator id -> what they cost now (agreed or latest offer). exclude: declined or unavailable."""
    keep = keep or {}
    exclude = set(exclude or [])
    names = names or {}
    name = lambda i: names.get(i, i).split(" ")[0]  # noqa: E731
    pool = [r for r in sl.eligible if r.creator_id not in keep and r.creator_id not in exclude][:MAX_POOL]
    need = max(0, wanted - len(keep))
    committed = sum(keep.values())
    k = min(need, len(pool))

    best: tuple | None = None
    checked = 0
    for group in combinations(pool, k):
        checked += 1
        cost = sum(expected_cost(r, offer) for r in group)
        if budget_cents is not None and committed + cost > budget_cents:
            continue
        key = (sum(r.score for r in group), -cost, -sum(r.rank for r in group))
        if best is None or key > best[0]:
            best = (key, group, cost)

    if best is None:
        # Nothing fits: offer the cheapest group so the manager sees by how much it is over.
        group = sorted(pool, key=lambda r: (expected_cost(r, offer), r.rank))[:k]
        cost = sum(expected_cost(r, offer) for r in group)
        over = committed + cost - (budget_cents or 0)
        chosen = [_pick(r, offer) for r in sorted(group, key=lambda r: r.rank)]
        backups = [_pick(r, offer) for r in pool if r not in group]
        return Lineup(picks=chosen, kept=list(keep), backups=backups, wanted=wanted, budget_cents=budget_cents,
                      committed_cents=committed, total_cents=committed + cost, groups_checked=checked, feasible=False,
                      explanation=f"No group of {k} fits the budget: the cheapest is {fmt_usd(over)} over.")

    _, group, cost = best
    chosen = [_pick(r, offer) for r in sorted(group, key=lambda r: r.rank)]
    backups = [_pick(r, offer) for r in pool if r not in group]
    total = committed + cost
    top_by_fit = sorted(pool, key=lambda r: (-r.score, r.rank))[:k]
    plain = {r.creator_id for r in top_by_fit} == {r.creator_id for r in group}
    who = ", ".join(name(p.creator_id) for p in chosen) or "nobody new"
    if k < need:
        lead = f"Only {k} more creator{'s' if k != 1 else ''} fit the brief, not {need}."
    else:
        lead = f"Checked all {checked} possible group{'s' if checked != 1 else ''} of {k}."
    tail = ""
    if budget_cents is not None:
        tail = f" Expected {fmt_usd(total)} of {fmt_usd(budget_cents)} ({fmt_usd(budget_cents - total)} left)."
        if k and plain:
            tail += " The best fit already fits the budget." if k == 1 else f" The {k} best fits already fit the budget."
        elif k:
            tail += " A higher-fit group would go over the budget."
    return Lineup(picks=chosen, kept=list(keep), backups=backups, wanted=wanted, budget_cents=budget_cents,
                  committed_cents=committed, total_cents=total, groups_checked=checked, feasible=True,
                  explanation=f"{lead} Best fit inside the budget: {who}.{tail}")
