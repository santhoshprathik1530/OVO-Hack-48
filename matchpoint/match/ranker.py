"""Shortlist: hard rules first (eligibility), then an explainable ranking from supported fields only.

The score orders the list. It is not a probability that the creator will accept.
"""
from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field

from ..engine.eligibility import Eligibility, check
from ..models import Brief, BrandLimits, Creator, Terms


def short_followers(n: int) -> str:
    return f"{n / 1_000_000:.1f}M".replace(".0M", "M") if n >= 1_000_000 else f"{round(n / 1000)}K"


class Ranked(BaseModel):
    creator_id: str
    rank: int
    score: int
    reason: str
    matched_niches: list[str]
    eligibility: Eligibility


class Excluded(BaseModel):
    creator_id: str
    reasons: list[str]
    followers: int


class Shortlist(BaseModel):
    brief_id: str
    eligible: list[Ranked]
    excluded: list[Excluded]
    spotlight: Optional[dict] = None            # high-profile exclusion + backup
    not_relevant: int = 0
    declined: list[str] = Field(default_factory=list)


def _score(brief: Brief, c: Creator, el: Eligibility) -> tuple[int, list[str]]:
    niches = [n for n in brief.niches if n in c.niches]
    score = 30 * len(niches)
    if brief.min_audience and brief.max_audience and brief.min_audience <= c.followers <= brief.max_audience:
        score += 10
    if brief.format in c.formats:
        score += 5
    if el.gap_cents:
        score -= 5                       # will cost more than the opening fee
    if any(f.startswith("Exclusivity:") for f in el.flags):
        score -= 3                       # needs an exclusivity change
    return score, niches


def _reason(brief: Brief, c: Creator, niches: list[str], el: Eligibility) -> str:
    what = " and ".join(niches) if len(niches) <= 2 else ", ".join(niches[:-1]) + " and " + niches[-1]
    base = f"{what.capitalize()} creator in {c.city} with {short_followers(c.followers)} {brief.platform} followers who makes {brief.format}s"
    extra = ""
    if el.gap_cents:
        extra = "; costs more than the opening fee, still within the ceiling"
    elif any(f.startswith("Exclusivity:") for f in el.flags):
        extra = "; exclusivity will need to come down"
    elif any(f.startswith("Usage:") for f in el.flags):
        extra = "; usage rights need adjusting"
    return base + extra + "."


def shortlist(brief: Brief, creators: list[Creator], offer: Terms | None = None, limits: BrandLimits | None = None,
              declined: list[str] | None = None) -> Shortlist:
    declined = declined or []
    eligible, excluded, not_relevant = [], [], 0
    for c in creators:
        el = check(brief, c, offer, limits)
        niches = [n for n in brief.niches if n in c.niches]
        if not niches:
            not_relevant += 1
            continue
        if not el.eligible:
            excluded.append(Excluded(creator_id=c.id, reasons=el.exclusions, followers=c.followers))
            continue
        if c.id in declined:
            excluded.append(Excluded(creator_id=c.id, reasons=["Declined this offer. Outreach stopped."], followers=c.followers))
            continue
        score, niches = _score(brief, c, el)
        eligible.append((score, c, niches, el))
    eligible.sort(key=lambda x: (-x[0], -x[1].followers))
    ranked = [Ranked(creator_id=c.id, rank=i + 1, score=s, reason=_reason(brief, c, n, el), matched_niches=n, eligibility=el)
              for i, (s, c, n, el) in enumerate(eligible)]
    excluded.sort(key=lambda e: -e.followers)

    spotlight = None
    rule_excluded = [e for e in excluded if e.creator_id not in declined]
    if rule_excluded and ranked:
        star = rule_excluded[0]
        star_c = next(c for c in creators if c.id == star.creator_id)
        backup = max(ranked, key=lambda r: (len(set(r.matched_niches) & set(star_c.niches)), -r.rank))
        spotlight = {"creator_id": star.creator_id, "reason": star.reasons[0], "backup_id": backup.creator_id,
                     "backup_reason": f"Backup: shares {', '.join(sorted(set(backup.matched_niches) & set(star_c.niches)) or backup.matched_niches)} and is eligible now."}
    return Shortlist(brief_id=brief.id, eligible=ranked, excluded=excluded, spotlight=spotlight,
                     not_relevant=not_relevant, declined=declined)


def next_eligible(sl: Shortlist, contacted: list[str]) -> Optional[Ranked]:
    return next((r for r in sl.eligible if r.creator_id not in contacted), None)
