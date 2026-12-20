"""Code checks applied to the AI's reading. The AI proposes; code verifies quotes and numbers."""
from __future__ import annotations

from ..models import (AiReading, CheckedPackage, Evidence, Label, Reading, Span, Terms)
from ..money import ints_in, money_in

_SAME_LENGTH_SWAPS = str.maketrans({"’": "'", "‘": "'", "“": '"', "”": '"', "\u00a0": " "})

NEXT_ACTION = {
    "Yes": "confirm_current_version",
    "No": "close_and_offer_next",
    "Counteroffer": "open_find_my_yes",
    "Question": "answer_from_brief",
    "Unclear": "ask_for_clarification",
}


def find_span(text: str, quote: str) -> Span | None:
    """Locate a quote in the message. Only quote-mark styles may differ; words must match exactly."""
    quote = quote.strip()
    if not quote:
        return None
    i = text.find(quote)
    if i < 0:
        i = text.translate(_SAME_LENGTH_SWAPS).find(quote.translate(_SAME_LENGTH_SWAPS))
    if i < 0:
        i = text.lower().translate(_SAME_LENGTH_SWAPS).find(quote.lower().translate(_SAME_LENGTH_SWAPS))
    if i < 0:
        return None
    return Span(quote=text[i:i + len(quote)], start=i, end=i + len(quote))


def _spans(text: str, ev: list[Evidence], dropped: list[str]) -> list[Span]:
    out = []
    for e in ev:
        s = find_span(text, e.quote)
        if s:
            out.append(s)
        else:
            dropped.append(e.quote)
    return out


def _overlay(base: Terms, top: Terms) -> Terms:
    data = base.model_dump()
    for k, v in top.model_dump().items():
        if v is not None:
            data[k] = v
    return Terms(**data)


