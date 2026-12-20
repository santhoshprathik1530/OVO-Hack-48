"""What Matchpoint remembers about a creator between deals.

Only two kinds of fact are kept, each with its source, date and expiry:
  stated_limit  a limit the creator stated in their own words, with the exact quote ("I can only do 30 days of exclusivity")
  agreed_deal   the terms of a deal the creator confirmed on an exact version

A counteroffer is never stored as a rate: "$3,500 for three Reels" was a proposal for one campaign, not a rate card.
Prices are only ever remembered as what was agreed, with the campaign it was agreed for.
"""
from __future__ import annotations

from datetime import date, timedelta
from typing import Literal, Optional

from pydantic import BaseModel

from ..models import Reading, Terms
from ..money import fmt_money, ints_in, plural
from .state import Deal

LIMIT_DAYS = 180   # a stated limit is re-checked after six months
DEAL_DAYS = 365    # an agreed price is context for a year, never a standard rate


class Memory(BaseModel):
    creator_id: str
    kind: Literal["stated_limit", "agreed_deal"]
    term: str                         # exclusivity_days for limits; "deal" for agreed deals
    value: Optional[int] = None       # e.g. 30 (days)
    terms: Optional[Terms] = None     # agreed deals only
    text: str                         # plain sentence shown to people
    source: str                       # where it came from
    quote: Optional[str] = None       # the creator's exact words, for stated limits
    recorded_on: str
    expires_on: str


def _iso(d: date) -> str:
    return d.isoformat()


def from_reading(creator_id: str, first_name: str, reading: Reading, today: date, brief_name: str) -> list[Memory]:
    """Learn only verified, stated limits from a reply. Packages and counter prices are ignored on purpose."""
    out: list[Memory] = []
    days = reading.creator_max_exclusivity_days
    if days is not None:
        quote = next((s.quote for s in reading.evidence if "exclusiv" in s.quote.lower() and (days == 0 or days in ints_in(s.quote))), None)
        if quote:  # no exact quote, no memory
            out.append(Memory(creator_id=creator_id, kind="stated_limit", term="exclusivity_days", value=days,
                              text=f"{first_name} accepts at most {days} days of exclusivity.",
                              source=f"{first_name}'s reply on the {brief_name} offer", quote=quote,
                              recorded_on=_iso(today), expires_on=_iso(today + timedelta(days=LIMIT_DAYS))))
    return out


def from_deal(deal: Deal, brand: str, fmt: str, today: date) -> list[Memory]:
    if deal.status != "confirmed" or deal.confirmed_version is None:
        return []
    v = next(x for x in deal.versions if x.version == deal.confirmed_version)
    t = v.terms
    first = deal.creator_name.split(" ")[0]
    return [Memory(creator_id=deal.creator_id, kind="agreed_deal", term="deal", terms=t,
                   text=(f"Agreed with {brand}: {t.deliverables} {plural(t.deliverables, fmt)} for {fmt_money(t.fee_cents)}, "
                         f"{t.exclusivity_days} days of exclusivity. A past agreement, not {first}'s standard rate."),
                   source=f"{first} confirmed version {v.version} of the {brand} offer",
                   recorded_on=_iso(today), expires_on=_iso(today + timedelta(days=DEAL_DAYS)))]


def merge(existing: list[Memory], new: list[Memory], today: date) -> list[Memory]:
    """Newest fact per creator and term wins for limits; agreed deals accumulate. Expired facts are dropped."""
    keep = [m for m in existing if m.expires_on >= _iso(today)]
    for m in new:
        if m.kind == "stated_limit":
            keep = [k for k in keep if not (k.creator_id == m.creator_id and k.kind == "stated_limit" and k.term == m.term)]
        elif any(k.kind == "agreed_deal" and k.creator_id == m.creator_id and k.terms == m.terms and k.source == m.source for k in keep):
            continue
        keep.append(m)
    return keep
