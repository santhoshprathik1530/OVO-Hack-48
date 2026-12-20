"""Arena record format (ours; no official format has been published). arena/schema.json is generated from this."""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

from ..models import Label, Trust


class ArenaEvidence(BaseModel):
    model_config = ConfigDict(extra="forbid")
    quote: str
    start: int
    end: int


class ArenaTerms(BaseModel):
    model_config = ConfigDict(extra="forbid")
    fee_cents: Optional[int] = None
    deliverables: Optional[int] = None
    usage: Optional[Literal["organic", "paid"]] = None
    exclusivity_days: Optional[int] = None
    deadline: Optional[str] = None


class ArenaPackage(ArenaTerms):
    source: Literal["creator", "system"] = "creator"


class ArenaRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reply_id: str
    label: Label
    also: list[Label] = Field(default_factory=list)
    trust: Trust
    evidence: list[ArenaEvidence]
    terms: ArenaTerms = Field(description="Changes that apply to every option. Null = not mentioned.")
    packages: list[ArenaPackage] = Field(default_factory=list, description="Linked alternatives exactly as the creator stated them.")
    questions: list[str] = Field(default_factory=list)
    next_action: str
    reader: Literal["ai", "fixture", "unavailable"]
    note: Optional[str] = None


class ArenaFile(BaseModel):
    model_config = ConfigDict(extra="forbid")
    format: Literal["matchpoint-arena/1"] = "matchpoint-arena/1"
    generated_by: str
    answers: list[ArenaRecord]
