# Matchpoint

**What would make this a yes?** A talent manager's workspace for OVO Hack 48, Track 2: *Get the creator's yes.*

A brand sends an offer. Creators reply in their own words: a yes, a no, a question, or a yes with conditions. Matchpoint reads each reply, says in one sentence what the creator wants, shows only the terms they changed, and finds the smallest change both sides can accept. Nothing is agreed until the creator accepts an exact offer version.

**Live demo:** https://ovo-hack-48-matchpoint.vercel.app/

Everything in the demo is fictional and US-only (fees in USD). Nothing is sent anywhere: every outbound action is simulated.

## The four demo views

| Profile | What they do | What they never see |
|---|---|---|
| **Talent manager** (OVO) | 1 Shortlist · 2 Replies · 3 Negotiate | — (sees private numbers with lock tags; **Hide private numbers** masks them) |
| **Brand** (Halden Athletic) | Edits the brief and its limits, approves or declines budget requests, sees each creator's status | Creators' private minimum rates |
| **Creator, new** (Maya Reyes) | Edits their profile, accepts the current offer or replies with a counter or a question, sees and deletes what Matchpoint saved about them | The brand's max budget and minimums |
| **Creator, returning** (Priya Nair) | The same, but starts with two saved facts from a past campaign: an exclusivity limit in Priya's own words and a past deal | The brand's max budget and minimums |

Switch profiles from the menu at the top right. In the brand and creator views a black **Viewing as** bar says whose screen it is, with a button back to the talent manager. Open **Who sees what** in the app footer for the full visibility table.

## The demo in three minutes

Start with the creators and the brand to see whose private numbers are whose: **Maya** (new, nothing saved yet), **Priya** (returning, with **Saved about you** already filled in), then **Halden Athletic** (the brief and its private limits). Then sign in as the talent manager. The full spoken walkthrough is in `docs/04-video-script.md`.

A red **Next** bar under the campaign header always says what to do next, so a first-time viewer can follow along without reading every panel.

1. Sign in as the **Talent manager**. **1 Shortlist** ranks seven creators who fit the brief and lists five as **Ruled out**, each with a reason. A **Not available** note shows the biggest name who can't take the job and who to try instead (Priya, whose saved facts show on the row).
2. **2 Replies** → **Read reply** on Maya's message: *"I'm in for two Reels at $3,000 or all three at $3,500. I can only do 30 days of exclusivity. Is the content organic only?"* One sentence sums it up: *"Maya will do it with changes and gave 2 options. Also asked about usage rights."* Maya's exact words are highlighted. **What Maya changed** lists only the changed terms (old → new, and what to do); the full table is under **Compare all terms**. Each price stays paired with its own number of Reels.
3. **3 Negotiate** opens on the answer: **Option A** (same price, one fewer Reel) as the best fit, with one **Use this offer** button.
4. Open **What if…?**, set the brand's max budget to $3,200 and the minimum to 3 Reels: no option works, and the screen says why (*"Option A: Two Reels is one short of the 3-Reel minimum. Option B: $3,500 is $300 over the $3,200 budget."*), with ways to get to yes and who decides each. Back to 2 Reels: Option A works again. **Use this offer**, check the draft, then **Send to Maya**. The offer becomes version 2.
5. **View as Maya**: version 1 is marked replaced; **Accept version 2**. A **Deal agreed** card shows the final terms. Go **Back to talent manager**: the Next bar reads *Done ✓*.
6. Turn on **Hide private numbers**: every budget and rate is masked, even inside sentences.

## Run it locally

Requirements: Python 3.12+, Node 20+.

```bash
python -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
cd web && npm ci && npm run build && cd ..
uvicorn api.index:app --port 8000
```

Open http://localhost:8000. For live front-end editing, run `npm run dev` in `web/` as well and open http://localhost:5173 (it proxies `/api` to port 8000).

Without an API key the app runs on recorded readings of the scripted demo replies, tagged **Demo reading** on screen. Code checks still run on them. Any other reply shows *"Couldn't read this reply"* with **Retry** and **I'll read it myself**; nothing is guessed or changed.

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

The tests cover the brief's scenarios with exact numbers, including the Maya draft word for word, yeses to an older offer, paired options, the privacy guard on drafts, deal state transitions, memory rules, the shortlist's hard rules, and the evaluation harness.

## How it works

```
web/ (React)  ──►  api/index.py (FastAPI, stateless)  ──►  matchpoint/
  state in the browser                                      ai/        reader (Claude) + code checks
  (each visitor has their own demo)                         engine/    solver, drafts, deal state, memory
                                                            match/     eligibility + ranking
                                                            arena/     Arena input/output
```

