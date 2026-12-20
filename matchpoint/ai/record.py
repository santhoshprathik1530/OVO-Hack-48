"""Re-record the demo fixtures from the live model.

    python -m matchpoint.ai.record            # record every kit sample reply; needs ANTHROPIC_API_KEY
    python -m matchpoint.ai.record --check    # also report where the live reading differs from the sample's expected label

Each recorded reading is stored as the model returned it (before code checks), with the date,
so the demo replays real model output. A reply the model cannot read keeps its previous fixture and is reported.
"""
from __future__ import annotations

import argparse
import json
from datetime import date

from ..adapter.kit import load_kit
from .reader import FIXTURES, ReaderUnavailable, read_live


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()

    kit = load_kit()
    # The offer each reply answers in the demo, where it differs from the brief's opening offer:
    # Priya's offer is shaped by her saved 60-day limit; Maya's second yes answers the negotiated version 2.
    offer_changes = {"r_priya_yes": {"exclusivity_days": 60}, "r_maya_yes_v2": {"deliverables": 2, "exclusivity_days": 30}}
    data = json.loads(FIXTURES.read_text(encoding="utf-8")) if FIXTURES.exists() else {"fixtures": []}
    old = {f["id"]: f for f in data["fixtures"]}
    out, kept, diffs = [], [], []
    for t in kit.threads:
        brief = kit.brief(t.brief_id)
        for r in t.replies:
            try:
                ai = read_live(r.text, brief.offer.model_copy(update=offer_changes.get(r.id, {})), brief.format)
            except ReaderUnavailable as e:
                if r.id in old:
                    out.append(old[r.id])
                kept.append(f"{r.id}: {e}")
                continue
            out.append({"id": r.id, "text": r.text, "reading": ai.model_dump(), "recorded": {"by": "live model", "on": date.today().isoformat()}})
            if args.check and r.expected and ai.label != r.expected:
                diffs.append(f"{r.id}: expected {r.expected}, model said {ai.label}")

    recorded = sum(1 for f in out if "recorded" in f)
    data["_note"] = (f"Replay for the scripted demo replies, so the video never depends on a live call. {recorded} of {len(out)} "
                     "were recorded from the live model with `python -m matchpoint.ai.record`; any others are hand-authored. "
                     "The app labels these readings 'Recorded AI reading'. Code checks still run on them.")
    data["fixtures"] = out
    FIXTURES.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Recorded {recorded} of {len(out)} fixtures.")
    for line in kept:
        print("Kept old fixture:", line)
    for line in diffs:
        print("Differs:", line)


if __name__ == "__main__":
    main()
