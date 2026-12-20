# Matchpoint — Development plan

How we build, test, ship and demo Matchpoint for OVO Hack 48, Track 2.
Read with [01-product-overview.md](01-product-overview.md), which says *what* we build and *why*.

**Hard close:** December 20, 2026, 12:00 UTC (7 AM Eastern). Steps are ordered so the demo path works first and every later step adds to a working app.

---

## 1. What "done" means

1. A public URL where anyone can sign in as **manager, brand or creator** and run the Maya scenario end to end, including the live edits and the reset.
2. The same code produces `arena/answers.json` from a file of replies, and a checker confirms the file matches our documented schema.
3. Tests cover every scenario the brief lists (section 11) and all pass.
4. Measured results on a held-out reply set, with sample counts, shown in the app and in the README.
5. README with setup, architecture, the data and Arena format, sources with access dates, AI use, and limitations.
6. A 2½-minute demo video and a Devpost write-up.

---

## 2. Architecture

```
 Browser (React, OVO-style CSS)                 Vercel
 ┌──────────────────────────────────┐          ┌───────────────────────────────┐
 │ Sign-in: Manager | Brand | Creator│  JSON    │ Python API (FastAPI functions) │
 │ 01 Brief+Shortlist                │ ───────► │  engine/   deal rules, solver  │
 │ 02 Reply                          │ ◄─────── │  ai/       reply reader (Claude)│
 │ 03 Find My Yes                    │          │  match/    shortlist            │
 │ Demo state in localStorage        │          │  guard/    limits, rate caps    │
 └──────────────────────────────────┘          └───────────────────────────────┘
                                                        ▲
             CLI: python -m matchpoint.arena ───────────┘  (same engine, same reader)
```

### Stack decision

| Choice | Why |
|---|---|
| **Vercel hosting** | OVO's own hackathon portal runs on Vercel. One project serves both the static front end and the Python API |
| **Python engine + FastAPI** | Pydantic schemas validate AI output; exact money and date maths; the UI and the Arena runner call the same functions |
| **React (Vite) + hand-written CSS** | React handles instant recompute and profile switching. The CSS is plain and hand-written with OVO's colours and fonts (OVO's sites use plain HTML and CSS); no Tailwind, no dashboard kit |
| **Demo state in the browser** | Every visitor (judges included) gets their own copy of the scenario, so nobody overwrites anyone else and reset is instant. The API stays stateless |
| **Claude via the Anthropic SDK** | Structured output for the reply reader and one-line match reasons. The model name is set in an environment variable |

The API recomputes deal options with no AI call, so live slider edits are fast and free.

---

## 3. Repository layout

```
matchpoint/                 Python package (the brain)
  models.py                 internal app model: Creator, Brief, Offer, OfferVersion, Reply, Package…
  money.py                  cents, formatting, no floats
  adapter/                  kit files → internal model (kept separate, per the brief)
  engine/
    eligibility.py          hard rules: blocked categories, exclusivity conflicts, floor vs ceiling
    solver.py               Find My Yes: package search, ranking, conflict explanations
    state.py                deal states and transitions, offer versioning, stale-yes detection
    drafts.py               draft messages + privacy guard (no ceiling or floor in outgoing text)
  match/ranker.py           ranking from supported fields + one-line reasons
  ai/
    schema.py               Pydantic model of a reply reading
    reader.py               Claude call, validation, quote check, retries, fixture replay
    keywords.py             keyword-rule baseline for comparison
  arena/run.py              reads replies → writes arena/answers.json
  arena/check.py            validates answers.json against our schema
api/index.py                FastAPI app (Vercel entry point)
web/                        React app (Vite)
  src/styles/tokens.css     OVO design tokens
  src/screens/              Brief+Shortlist, Reply, FindMyYes, BrandHome, CreatorHome, SignIn
data/kit/                   our starter kit (JSON)
arena/                      replies.json (input), answers.json (output), schema.json
eval/                       held-out set, scorer, results.json
tests/                      pytest suite
docs/                       these documents
.env.example                variable names only, no secrets
README.md
```

---

## 4. Our starter kit (data)

No official kit has been published, so we write our own and document it as ours. The adapter is kept separate, so an official kit could be added later without touching the engine.

| File | Contents | Size |
|---|---|---|
| `data/kit/creators.json` | Fictional creators: name, handle, niches, platforms, formats, location, audience size, fee floor (private), blocked categories, exclusivity and usage preferences, availability | ~30 |
| `data/kit/briefs.json` | Brand briefs: goal, category, budget range, proposed fee, approved ceiling (private), per-creator vs campaign total, deliverables, usage, exclusivity, dates, creative requirements | ~5 (one is the Maya sportswear brief) |
| `data/kit/threads.json` | Offer threads: offer versions per creator, plus the replies received | ~40 |
| `data/kit/replies_samples.json` | The sample replies offered in the Reply screen | ~15 |

