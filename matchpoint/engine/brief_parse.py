"""Extract editable terms from a pasted synthetic brief. Code only; anything not found stays unknown (None)."""
from __future__ import annotations

import re
from datetime import date

from ..models import BrandLimits, Terms
from ..money import WORD_NUMBERS, money_in

MONTHS = {m: i for i, m in enumerate(["january", "february", "march", "april", "may", "june", "july", "august",
                                       "september", "october", "november", "december"], 1)}
NUM = r"(\d+|" + "|".join(k for k in WORD_NUMBERS if k not in ("a", "an", "single", "both", "couple")) + r")"


def _n(tok: str) -> int:
    return int(tok) if tok.isdigit() else WORD_NUMBERS[tok.lower()]


def _date(text: str, today: date) -> str | None:
    m = re.search(r"\b(" + "|".join(MONTHS) + r")\s+(\d{1,2})(?:,?\s*(\d{4}))?", text, re.I)
    if not m:
        return None
    month, day = MONTHS[m.group(1).lower()], int(m.group(2))
    year = int(m.group(3)) if m.group(3) else today.year
    d = date(year, month, day)
    if not m.group(3) and d < today:
        d = date(year + 1, month, day)
    return d.isoformat()


def parse_brief(text: str, fmt: str = "Reel", today: date | None = None) -> dict:
    today = today or date.today()
    t = " ".join(text.split())
    # Split the opening offer from the brand's limits ("allows up to", "can pay up to", "at least", "minimum").
    split = re.search(r"\b(allows?|can pay|could pay|approved|ceiling|max(imum)? budget|up to)\b", t, re.I)
    offer_part, limit_part = (t[: split.start()], t[split.start():]) if split else (t, "")

    offer = Terms()
    fees = money_in(offer_part)
    offer.fee_cents = fees[0] if fees else None
    m = re.search(NUM + r"\s+(?:\w+\s+)?" + fmt + r"s?\b", offer_part, re.I)
    offer.deliverables = _n(m.group(1)) if m else None
    if re.search(r"\borganic\b", offer_part, re.I):
        offer.usage = "organic"
    elif re.search(r"\bpaid\b", offer_part, re.I):
        offer.usage = "paid"
    m = re.search(r"(\d+)\s*days?\s+of\s+exclusivity|exclusivity\s+(?:of|for)\s+(\d+)\s*days", offer_part, re.I)
    offer.exclusivity_days = int(m.group(1) or m.group(2)) if m else (0 if re.search(r"no exclusivity", offer_part, re.I) else None)
    offer.deadline = _date(offer_part, today)

    limits = BrandLimits(allowed_usage=[offer.usage] if offer.usage else ["organic"])
    if limit_part:
        lf = money_in(limit_part)
        limits.ceiling_cents = lf[0] if lf else None
        m = re.search(r"(?:at least|minimum of|min\.?)\s+" + NUM + r"\s+(?:\w+\s+)?" + fmt, limit_part, re.I)
        limits.min_deliverables = _n(m.group(1)) if m else None
        m = re.search(r"(?:at least|minimum of|min\.?)\s+(\d+)\s*days?(?:\s+of)?\s+exclusivity", limit_part, re.I)
        limits.min_exclusivity_days = int(m.group(1)) if m else None
        if re.search(r"\bpaid\b", limit_part, re.I) and "paid" not in limits.allowed_usage:
            limits.allowed_usage.append("paid")
        limits.latest_deadline = _date(limit_part, today) or offer.deadline
    else:
        limits.latest_deadline = offer.deadline

    unknown = [k for k, v in offer.model_dump().items() if v is None] + \
              [k for k in ("ceiling_cents", "min_deliverables", "min_exclusivity_days") if getattr(limits, k) is None]
    return {"offer": offer.model_dump(), "limits": limits.model_dump(), "unknown": unknown}
