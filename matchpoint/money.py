"""Money, numbers and dates. Amounts are integer cents; unknown is None, never 0."""
from __future__ import annotations

import re
from datetime import date

WORD_NUMBERS = {
    "zero": 0, "one": 1, "a": 1, "an": 1, "single": 1, "two": 2, "both": 2, "couple": 2,
    "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9,
    "ten": 10, "eleven": 11, "twelve": 12,
}
NUMBER_WORDS = {v: k for k, v in WORD_NUMBERS.items() if k not in {"a", "an", "single", "both", "couple"}}

_MONEY = re.compile(r"\$\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(k|K)?")
_INT = re.compile(r"\b(\d+)\b")

# Amounts written without a dollar sign: "1,200 dollars", "3k", "2 grand", "twelve hundred dollars".
_ONES = {w: i for i, w in enumerate(
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen "
    "sixteen seventeen eighteen nineteen".split())}
_TENS = {w: 10 * (i + 2) for i, w in enumerate("twenty thirty forty fifty sixty seventy eighty ninety".split())}
_NOT_MONEY = r"(?!\s*(?:followers|views|subs|subscribers|likes|followings?)\b)"
_DIGIT_MONEY = re.compile(
    r"(?<![$\d.,])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*"
    r"(?:(k|grand)\b" + _NOT_MONEY + r"|(dollars|bucks|usd)\b)", re.I)
_WORD_MONEY = re.compile(
    r"\b((?:(?:" + "|".join(list(_ONES) + list(_TENS)) + r"|hundred|thousand|and|a)[\s-]+)*"
    r"(?:" + "|".join(list(_ONES) + list(_TENS)) + r"|hundred|thousand))\s+(dollars|bucks|grand|k)\b", re.I)


def _words_to_int(words: str) -> int | None:
    total, cur, seen = 0, 0, False
    for w in re.split(r"[\s-]+", words.lower()):
        if w in ("and", ""):
            continue
        if w == "a":
            cur = cur or 1
        elif w in _ONES:
            cur += _ONES[w]; seen = True
        elif w in _TENS:
            cur += _TENS[w]; seen = True
        elif w == "hundred":
            cur = (cur or 1) * 100; seen = True
        elif w == "thousand":
            total += (cur or 1) * 1000; cur = 0; seen = True
        else:
            return None
    return total + cur if seen else None


def money_in(text: str) -> list[int]:
    """Every dollar amount written in the text, in cents, in order."""
    out = []
    for m in _MONEY.finditer(text):
        whole = int(m.group(1).replace(",", ""))
        cents = int((m.group(2) or "0").ljust(2, "0"))
        value = whole * 100 + cents
        if m.group(3):
            value *= 1000
        out.append(value)
    for m in _DIGIT_MONEY.finditer(text):
        value = int(m.group(1).replace(",", "")) * 100 + int((m.group(2) or "0").ljust(2, "0"))
        if m.group(3):
            value *= 1000
        out.append(value)
    for m in _WORD_MONEY.finditer(text):
        n = _words_to_int(m.group(1))
        if n is not None:
            out.append(n * 100 * (1000 if m.group(2).lower() in ("grand", "k") else 1))
    return out


def ints_in(text: str) -> list[int]:
    """Integers written as digits or simple words ("two", "30")."""
    out: list[int] = []
    for token in re.findall(r"[A-Za-z]+|\d+", text.replace(",", "")):
        if token.isdigit():
            out.append(int(token))
        elif token.lower() in WORD_NUMBERS and token.lower() not in {"a", "an"}:
            out.append(WORD_NUMBERS[token.lower()])
    return out


def fmt_money(cents: int | None) -> str:
    if cents is None:
        return "unknown"
    sign = "-" if cents < 0 else ""
    cents = abs(cents)
    dollars, rem = divmod(cents, 100)
    return f"{sign}${dollars:,}" if rem == 0 else f"{sign}${dollars:,}.{rem:02d}"


def number_word(n: int | None) -> str:
    if n is None:
        return "an unknown number of"
    return NUMBER_WORDS.get(n, str(n))


def fmt_date(iso: str | None) -> str:
    if not iso:
        return "an unknown date"
    d = date.fromisoformat(iso)
    return f"{d.strftime('%B')} {d.day}"


def plural(n: int | None, word: str) -> str:
    return word if n == 1 else word + "s"
