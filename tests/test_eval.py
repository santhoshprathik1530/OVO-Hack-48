"""The evaluation harness itself: no leakage, the shortlist re-check, and the confirmation rule."""
from eval.run import check_shortlists, confirms, load_replies, score
from matchpoint.adapter.kit import load_kit
from matchpoint.ai.check import ai_only_reading, check_reading
from matchpoint.ai.keywords import keyword_reading
from matchpoint.models import AiReading, Evidence

KIT = load_kit()


def test_heldout_loads_without_leakage():
    replies = load_replies()  # raises if any held-out text is a fixture or Arena input
    assert len(replies) >= 45
    assert {r["expected"]["label"] for r in replies} == {"Yes", "No", "Counteroffer", "Question", "Unclear"}


def test_shortlist_never_breaks_a_hard_rule():
    r = check_shortlists(KIT, 300)
    assert r["shortlist_checked"] > 50
    assert r["shortlist_violations"] == 0, r["shortlist_violation_details"]


def test_stale_yes_is_a_false_confirmation_only_without_checks():
    text = "Yes, I'm happy with the offer you sent."
    b = KIT.brief("b_halden")
    ai = AiReading(label="Yes", accepts_current_offer_unconditionally=True, declines=False,
                   evidence=[Evidence(quote="Yes, I'm happy with the offer you sent.")])
    row = {"id": "x", "expected": {"label": "Yes", "acceptance": False}}
    ai_only = ai_only_reading(ai, text, b.offer, "x")
    system = check_reading(ai, text, b.offer, reply_version=1, current_version=2, reply_id="x", source="ai")
    assert confirms(ai_only) and confirms(keyword_reading(text))
    assert not confirms(system)
    assert score([(row, system)])["false_confirmations"] == 0
    assert score([(row, ai_only)])["false_confirmations"] == 1
