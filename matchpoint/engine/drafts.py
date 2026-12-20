"""Outgoing drafts. Answers come only from the brief; private limits never leave the workspace."""
from __future__ import annotations

from pydantic import BaseModel, Field

from ..models import AskedQuestion, Brief, Creator, Terms
from ..money import fmt_date, fmt_money, money_in, number_word, plural


class Draft(BaseModel):
    text: str
    answered: list[str] = Field(default_factory=list)
    unanswered: list[str] = Field(default_factory=list)
    blocked: bool = False
    block_reasons: list[str] = Field(default_factory=list)


def answer_from_brief(q: AskedQuestion, brief: Brief, terms: Terms) -> str | None:
    """Return an answer clause, or None when the brief doesn't hold the fact."""
    text = q.text.lower()
    if q.about == "usage" and terms.usage:
        if terms.usage == "organic":
            lead = "no, " if "paid" in text and "organic" not in text else ("yes, " if "organic" in text else "")
            return f"{lead}the brand will use the content organically only"
        lead = "yes, " if "paid" in text else ("no, " if "organic" in text else "")
        return f"{lead}the brand plans paid usage of the content"
    if q.about == "deadline" and terms.deadline:
        return f"delivery is due by {fmt_date(terms.deadline)}"
    if q.about == "exclusivity" and terms.exclusivity_days is not None:
        return f"exclusivity would run for {terms.exclusivity_days} days"
    if q.about == "deliverables" and terms.deliverables is not None:
        return f"the brief is for {number_word(terms.deliverables)} {brief.platform} {plural(terms.deliverables, brief.format)}"
    if q.about == "fee" and terms.fee_cents is not None:
        return f"the fee on offer is {fmt_money(terms.fee_cents)}"
    if q.about == "brand" and ("who" in text or "brand" in text):
        return f"the brand is {brief.brand}"
    return None   # product logistics, shipping, sizes, anything else: ask the brand


def confirm_sentence(terms: Terms, brief: Brief, include_usage: bool) -> str:
    qty = f"{number_word(terms.deliverables)} {plural(terms.deliverables, brief.format)}"
    usage = f" ({terms.usage} use only)" if include_usage and terms.usage == "organic" else (" with paid usage" if include_usage and terms.usage == "paid" else "")
    excl = f", with {terms.exclusivity_days} days of exclusivity" if terms.exclusivity_days else ", with no exclusivity"
    due = f" and delivery by {fmt_date(terms.deadline)}" if terms.deadline else ""
    return f"Can you confirm {qty} for {fmt_money(terms.fee_cents)}{usage}{excl}{due}?"


def counter_draft(creator: Creator, brief: Brief, terms: Terms, questions: list[AskedQuestion]) -> Draft:
    first = creator.name.split()[0]
    answers, unanswered = [], []
    for q in questions:
        a = answer_from_brief(q, brief, terms)
        (answers if a else unanswered).append(a or q.text)
    opening = f"Hi {first}, "
    body = (", and ".join(answers) + ". ") if answers else ""
    if body:
        body = body[0].lower() + body[1:]
    usage_answered = any(q.about == "usage" for q in questions if answer_from_brief(q, brief, terms))
    text = opening + body + confirm_sentence(terms, brief, include_usage=not usage_answered)
    if unanswered:
        text += " I'm checking your other question with the brand and will come back to you shortly."
    return guard(Draft(text=text, answered=answers, unanswered=unanswered), brief, creator, terms)


def question_draft(creator: Creator, brief: Brief, terms: Terms, questions: list[AskedQuestion]) -> Draft:
    first = creator.name.split()[0]
    answers, unanswered = [], []
    for q in questions:
        a = answer_from_brief(q, brief, terms)
        (answers if a else unanswered).append(a or q.text)
    parts = [f"Hi {first}, thanks for asking."]
    if answers:
        a = "; ".join(answers)
        parts.append(a[0].upper() + a[1:] + ".")
    if unanswered:
        parts.append("I'm checking the rest with the brand and will come back to you shortly.")
    return guard(Draft(text=" ".join(parts), answered=answers, unanswered=unanswered), brief, creator, terms)


def clarify_draft(creator: Creator, brief: Brief, terms: Terms) -> Draft:
    first = creator.name.split()[0]
    text = (f"Hi {first}, thanks! Just so I get this right: are you happy with the current offer as it stands? "
            + confirm_sentence(terms, brief, include_usage=True) + " If anything doesn't work, tell me which part.")
    return guard(Draft(text=text), brief, creator, terms)


def outreach_draft(creator: Creator, brief: Brief, terms: Terms) -> Draft:
    first = creator.name.split()[0]
    qty = f"{number_word(terms.deliverables)} {brief.platform} {plural(terms.deliverables, brief.format)}"
    text = (f"Hi {first}, {brief.brand} would love to work with you on {brief.campaign}: {qty} for "
            f"{fmt_money(terms.fee_cents)}, {terms.usage or 'usage to be confirmed'} use, "
            f"{terms.exclusivity_days or 0} days of exclusivity, delivery by {fmt_date(terms.deadline)}. Would that work for you?")
    return guard(Draft(text=text), brief, creator, terms)


def confirm_draft(creator: Creator, brief: Brief, terms: Terms, version: int) -> Draft:
    first = creator.name.split()[0]
    qty = f"{number_word(terms.deliverables)} {plural(terms.deliverables, brief.format)}"
    text = (f"Thanks {first}, that's confirmed: {qty} for {fmt_money(terms.fee_cents)}, {terms.exclusivity_days or 0} days of "
            f"exclusivity, delivery by {fmt_date(terms.deadline)} (offer version {version}). I'll send the agreement next.")
    return guard(Draft(text=text), brief, creator, terms)


def guard(d: Draft, brief: Brief, creator: Creator, terms: Terms) -> Draft:
    """Block any draft that mentions an amount other than the proposed fee (ceiling, floor, headroom...)."""
    allowed = {terms.fee_cents}
    private = {brief.limits.ceiling_cents}
    if creator.floor_per_deliverable_cents:
        private |= {creator.floor_per_deliverable_cents * n for n in range(1, 13)}
    for amount in money_in(d.text):
        if amount in allowed:
            continue
        d.blocked = True
        d.block_reasons.append(("Contains a private amount " if amount in private else "Contains an unapproved amount ")
                               + f"({fmt_money(amount)}). Not sent.")
    return d
