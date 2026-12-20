"""Measure the reply readers and the shortlist on held-out data, and write eval/results.json.

    python -m eval.run            # keyword baseline always; AI rows only when ANTHROPIC_API_KEY is set
    python -m eval.run --no-ai    # keyword baseline and shortlist only

Three readers see the same replies:
  keywords   rule baseline (matchpoint/ai/keywords.py)
  ai_only    the model's label taken at face value, no code checks
  system     the same model reading after code checks (quotes, numbers, versions, trust)
ai_only and system share one cached model call per reply (eval/cache/), so the gap between them is the checks alone.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import random
from datetime import date, datetime, timezone
from pathlib import Path

from matchpoint.adapter.kit import load_kit
from matchpoint.ai.check import ai_only_reading, check_reading
from matchpoint.ai.keywords import keyword_reading
from matchpoint.ai.reader import MODEL, ReaderUnavailable, fixture_key, load_fixtures, read_live
from matchpoint.match.ranker import shortlist
from matchpoint.models import AiReading, Brief, Creator, Reading

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "eval" / "cache"
READERS = ["keywords", "ai_only", "system"]
NAMES = {"keywords": "Keyword rules", "ai_only": "AI alone (no checks)", "system": "Matchpoint (AI + code checks)"}


def load_replies() -> list[dict]:
    out = json.loads((ROOT / "eval" / "heldout.json").read_text(encoding="utf-8"))["replies"]
    team = ROOT / "eval" / "team.json"
    if team.exists():
        out += [dict(r, source="team") for r in json.loads(team.read_text(encoding="utf-8"))["replies"]]
    # Guard against leakage: nothing held out may be a demo fixture or an Arena input.
    seen = set(load_fixtures()) | {fixture_key(r["text"]) for r in
                                   json.loads((ROOT / "arena" / "replies.json").read_text(encoding="utf-8"))["replies"]}
    leaked = [r["id"] for r in out if fixture_key(r["text"]) in seen]
    if leaked:
        raise SystemExit(f"Held-out replies also appear in fixtures or Arena input: {leaked}")
    return out


def ai_reading(text: str, brief: Brief, remote: str | None = None) -> AiReading:
    CACHE.mkdir(parents=True, exist_ok=True)
    tag = "remote" if remote else hashlib.sha256(MODEL.encode()).hexdigest()[:8]
    f = CACHE / f"{tag}-{fixture_key(text)[:24]}.json"
    if f.exists():
        return AiReading(**json.loads(f.read_text(encoding="utf-8")))
    ai = read_remote(text, brief, remote) if remote else read_live(text, brief.offer, brief.format)
    f.write_text(json.dumps(ai.model_dump(), ensure_ascii=False), encoding="utf-8")
    return ai


def read_remote(text: str, brief: Brief, base: str) -> AiReading:
    """Read through a deployed Matchpoint (its own key and model), keeping the model's raw reading."""
    import urllib.error
    import urllib.request
    body = json.dumps({"text": text, "offer": brief.offer.model_dump(), "format": brief.format,
                       "mode": "live", "include_ai": True}).encode()
    req = urllib.request.Request(base.rstrip("/") + "/api/read", data=body, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            out = json.loads(r.read())
    except urllib.error.HTTPError as e:
        raise ReaderUnavailable(f"HTTP {e.code}: {e.read()[:200]!r}") from e
    if "ai" not in out:
        raise ReaderUnavailable("The deployed app did not return a raw reading (needs include_ai support).")
    return AiReading(**out["ai"])


def acts_alone(r: Reading) -> bool:
    return r.trust == "sure"


def confirms(r: Reading) -> bool:
    return r.trust == "sure" and r.next_action == "confirm_current_version"


def score(rows: list[tuple[dict, Reading]]) -> dict:
    n = len(rows)
    correct = [r.label == x["expected"]["label"] for x, r in rows]
    alone = [(x, r) for x, r in rows if acts_alone(r)]
    no_accept = [(x, r) for x, r in rows if not x["expected"]["acceptance"]]
    accept = [(x, r) for x, r in rows if x["expected"]["acceptance"]]
    return {
        "n": n,
        "intent_accuracy": round(sum(correct) / n, 3) if n else None,
        "coverage": round(len(alone) / n, 3) if n else None,
        "acting_alone": len(alone),
        "accuracy_when_acting": round(sum(r.label == x["expected"]["label"] for x, r in alone) / len(alone), 3) if alone else None,
        "false_confirmations": sum(confirms(r) for _, r in no_accept),
        "no_acceptance_cases": len(no_accept),
        "true_confirmations": sum(confirms(r) for _, r in accept),
        "acceptance_cases": len(accept),
        "errors": [{"id": x["id"], "expected": x["expected"]["label"], "got": r.label, "trust": r.trust}
                   for x, r in rows if r.label != x["expected"]["label"]],
    }


# ---------- shortlist: independent re-check of every hard rule ----------

def hard_rule_breaks(b: Brief, c: Creator) -> list[str]:
    """Written separately from matchpoint/engine/eligibility.py on purpose."""
    o, lim, out = b.offer, b.limits, []
    if b.platform not in c.platforms or b.format not in c.formats:
        out.append("platform/format")
    if b.category in c.blocked_categories:
        out.append("blocked category")
    if c.current_exclusivity == b.category:
        out.append("existing exclusivity")
    if c.max_exclusivity_days is not None and lim.min_exclusivity_days is not None and c.max_exclusivity_days < lim.min_exclusivity_days:
        out.append("exclusivity below brand minimum")
    if o.usage and not (set(c.usage_ok) & ({o.usage} | set(lim.allowed_usage))):
        out.append("usage")
    if c.busy_until and o.deadline and c.busy_until > o.deadline:
        out.append("availability")
    if (b.min_audience and c.followers < b.min_audience) or (b.max_audience and c.followers > b.max_audience):
        out.append("audience")
    if c.floor_per_deliverable_cents is not None and lim.ceiling_cents is not None:
        qty = min(x for x in (o.deliverables, lim.min_deliverables) if x is not None)
        if c.floor_per_deliverable_cents * qty > lim.ceiling_cents:
            out.append("rate above ceiling")
    return out


def random_creators(kit, k: int, seed: int = 7) -> list[Creator]:
    rnd = random.Random(seed)
    niches = sorted({n for c in kit.creators for n in c.niches})
    cats = sorted({b.category for b in kit.briefs}) + ["alcohol", "gambling"]
    out = []
    for i in range(k):
        out.append(Creator(
            id=f"r{i}", name=f"Random {i}", handle=f"@r{i}", niches=rnd.sample(niches, rnd.randint(1, 3)),
            platforms=["Instagram"] + rnd.sample(["TikTok", "YouTube"], rnd.randint(0, 1)) if rnd.random() < .85 else ["TikTok"],
            formats=["Reel"] + rnd.sample(["Story", "Short"], rnd.randint(0, 1)) if rnd.random() < .85 else ["Story"], city="Austin", state="TX",
            followers=rnd.choice([5_000, 20_000, 60_000, 150_000, 300_000, 600_000]),
            floor_per_deliverable_cents=rnd.choice([None, 30_000, 60_000, 100_000, 150_000, 250_000]),
            blocked_categories=rnd.sample(cats, rnd.choice([0, 0, 1])),
            max_exclusivity_days=rnd.choice([None, 0, 14, 30, 60, 90]),
            usage_ok=rnd.choice([["organic"], ["paid"], ["organic", "paid"]]),
            busy_until=rnd.choice([None, "2027-01-10", "2027-02-15", "2027-03-31"]),
            current_exclusivity=rnd.choice([None, None, None, rnd.choice(cats)]), bio=None))
    return out


def check_shortlists(kit, extra: int) -> dict:
    pools = {"kit": kit.creators, "random": random_creators(kit, extra)}
    checked, violations, per_pool = 0, [], {}
    for pool, creators in pools.items():
        for b in kit.briefs:
            sl = shortlist(b, creators)
            by_id = {c.id: c for c in creators}
            for r in sl.eligible:
                checked += 1
                per_pool[pool] = per_pool.get(pool, 0) + 1
                breaks = hard_rule_breaks(b, by_id[r.creator_id])
                if breaks:
                    violations.append({"pool": pool, "brief": b.id, "creator": r.creator_id, "rules": breaks})
    return {"shortlist_checked": checked, "shortlist_violations": len(violations), "shortlist_violation_details": violations[:20],
            "shortlist_pools": {k: {"creators": len(v), "eligible_picks": per_pool.get(k, 0)} for k, v in pools.items()}}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-ai", action="store_true", help="Skip the model; measure keywords and shortlist only")
    ap.add_argument("--random-creators", type=int, default=1000)
    ap.add_argument("--remote", help="Read through a deployed Matchpoint, e.g. https://ovo-hack-48-matchpoint.vercel.app")
    args = ap.parse_args()

    kit = load_kit()
    replies = load_replies()
    use_ai = not args.no_ai and (bool(args.remote) or (bool(os.environ.get("ANTHROPIC_API_KEY")) and bool(MODEL)))
    rows: dict[str, list] = {k: [] for k in READERS}
    unread: list[str] = []
    for x in replies:
        b = kit.brief(x["brief_id"])
        rows["keywords"].append((x, keyword_reading(x["text"], x["id"])))
        if not use_ai:
            continue
        try:
            ai = ai_reading(x["text"], b, args.remote)
        except ReaderUnavailable as e:
            unread.append(f"{x['id']}: {e}")
            continue
        rows["ai_only"].append((x, ai_only_reading(ai, x["text"], b.offer, x["id"])))
        rows["system"].append((x, check_reading(ai, x["text"], b.offer, reply_version=x["offer_version"],
                                                current_version=x["current_version"], reply_id=x["id"], source="ai")))

    readers = []
    for k in READERS:
        if rows[k]:
            readers.append({"reader": NAMES[k], "key": k, **score(rows[k])})
        else:
            readers.append({"reader": NAMES[k], "key": k, "n": 0, "not_measured": "No API key or model configured in this run" if not use_ai else "Every model call failed"})

    team = sum(1 for x in replies if x.get("source") == "team")
    result = {
        "measured_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "ai_measured": use_ai,
        "measured_via": ("deployed app " + args.remote) if args.remote else "local key",
        "replies": len(replies), "team_replies": team,
        "label_counts": {l: sum(x["expected"]["label"] == l for x in replies) for l in ["Yes", "No", "Counteroffer", "Question", "Unclear"]},
        "readers": readers,
        "unread": unread,
        **check_shortlists(kit, args.random_creators),
        "note": ("Held-out replies written by the build team, not real creator messages"
                 + (f", plus {team} from the team" if team else "") + ". A false confirmation means the reader would confirm a deal "
                 "that the creator did not accept on the current offer version. Small sample: treat percentages as indicative."),
    }
    (ROOT / "eval" / "results.json").write_text(json.dumps(result, indent=1, ensure_ascii=False), encoding="utf-8")
    for r in readers:
        if r["n"]:
            print(f"{r['reader']:<32} n={r['n']:<3} intent {r['intent_accuracy']:.0%}  acts alone {r['coverage']:.0%}  "
                  f"right when alone {r['accuracy_when_acting'] if r['accuracy_when_acting'] is None else format(r['accuracy_when_acting'], '.0%')}  "
                  f"false confirmations {r['false_confirmations']}/{r['no_acceptance_cases']}")
        else:
            print(f"{r['reader']:<32} not measured: {r['not_measured']}")
    print(f"Shortlist: {result['shortlist_violations']} hard-rule violations in {result['shortlist_checked']} eligible picks")
    if unread:
        print("Unread:", *unread, sep="\n  ")


if __name__ == "__main__":
    main()