**Rules for the data:**
- Every identity is fictional, and portraits are locally bundled placeholders.
- Real OVO creators are never used in negotiations.
- Unknown values are `null`, never `0`.

### Arena format (ours, documented)

**Input** `arena/replies.json`: a list of `{reply_id, thread_id, creator_id, offer_version, text}`.

**Output** `arena/answers.json`: one record per reply, in input order:

```json
{
  "reply_id": "r_017",
  "label": "Counteroffer",
  "also": ["Question"],
  "trust": "please_check",
  "evidence": [{"quote": "two Reels at $3,000", "start": 11, "end": 30}],
  "terms": {"fee_cents": null, "deliverables": null, "usage": null,
            "exclusivity_days": 30, "deadline": null},
  "packages": [{"fee_cents": 300000, "reels": 2, "source": "creator"},
               {"fee_cents": 350000, "reels": 3, "source": "creator"}],
  "questions": ["Is the content organic only?"],
  "next_action": "open_find_my_yes"
}
```

- **Labels:** `Yes`, `No`, `Counteroffer`, `Question`, `Unclear`.
- **Trust levels:** `sure`, `please_check`, `needs_human`.

`arena/check.py` validates the file against `arena/schema.json`.

---

## 5. Engine rules (all in code, all tested)

- **Money:** integer cents everywhere, and unknown is `None`. Arithmetic never runs on unknown values.
- **Offer versions:** every change to any term creates a new version. A "yes" counts only if it refers to the **current** version. A yes to an older version is marked *stale* and needs fresh confirmation.
- **Eligibility:** a creator is excluded for a blocked category or an unavoidable exclusivity conflict. A floor above the opening offer but within the ceiling is marked *gap to negotiate*, not excluded.
- **Find My Yes solver:**
  1. Candidates are the creator-stated packages first, then system-suggested ones built from single-term changes.
  2. Each candidate is checked against the brand limits (ceiling, minimum deliverables, minimum exclusivity, deadline) and the creator's stated conditions.
  3. Survivors are ranked by fewest changed terms, then lowest added cost. Ties are explained.
  4. The manager can choose *preserve budget* or *preserve scope*.
  5. When nothing survives, the binding conflicts are named in plain words with amounts, e.g. "Three Reels needs $3,500; the ceiling is $3,200: $300 short."
- **States:** `draft → offered → reply_received → (countered | question_open | needs_clarification) → revised_offer_pending → confirmed | declined`. Confirmation needs an explicit yes to that version.
- **Privacy guard:** each outgoing draft is scanned for the ceiling, the floor and other private numbers before it is shown. If one is found, the draft is blocked.
- **Memory (in scope):** a manager-verified preference is stored with its source and an expiry. A campaign-specific counteroffer is never promoted to a standard rate.

---

## 6. AI reply reader

- **Input:** the reply text and the current offer version. The creator's message is clearly marked as data to analyse, never as instructions.
- **Output:** a Pydantic-validated reading containing:
  - the label and any secondary labels
  - per-term changes
  - linked packages
  - conditions
  - questions
  - evidence quotes
- **Quote check:** each quote must appear word for word in the reply. Code finds its position. A quote that fails is dropped and the trust level falls to *needs human*.
- **Code checks after the AI:**
  - Numbers are re-parsed from the quoted text.
  - A "Yes" with any condition becomes a Counteroffer.
  - A "Yes" to a stale version becomes *needs human*.
  - Conflicting signals become Unclear.
- **Failures:** a timeout or invalid output after retries shows *Retry* or *Send to review*. Nothing is guessed.
- **Fixture replay:** recorded readings for the scripted demo replies, clearly labelled "fixture replay", so the video never depends on a live call.
- **Baselines:** keyword rules (`ai/keywords.py`) and AI alone (no code checks), for the comparison in section 11.

---

## 7. Matching

1. **Hard filters in code:** blocked category, exclusivity conflict, availability, floor above the ceiling.
2. **Ranking from supported fields only:** niche relevance, format match, platform, geography and audience size. Weights are fixed and explainable.
3. **A one-sentence reason per creator.** The AI writes it from the matched fields, and code checks that it only mentions fields that exist.
4. **Excluded creators** are listed with the rule that excluded them. A high-profile exclusion is shown with a backup creator.
5. Scores are never presented as a chance of acceptance.

---

## 8. Screens and profiles