**The AI proposes, code verifies.** Claude returns a structured reading (label, options, term changes, questions, evidence quotes). Code then:

- keeps only quotes that appear word for word in the message, and re-parses every number from those quotes
- turns a "yes" that changes any term into a **Counter**, and a yes to an older offer version into **You decide**
- keeps each option paired ("two Reels at $3,000" never becomes "three Reels at $3,000")
- tags each reading **Accepted**, **Declined**, **Counter**, **Question** or **Unclear**, and rates how sure it is: **Clear**, **Check this** or **You decide**. Only *Clear* readings act without a person

**Negotiate** checks every option the creator gave against the brand's limits (max budget, minimum Reels, minimum exclusivity, usage, due date) and the creator's own limits, ranks the ones that work by fewest changed terms, then lowest added cost, and explains each failure in one sentence. The best fit is shown first; the rest sit under **Other options**. Our own suggestions are labelled *Our suggestion* and say who decides (brand, creator or you). A budget raise goes to the brand as an approval request.

**Versions.** Offers are versioned. Any term change voids an earlier yes; the creator must accept the exact current version.

**Privacy.** The brand's max budget and the creator's minimum rate never appear in drafts (a guard blocks any amount other than the proposed fee) or in the other profiles. The manager sees them with lock tags; **Hide private numbers** masks them.

**Memory.** Matchpoint saves only limits a creator stated in their own words (with the quote) and deals they agreed, each with a source and an expiry (six months for limits, a year for deals). A counter price is never saved as a rate. The creator sees everything under **Saved about you** and can delete any of it.

## Data

All data is fictional and was generated for this project (no external dataset; the organisers published no starter kit).

- `data/kit/briefs.json`: four briefs (Halden Athletic, Lumen Skin, Common Thread Denim, Greenleaf Tea Co.) with opening offers and the brand's private limits.
- `data/kit/creators.json`: 24 US creators with niches, platforms, audience size, private minimum rates, exclusivity limits, usage rules, blocked categories and availability.
- `data/kit/threads.json`: the demo threads and sample replies.

## Arena format

Input: `arena/replies.json`, a list of `{reply_id, brief_id, creator_id, offer_version, current_version?, text}`.

Output: `arena/answers.json` (`format: "matchpoint-arena/1"`, schema in `arena/schema.json`). One record per reply, in input order: `label`, `also`, `trust`, `evidence` (quote with start/end offsets), `terms`, `packages` (the creator's options), `questions`, `next_action`, `reader` and `note`. A reply that could not be read is recorded as `Unclear` / `needs_human`, never guessed. (The file keeps these machine names; the app shows them as Unclear / You decide.)

## Results

Measured with `python -m eval.run` on held-out replies the app never saw while it was built. These are our own measurements, not official Arena scores, and the sample is small.

| Reader | Replies | Intent right | Acts without a human | False confirmations |
|---|---|---|---|---|
| Keyword rules | 45 | 58% | 62% | 9 of 37 |
| AI alone (no checks) | — | not yet measured | | |
| Matchpoint (AI + code checks) | — | not yet measured | | |

*A false confirmation means the reader would confirm a deal the creator did not accept on the current version: a yes with conditions, a yes to an older version, or a no. The AI rows need a live key; run `python -m eval.run` to fill them in.*

**Shortlist:** 0 hard-rule violations in 285 picks (29 from the 24 kit creators, 256 from 1,000 randomly generated creators), re-checked by separate code. As a sanity check, removing the availability rule from the shortlist makes the checker report 144 violations.

The held-out set (`eval/heldout.json`) was written by the build team, not taken from real creators. Team-written replies can be added in `eval/team.json` with the same fields.

## Limits and honest notes

- Fictional data only; no real creator, brand or message.
- Demo state lives in each visitor's browser. The API is stateless.
- The per-IP and daily call caps are held in memory, so on a serverless host they reset per instance. The hard spend cap is the Console workspace limit.
- Nothing is sent: emails and contracts are simulated.
- Deployed on Vercel from `main` (`vercel.json`): the React build is served as static files and the FastAPI app runs as one Python function.

## Sources

- OVO's website (ovotalent.com) for visual style: colours, type and layout conventions. No OVO images or logos are used. Checked December 2026.
- OVO Hack 48 portal (crm.ovotalent.com/hackathon) for the track brief and scoring. Checked December 2026.

## AI use

Claude reads creator replies in the running app. Claude Code was also used to build the prototype with the team.
