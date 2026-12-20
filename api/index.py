"""Matchpoint API (FastAPI). Stateless: the browser keeps each visitor's demo state.

Run locally:  uvicorn api.index:app --reload --port 8000
On Vercel this file is the Python function entry point.
"""
from __future__ import annotations

import hashlib
import json
import os
import sys
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Literal, Optional

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from fastapi import FastAPI, HTTPException, Request  # noqa: E402
from fastapi.responses import FileResponse, JSONResponse  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
from pydantic import BaseModel, Field  # noqa: E402

from matchpoint.adapter.kit import load_kit  # noqa: E402
from matchpoint.ai.check import check_reading  # noqa: E402
from matchpoint.ai.clean import main_part  # noqa: E402
from matchpoint.ai.reader import MODEL, ReaderUnavailable, load_fixtures, fixture_key, read_live, read_reply  # noqa: E402
from matchpoint.engine import drafts, state  # noqa: E402
from matchpoint.engine import memory as recall  # noqa: E402
from matchpoint.engine.brief_parse import parse_brief  # noqa: E402
from matchpoint.engine.solver import CreatorLimits, Preference, solve  # noqa: E402
from matchpoint.match.lineup import best_lineup  # noqa: E402
from matchpoint.match.ranker import next_eligible, shortlist  # noqa: E402
from matchpoint.models import AskedQuestion, Brief, BrandLimits, Creator, Reading, Terms  # noqa: E402

MAX_CHARS = int(os.environ.get("MATCHPOINT_MAX_REPLY_CHARS", "1500"))
MAX_PER_DAY = int(os.environ.get("MATCHPOINT_MAX_AI_CALLS_PER_DAY", "800"))
MAX_PER_IP_HOUR = int(os.environ.get("MATCHPOINT_MAX_AI_CALLS_PER_IP_PER_HOUR", "30"))

app = FastAPI(
    title="Matchpoint API",
    version="1.0",
    description=("Read creator replies, pick creators for a budget and find offers both sides accept. "
                 "Stateless: send the brief, creators and offer with each call. Money is in integer cents. "
                 "The AI proposes; code checks every quote and number and decides."),
    docs_url="/api/docs", redoc_url=None, openapi_url="/api/openapi.json",
)


# ---------- AI cost guard (per instance; the Console spend limit is the hard ceiling) ----------

class Guard:
    def __init__(self) -> None:
        self.day = time.strftime("%Y-%m-%d")
        self.today = 0
        self.by_ip: dict[str, deque] = defaultdict(deque)
        self.cache: dict[str, Reading] = {}

    def allow(self, ip: str) -> Optional[str]:
        d = time.strftime("%Y-%m-%d")
        if d != self.day:
            self.day, self.today = d, 0
        if self.today >= MAX_PER_DAY:
            return "The demo's daily AI limit is reached. Switched to review mode: replies can still be reviewed by hand."
        q = self.by_ip[ip]
        now = time.time()
        while q and now - q[0] > 3600:
            q.popleft()
        if len(q) >= MAX_PER_IP_HOUR:
            return "You've reached this hour's AI limit for the demo. Try a sample reply (they replay recorded readings) or come back later."
        return None

    def spend(self, ip: str) -> None:
        self.today += 1
        self.by_ip[ip].append(time.time())


GUARD = Guard()


def client_ip(req: Request) -> str:
    fwd = req.headers.get("x-forwarded-for", "")
    return fwd.split(",")[0].strip() if fwd else (req.client.host if req.client else "unknown")


# ---------- requests ----------

class ShortlistIn(BaseModel):
    brief: Brief
    creators: list[Creator]
    offer: Optional[Terms] = None
    limits: Optional[BrandLimits] = None
    declined: list[str] = Field(default_factory=list)
    contacted: list[str] = Field(default_factory=list)


class LineupIn(BaseModel):
    brief: Brief
    creators: list[Creator]
    keep: dict[str, int] = Field(default_factory=dict)      # creator id -> cents: already agreed or in talks
    exclude: list[str] = Field(default_factory=list)        # declined or unavailable
    wanted: Optional[int] = None                            # defaults to the brief's creators_wanted


class ReadIn(BaseModel):
    text: str
    offer: Terms
    format: str = "Reel"
    reply_version: Optional[int] = None
    current_version: Optional[int] = None
    reply_id: Optional[str] = None
    mode: Literal["auto", "live", "fixture"] = "auto"
    include_ai: bool = False  # also return the model's raw reading, before code checks (used by eval --remote)
    reader: Literal["main", "alt"] = "main"  # "alt": the optional smaller model, for the evaluation only (needs include_ai)