| Profile | Screens |
|---|---|
| Sign-in | Three demo accounts: Manager, Brand, Creator (Maya). No passwords; labelled "demo" |
| Manager | **01 Brief + Shortlist · 02 Reply · 03 Find My Yes**, a campaign header (offer version, status, who acts next), a "who sees what" panel, a results drawer and a reset button |
| Brand | Their brief (the booking-form fields), shortlist status with known and unknown prices, approval requests |
| Creator | Her profile (what we hold and who can see it), an inbox of offer versions, Accept / Counter / Ask on the current version only |

**Accessibility:**
- Everything can be reached by keyboard.
- Visible focus states.
- Contrast checked against the OVO palette.
- Loading and error states on every AI call.
- Layout works on mobile.

---

## 9. Design system (from ovotalent.com, observed Dec 20, 2026)

- **Colours:**
  - `--ink #141210`
  - `--paper #EEECE3`
  - `--mute #6E6A62`
  - `--line #D6D1C4`
  - `--red #FF0031` (the only accent, used sparingly for status and actions)
- **Type:**
  - Boska bold italic for headlines (free licence, from Fontshare)
  - A monospace font for labels and figures (DM Mono, the closest licensed match to OVO's label font)
  - Inter for body text
- **Patterns:**
  - "N°01" and "01 — Title" numbering; headlines ending in a full stop
  - "View →" arrows
  - Roster rows (portrait, name, handle, followers, city, niche)
  - Hairline rules instead of cards and shadows
  - Generous padding (`clamp(18px, 2.4vw, 40px)`)
- **Avoid:** dashboard widgets, charts we don't need, AI chat bubbles.

Any value we could not confirm is noted in the README as approximate.

---

## 10. API key and cost controls

**In the Claude Console (done by the account owner):**
- A separate workspace for the hackathon.
- A spend limit on it, if the Console offers one; otherwise a fixed prepaid amount as the ceiling.
- A key created in that workspace.
- The key lives only in Vercel's environment variables. The repo has `.env.example` with variable names only.

**In the app:**
- A per-IP request limit on AI calls, and a daily cap on AI calls across the whole app.
- A maximum reply length (about 1,500 characters).
- A cache for identical replies.
- When the limit is reached, a clear message: "AI limit reached, switched to review mode". The engine, solver and fixtures keep working without AI.
- **Rough cost:** a few cents per reply reading. We measure the real cost per call during testing and record it in the README.

---

## 11. Testing and evaluation

### Unit and scenario tests (pytest)

| Scenario | What we assert |
|---|---|
| Maya counteroffer | Two linked packages; question detected; exclusivity 30; deadline unmentioned |
| Preserve budget / scope | $3,000 for 2 Reels vs $3,500 for 3 Reels; "$500 extra, $100 below the ceiling" |
| Ceiling $3,200 | Only the two-Reel package survives |
| Ceiling $3,200 + three Reels required | No feasible package; message names the $300 gap |
| Direct yes | Confirmed only for the current version |
| Polite refusal | Declined; outreach stopped; next eligible creator promoted |
| Conditional yes ("yes, if…") | Counteroffer, never confirmed |
| Question with no answer in the brief | Routed to the manager; nothing invented |
| Mixed intentions | Unclear; conflicting words shown |
| Contradictory constraints | No package; conflicts named |
| Stale acceptance | A yes to v1 after v2 exists is stale |
| Term change after a yes | Earlier confirmation voided |
| Privacy guard | Ceiling and floor never appear in any draft |
| Quote check | A made-up quote is rejected |
| No made-up prices | Every price in the output traces to the reply or the brief |
| Unknown vs zero | Missing fee stays unknown; arithmetic refuses it |

### Held-out evaluation

- **About 60 replies**, written separately from the development data: about 45 by us and about 15 hand-written by the team, so the test isn't written only by the same model that reads it. They're never used while tuning the prompts.
- **Three readers on the same inputs:** keyword rules, AI alone, and the full system. A small classifier trained on synthetic data is an optional fourth.
- **Reported per reader:**
  - sample count
  - intent accuracy
  - decision coverage (share handled without a human)
  - accuracy on those decisions
  - false confirmations among replies with no genuine acceptance
- **Shortlist:** the count of hard-constraint violations, reported separately.
- Only measured numbers are shown, labelled "local test set, not official Arena".

### Adaption

The team uses the Adaption web app to generate a small synthetic reply set and takes a screenshot for the Spotlight point. If it doesn't work quickly, we skip it. All the development data comes from us either way.

---

## 12. Build order

| # | Step | Done when |
|---|---|---|
| 0 | Repo scaffold, `.env.example`, data kit, Arena schema + checker | `arena/check.py` passes on a hand-made sample |
| 1 | Engine: money, versions, eligibility, solver, states, privacy guard | All engine tests in section 11 pass, Maya numbers exact |
| 2 | AI reader: schema, prompt, quote check, code overrides, fixtures, keyword baseline | Maya and the test scenarios read correctly; fixture replay works offline |
| 3 | Matching and reasons | Shortlist with reasons, exclusions and a backup |
| 4 | API (FastAPI) + Arena runner | `answers.json` generated by the same functions; API tests pass |
| 5 | Web: tokens, sign-in, the three manager screens | Maya demo runs end to end locally, with reset |
| 6 | Brand and creator profiles | Profile switching works; privacy visible; Maya can accept the current version |
| 7 | Held-out set + evaluation + results drawer | Numbers measured and shown |
| 8 | Deploy to Vercel with key limits | Public URL works on desktop and mobile; limits tested |
| 9 | Memory feature, optional classifier experiment | Tested, behind the core |
| 10 | README, sources, demo video, Devpost write-up | Submission checklist complete |

---

## 13. Demo script (2½ minutes)

| Time | What we show |
|---|---|
| 0:00–0:30 | Sign in as the brand: the brief OVO would receive. Switch to manager: the shortlist, why Maya qualifies, why a bigger creator is excluded, and the backup |
| 0:30–1:30 | Paste Maya's reply. Evidence highlighted, five-term table, two linked packages. Find My Yes: preserve budget vs scope; ceiling to $3,200; require three Reels, "$300 short"; restore two Reels |
| 1:30–2:10 | Draft (no private numbers), simulated approval, "Awaiting Maya's confirmation". Switch to Maya: she sees only her terms and accepts. Confirmed for that version only |
| 2:10–2:30 | A clear decline promotes the next creator. Measured results and `answers.json`. Reset |

---

## 14. Submission checklist

- [ ] Public GitHub repo; commits during the event
- [ ] README: setup, run, architecture, data and Arena format, sources with dates, AI use, limitations
- [ ] `arena/answers.json` generated by the agent and checked
- [ ] Public 2–3 minute demo video
- [ ] Devpost write-up: AI tools used, code reuse, team contributions
- [ ] Contribution split entered in the portal (if a team)

**Spotlight points (up to 30 of the final score)** are cheap to earn and mostly need the team rather than code. As read from the portal's data:
- a public 30–90 second build video
- a public demo video
- build updates and a story
- helping in the community
- invites
- Adaption proof (1 point)

These are worth doing alongside the build.

---

## 15. Risks and how we handle them

| Risk | Handling |
|---|---|
| AI misreads a reply | Code checks after the AI, trust levels, quote check, human review path |
| AI service down or budget used up | Fixture replay for the demo; engine and solver work without AI; clear review mode |
| Judges try unseen replies | A general solver (not Maya-specific); an "Unclear" path instead of a guess |
| Private numbers leak | Privacy guard plus tests |
| Official kit or Arena format appears late | Adapter layer: add a new adapter without touching the engine |
| Design copy takes too long | Tokens first, then the components the demo uses |
| Devpost rules differ from our reading | Team checks Devpost manually (automated access is blocked) |

---

## 16. Who does what

| Team | Claude (coding agent) |
|---|---|
| Create the Claude Console workspace, spend limit and key; share it through the secure form | Write all code, data, tests, schema and docs |
| Connect the repo to Vercel and add the key there | Prepare deployment config and test the public URL |
| Write about 15 tricky held-out replies | Write the remaining held-out set and run the evaluation |
| Adaption screenshot (optional, 1 point) | Generate the development data if Adaption is skipped |
| Check Devpost rules and updates; enter team contributions | Draft the README, video script and Devpost write-up |
| Record the voiceover and post the videos | Keep the demo path stable and resettable |

---

## 17. Decisions

| Question | Decision |
|---|---|
| Team or solo | **Team.** The portal says the lower of each person's code share and peer share sets their multiplier. Every teammate should commit real work from their own GitHub account: held-out replies, data review, README sections, the video script |
| OVO branding | Plain-text label "Matchpoint · OVO Hack 48 prototype" in OVO's fonts. We don't use OVO's logo images, so the prototype can't be mistaken for an official OVO product |
| Private values on the manager's screen | **Always visible to the manager, clearly marked**, because a manager negotiates with them. Each private value carries a lock tag naming whose secret it is ("Brand only", "Creator only"). Headroom is shown directly (e.g. "$600 headroom"). A **screen-share mode** toggle masks every private value, for calls with a brand or creator. Private values never appear in drafts, or in the brand's or creator's view |
| Demo API key limit | **$25** spend limit on a dedicated Console workspace |
