"""Data adapter: our starter-kit JSON files -> internal model. Kept separate so another kit can be plugged in."""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from pydantic import BaseModel

from ..models import Brief, Creator, OfferVersion

KIT_DIR = Path(__file__).resolve().parents[2] / "data" / "kit"


class SampleReply(BaseModel):
    id: str
    offer_version: int
    text: str
    expected: str | None = None


class Thread(BaseModel):
    id: str
    brief_id: str
    creator_id: str
    replies: list[SampleReply]


class Kit(BaseModel):
    briefs: list[Brief]
    creators: list[Creator]
    threads: list[Thread]

    def brief(self, brief_id: str) -> Brief:
        return next(b for b in self.briefs if b.id == brief_id)

    def creator(self, creator_id: str) -> Creator:
        return next(c for c in self.creators if c.id == creator_id)

    def opening_version(self, brief_id: str) -> OfferVersion:
        return OfferVersion(version=1, terms=self.brief(brief_id).offer, note="Opening offer")


def _load(name: str) -> dict:
    return json.loads((KIT_DIR / name).read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def load_kit() -> Kit:
    return Kit(
        briefs=[Brief(**b) for b in _load("briefs.json")["briefs"]],
        creators=[Creator(**c) for c in _load("creators.json")["creators"]],
        threads=[Thread(**t) for t in _load("threads.json")["threads"]],
    )
