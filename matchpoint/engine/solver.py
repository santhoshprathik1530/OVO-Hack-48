"""Find My Yes: check every package against both sides' known limits and rank the workable ones.

Ranking: fewest changed terms, then lowest added cost. The manager can preserve budget or scope.
Creator-stated packages are kept intact (fee and scope stay paired). System suggestions are
listed separately and never presented as something the creator offered.
"""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

from ..models import BrandLimits, Reading, Span, Terms
from ..money import fmt_date, fmt_money, number_word, plural

Preference = Literal["fewest", "budget", "scope"]
TERM_LABEL = {"fee_cents": "fee", "deliverables": "deliverables", "usage": "usage rights",
              "exclusivity_days": "exclusivity", "deadline": "deadline"}


class CreatorLimits(BaseModel):
    max_exclusivity_days: Optional[int] = None
    usage_ok: Optional[list[str]] = None


class Option(BaseModel):
    id: str
    name: str
    source: Literal["creator", "system"]
    terms: Terms
    stated: Terms
    changed: list[str]
    added_cost_cents: Optional[int]
    feasible: bool
    violations: list[str] = Field(default_factory=list)
    unknowns: list[str] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)  # terms we adjusted to a known limit, said plainly
    headroom_cents: Optional[int] = None            # private: ceiling minus fee
    summary: str = ""
    evidence: list[Span] = Field(default_factory=list)


class Suggestion(BaseModel):
    text: str
    who_decides: Literal["brand", "creator", "manager"]
    terms: Optional[Terms] = None


class SolveResult(BaseModel):
    options: list[Option]
    recommended: Optional[str] = None
    preference: Preference
    explanation: str
    no_deal: bool = False
    conflicts: list[str] = Field(default_factory=list)
    suggestions: list[Suggestion] = Field(default_factory=list)


def _overlay(base: Terms, top: Terms) -> Terms:
    data = base.model_dump()
    data.update({k: v for k, v in top.model_dump().items() if v is not None})
    return Terms(**data)


def _fmt_qty(n: Optional[int], fmt: str) -> str:
    return f"{number_word(n)} {plural(n, fmt)}" if n is not None else f"unknown {fmt}s"


def check_terms(t: Terms, limits: BrandLimits, creator: CreatorLimits, fmt: str) -> tuple[list[str], list[str]]:
    v, u = [], []
    if t.fee_cents is None:
        u.append("Fee not stated.")
    elif limits.ceiling_cents is not None and t.fee_cents > limits.ceiling_cents:
        v.append(f"{fmt_money(t.fee_cents)} is {fmt_money(t.fee_cents - limits.ceiling_cents)} over the {fmt_money(limits.ceiling_cents)} budget.")
    if t.deliverables is None:
        u.append("Number of deliverables not stated.")
    elif limits.min_deliverables is not None and t.deliverables < limits.min_deliverables:
        short = limits.min_deliverables - t.deliverables
        q = _fmt_qty(t.deliverables, fmt)
        v.append(f"{q[:1].upper() + q[1:]} is {number_word(short)} short of the {limits.min_deliverables}-{fmt} minimum.")
    if t.exclusivity_days is not None:
        if limits.min_exclusivity_days is not None and t.exclusivity_days < limits.min_exclusivity_days:
            v.append(f"{t.exclusivity_days} days of exclusivity is below the brand's {limits.min_exclusivity_days}-day minimum.")
        if creator.max_exclusivity_days is not None and t.exclusivity_days > creator.max_exclusivity_days:
            v.append(f"{t.exclusivity_days} days of exclusivity is more than the creator's {creator.max_exclusivity_days}-day limit.")
    if t.usage is not None:
        if t.usage not in limits.allowed_usage:
            v.append(f"{t.usage.capitalize()} use is not approved by the brand.")
        if creator.usage_ok is not None and t.usage not in creator.usage_ok:
            v.append(f"The creator doesn't allow {t.usage} use.")
    if t.deadline and limits.latest_deadline and t.deadline > limits.latest_deadline:
        v.append(f"Delivery by {fmt_date(t.deadline)} is after the brand's {fmt_date(limits.latest_deadline)} deadline.")
    return v, u


def _summary(t: Terms, offer: Terms, limits: BrandLimits, fmt: str) -> str:
    parts = []
    if t.fee_cents is not None and offer.fee_cents is not None:
        extra = t.fee_cents - offer.fee_cents
        if extra == 0:
            parts.append("Same price")
        elif extra > 0:
            s = f"{fmt_money(extra)} extra"
            if limits.ceiling_cents is not None and t.fee_cents <= limits.ceiling_cents:
                room = limits.ceiling_cents - t.fee_cents
                s += ", at the budget limit" if room == 0 else f", {fmt_money(room)} under budget"
            parts.append(s)
        else:
            parts.append(f"{fmt_money(-extra)} saved")
    if t.deliverables is not None and offer.deliverables is not None and t.deliverables != offer.deliverables:
        d = t.deliverables - offer.deliverables
        parts.append(f"{number_word(abs(d))} {'fewer' if d < 0 else 'more'} {plural(abs(d), fmt)}")
    elif t.deliverables is not None:
        parts.append(f"all {number_word(t.deliverables)} {plural(t.deliverables, fmt)} kept")
    return ", ".join(parts)


def creator_options(reading: Reading, offer: Terms) -> list[tuple[Terms, Terms, list[Span]]]:
    """Each creator-stated package as (full terms, stated terms, evidence). Linked terms stay together."""
    if reading.packages:
        return [(_overlay(_overlay(offer, reading.global_changes), p.stated), p.stated, p.evidence) for p in reading.packages]
    if reading.global_changes.changed_from(offer):
        return [(_overlay(offer, reading.global_changes), reading.global_changes, reading.evidence)]
    return []


