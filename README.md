# Matchpoint

**What would make this a yes?** A talent manager's workspace for OVO Hack 48, Track 2: *Get the creator's yes.*

A brand sends an offer. Creators reply in their own words: a yes, a no, a question, or a yes with conditions. Matchpoint reads each reply, shows the exact words behind its reading, compares all five deal terms, and finds the smallest change both sides can accept. Nothing is confirmed until the creator accepts an exact offer version.

Everything in the demo is fictional and US-only (fees in USD). Nothing is sent anywhere: every outbound action is simulated.

## The three profiles

| Profile | What they do | What they never see |
|---|---|---|
| **Talent manager** (OVO) | 01 Brief & shortlist · 02 Reply · 03 Find My Yes | — (sees private values with lock tags; screen-share mode hides them) |
| **Brand** (Halden Athletic) | Edits the brief and approved limits, answers approval requests, sees shortlist status | Creators' private rate floors |
| **Creator** (Maya Reyes) | Edits their profile, accepts / counters / asks on the current offer version, sees and deletes what Matchpoint remembers | The brand's ceiling and minimums |

Open **Who sees what** in the app footer for the full visibility table.

## The demo in two minutes

1. Sign in as the **Talent manager**. The shortlist ranks seven eligible creators and explains five exclusions (the "Why not" spotlight shows the biggest name ruled out, and a backup).
2. **02 Reply** → read Maya's message: *"I'm in for two Reels at $3,000 or all three at $3,500. I can only do 30 days of exclusivity. Is the content organic only?"* It's a counteroffer with a question, the evidence is highlighted, and the two packages stay paired.
3. **03 Find My Yes** → set the ceiling to $3,200 and the minimum to 3 Reels: no package works, and the screen says why ("Two Reels is one short of the 3-Reel minimum", "$3,500 is $300 above the $3,200 ceiling"). Back to 2 Reels: Package A fits. Choose it, review the draft, approve. The offer becomes version 2.
4. Switch to **Maya**: version 1 is marked replaced; accept version 2. Switch back: the deal is confirmed.
5. Turn on **Screen share**: every private amount is masked, including inside sentences.

## Run it locally

Requirements: Python 3.12+, Node 20+.

```bash
python -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
cd web && npm ci && npm run build && cd ..
uvicorn api.index:app --port 8000
```

Open http://localhost:8000. For live front-end editing, run `npm run dev` in `web/` as well and open http://localhost:5173 (it proxies `/api` to port 8000).

Without an API key the app runs on **fixture replay**: recorded readings of the scripted demo replies, labelled "Fixture replay" on screen. Code checks still run on them. Any other reply shows "Not read" with Retry and Review options; nothing is guessed.

### Live AI

Copy `.env.example` to `.env` and set:

- `ANTHROPIC_API_KEY`: a key from a dedicated Anthropic Console workspace with a spend limit (ours: $25).
- `MATCHPOINT_MODEL`: the current Claude Opus model ID from Anthropic's models page.

Then, optionally:

```bash
python -m matchpoint.ai.record --check   # replace hand-authored fixtures with live readings
python -m eval.run                       # measure all three readers (results appear in the app)
python -m matchpoint.arena.run && python -m matchpoint.arena.check
```

### Tests

```bash
pytest
```

The tests cover the brief's scenarios with exact numbers, including the Maya draft word for word, stale yeses, linked packages, the privacy guard on drafts, deal state transitions, memory rules, the shortlist's hard rules, and the evaluation harness.

## How it works

```
web/ (React)  ──►  api/index.py (FastAPI, stateless)  ──►  matchpoint/
  state in the browser                                      ai/        reader (Claude) + code checks
  (each visitor has their own demo)                         engine/    solver, drafts, deal state, memory
                                                            match/     eligibility + ranking
                                                            arena/     Arena input/output
```

**The AI proposes, code verifies.** Claude returns a structured reading (label, packages, term changes, questions, evidence quotes). Code then:

