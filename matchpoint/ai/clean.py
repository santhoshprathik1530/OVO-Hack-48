"""Find the new part of a pasted reply: drop quoted earlier emails and the signature.

Only a tail is ever cut, so evidence offsets in the kept part match the original text.
"""
from __future__ import annotations

import re

# A line that starts the quoted history of an email thread.
_HISTORY = re.compile(
    r"^(?:>.*"                                             # "> quoted line"
    r"|On .{4,200}wrote:\s*"                               # "On Mon, Jan 5, Halden <…> wrote:"
    r"|-{2,}\s*(?:Original|Forwarded) Message\s*-{2,}.*"   # "----- Original Message -----"
    r"|From:\s.+"                                          # Outlook-style header block
    r"|_{10,})\s*$", re.I | re.M)
# A line that starts the signature.
_SIGNATURE = re.compile(r"^(?:--\s*|Sent from my \w+.*|Get Outlook for \w+.*)$", re.I | re.M)


def main_part(text: str) -> tuple[str, int | None]:
    """Return (the new message, offset where the ignored tail starts, or None if nothing was cut)."""
    cut = len(text)
    for pat in (_HISTORY, _SIGNATURE):
        m = pat.search(text)
        if m and m.start() < cut:
            cut = m.start()
    body = text[:cut].rstrip()
    if not body.strip():          # the whole message looked like a quote: keep it all
        return text, None
    return body, (cut if cut < len(text) else None)
