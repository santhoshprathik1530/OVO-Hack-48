"""API tests: the same flow the web app runs."""
from fastapi.testclient import TestClient

from api.index import app

c = TestClient(app)
MAYA = "I’m in for two Reels at $3,000 or all three at $3,500. I can only do 30 days of exclusivity. Is the content organic only?"


def test_maya_demo_through_api():
    kit = c.get("/api/kit").json()
    brief = next(b for b in kit["briefs"] if b["id"] == "b_halden")
    maya = next(x for x in kit["creators"] if x["id"] == "c_maya")
    sl = c.post("/api/shortlist", json={"brief": brief, "creators": kit["creators"]}).json()
    assert any(r["creator_id"] == "c_maya" for r in sl["shortlist"]["eligible"])

    r = c.post("/api/read", json={"text": MAYA, "offer": brief["offer"], "reply_version": 1, "current_version": 1}).json()
    reading = r["reading"]
    assert reading["label"] == "Counteroffer" and reading["source"] == "fixture"

    lim = dict(brief["limits"], ceiling_cents=320000, min_deliverables=3)
    s = c.post("/api/solve", json={"offer": brief["offer"], "limits": lim, "reading": reading,
                                   "creator_limits": {"max_exclusivity_days": 30}, "creator_name": "Maya"}).json()
    assert s["no_deal"] and "$300 above" in s["explanation"]

    lim["min_deliverables"] = 2
    s = c.post("/api/solve", json={"offer": brief["offer"], "limits": lim, "reading": reading}).json()
    chosen = next(o for o in s["options"] if o["id"] == s["recommended"])
    d = c.post("/api/draft", json={"kind": "counter", "brief": brief, "creator": maya, "terms": chosen["terms"],
                                   "questions": reading["questions"]}).json()
    assert d["text"].startswith("Hi Maya, yes, the brand will use the content organically only.")

    deal = c.post("/api/deal/new", json={"brief_id": "b_halden", "creator_id": "c_maya", "creator_name": "Maya Reyes"}).json()
    deal = c.post("/api/deal/reply", json={"deal": deal["deal"], "reading": reading, "reply_version": 1}).json()
    deal = c.post("/api/deal/draft", json={"deal": deal["deal"], "terms": chosen["terms"]}).json()
    deal = c.post("/api/deal/approve", json={"deal": deal["deal"]}).json()
    assert deal["label"] == "Awaiting Maya's confirmation" and deal["who_acts"] == "creator"
    deal = c.post("/api/deal/accept", json={"deal": deal["deal"], "version": 2}).json()
    assert deal["deal"]["status"] == "confirmed"


def test_reply_limits_and_unavailable_ai():
    assert c.post("/api/read", json={"text": "x" * 5000, "offer": {}}).status_code == 400
    r = c.post("/api/read", json={"text": "A brand-new reply with no fixture.", "offer": {}, "mode": "auto"})
    assert r.status_code in (503, 200)
    if r.status_code == 503:
        assert r.json()["review"] is True
