"""Internal app model. The data adapter maps kit files onto these; the engine only sees these."""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

Usage = Literal["organic", "paid"]
Label = Literal["Yes", "No", "Counteroffer", "Question", "Unclear"]
Trust = Literal["sure", "please_check", "needs_human"]
TERM_NAMES = ("fee_cents", "deliverables", "usage", "exclusivity_days", "deadline")


class Terms(BaseModel):
    """The five commercial terms. None means unknown, never zero."""
    fee_cents: Optional[int] = None
    deliverables: Optional[int] = None          # count of the brief's format, e.g. Reels
    usage: Optional[Usage] = None
    exclusivity_days: Optional[int] = None
    deadline: Optional[str] = None              # ISO date

    def changed_from(self, other: "Terms") -> list[str]:
        return [t for t in TERM_NAMES if getattr(self, t) is not None and getattr(self, t) != getattr(other, t)]


class BrandLimits(BaseModel):
    """What the brand approved privately. Never shown to creators."""
    ceiling_cents: Optional[int] = None         # per creator, for this package
    min_deliverables: Optional[int] = None
    min_exclusivity_days: Optional[int] = None
    allowed_usage: list[Usage] = Field(default_factory=lambda: ["organic"])
    latest_deadline: Optional[str] = None


class Brief(BaseModel):
    id: str
    brand: str
    campaign: str
    goal: Optional[str] = None
    category: str
    platform: str = "Instagram"
    format: str = "Reel"
    niches: list[str] = Field(default_factory=list)
    locations: list[str] = Field(default_factory=list)   # US states or "US"
    min_audience: Optional[int] = None
    max_audience: Optional[int] = None
    budget_scope: Literal["per_creator", "campaign_total"] = "per_creator"
    campaign_budget_cents: Optional[int] = None
    creators_wanted: Optional[int] = None
    creative_requirements: list[str] = Field(default_factory=list)
    product: Optional[str] = None
    offer: Terms                                    # the opening offer (shareable)
    limits: BrandLimits                             # private to brand + manager


class Creator(BaseModel):
    id: str
    name: str
    handle: str
    niches: list[str]
    platforms: list[str]
    formats: list[str]
    city: str
    state: str
    followers: int
    floor_per_deliverable_cents: Optional[int] = None   # private to creator + manager
    blocked_categories: list[str] = Field(default_factory=list)
    max_exclusivity_days: Optional[int] = None
    usage_ok: list[Usage] = Field(default_factory=lambda: ["organic", "paid"])
    busy_until: Optional[str] = None
    current_exclusivity: Optional[str] = None           # category they are exclusive to elsewhere
    bio: Optional[str] = None


class OfferVersion(BaseModel):
    version: int
    terms: Terms
    note: str = ""


# ---------- Reply reading (AI output schema, then checked by code) ----------

class Evidence(BaseModel):
    quote: str = Field(description="Exact substring copied from the creator's message, word for word.")


class Package(BaseModel):
    """One option the creator stated. Terms inside a package belong together."""
    fee_usd: Optional[float] = Field(None, description="Fee in US dollars for this package, if the creator stated one.")
    deliverables: Optional[int] = Field(None, description="Number of the brief's deliverables (e.g. Reels) in this package.")
    exclusivity_days: Optional[int] = None
    usage: Optional[Usage] = None
    deadline: Optional[str] = Field(None, description="ISO date if the creator stated a delivery date for this package.")
    evidence: list[Evidence] = Field(description="Exact phrases that state this package.")


class TermChange(BaseModel):
    """A condition that applies to every option, e.g. 'I can only do 30 days of exclusivity'."""
    term: Literal["fee", "deliverables", "usage", "exclusivity_days", "deadline"]
    value_number: Optional[float] = Field(None, description="Dollars for fee, a count, or days. Null if not numeric.")
    value_text: Optional[str] = Field(None, description="For usage use 'organic' or 'paid'; for deadline an ISO date.")
    kind: Literal["max", "min", "exact"] = Field(description="'max' for 'at most'/'only', 'min' for 'at least', else 'exact'.")
    evidence: list[Evidence]


class AskedQuestion(BaseModel):
    text: str = Field(description="The question as the creator asked it, copied exactly.")
    about: Literal["fee", "deliverables", "usage", "exclusivity", "deadline", "brand", "product", "other"]


class AiReading(BaseModel):
    label: Label = Field(description="Primary intent of the reply against the CURRENT offer.")
    also: list[Label] = Field(default_factory=list, description="Other intents also present, e.g. Question inside a Counteroffer.")
    accepts_current_offer_unconditionally: bool
    declines: bool
    packages: list[Package] = Field(default_factory=list, description="Alternative packages the creator offered. Keep linked terms together.")
    term_changes: list[TermChange] = Field(default_factory=list)
    questions: list[AskedQuestion] = Field(default_factory=list)
    conflicting_signals: list[Evidence] = Field(default_factory=list, description="Phrases that contradict each other, if any.")
    evidence: list[Evidence] = Field(description="The phrases that best justify the label.")


class Span(BaseModel):
    quote: str
    start: int
    end: int


class CheckedPackage(BaseModel):
    terms: Terms                       # full terms after merging with the current offer
    stated: Terms                      # only what the creator actually said
    source: Literal["creator", "system"] = "creator"
    evidence: list[Span] = Field(default_factory=list)


class Reading(BaseModel):
    """Final reading after code checks. This is what the app and the Arena use."""
    reply_id: Optional[str] = None
    label: Label
    also: list[Label] = Field(default_factory=list)
    trust: Trust
    trust_reasons: list[str] = Field(default_factory=list)
    evidence: list[Span] = Field(default_factory=list)
    conflicts: list[Span] = Field(default_factory=list)
    packages: list[CheckedPackage] = Field(default_factory=list)
    global_changes: Terms = Field(default_factory=Terms)
    creator_max_exclusivity_days: Optional[int] = None
    questions: list[AskedQuestion] = Field(default_factory=list)
    stale: bool = False
    next_action: str
    source: Literal["ai", "fixture", "keywords", "ai_only"] = "ai"
    dropped_quotes: list[str] = Field(default_factory=list)
    ignored_from: Optional[int] = None  # offset where quoted earlier emails or the signature start (not read)
    ai_label: Optional[Label] = None  # what the model said before the code checks, shown next to the final reading