class SolveIn(BaseModel):
    offer: Terms
    limits: BrandLimits
    reading: Reading
    creator_limits: CreatorLimits = Field(default_factory=CreatorLimits)
    preference: Preference = "fewest"
    format: str = "Reel"
    creator_name: str = "the creator"


class DraftIn(BaseModel):
    kind: Literal["counter", "question", "clarify", "outreach", "confirm"]
    brief: Brief
    creator: Creator
    terms: Terms
    questions: list[AskedQuestion] = Field(default_factory=list)
    version: int = 1


class DealIn(BaseModel):
    deal: Optional[state.Deal] = None
    reading: Optional[Reading] = None
    reply_version: Optional[int] = None
    terms: Optional[Terms] = None
    version: Optional[int] = None
    brief_id: Optional[str] = None
    creator_id: Optional[str] = None
    creator_name: Optional[str] = None
    note: Optional[str] = None
    memory: list[recall.Memory] = Field(default_factory=list)   # "new": shape the opening offer with what the creator told us before
    today: Optional[str] = None


# ---------- routes ----------

@app.get("/api/health")
def health():
    return {"ok": True, "model_configured": bool(MODEL), "live_ai": bool(os.environ.get("ANTHROPIC_API_KEY")) and bool(MODEL),
            "fixtures": len(load_fixtures()), "ai_calls_today": GUARD.today, "daily_limit": MAX_PER_DAY}


@app.get("/api/kit")
def kit():
    k = load_kit()
    return {"briefs": [b.model_dump() for b in k.briefs], "creators": [c.model_dump() for c in k.creators],
            "threads": [t.model_dump() for t in k.threads]}


@app.post("/api/shortlist")
def api_shortlist(body: ShortlistIn):
    """Rank the creators who pass every hard rule; explain each one ruled out."""
    sl = shortlist(body.brief, body.creators, body.offer, body.limits, body.declined)
    nxt = next_eligible(sl, body.contacted)
    return {"shortlist": sl.model_dump(), "next": nxt.model_dump() if nxt else None}


@app.post("/api/lineup")
def api_lineup(body: LineupIn):
    """The best group of N creators inside the campaign budget, found by checking every group."""
    b = body.brief
    sl = shortlist(b, body.creators, None, None, body.exclude)
    wanted = body.wanted if body.wanted is not None else (b.creators_wanted or 1)
    names = {c.id: c.name for c in body.creators}
    return best_lineup(sl, b.offer, wanted, b.campaign_budget_cents, body.keep, body.exclude, names).model_dump()


@app.post("/api/read")
def api_read(body: ReadIn, req: Request):
    """Read a creator reply: label, exact-quote evidence, changed terms, options, questions, and how sure (sure / please_check / needs_human)."""
    text = body.text.strip()
    if not text:
        raise HTTPException(400, "The reply is empty.")
    if len(text) > MAX_CHARS:
        raise HTTPException(400, f"Replies are limited to {MAX_CHARS} characters in the demo.")
    if body.reader == "alt" and not body.include_ai:
        raise HTTPException(400, "The smaller model is only for the evaluation (set include_ai).")
    key = hashlib.sha256(json.dumps([text, body.offer.model_dump(), body.reply_version, body.current_version, body.mode]).encode()).hexdigest()
    if key in GUARD.cache and not body.include_ai:
        return {"reading": GUARD.cache[key].model_dump(), "cached": True}
    has_fixture = fixture_key(text) in load_fixtures()
    live_needed = body.mode == "live" or (body.mode == "auto" and not has_fixture)
    ip = client_ip(req)
    if live_needed:
        blocked = GUARD.allow(ip)
        if blocked:
            return JSONResponse(status_code=429, content={"error": blocked, "review": True})
    raw = None
    usage: dict = {}
    try:
        if body.include_ai and live_needed:
            kept, cut = main_part(text)
            raw = read_live(kept, body.offer, body.format, alt=body.reader == "alt", usage=usage)
            reading = check_reading(raw, kept, body.offer, reply_version=body.reply_version,
                                    current_version=body.current_version, reply_id=body.reply_id, source="ai")
            reading.ignored_from = cut
        else:
            reading = read_reply(text, body.offer, fmt=body.format, reply_version=body.reply_version,
                                 current_version=body.current_version, reply_id=body.reply_id, mode=body.mode)
    except ReaderUnavailable as e:
        return JSONResponse(status_code=503, content={"error": str(e), "review": True, "retry": True})
    if reading.source == "ai":
        GUARD.spend(ip)
    if body.reader == "main":
        GUARD.cache[key] = reading
    out = {"reading": reading.model_dump(), "cached": False}
    if raw is not None:
        out["ai"] = raw.model_dump()
        out["usage"] = usage
    return out


