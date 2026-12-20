"""Run the agent over a file of replies and write arena/answers.json (same functions as the app).

    python -m matchpoint.arena.run [--in arena/replies.json] [--out arena/answers.json] [--mode auto|live|fixture]
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from ..adapter.kit import load_kit
from ..ai.reader import ReaderUnavailable, read_reply
from ..models import Terms
from .record import ArenaEvidence, ArenaFile, ArenaPackage, ArenaRecord, ArenaTerms

ROOT = Path(__file__).resolve().parents[2]


def run(inp: Path, out: Path, mode: str = "auto") -> ArenaFile:
    kit = load_kit()
    data = json.loads(inp.read_text(encoding="utf-8"))
    records = []
    for r in data["replies"]:
        brief = kit.brief(r["brief_id"])
        offer = Terms(**r["offer"]) if r.get("offer") else brief.offer
        current = r.get("current_version", r.get("offer_version", 1))
        try:
            rd = read_reply(r["text"], offer, fmt=brief.format, reply_version=r.get("offer_version", 1),
                            current_version=current, reply_id=r["reply_id"], mode=mode)
        except ReaderUnavailable as e:
            records.append(ArenaRecord(reply_id=r["reply_id"], label="Unclear", trust="needs_human", evidence=[],
                                       terms=ArenaTerms(), next_action="manual_review", reader="unavailable",
                                       note=f"Not read: {e}"))
            continue
        records.append(ArenaRecord(
            reply_id=r["reply_id"], label=rd.label, also=rd.also, trust=rd.trust,
            evidence=[ArenaEvidence(**s.model_dump()) for s in rd.evidence],
            terms=ArenaTerms(**rd.global_changes.model_dump()),
            packages=[ArenaPackage(**p.stated.model_dump(), source=p.source) for p in rd.packages],
            questions=[q.text for q in rd.questions], next_action=rd.next_action,
            reader="fixture" if rd.source == "fixture" else "ai",
            note="; ".join(rd.trust_reasons) or None))
    f = ArenaFile(generated_by="Matchpoint reply reader (Claude, live or recorded replay) + code checks", answers=records)
    out.write_text(json.dumps(f.model_dump(), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return f


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--in", dest="inp", default=str(ROOT / "arena" / "replies.json"))
    ap.add_argument("--out", default=str(ROOT / "arena" / "answers.json"))
    ap.add_argument("--mode", default="auto", choices=["auto", "live", "fixture"])
    a = ap.parse_args()
    f = run(Path(a.inp), Path(a.out), a.mode)
    n_unread = sum(r.reader == "unavailable" for r in f.answers)
    print(f"Wrote {len(f.answers)} answers to {a.out} ({n_unread} not read: AI unavailable)")


if __name__ == "__main__":
    main()
