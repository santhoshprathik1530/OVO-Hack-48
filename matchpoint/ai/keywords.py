"""Keyword-rule baseline, used only to compare against the full system in evaluation."""
from __future__ import annotations

import re

from ..models import Label, Reading
from .check import NEXT_ACTION, find_span

NO = [r"\bpass\b", r"not interested", r"\bdecline\b", r"can't do this", r"cannot do this", r"no thanks",
      r"\bnot for me\b", r"\bwon't be able\b", r"\bnot able to\b", r"\bturn (this|it) down\b"]
COUNTER = [r"\bif\b", r"\$\s?\d", r"\binstead\b", r"\bonly do\b", r"\bcould do\b", r"\bwould need\b", r"\bat least\b", r"\bat most\b"]
YES = [r"\byes\b", r"\bi'?m in\b", r"\bsounds (good|great)\b", r"\bdeal\b", r"\bconfirm", r"\bhappy to\b", r"\bcount me in\b"]
UNSURE = [r"\bnot sure\b", r"\bmaybe\b", r"\blet me think\b", r"\bget back to you\b"]


def _first(text: str, pats: list[str]):
    for p in pats:
        m = re.search(p, text, flags=re.I)
        if m:
            return m
    return None


def keyword_reading(text: str, reply_id: str | None = None) -> Reading:
    label: Label
    if (m := _first(text, NO)):
        label = "No"
    elif (m := _first(text, UNSURE)):
        label = "Unclear"
    elif (m := _first(text, COUNTER)):
        label = "Counteroffer"
    elif (m := _first(text, YES)):
        label = "Yes"
    elif "?" in text:
        label, m = "Question", None
    else:
        label, m = "Unclear", None
    span = find_span(text, m.group(0)) if m else None
    return Reading(reply_id=reply_id, label=label, trust="sure" if m else "please_check",
                   evidence=[span] if span else [], next_action=NEXT_ACTION[label], source="keywords")