class ParseIn(BaseModel):
    text: str
    format: str = "Reel"


@app.post("/api/parse-brief")
def api_parse_brief(body: ParseIn):
    if len(body.text) > 4000:
        raise HTTPException(400, "Briefs are limited to 4,000 characters in the demo.")
    return parse_brief(body.text, body.format)


@app.post("/api/solve")
def api_solve(body: SolveIn):
    """Offers that work for the brand and the creator, best first, with a one-line reason for each that does not."""
    res = solve(body.offer, body.limits, body.reading, body.creator_limits, body.preference, body.format, body.creator_name)
    return res.model_dump()


@app.post("/api/draft")
def api_draft(body: DraftIn):
    """A reply draft to the creator. A guard blocks any private number."""
    f = {"counter": lambda: drafts.counter_draft(body.creator, body.brief, body.terms, body.questions),
         "question": lambda: drafts.question_draft(body.creator, body.brief, body.terms, body.questions),
         "clarify": lambda: drafts.clarify_draft(body.creator, body.brief, body.terms),
         "outreach": lambda: drafts.outreach_draft(body.creator, body.brief, body.terms),
         "confirm": lambda: drafts.confirm_draft(body.creator, body.brief, body.terms, body.version)}[body.kind]
    return f().model_dump()


def _deal_out(d: state.Deal):
    return {"deal": d.model_dump(), "label": d.label(), "who_acts": state.WHO_ACTS[d.status]}


@app.post("/api/deal/{action}")
def api_deal(action: str, body: DealIn):
    try:
        if action == "new":
            from datetime import date
            b = load_kit().brief(body.brief_id)
            terms, note = body.terms or b.offer, body.note
            if body.memory:
                first = (body.creator_name or "The creator").split(" ")[0]
                today = date.fromisoformat(body.today) if body.today else date.today()
                terms, learned = recall.opening_terms(terms, b.limits.min_exclusivity_days, body.memory, body.creator_id, first, today)
                note = learned or note
            return _deal_out(state.new_deal(body.brief_id, body.creator_id, body.creator_name, terms, note=note))
        if body.deal is None:
            raise HTTPException(400, "deal is required")
        if action == "reply":
            return _deal_out(state.apply_reply(body.deal, body.reading, body.reply_version))
        if action == "draft":
            return _deal_out(state.draft_revision(body.deal, body.terms))
        if action == "approve":
            return _deal_out(state.approve_and_send(body.deal))
        if action == "edit":
            return _deal_out(state.edit_terms(body.deal, body.terms))
        if action == "accept":
            return _deal_out(state.creator_accepts(body.deal, body.version))
    except state.TransitionError as e:
        return JSONResponse(status_code=409, content={"error": str(e)})
    raise HTTPException(404, f"Unknown action {action}")


class MemoryIn(BaseModel):
    memory: list[recall.Memory] = Field(default_factory=list)
    creator_id: str
    first_name: str
    brand: str
    format: str = "Reel"
    reading: Optional[Reading] = None
    deal: Optional[state.Deal] = None
    today: Optional[str] = None


@app.post("/api/memory")
def learn(body: MemoryIn):
    from datetime import date
    today = date.fromisoformat(body.today) if body.today else date.today()
    new = []
    if body.reading:
        new += recall.from_reading(body.creator_id, body.first_name, body.reading, today, body.brand)
    if body.deal:
        new += recall.from_deal(body.deal, body.brand, body.format, today)
    return {"memory": [m.model_dump() for m in recall.merge(body.memory, new, today)], "learned": len(new)}


@app.get("/api/results")
def results():
    p = ROOT / "eval" / "results.json"
    if not p.exists():
        return {"available": False}
    return {"available": True, **json.loads(p.read_text())}


@app.get("/api/arena")
def arena():
    p = ROOT / "arena" / "answers.json"
    return json.loads(p.read_text()) if p.exists() else {"available": False}


# Serve the built web app when it exists (local production run). On Vercel, static files are served directly.
DIST = ROOT / "web" / "dist"
if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{path:path}")
    def spa(path: str):
        f = DIST / path
        return FileResponse(f if path and f.is_file() else DIST / "index.html")