- keeps only quotes that appear word for word in the message, and re-parses every number from those quotes
- turns a "yes" that changes any term into a counteroffer, and a yes to an older offer version into "needs a human"
- keeps linked packages paired ("two Reels at $3,000" never becomes "three Reels at $3,000")
- assigns trust: **Sure**, **Please check** or **Needs a human**. Only *Sure* readings act without a person

**Find My Yes** checks every creator-stated package against the brand's approved limits, ranks feasible options by fewest changed terms, then lowest added cost, and explains each failure in one sentence. System suggestions are labelled as such and say who decides.

**Versions.** Offers are versioned. Any term change voids an earlier yes; the creator must accept the exact current version.

**Privacy.** Brand ceilings and creator floors never appear in drafts (a guard blocks any amount other than the proposed fee) or in the other profiles. The manager sees them with lock tags; screen-share mode hides them.

**Memory.** Matchpoint remembers only limits a creator stated in their own words (with the quote) and deals they confirmed, each with a source and an expiry (six months for limits, a year for deals). A counteroffer price is never stored as a rate. The creator can see and delete everything remembered about them.

## Data

All data is fictional and was generated for this project (no external dataset; the organisers published no starter kit).

- `data/kit/briefs.json`: four briefs (Halden Athletic, Lumen Skin, Common Thread Denim, Greenleaf Tea Co.) with opening offers and the brand's private limits.
- `data/kit/creators.json`: 24 US creators with niches, platforms, audience size, private rate floors, exclusivity limits, usage rules, blocked categories and availability.
- `data/kit/threads.json`: the demo threads and sample replies.

## Arena format

Input: `arena/replies.json`, a list of `{reply_id, brief_id, creator_id, offer_version, current_version?, text}`.

Output: `arena/answers.json` (`format: "matchpoint-arena/1"`, schema in `arena/schema.json`). One record per reply, in input order: `label`, `also`, `trust`, `evidence` (quote with start/end offsets), `terms`, `packages`, `questions`, `next_action`, `reader` and `note`. A reply that could not be read is recorded as `Unclear` / `needs_human`, never guessed.

## Results

Measured with `python -m eval.run` on held-out replies the app never saw while it was built. These are our own measurements, not official Arena scores, and the sample is small.

| Reader | Replies | Intent right | Acts without a human | False confirmations |
|---|---|---|---|---|
| Keyword rules | 45 | 58% | 62% | 9 of 37 |
| AI alone (no checks) | — | not yet measured | | |
| Matchpoint (AI + code checks) | — | not yet measured | | |

*A false confirmation means the reader would confirm a deal the creator did not accept on the current version: a conditional yes, a yes to an older version, or a no. The AI rows need a live key; run `python -m eval.run` to fill them in.*

**Shortlist:** 0 hard-rule violations in 285 eligible picks (29 from the 24 kit creators, 256 from 1,000 randomly generated creators), re-checked by separate code. As a sanity check, removing the availability rule from the shortlist makes the checker report 144 violations.

The held-out set (`eval/heldout.json`) was written by the build team, not taken from real creators. Team-written replies can be added in `eval/team.json` with the same fields.

## Limits and honest notes

- Fictional data only; no real creator, brand or message.
- Demo state lives in each visitor's browser. The API is stateless.
- The per-IP and daily call caps are held in memory, so on a serverless host they reset per instance. The hard spend cap is the Console workspace limit.
- Nothing is sent: emails and contracts are simulated.
- Deployment config (`vercel.json`) is written but has not been deployed or tested on Vercel yet.

## Sources

- OVO's website (ovotalent.com) for visual style: colours, type and layout conventions. No OVO images or logos are used. Checked December 2026.
- OVO Hack 48 portal (crm.ovotalent.com/hackathon) for the track brief and scoring. Checked December 2026.

## AI use

Claude reads creator replies in the running app. Claude Code was also used to build the prototype with the team.
