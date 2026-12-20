"""Deal state per creator thread. A yes counts only for the exact offer version it answers."""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

from ..models import OfferVersion, Reading, Terms

Status = Literal["offered", "countered", "question_open", "needs_clarification", "needs_reconfirmation",
                 "revised_pending_approval", "awaiting_creator", "confirmed", "declined"]

WHO_ACTS = {
    "offered": "creator", "awaiting_creator": "creator",
    "countered": "manager", "question_open": "manager", "needs_clarification": "manager",
    "needs_reconfirmation": "manager", "revised_pending_approval": "manager",
    "confirmed": "nobody", "declined": "manager",
}


class Event(BaseModel):
    kind: str
    detail: str
    version: Optional[int] = None


class Deal(BaseModel):
    brief_id: str
    creator_id: str
    creator_name: str
    versions: list[OfferVersion]
    status: Status = "offered"
    confirmed_version: Optional[int] = None
    pending_terms: Optional[Terms] = None
    history: list[Event] = Field(default_factory=list)

    @property
    def current(self) -> OfferVersion:
        return self.versions[-1]

    def label(self) -> str:
        first = self.creator_name.split()[0]
        return {
            "offered": f"Awaiting {first}'s reply",
            "awaiting_creator": f"Awaiting {first}'s confirmation",
            "countered": "Counteroffer: manager to decide",
            "question_open": "Question open: manager to answer",
            "needs_clarification": f"Unclear reply: ask {first} to clarify",
            "needs_reconfirmation": f"Stale yes: {first} must confirm the current version",
            "revised_pending_approval": "Revised offer drafted: manager approval needed",
            "confirmed": f"Confirmed: version {self.confirmed_version}",
            "declined": f"{first} declined this offer",
        }[self.status]


class TransitionError(ValueError):
    pass


def new_deal(brief_id: str, creator_id: str, creator_name: str, opening: Terms) -> Deal:
    return Deal(brief_id=brief_id, creator_id=creator_id, creator_name=creator_name,
                versions=[OfferVersion(version=1, terms=opening, note="Opening offer")],
                history=[Event(kind="offered", detail="Opening offer sent (simulated).", version=1)])


def apply_reply(deal: Deal, reading: Reading, reply_version: Optional[int] = None) -> Deal:
    d = deal.model_copy(deep=True)
    v = reply_version if reply_version is not None else d.current.version
    if d.status == "declined":
        raise TransitionError("This creator already declined this offer; outreach is stopped.")
    if reading.label == "Yes" and not reading.stale and v == d.current.version and reading.trust != "needs_human":
        d.status, d.confirmed_version = "confirmed", v
        d.history.append(Event(kind="confirmed", detail=f"Explicit yes to version {v}.", version=v))
    elif reading.label == "Yes":
        d.status = "needs_reconfirmation"
        d.history.append(Event(kind="stale_yes", detail=f"Yes refers to version {v}; current is {d.current.version}. Not confirmed.", version=v))
    elif reading.label == "No":
        d.status = "declined"
        d.history.append(Event(kind="declined", detail="Creator declined. Outreach stopped for this offer.", version=v))
    elif reading.label == "Counteroffer":
        d.status = "countered"
        d.history.append(Event(kind="countered", detail="Counteroffer received; terms to review in Find My Yes.", version=v))
    elif reading.label == "Question":
        d.status = "question_open"
        d.history.append(Event(kind="question", detail="Question received.", version=v))
    else:
        d.status = "needs_clarification"
        d.history.append(Event(kind="unclear", detail="Mixed or unclear reply. Not counted as a decision.", version=v))
    return d


def draft_revision(deal: Deal, terms: Terms) -> Deal:
    d = deal.model_copy(deep=True)
    if d.status in ("declined",):
        raise TransitionError("Creator declined; no revision can be sent.")
    d.pending_terms = terms
    d.status = "revised_pending_approval"
    d.history.append(Event(kind="drafted", detail="Revised offer drafted for manager approval."))
    return d


def approve_and_send(deal: Deal, note: str = "Revised offer") -> Deal:
    d = deal.model_copy(deep=True)
    if d.pending_terms is None:
        raise TransitionError("Nothing to approve.")
    v = d.current.version + 1
    d.versions.append(OfferVersion(version=v, terms=d.pending_terms, note=note))
    d.pending_terms = None
    d.status, d.confirmed_version = "awaiting_creator", None
    d.history.append(Event(kind="sent", detail=f"Manager approved; version {v} sent (simulated). Pending until the creator explicitly accepts it.", version=v))
    return d


def edit_terms(deal: Deal, terms: Terms, note: str = "Terms edited") -> Deal:
    """Any change to the terms creates a new version and voids an earlier yes."""
    d = deal.model_copy(deep=True)
    if terms == d.current.terms:
        return d
    v = d.current.version + 1
    voided = d.status == "confirmed"
    d.versions.append(OfferVersion(version=v, terms=terms, note=note))
    d.status, d.confirmed_version = "awaiting_creator", None
    detail = f"Terms changed to version {v}."
    if voided:
        detail += " The earlier confirmation is void; the creator must accept the new version."
    d.history.append(Event(kind="edited", version=v, detail=detail))
    return d


def creator_accepts(deal: Deal, version: int) -> Deal:
    d = deal.model_copy(deep=True)
    if version != d.current.version:
        d.status = "needs_reconfirmation"
        d.history.append(Event(kind="stale_yes", detail=f"Accepted version {version}, but version {d.current.version} is current. Not confirmed.", version=version))
        return d
    d.status, d.confirmed_version = "confirmed", version
    d.history.append(Event(kind="confirmed", detail=f"Creator accepted version {version}.", version=version))
    return d