def check_reading(ai: AiReading, text: str, current: Terms, *, reply_version: int | None = None,
                  current_version: int | None = None, reply_id: str | None = None,
                  source: str = "ai") -> Reading:
    dropped: list[str] = []
    reasons: list[str] = []

    evidence = _spans(text, ai.evidence, dropped)
    conflicts = _spans(text, ai.conflicting_signals, dropped)

    # Conditions that apply to every option.
    global_changes = Terms()
    creator_max_excl = None
    for ch in ai.term_changes:
        spans = _spans(text, ch.evidence, dropped)
        if not spans:
            reasons.append(f"Dropped a {ch.term} condition: its quote is not in the message.")
            continue
        joined = " ".join(s.quote for s in spans)
        if ch.term == "fee" and ch.value_number is not None:
            cents = round(ch.value_number * 100)
            if cents in money_in(joined):
                global_changes.fee_cents = cents
            else:
                reasons.append("Dropped a fee the quote does not state.")
        elif ch.term in ("deliverables", "exclusivity_days") and ch.value_number is not None:
            n = int(ch.value_number)
            zero_words = ("drop", "no exclusiv", "without exclusiv", "remove", "skip", "waive",
                          "not interested in exclusiv", "not doing exclusiv", "pass on exclusiv",
                          "can't do exclusiv", "cannot do exclusiv", "won't do exclusiv", "don't do exclusiv",
                          "can’t do exclusiv", "won’t do exclusiv", "don’t do exclusiv")
            if n in ints_in(joined) or (n == 0 and any(w in joined.lower() for w in zero_words)):
                if ch.term == "deliverables":
                    global_changes.deliverables = n
                else:
                    if ch.kind == "max":
                        creator_max_excl = n
                        if current.exclusivity_days is None or current.exclusivity_days > n:
                            global_changes.exclusivity_days = n
                    else:
                        global_changes.exclusivity_days = n
            else:
                reasons.append(f"Dropped a {ch.term} number the quote does not state.")
        elif ch.term == "usage" and ch.value_text in ("organic", "paid"):
            global_changes.usage = ch.value_text  # type: ignore[assignment]
        elif ch.term == "deadline" and ch.value_text:
            global_changes.deadline = ch.value_text
            reasons.append("Deadline read from free text; please check the date.")
        evidence.extend(s for s in spans if s not in evidence)

    # Linked packages: verify every number against its own quotes.
    packages: list[CheckedPackage] = []
    for p in ai.packages:
        spans = _spans(text, p.evidence, dropped)
        if not spans:
            reasons.append("Dropped a package: its quote is not in the message.")
            continue
        joined = " ".join(s.quote for s in spans)
        stated = Terms()
        if p.fee_usd is not None:
            cents = round(p.fee_usd * 100)
            if cents in money_in(joined):
                stated.fee_cents = cents
            else:
                reasons.append("Dropped a package fee the quote does not state.")
        if p.deliverables is not None:
            if p.deliverables in ints_in(joined):
                stated.deliverables = p.deliverables
            else:
                reasons.append("Dropped a package quantity the quote does not state.")
        if p.exclusivity_days is not None and p.exclusivity_days in ints_in(joined):
            stated.exclusivity_days = p.exclusivity_days
        if p.usage:
            stated.usage = p.usage
        if p.deadline:
            stated.deadline = p.deadline
        if stated == Terms():
            continue
        full = _overlay(_overlay(current, global_changes), stated)
        packages.append(CheckedPackage(terms=full, stated=stated, source="creator", evidence=spans))
        evidence.extend(s for s in spans if s not in evidence)

    label: Label = ai.label
    also = [a for a in ai.also if a != label]
    changes_terms = bool(packages) or bool(global_changes.changed_from(current))

    if ai.declines and ai.accepts_current_offer_unconditionally:
        label, reasons = "Unclear", reasons + ["The reply both accepts and declines."]
    elif conflicts and label != "Unclear":
        reasons.append("Conflicting phrases found; not counted as a decision.")
        label = "Unclear"
    elif label == "Yes" and changes_terms:
        reasons.append("A yes with changed terms is a counteroffer, not an acceptance.")
        label = "Counteroffer"
    elif label == "Yes" and not ai.accepts_current_offer_unconditionally:
        reasons.append("The yes depends on a condition; not counted as acceptance.")
        label = "Counteroffer" if changes_terms else "Unclear"
    elif label in ("Question", "No") and changes_terms:
        also.append(label)
        label = "Counteroffer"
    elif label == "Counteroffer" and not changes_terms:
        reasons.append("Counteroffer without any verifiable changed term.")
        label = "Unclear"

    if ai.questions and label != "Question" and "Question" not in also:
        also.append("Question")
    also = [a for a in dict.fromkeys(also) if a != label]

    stale = bool(label == "Yes" and reply_version is not None and current_version is not None
                 and reply_version != current_version)

    if label != "Unclear" and not evidence:
        trust = "needs_human"
        reasons.append("No quote in the message supports this reading.")
    elif label == "Unclear" or stale:
        trust = "needs_human"
        if stale:
            reasons.append(f"This yes answers version {reply_version}; the current offer is version {current_version}.")
    elif dropped or reasons:
        trust = "please_check"
    else:
        trust = "sure"

    next_action = "reconfirm_current_version" if stale else NEXT_ACTION[label]
    return Reading(reply_id=reply_id, label=label, also=also, trust=trust, trust_reasons=reasons,
                   evidence=sorted(evidence, key=lambda s: s.start), conflicts=conflicts, packages=packages,
                   global_changes=global_changes, creator_max_exclusivity_days=creator_max_excl,
                   questions=ai.questions, stale=stale, next_action=next_action, source=source,
                   dropped_quotes=dropped, ai_label=ai.label)


def ai_only_reading(ai: AiReading, text: str, current: Terms, reply_id: str | None = None) -> Reading:
    """Baseline for evaluation: take the model's label at face value, no code checks."""
    return Reading(reply_id=reply_id, label=ai.label, also=ai.also, trust="sure",
                   evidence=[s for s in (find_span(text, e.quote) for e in ai.evidence) if s],
                   next_action=NEXT_ACTION[ai.label], source="ai_only")
