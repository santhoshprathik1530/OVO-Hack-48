"""Scenario tests from the brief. The Maya numbers must be exact."""
import pytest

from matchpoint.adapter.kit import load_kit
from matchpoint.ai.check import check_reading, find_span
from matchpoint.ai.keywords import keyword_reading
from matchpoint.ai.reader import read_reply
from matchpoint.engine import drafts, state
from matchpoint.engine.solver import CreatorLimits, solve
from matchpoint.match.ranker import next_eligible, shortlist
from matchpoint.models import AiReading, BrandLimits, Terms
from matchpoint.money import fmt_money, ints_in, money_in

KIT = load_kit()
BRIEF = KIT.brief("b_halden")
MAYA = KIT.creator("c_maya")
OFFER = BRIEF.offer
MAYA_TEXT = next(r.text for t in KIT.threads for r in t.replies if r.id == "r_maya_counter")
EXPECTED_DRAFT = ("Hi Maya, yes, the brand will use the content organically only. Can you confirm two Reels for "
                  "$3,000, with 30 days of exclusivity and delivery by January 15?")


def reply(rid):
    return next(r for t in KIT.threads for r in t.replies if r.id == rid)


def maya_reading():
    return read_reply(MAYA_TEXT, OFFER, mode="fixture", reply_version=1, current_version=1)


def limits(**kw):
    return BRIEF.limits.model_copy(update=kw)


def maya_limits():
    return CreatorLimits(max_exclusivity_days=MAYA.max_exclusivity_days, usage_ok=MAYA.usage_ok)


# ---------- helpers ----------

def test_money_and_numbers():
    assert money_in("two Reels at $3,000 or all three at $3,500") == [300000, 350000]
    assert money_in("$2.5k") == [250000]
    assert 3 in ints_in("all three") and 30 in ints_in("30 days")
    assert fmt_money(350000) == "$3,500" and fmt_money(None) == "unknown"


def test_kit_loads():
    assert len(KIT.briefs) == 4 and len(KIT.creators) == 24
    assert OFFER == Terms(fee_cents=300000, deliverables=3, usage="organic", exclusivity_days=90, deadline="2027-01-15")


# ---------- reading ----------

def test_maya_counteroffer_with_question():
    r = maya_reading()
    assert r.label == "Counteroffer" and "Question" in r.also
    assert r.source == "fixture"
    assert [(p.stated.fee_cents, p.stated.deliverables) for p in r.packages] == [(300000, 2), (350000, 3)]
    assert all(p.terms.exclusivity_days == 30 for p in r.packages)
    assert r.creator_max_exclusivity_days == 30
    assert all(p.terms.deadline == "2027-01-15" for p in r.packages)   # unmentioned: kept from the offer
    for s in r.evidence:
        assert MAYA_TEXT[s.start:s.end] == s.quote


def test_invented_quote_is_rejected():
    ai = AiReading(label="Yes", accepts_current_offer_unconditionally=True, declines=False,
                   evidence=[{"quote": "Yes, I accept the full offer"}])
    r = check_reading(ai, "Sounds interesting, tell me more.", OFFER)
    assert r.trust == "needs_human" and r.dropped_quotes == ["Yes, I accept the full offer"]


def test_invented_price_is_dropped():
    ai = AiReading(label="Counteroffer", accepts_current_offer_unconditionally=False, declines=False,
                   packages=[{"fee_usd": 4000, "deliverables": 3, "evidence": [{"quote": "three Reels at $3,500"}]}],
                   evidence=[{"quote": "three Reels at $3,500"}])
    r = check_reading(ai, "I could do three Reels at $3,500.", OFFER)
    assert all(p.stated.fee_cents != 400000 for p in r.packages)
    assert r.trust == "please_check"


def test_conditional_yes_is_counteroffer_never_confirmed():
    r = read_reply(reply("r_tessa_excl").text, OFFER, mode="fixture", reply_version=1, current_version=1)
    assert r.label == "Counteroffer" and r.global_changes.exclusivity_days == 0
    # Even if a model said "Yes", changed terms force a counteroffer.
    ai = AiReading(label="Yes", accepts_current_offer_unconditionally=False, declines=False,
                   term_changes=[{"term": "exclusivity_days", "value_number": 0, "kind": "exact", "evidence": [{"quote": "drop exclusivity"}]}],
                   evidence=[{"quote": "Yes, if you drop exclusivity."}])
    r2 = check_reading(ai, "Yes, if you drop exclusivity.", OFFER)
    assert r2.label == "Counteroffer"
    d = state.apply_reply(state.new_deal("b_halden", "c_tessa", "Tessa Kim", OFFER), r2)
    assert d.status == "countered" and d.confirmed_version is None