def solve(offer: Terms, limits: BrandLimits, reading: Reading, creator: CreatorLimits | None = None,
          preference: Preference = "fewest", fmt: str = "Reel", creator_name: str = "the creator") -> SolveResult:
    creator = creator or CreatorLimits()
    if reading.creator_max_exclusivity_days is not None:
        cur = creator.max_exclusivity_days
        creator = creator.model_copy(update={"max_exclusivity_days": min(cur, reading.creator_max_exclusivity_days) if cur else reading.creator_max_exclusivity_days})

    options: list[Option] = []
    for i, (terms, stated, ev) in enumerate(creator_options(reading, offer)):
        notes = []
        # Our offer may ask for more exclusivity than the creator allows. If the creator didn't name a number
        # and their limit still meets the brand's minimum, offer their limit instead of failing the option.
        cap = creator.max_exclusivity_days
        if (cap is not None and terms.exclusivity_days is not None and terms.exclusivity_days > cap
                and stated.exclusivity_days is None and cap >= (limits.min_exclusivity_days or 0)):
            notes.append(f"Exclusivity lowered from {terms.exclusivity_days} to {cap} days: {creator_name}'s limit, "
                         f"still within the brand's {limits.min_exclusivity_days or 0}-day minimum.")
            terms = terms.model_copy(update={"exclusivity_days": cap})
        violations, unknowns = check_terms(terms, limits, creator, fmt)
        options.append(Option(
            id=f"pkg_{chr(97 + i)}", name=f"Option {chr(65 + i)}", source="creator", terms=terms, stated=stated,
            changed=terms.changed_from(offer),
            added_cost_cents=(terms.fee_cents - offer.fee_cents) if terms.fee_cents is not None and offer.fee_cents is not None else None,
            feasible=not violations, violations=violations, unknowns=unknowns, notes=notes,
            headroom_cents=(limits.ceiling_cents - terms.fee_cents) if limits.ceiling_cents is not None and terms.fee_cents is not None else None,
            summary=_summary(terms, offer, limits, fmt), evidence=ev))

    feasible = [o for o in options if o.feasible]

    def key(o: Option):
        cost = o.added_cost_cents if o.added_cost_cents is not None else 10**12
        qty = o.terms.deliverables or 0
        if preference == "budget":
            return (cost, -qty, len(o.changed))
        if preference == "scope":
            return (-qty, cost, len(o.changed))
        return (len(o.changed), cost, -qty)

    feasible.sort(key=key)
    result = SolveResult(options=sorted(options, key=lambda o: (not o.feasible, key(o))), preference=preference, explanation="")

    if not options:
        result.explanation = "The reply doesn't state any terms to compare."
        return result

    if feasible:
        best = feasible[0]
        result.recommended = best.id
        if len(feasible) == 1:
            others = [o for o in options if not o.feasible]
            why = f" {others[0].name} fails: {others[0].violations[0]}" if others else ""
            result.explanation = f"Only {best.name} works: {best.summary[:1].lower() + best.summary[1:]}.{why}"
        else:
            second = feasible[1]
            if preference == "fewest" and len(best.changed) == len(second.changed):
                result.explanation = (f"Both change {number_word(len(best.changed))} {plural(len(best.changed), 'term')}. "
                                      f"{best.name} wins on cost ({best.summary[:1].lower() + best.summary[1:]}); "
                                      f"{second.name}: {second.summary[:1].lower() + second.summary[1:]}.")
            elif preference == "budget":
                result.explanation = f"Lowest cost: {best.name} ({best.summary[:1].lower() + best.summary[1:]})."
            elif preference == "scope":
                result.explanation = f"Most {fmt}s: {best.name} ({best.summary[:1].lower() + best.summary[1:]})."
            else:
                result.explanation = f"{best.name} changes the fewest terms ({best.summary[:1].lower() + best.summary[1:]})."
        if best.unknowns:
            result.explanation += " Still to confirm: " + " ".join(best.unknowns)
        return result

    # Nothing works: name the conflicts and offer clearly-labelled suggestions.
    result.no_deal = True
    result.conflicts = [f"{o.name}: {v}" for o in options for v in o.violations]
    result.explanation = f"Neither of {creator_name}'s options works yet. " + " ".join(result.conflicts)
    for o in options:
        if len(o.violations) != 1:
            continue
        t = o.terms
        if limits.ceiling_cents is not None and t.fee_cents is not None and t.fee_cents > limits.ceiling_cents:
            gap = t.fee_cents - limits.ceiling_cents
            result.suggestions.append(Suggestion(
                who_decides="brand",
                text=f"Ask the brand to raise the budget by {fmt_money(gap)} for {o.name}."))
            result.suggestions.append(Suggestion(
                who_decides="creator", terms=t.model_copy(update={"fee_cents": limits.ceiling_cents}),
                text=(f"Our idea (not from {creator_name}): offer {_fmt_qty(t.deliverables, fmt)} at "
                      f"{fmt_money(limits.ceiling_cents)}, {fmt_money(gap)} less than asked.")))
        if limits.min_deliverables is not None and t.deliverables is not None and t.deliverables < limits.min_deliverables:
            result.suggestions.append(Suggestion(
                who_decides="brand",
                text=f"Ask the brand to accept {_fmt_qty(t.deliverables, fmt)} ({o.name}) instead of the {limits.min_deliverables}-{fmt} minimum."))
    return result
