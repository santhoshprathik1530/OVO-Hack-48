"""Validate arena/answers.json: schema, input order, and that every quote is really in its reply.

    python -m matchpoint.arena.check [answers] [replies]
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from .record import ArenaFile

ROOT = Path(__file__).resolve().parents[2]


def check(answers: Path, replies: Path) -> list[str]:
    errors: list[str] = []
    f = ArenaFile(**json.loads(answers.read_text(encoding="utf-8")))
    src = json.loads(replies.read_text(encoding="utf-8"))["replies"]
    want = [r["reply_id"] for r in src]
    got = [a.reply_id for a in f.answers]
    if got != want:
        errors.append("Answers are not one per reply in input order.")
    texts = {r["reply_id"]: r["text"] for r in src}
    for a in f.answers:
        t = texts.get(a.reply_id, "")
        for e in a.evidence:
            if t[e.start:e.end] != e.quote:
                errors.append(f"{a.reply_id}: quote not found at its position: {e.quote!r}")
        if a.label == "Yes" and (a.packages or any(v is not None for v in a.terms.model_dump().values())):
            errors.append(f"{a.reply_id}: a Yes cannot carry changed terms.")
    return errors


def main() -> None:
    answers = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "arena" / "answers.json"
    replies = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "arena" / "replies.json"
    errs = check(answers, replies)
    for e in errs:
        print("ERROR", e)
    print("OK" if not errs else f"{len(errs)} problem(s)")
    sys.exit(1 if errs else 0)


if __name__ == "__main__":
    main()