def test_direct_yes_confirms_current_version():
    r = read_reply(reply("r_priya_yes").text, OFFER, mode="fixture", reply_version=1, current_version=1)
    assert r.label == "Yes" and r.trust == "sure"
    d = state.apply_reply(state.new_deal("b_halden", "c_priya", "Priya Nair", OFFER), r, reply_version=1)
    assert d.status == "confirmed" and d.confirmed_version == 1


def test_polite_refusal_stops_and_replaces():
    r = read_reply(reply("r_luis_no").text, OFFER, mode="fixture")
    assert r.label == "No" and r.next_action == "close_and_offer_next"
    d = state.apply_reply(state.new_deal("b_halden", "c_luis", "Luis Moreno", OFFER), r)
    assert d.status == "declined"
    with pytest.raises(state.TransitionError):
        state.apply_reply(d, r)
    sl = shortlist(BRIEF, KIT.creators, declined=["c_luis"])
    assert "c_luis" not in [x.creator_id for x in sl.eligible]
    nxt = next_eligible(sl, contacted=["c_maya", "c_priya"])
    assert nxt is not None and nxt.creator_id not in ("c_luis", "c_maya", "c_priya")


def test_question_without_answer_goes_to_manager():
    r = read_reply(reply("r_noah_question").text, OFFER, mode="fixture")
    assert r.label == "Question"
    dr = drafts.question_draft(KIT.creator("c_noah"), BRIEF, OFFER, r.questions)
    assert dr.unanswered and not dr.answered and "checking" in dr.text
    assert not money_in(dr.text)          # nothing invented


def test_mixed_reply_is_unclear_never_confirmed():
    r = read_reply(reply("r_ivy_mixed").text, OFFER, mode="fixture")
    assert r.label == "Unclear" and r.trust == "needs_human" and r.conflicts
    d = state.apply_reply(state.new_deal("b_halden", "c_ivy", "Ivy Nguyen", OFFER), r)
    assert d.status == "needs_clarification"


def test_keyword_baseline_misses_conditional_yes():
    assert keyword_reading("Yes, happy to go ahead!").label == "Yes"
    assert keyword_reading("Thanks, but I'm going to pass on this one.").label == "No"


# ---------- Find My Yes ----------

def test_maya_preserve_budget_and_scope():
    r = maya_reading()
    res = solve(OFFER, BRIEF.limits, r, maya_limits(), preference="fewest", creator_name="Maya")
    a, b = res.options
    assert (a.terms.fee_cents, a.terms.deliverables, a.terms.exclusivity_days) == (300000, 2, 30)
    assert (b.terms.fee_cents, b.terms.deliverables, b.terms.exclusivity_days) == (350000, 3, 30)
    assert res.recommended == a.id and a.added_cost_cents == 0 and b.added_cost_cents == 50000
    assert b.headroom_cents == 10000
    assert a.summary == "Same price, one fewer Reel"
    assert b.summary == "$500 extra, $100 under budget, all three Reels kept"
    assert solve(OFFER, BRIEF.limits, r, maya_limits(), preference="budget").recommended == a.id
    assert solve(OFFER, BRIEF.limits, r, maya_limits(), preference="scope").recommended == b.id


def test_ceiling_3200_only_two_reels_survive():
    res = solve(OFFER, limits(ceiling_cents=320000), maya_reading(), maya_limits())
    feasible = [o for o in res.options if o.feasible]
    assert [o.terms.deliverables for o in feasible] == [2]
    assert any("$300 over the $3,200 budget" in v for o in res.options for v in o.violations)


def test_ceiling_3200_and_three_reels_no_deal_explains_gap():
    res = solve(OFFER, limits(ceiling_cents=320000, min_deliverables=3), maya_reading(), maya_limits(), creator_name="Maya")
    assert res.no_deal and res.recommended is None
    assert "$300 over the $3,200 budget" in res.explanation
    assert "one short of the 3-Reel minimum" in res.explanation
    assert any(s.who_decides == "creator" and "not from Maya" in s.text for s in res.suggestions)


def test_contradictory_constraints_named():
    res = solve(OFFER, limits(min_exclusivity_days=60), maya_reading(), maya_limits(), creator_name="Maya")
    assert res.no_deal
    assert all("below the brand's 60-day minimum" in " ".join(o.violations) for o in res.options)


