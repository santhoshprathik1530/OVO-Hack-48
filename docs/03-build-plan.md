# Matchpoint — Build plan

This is the step-by-step build plan. It builds on [02-development-plan.md](02-development-plan.md) and applies the latest decisions. Where the two differ, this file wins.

## Decisions locked

| Topic | Decision |
|---|---|
| Name | **Matchpoint** · tagline "What would make this a yes?" · third screen "Find My Yes" |
| What we build | A **product** workspace, not a marketing homepage. It opens straight onto a populated campaign |
| Pictures | **None.** Roster rows are text only in OVO's style: name, handle, niche, followers, city, hairline rules between rows, "→" arrows. No portraits, no logo images |
| Branding | Plain-text label "Matchpoint · OVO Hack 48 prototype", in OVO's colours and type |
| Profiles | Demo sign-in as **Manager**, **Brand** or **Creator (Maya)**. Brand and creator **can edit** their own information, and edits reach the manager live |
| Market | **US only.** Fees in USD, creators in US cities |
| AI model | Claude **Opus** reads replies, set through an environment variable |
| Private values | Always visible to the manager, with lock tags ("Brand only", "Creator only") and a headroom figure. A screen-share mode hides them. They never appear in drafts or in the other profiles |
| API key | Dedicated Console workspace with a $25 spend limit, plus in-app limits |
| Team | Team entry. Teammates commit their own parts later |
| Git | **Build locally; do not push.** The team decides later who pushes what |

## Already in place (local, not pushed)

- `.gitignore`, `.env.example`, `requirements.txt`, `requirements-dev.txt`, and a local Python environment
- `matchpoint/money.py`: cents, number words, dates, formatting
- `matchpoint/models.py`: terms, brief, creator, offer versions, the AI reading schema and the checked reading
- `matchpoint/ai/check.py`: quote location, number verification against quotes, label corrections, trust levels

## Steps

Each step ends with something that runs. Steps 1–6 cover the full Maya demo.

### Step 1 · Data kit
- `data/kit/briefs.json`: four fictional US brand briefs.
  - The Maya sportswear brief: $3,000 for 3 Reels, organic, 90 days exclusivity, Jan 15. Private limits: $3,600 ceiling, at least 2 Reels, at least 30 days exclusivity.
  - Three other briefs, one each for beauty, fashion try-on with paid usage, and wellness.
- `data/kit/creators.json`: about 24 fictional US creators. They include:
  - Maya
  - a high-profile creator excluded for a competing exclusivity, with a backup
  - one creator excluded for a blocked category
  - one with a floor above the ceiling
  - one not on Instagram
  - one busy past the deadline
  - one with a floor above the offer but within the ceiling ("gap to negotiate")
- `data/kit/threads.json`: offer versions per creator, and the sample replies.
- `matchpoint/adapter/kit.py`: loads the kit into the internal model.
- **Done when** the kit loads and validates in a test.

### Step 2 · Engine
- `engine/eligibility.py`: the hard rules, with one plain reason per exclusion and the "gap to negotiate" flag.
- `engine/solver.py`: Find My Yes.
  - Creator-stated packages are merged with global conditions.
  - Each package is checked against the brand limits and the creator's limits.
  - Packages are ranked by fewest changed terms, then lowest added cost, with the preserve budget / preserve scope option.
  - When nothing works, the conflicts are named with amounts.
  - System suggestions are labelled and never ranked as if the creator had offered them.
- `engine/state.py`: offer versions and deal states. Any term change voids an earlier yes, and stale acceptances are detected.
- `engine/drafts.py`: the next message, answering questions from the brief, plus the privacy guard that blocks any draft containing the ceiling or the floor.
- **Done when** every engine test in plan section 11 passes. The Maya numbers must be exact: $3,000 for 2, $3,500 for 3, $100 under the ceiling, only two Reels at $3,200, and the $300 gap with three Reels.

### Step 3 · Reply reader
- `ai/reader.py`: the Claude call with structured output, effort setting and refusal handling, then the code checks from `check.py`.
- `ai/fixtures.json`: recorded readings for the sample replies. These are labelled "fixture replay" in the UI and work without a key.
- `ai/keywords.py`: the keyword-rule baseline.
- **Needs from you:** the API key, through the secure form (section "What I need from you").
- **Done when** the sample replies read correctly live and through fixtures, and an invented quote is always rejected.

