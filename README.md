# Matchpoint

**What would make this a yes?** A talent manager's workspace for OVO Hack 48, Track 2: *Get the creator's yes.*

A brand sends an offer. Creators reply in their own words: a yes, a no, a question, or a yes with conditions. Matchpoint reads each reply, says in one sentence what the creator wants, shows only the terms they changed, and finds the smallest change both sides can accept. Nothing is agreed until the creator accepts an exact offer version.

**Live demo:** https://ovo-hack-48-matchpoint.vercel.app/

Everything in the demo is fictional and US-only (fees in USD). Nothing is sent anywhere: every outbound action is simulated.

## The four demo views

| Profile | What they do | What they never see |
|---|---|---|
| **Talent manager** (OVO) | Home (campaigns received) → Shortlist → Replies → Negotiate | — (sees private numbers with lock tags; **Hide private numbers** masks them) |
| **Brand** (Halden Athletic) | Edits the brief and its limits, posts the campaign to OVO, approves or declines budget requests, sees each creator's status | Creators' private minimum rates |
| **Creator, new** (Maya Reyes) | Edits their profile, accepts the current offer or replies with a counter or a question, sees and deletes what Matchpoint saved about them | The brand's max budget and minimums |
| **Creator, returning** (Priya Nair) | The same, but starts with two saved facts from a past campaign: an exclusivity limit in Priya's own words and a past deal | The brand's max budget and minimums |

Switch profiles from the menu at the top right. In the brand and creator views a black **Viewing as** bar says whose screen it is, with a button back to the talent manager. Open **Who sees what** in the app footer for the full visibility table.

## The demo in three minutes

The demo starts empty: no campaign posted, no offers sent. Follow the order a real campaign takes. The full spoken walkthrough, with every click, is in `docs/04-video-script.md`.

A red **Next** bar always says what to do next, so a first-time viewer can follow along without reading every panel.

1. **Maya Reyes** (new creator): details and private minimum rate; *No offers yet*.
2. **Priya Nair** (returning creator): details on top, **Saved about you** below with two facts from a past campaign, including *"I never go past 60 days of exclusivity"* (source and expiry on each).
3. **Halden Athletic** (brand): the brief, a $15,000 campaign budget for 4 creators, and its private limits. Click **Post campaign to OVO**.
4. **Back to talent manager**: the home page lists campaigns received (Halden's new one, a closed one from August). **Open campaign**.
5. **Shortlist**: a budget bar under the campaign title (agreed, in talks, left). Seven creators fit, five are **Ruled out** with a reason, and a **Not available** note (Jordan) suggests Priya instead. **Best 4 for $15,000** says how many groups it checked and why these four. Priya's row already says the offer will use 60 days, because of what she told us last time.
6. **Send offer to the 4 picks**, then **Read all 4 new replies**. Each row gets a one-line verdict: Priya said yes, Maya and Tessa countered, Luis said no.
7. **Fill the spot** appears under the list with three choices and the new campaign total for each: invite the best fit left, invite the backup with the fewest conflicts, or ask Halden to go ahead with 3 creators. Invite one.
8. Open **Maya**: *"I'm in for two Reels at $3,000 or all three at $3,500. I can only do 30 days of exclusivity. Is the content organic only?"* One sentence sums it up, Maya's words are highlighted, and **What Maya changed** lists only the changed terms. **Correct this** lets you overrule the reading; the change is logged.
9. **Negotiate** opens on the answer: **Option A** (same price, one fewer Reel), with the campaign total if Maya takes it. Open **What if…?**, set the max budget to $3,200 and the minimum to 3 Reels: no option works, and the screen says why and who could unblock it. Back to 2 Reels, **Use this offer**, **Send to Maya** (version 2).
10. **View as Maya** → **Accept version 2**. **Back to talent manager**: two agreed, and the budget bar shows what is left.
11. Turn on **Hide private numbers**: every budget and rate is masked, even inside sentences. **Test results** in the footer shows the measurements below and a runnable API example.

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

**Who to invite.** The shortlist applies the hard rules (niche, location, audience size, availability, blocked categories) and ranks the creators who pass. **Best N for the budget** then checks every possible group of N against the campaign budget and picks the group with the best total fit; the expected cost of each creator is the offer fee, or their private minimum when that is higher. It is exact, not a guess: the tests compare it with a separate brute force at 28 budgets from $9,000 to $15,750. After a no, it re-runs with the agreed and in-talks creators kept and the creator who declined left out.

**Negotiate** checks every option the creator gave against the brand's limits (max budget, minimum Reels, minimum exclusivity, usage, due date) and the creator's own limits, ranks the ones that work by fewest changed terms, then lowest added cost, and explains each failure in one sentence. The best fit is shown first; the rest sit under **Other options**. Our own suggestions are labelled *Our suggestion* and say who decides (brand, creator or you). A budget raise goes to the brand as an approval request.

**Versions.** Offers are versioned. Any term change voids an earlier yes; the creator must accept the exact current version.

**Privacy.** The brand's max budget and the creator's minimum rate never appear in drafts (a guard blocks any amount other than the proposed fee) or in the other profiles. The manager sees them with lock tags; **Hide private numbers** masks them.

**Memory.** Matchpoint saves only limits a creator stated in their own words (with the quote) and deals they agreed, each with a source and an expiry (six months for limits, a year for deals). A counter price is never saved as a rate. A saved limit shapes the next opening offer: Priya told us she never goes past 60 days of exclusivity, so her offer says 60 instead of 90, and the row says why. If the limit is below the brand's minimum, the offer stays as it is and the row warns that a counter is likely. The creator sees everything under **Saved about you** and can delete any of it.

**Corrections.** The manager can overrule any reading with **Correct this**. The correction is applied, tagged *Corrected by you* and logged. A corrected yes still only counts on the current offer version.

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

| Reader | Intent right | Acts without a human | Right when acting alone | False confirmations |
|---|---|---|---|---|
| Keyword rules | 58% | 62% (28 of 45) | 61% | 9 of 37 |
| AI alone (no checks) | 98% | 100% (45 of 45) | 98% | 3 of 37 |
| **Matchpoint (AI + code checks)** | 93% | 71% (32 of 45) | **100%** | **0 of 37** |

45 held-out replies, measured through the deployed app on 20 December 2026 (`python -m eval.run --remote https://ovo-hack-48-matchpoint.vercel.app`). *A false confirmation means the reader would confirm a deal the creator did not accept on the current version: a yes with conditions, a yes to an older version, or a no.*

What this says:

- The AI alone reads intent very well, but it would have booked **3 deals nobody agreed to**. All three were a yes to version 1 after version 2 had been sent.
- The code checks stop all three. The price is that 13 of 45 replies go to a person instead of being handled alone. When Matchpoint does act alone, it was right every time.
- The three replies Matchpoint labels differently from us all went to a person, none was acted on: one the AI itself called unclear, one where a fee written in words ("twelve hundred dollars") was not found as a number, one where "not interested" in exclusivity was not a number to check.
- The checks were written before this measurement and were not tuned on these replies.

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