def test_restore_two_reel_minimum_draft_matches_expected():
    r = maya_reading()
    res = solve(OFFER, limits(ceiling_cents=320000, min_deliverables=2), r, maya_limits())
    chosen = next(o for o in res.options if o.id == res.recommended)
    d = drafts.counter_draft(MAYA, BRIEF, chosen.terms, r.questions)
    assert d.text == EXPECTED_DRAFT and not d.blocked


# ---------- privacy ----------

def test_private_amounts_never_in_drafts():
    t = OFFER.model_copy(update={"fee_cents": 300000})
    d = drafts.Draft(text="We can go up to $3,600 if needed.")
    assert drafts.guard(d, BRIEF, MAYA, t).blocked
    d2 = drafts.Draft(text="Your floor of $1,000 per Reel is fine.")
    assert drafts.guard(d2, BRIEF, MAYA, t).blocked
    for o in solve(OFFER, BRIEF.limits, maya_reading(), maya_limits()).options:
        dd = drafts.counter_draft(MAYA, BRIEF, o.terms, maya_reading().questions)
        assert "3,600" not in dd.text and not dd.blocked


# ---------- state ----------

def test_full_maya_flow_and_stale_acceptance():
    d = state.new_deal("b_halden", "c_maya", "Maya Reyes", OFFER)
    d = state.apply_reply(d, maya_reading(), reply_version=1)
    assert d.status == "countered" and d.label() == "Maya countered, your move"
    two = Terms(fee_cents=300000, deliverables=2, usage="organic", exclusivity_days=30, deadline="2027-01-15")
    d = state.approve_and_send(state.draft_revision(d, two))
    assert d.current.version == 2 and d.label() == "Waiting for Maya to confirm"
    # A yes to version 1 after version 2 exists is stale.
    stale = read_reply(reply("r_maya_stale").text, OFFER, mode="fixture", reply_version=1, current_version=2)
    assert stale.stale and stale.trust == "needs_human"
    assert state.apply_reply(d, stale, reply_version=1).status == "needs_reconfirmation"
    assert state.creator_accepts(d, 1).status == "needs_reconfirmation"
    # Explicit yes to version 2 confirms it.
    yes = read_reply(reply("r_maya_yes_v2").text, two, mode="fixture", reply_version=2, current_version=2)
    d2 = state.apply_reply(d, yes, reply_version=2)
    assert d2.status == "confirmed" and d2.confirmed_version == 2


def test_changing_a_term_voids_confirmation():
    d = state.creator_accepts(state.new_deal("b_halden", "c_priya", "Priya Nair", OFFER), 1)
    assert d.status == "confirmed"
    d = state.edit_terms(d, OFFER.model_copy(update={"deadline": "2027-01-20"}))
    assert d.status == "awaiting_creator" and d.confirmed_version is None and d.current.version == 2
    assert "void" in d.history[-1].detail


# ---------- shortlist ----------

def test_shortlist_constraints_and_spotlight():
    sl = shortlist(BRIEF, KIT.creators)
    ids = [r.creator_id for r in sl.eligible]
    assert "c_maya" in ids and "c_priya" in ids and "c_tessa" in ids
    ex = {e.creator_id: e.reasons for e in sl.excluded}
    assert "Already exclusive to another sportswear brand." in ex["c_jordan"]
    assert any("Not on Instagram" in x for x in ex["c_dana"])
    assert any("Booked until January 31" in x for x in ex["c_leah"])
    assert any("Doesn't work with sportswear" in x for x in ex["c_sam"])
    assert any("over the brand's budget" in x for x in ex["c_marcus"])
    tessa = next(r for r in sl.eligible if r.creator_id == "c_tessa")
    assert tessa.eligibility.gap_cents == 45000
    assert sl.spotlight["creator_id"] == "c_jordan" and sl.spotlight["backup_id"] in ids
    # No eligible creator breaks a hard rule.
    for r in sl.eligible:
        c = KIT.creator(r.creator_id)
        assert BRIEF.category not in c.blocked_categories and BRIEF.platform in c.platforms
    for r in sl.eligible:
        assert r.reason.endswith(".") and r.reason.count(".") == 1