### Step 4 · Matching
- `match/ranker.py`: hard filters first, then a fixed, explainable score from niche, format, platform, location and audience range.
  - Each creator gets a one-sentence reason built only from fields that matched.
  - The largest excluded creator is shown with its reason and a backup.
  - When a creator says no, the next eligible creator is returned.
- **Done when** the Maya brief yields Maya eligible, the high-profile exclusion and a backup, all with reasons.

### Step 5 · API and Arena
- `api/index.py` (FastAPI):
  - `GET /api/kit`
  - `POST /api/shortlist`
  - `POST /api/read`
  - `POST /api/solve`
  - `POST /api/draft`
  - `POST /api/transition`
  - `GET /api/results`
- Limits: per-IP and daily AI caps, a maximum reply length, a cache, and a review-mode message when the limit is reached.
- `matchpoint/arena/run.py` reads `arena/replies.json` and writes `arena/answers.json` with the same functions. `arena/check.py` validates it against `arena/schema.json`.
- **Done when** the API tests pass and `answers.json` is generated and validated.

### Step 6 · Web app
- Vite + React + TypeScript in `web/`, with hand-written CSS. The fonts are a bold italic serif for headlines (closest free match to OVO's), DM Mono for labels and Inter for body text.
- **Sign-in:** three demo accounts.
- **Manager:**
  - **Campaign header:** offer version, status, who acts next, screen-share toggle, reset.
  - **01 Brief and shortlist:** editable terms, with private limits shown and lock-tagged. Text roster rows, exclusions with reasons, and the backup.
  - **02 Reply:** sample or typed reply, highlighted evidence, label and trust, five-term table, questions kept, and the next action.
  - **03 Find My Yes:** packages side by side with a creator-stated or system tag, live controls (ceiling, minimum Reels, minimum exclusivity), the preserve budget / scope choice, conflicts, draft, approval, and the pending status.
- **Brand:** edit the brief (OVO's booking fields and a private ceiling), see shortlist status, and answer approval requests.
- **Creator:** edit their profile (niches, rates, limits, private floor), see the inbox of offer versions, and Accept / Counter / Ask on the current version only.
- State lives in the browser, so each visitor has their own demo.
- **Done when** the full demo script in plan section 13 runs locally, by keyboard and on a mobile-sized screen.

### Step 7 · Evaluation
- `eval/heldout.json`: about 45 replies from us, plus about 15 from the team when ready.
- `eval/run.py` scores three readers on the same replies: keyword rules, AI alone, and the full system. It reports sample counts, intent accuracy, decision coverage, accuracy when acting alone, and false confirmations, plus shortlist violations.
- The results go into the app's results drawer and the README.
- **Done when** the numbers are measured, saved and shown with sample counts.

### Step 8 · Extras
- Memory of verified preferences, with source and expiry, that never turns a counteroffer into a standard rate.
- Optional classifier experiment.

### Step 9 · Docs and deploy prep
- README: setup, run, architecture, data and Arena format, sources with dates, AI use, limitations, results.
- `vercel.json`, the video script, and the Devpost draft.
- Deploying waits for your go-ahead, because nothing is pushed.

## What I need from you, and when

| When | What |
|---|---|
| Step 3 | The Anthropic API key, from the $25 workspace, through the secure form I'll open. Never paste it in chat |
| Step 7 | About 15 hand-written tricky replies from the team (optional, but it makes the results more credible) |
| Step 9 | Which teammate pushes what, then a Vercel project connected to the repo with the key added there |
| Any time | Make `main` the default branch in GitHub (Settings → General → Default branch); I'm not allowed to change repo settings from here |
| Any time | Check Devpost rules and updates; automated access is blocked |

## Status (local, not pushed)

| Step | State |
|---|---|
| 1–6 | Done. The full Maya demo runs in the browser with no console errors, by keyboard and on a phone-sized screen |
| 7 | Done: keyword rules, AI alone and Matchpoint measured through the deployed app (`python -m eval.run --remote URL`) |
| 8 | Memory done. The optional classifier experiment was skipped |
| 9 | README, `vercel.json`, video script and Devpost draft written. Not deployed |
