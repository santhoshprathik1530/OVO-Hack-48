"""Hard rules first: who can take this offer at all. Every exclusion carries a plain reason."""
from __future__ import annotations

from datetime import date

from pydantic import BaseModel, Field

from ..models import Brief, BrandLimits, Creator, Terms
from ..money import fmt_date, fmt_money, number_word, plural


class Eligibility(BaseModel):
    creator_id: str
    eligible: bool
    exclusions: list[str] = Field(default_factory=list)   # hard rules broken
    flags: list[str] = Field(default_factory=list)        # negotiable gaps, unknowns
    floor_for_offer_cents: int | None = None              # private: creator floor x offer quantity
    gap_cents: int | None = None                          # floor above the opening fee, within the ceiling


def check(brief: Brief, creator: Creator, offer: Terms | None = None, limits: BrandLimits | None = None) -> Eligibility:
    offer = offer or brief.offer
    limits = limits or brief.limits
    out = Eligibility(creator_id=creator.id, eligible=True)
    fmt_name = brief.format

    if brief.platform not in creator.platforms:
        out.exclusions.append(f"Not on {brief.platform}.")
    elif fmt_name not in creator.formats:
        out.exclusions.append(f"Doesn't make {fmt_name}s.")
    if brief.category in creator.blocked_categories:
        out.exclusions.append(f"Doesn't work with {brief.category} brands.")
    if creator.current_exclusivity and creator.current_exclusivity == brief.category:
        out.exclusions.append(f"Already exclusive to another {brief.category} brand.")

    # Exclusivity: unavoidable conflict vs negotiable gap.
    cmax = creator.max_exclusivity_days
    if cmax is None:
        out.flags.append("Exclusivity limit unknown; confirm with the creator.")
    elif limits.min_exclusivity_days is not None and cmax < limits.min_exclusivity_days:
        out.exclusions.append(f"Accepts at most {cmax} days of exclusivity; the brand needs at least {limits.min_exclusivity_days}.")
    elif offer.exclusivity_days is not None and cmax < offer.exclusivity_days:
        out.flags.append(f"Exclusivity: offer is {offer.exclusivity_days} days, creator accepts up to {cmax}. Negotiable.")

    # Usage rights.
    if offer.usage and offer.usage not in creator.usage_ok:
        if any(u in creator.usage_ok for u in limits.allowed_usage):
            out.flags.append(f"Usage: creator doesn't allow {offer.usage} use; the brand could accept {', '.join(u for u in limits.allowed_usage if u in creator.usage_ok)}.")
        else:
            out.exclusions.append(f"Doesn't allow {offer.usage} use, and the brand needs it.")

    # Availability.
    if creator.busy_until and offer.deadline and date.fromisoformat(creator.busy_until) > date.fromisoformat(offer.deadline):
        out.exclusions.append(f"Booked until {fmt_date(creator.busy_until)}; delivery is due {fmt_date(offer.deadline)}.")

    # Audience range from the brief.
    if brief.min_audience and creator.followers < brief.min_audience:
        out.exclusions.append(f"Audience of {creator.followers:,} is below the brief's {brief.min_audience:,} minimum.")
    if brief.max_audience and creator.followers > brief.max_audience:
        out.exclusions.append(f"Audience of {creator.followers:,} is above the brief's {brief.max_audience:,} range.")

    # Fee floor vs opening offer vs approved ceiling (private figures; manager only).
    per = creator.floor_per_deliverable_cents
    qty = offer.deliverables
    if per is None or qty is None:
        out.flags.append("Creator's rate unknown; price to be confirmed.")
    else:
        floor = per * qty
        out.floor_for_offer_cents = floor
        ceiling = limits.ceiling_cents
        if ceiling is not None and floor > ceiling:
            min_q = limits.min_deliverables
            if min_q is not None and min_q < qty and per * min_q <= ceiling:
                out.flags.append(f"Rate fits the ceiling only at {number_word(min_q)} {plural(min_q, fmt_name)}.")
            else:
                out.exclusions.append(f"Rate for {number_word(qty)} {plural(qty, fmt_name)} is above the approved ceiling.")
        elif offer.fee_cents is not None and floor > offer.fee_cents:
            out.gap_cents = floor - offer.fee_cents
            out.flags.append(f"Gap to negotiate: rate is {fmt_money(out.gap_cents)} above the opening fee, within the ceiling.")

    out.eligible = not out.exclusions
    return out