def test_parse_pasted_brief():
    from datetime import date
    from matchpoint.engine.brief_parse import parse_brief
    text = ("$3,000 for three Instagram Reels, organic use only, 90 days of exclusivity and delivery by January 15. "
            "The brand allows up to $3,600, at least two Reels and a minimum of 30 days of exclusivity.")
    p = parse_brief(text, today=date(2026, 12, 20))
    assert p["offer"] == OFFER.model_dump()
    assert (p["limits"]["ceiling_cents"], p["limits"]["min_deliverables"], p["limits"]["min_exclusivity_days"]) == (360000, 2, 30)
    q = parse_brief("Two Reels for a skincare launch.", today=date(2026, 12, 20))
    assert q["offer"]["fee_cents"] is None and "fee_cents" in q["unknown"]


# ---------- memory ----------

def test_memory_keeps_stated_limit_with_quote_and_never_a_counter_price():
    from datetime import date
    from matchpoint.engine import memory
    mem = memory.from_reading("c_maya", "Maya", maya_reading(), date(2026, 12, 20), "Halden Athletic")
    assert len(mem) == 1
    m = mem[0]
    assert (m.kind, m.term, m.value) == ("stated_limit", "exclusivity_days", 30)
    assert m.quote and m.quote in MAYA_TEXT
    assert m.expires_on == "2027-06-18"
    assert "3,500" not in m.model_dump_json() and "350000" not in m.model_dump_json()


def test_memory_records_only_confirmed_deals_and_expires():
    from datetime import date
    from matchpoint.engine import memory
    d = state.new_deal("b_halden", "c_maya", "Maya Reyes", OFFER)
    assert memory.from_deal(d, "Halden Athletic", "Reel", date(2026, 12, 20)) == []
    d = state.creator_accepts(d, 1)
    got = memory.from_deal(d, "Halden Athletic", "Reel", date(2026, 12, 20))
    assert len(got) == 1 and "not Maya's standard rate" in got[0].text
    assert memory.merge(got, [], date(2028, 1, 1)) == []


# ---------- lineup: best group for the campaign budget ----------

def test_lineup_picks_best_fits_inside_budget():
    from matchpoint.match.lineup import best_lineup
    k = load_kit()
    b = k.brief("b_halden")
    sl = shortlist(b, k.creators)
    L = best_lineup(sl, b.offer, 4, 1_500_000)
    assert L.feasible and len(L.picks) == 4 and L.groups_checked == 35
    assert L.total_cents <= 1_500_000
    assert {p.creator_id for p in L.picks} == {"c_priya", "c_maya", "c_luis", "c_tessa"}


def test_lineup_matches_brute_force_on_tight_budgets():
    """Cross-check against a separate brute force for many budgets."""
    from itertools import combinations
    from matchpoint.match.lineup import best_lineup, expected_cost
    k = load_kit()
    b = k.brief("b_halden")
    sl = shortlist(b, k.creators)
    for budget in range(900_000, 1_600_000, 25_000):
        L = best_lineup(sl, b.offer, 4, budget)
        fits = [g for g in combinations(sl.eligible, 4) if sum(expected_cost(r, b.offer) for r in g) <= budget]
        if not fits:
            assert not L.feasible
            continue
        top = max(sum(r.score for r in g) for g in fits)
        assert L.feasible and sum(p.score for p in L.picks) == top and L.total_cents <= budget


def test_lineup_keeps_agreed_and_skips_declined():
    from matchpoint.match.lineup import best_lineup
    k = load_kit()
    b = k.brief("b_halden")
    sl = shortlist(b, k.creators)
    L = best_lineup(sl, b.offer, 4, 1_500_000, keep={"c_priya": 300_000, "c_maya": 300_000, "c_tessa": 345_000}, exclude=["c_luis"])
    assert len(L.picks) == 1 and L.picks[0].creator_id not in ("c_luis", "c_priya", "c_maya", "c_tessa")
    assert L.committed_cents == 945_000


def test_memory_shapes_the_opening_offer():
    from datetime import date
    from matchpoint.engine.memory import Memory, opening_terms
    m = Memory(creator_id="c_priya", kind="stated_limit", term="exclusivity_days", value=60, text="", source="Priya's reply on the Greenleaf Tea Co. offer",
               quote="I never go past 60 days of exclusivity", recorded_on="2026-10-02", expires_on="2027-03-31")
    t, note = opening_terms(OFFER, 30, [m], "c_priya", "Priya", date(2026, 12, 20))
    assert t.exclusivity_days == 60 and t.fee_cents == OFFER.fee_cents and "60 days" in note
    t, note = opening_terms(OFFER, 90, [m], "c_priya", "Priya", date(2026, 12, 20))   # below the brand's minimum: unchanged, warned
    assert t == OFFER and "expect a counter" in note
    t, note = opening_terms(OFFER, 30, [m], "c_priya", "Priya", date(2027, 4, 1))     # expired: ignored
    assert t == OFFER and note is None
    t, note = opening_terms(OFFER, 30, [m], "c_maya", "Maya", date(2026, 12, 20))     # someone else's memory
    assert t == OFFER and note is None


def test_money_written_in_words_and_without_dollar_sign():
    from matchpoint.money import money_in
    assert money_in("Deal at twelve hundred dollars.") == [120000]
    assert money_in("three thousand five hundred bucks") == [350000]
    assert money_in("I charge 3k for that") == [300000]
    assert money_in("2 grand works") == [200000]
    assert money_in("I have 3k followers") == []
    assert money_in("$3,000 or $3,500") == [300000, 350000]


def test_refusing_exclusivity_counts_as_zero_days():
    from matchpoint.ai.check import check_reading
    from matchpoint.models import AiReading, Terms
    ai = AiReading(label="Counteroffer", accepts_current_offer_unconditionally=False, declines=False, term_changes=[{"term": "exclusivity_days", "value_number": 0, "kind": "max",
                   "evidence": [{"quote": "Not interested in exclusivity"}]}],
                   evidence=[{"quote": "Not interested in exclusivity"}])
    r = check_reading(ai, "Not interested in exclusivity, but the rest sounds good.", Terms(fee_cents=100000, exclusivity_days=30))
    assert r.label == "Counteroffer" and r.global_changes.exclusivity_days == 0


def test_quoted_email_history_and_signature_are_not_read():
    from matchpoint.ai.clean import main_part
    text = "I can do 1,200 dollars.\n--\nSam\n\nOn Mon, Jan 5, 2027 at 9:12 AM Halden wrote:\n> 3 Reels for $3,000"
    body, cut = main_part(text)
    assert body == "I can do 1,200 dollars." and text[:cut].rstrip() == body
    assert main_part("Sounds good!") == ("Sounds good!", None)


def test_reading_keeps_the_models_label_next_to_the_checked_one():
    from matchpoint.ai.check import check_reading
    from matchpoint.models import AiReading, Terms
    offer = Terms(fee_cents=300000, deliverables=3, usage="organic", exclusivity_days=90, deadline="2027-01-15")
    ai = AiReading(label="Yes", accepts_current_offer_unconditionally=True, declines=False,
                   evidence=[{"quote": "Yes, happy to go ahead!"}])
    r = check_reading(ai, "Yes, happy to go ahead!", offer, reply_version=1, current_version=2)
    assert r.ai_label == "Yes" and r.stale and r.trust == "needs_human"


def test_offer_over_the_creators_exclusivity_limit_is_lowered_when_the_brand_allows_it():
    r = read_reply(reply("r_tessa_fee").text, OFFER, mode="fixture", reply_version=1, current_version=1)
    lim = CreatorLimits(max_exclusivity_days=60, usage_ok=["organic", "paid"])  # a creator who allows at most 60 days
    res = solve(OFFER, limits(ceiling_cents=380000), r, lim, creator_name="Tessa")
    assert not res.no_deal
    best = next(o for o in res.options if o.id == res.recommended)
    assert best.terms.exclusivity_days == 60 and best.terms.fee_cents == 370000
    assert "exclusivity_days" in best.changed and "Tessa's limit" in best.notes[0]
    # If the brand needs more than the creator allows, nothing is lowered and the option fails.
    res = solve(OFFER, limits(ceiling_cents=380000, min_exclusivity_days=75), r, lim, creator_name="Tessa")
    assert res.no_deal and not res.options[0].notes


def test_tessa_asks_over_the_brands_max_and_only_the_fee_changes():
    tessa = KIT.creator("c_tessa")
    r = read_reply(reply("r_tessa_fee").text, OFFER, mode="fixture", reply_version=1, current_version=1)
    lim = CreatorLimits(max_exclusivity_days=tessa.max_exclusivity_days, usage_ok=tessa.usage_ok)
    res = solve(OFFER, BRIEF.limits, r, lim, creator_name="Tessa")
    assert res.no_deal and "$100 over" in res.options[0].violations[0]
    res = solve(OFFER, limits(ceiling_cents=370000), r, lim, creator_name="Tessa")
    best = next(o for o in res.options if o.id == res.recommended)
    assert best.changed == ["fee_cents"] and best.terms.fee_cents == 370000 and not best.notes
