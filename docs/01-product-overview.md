# Matchpoint — Product overview

**OVO Hack 48 · Track 2: Get the creator's yes**
Formerly the working name *YES Engine*, which the product brief (`YES_Engine.pdf`) still uses. "Team briefs" means that brief plus Keta's idea brief (`OVO_Hack_48_Idea_Brief_by_Keta.pdf`).
Tagline: **What would make this a yes?**

> A talent manager's workspace that matches a brand's offer to creators, reads each creator's reply, and finds the smallest change to the offer that both sides could accept. The manager sees the exact words behind every decision. The creator keeps the final say.

---

## 1. Event context

What the event portal and our team briefs say. The portal was read on December 20, 2026. The Devpost pages block automated visitors, so their rules still need a manual check.

| Item | What we know | Source |
|---|---|---|
| Track | Track 2, "Get the creator's yes" | Team briefs, event portal |
| Build window | Opens Dec 18; closes **Dec 20, 2026, 12:00 UTC (7 AM Eastern)** | Event portal schedule |
| Starter kit | **Not published.** The portal's kit link is empty, and organizers said to bring our own data | Event portal, organizers |
| Arena | Mentioned in scoring ("Arena adds up to 10"). The Arena leaderboard is still empty and no official format has been published | Event portal |
| Project score (70) | Problem 25 · Working flow 5 · Code and AI 15 · Demo 10 · Ownership 5 · Arena up to 10 | Event portal |
| Final score | Project score × team contribution multiplier + Spotlight (up to 30) | Event portal |
| Repository | Code must be written during the event; OVO checks commit dates automatically | Event portal |
| Submission | Repo with setup instructions and `arena/answers.json`, submitted on Devpost | Event portal checklist |
| Sponsor | Adaption ("the event sponsor's AI platform for creator management"). Using it earns 1 Spotlight point, with a screenshot as proof | Event portal |

---

## 2. The problem in plain words

A **brand** wants creators who fit its audience, budget and timeline.
A **creator** wants a fair fee, enough time to make the work, and control over how the brand uses it.
The **talent manager** sits between them, across many conversations at once.

Creators rarely answer with a clean yes or no. They write things like:

> "Yes, if you drop exclusivity."
> "I'm in for two Reels at $3,000 or all three at $3,500. I can only do 30 days of exclusivity. Is the content organic only?"

The manager has to work out, quickly and correctly:

1. **What changed?** Fee, deliverables, usage rights, exclusivity, deadline.
2. **Does the brand allow it?** It must fit within the brand's limits, not just the opening offer.
3. **Who has to decide next?** The manager, the brand, or the creator.
4. **Is this actually a yes?** Logging a yes too early can promise the brand something the creator never agreed to.

Done by hand, this is slow. Good deals go cold while they wait, and mistakes are expensive. A wrongly recorded yes damages trust on both sides.

---

## 3. The people involved: what hurts and what makes them happy

### Talent manager (our main user)

| Pain today | What makes them happy |
|---|---|
| Reading every reply closely to spot hidden conditions ("yes, if…") | A clear label with the creator's exact words highlighted |
| Working out by hand whether a counteroffer fits the brand's limits | An instant check of every changed term against the brand's limits |
| Mixing up linked options ("2 at $3,000 **or** 3 at $3,500") | Packages kept together, never mixed |
| Not knowing who owes the next decision | A status line: "Awaiting Maya's confirmation" |
| Writing careful replies that don't leak the brand's budget ceiling | A draft that is checked and never shows private limits |
| Replacing a creator who said no | The next eligible creator, already explained |
| Building a shortlist across hundreds of creators | A ranked shortlist with one-line reasons, and exclusions explained |

### Brand

| Pain today | What makes them happy |
|---|---|
| Waiting days for a shortlist and prices | A priced shortlist quickly, with known and unknown prices marked |
| Surprises: a "yes" that turns out to be conditional | Confirmation only when the creator truly accepted that exact version |
| Overpaying, or losing scope without noticing | Clear trade-offs: "keep budget, lose a Reel" vs "keep scope, +$500" |
| Not knowing what they are approving | Approval requests naming the exact term and amount |

### Creator

| Pain today | What makes them happy |
|---|---|
| Offers that ignore their rates, timelines or limits | Offers that already respect their floor and blocked categories |
| Losing control of how content is used (paid usage, exclusivity) | Usage rights and exclusivity spelled out in every version |
| Being told they "agreed" to something they didn't | Their final say respected: nothing confirmed until they say yes to that version |
| Questions left unanswered ("Is it organic only?") | Answers taken straight from the brief, or honestly marked as pending |
| A one-off discount becoming their new standard rate | Campaign-specific concessions kept separate from their standard rate |

### OVO Talent (the business)

| Pain today | What makes them happy |
|---|---|
| Manager time spent on replies instead of relationships | More deals handled per manager, with fewer errors |
| Reputational risk from wrong confirmations | Zero false confirmations, measured |
| Same-day shortlist promise under pressure | Faster, explainable shortlists |

---

## 4. What we take from each source

| Requirement | Where it comes from | How we handle it |
|---|---|---|
| Match creators to an offer, with a one-line reason | Keta's brief, Product brief | Hard rules in code, then ranking with a one-sentence reason |
| Read replies as Yes / No / Counteroffer / Question / Unclear | Keta's brief | AI with a strict output schema, checked by code |
| Highlight the exact words that prove it | Both briefs | Every quote is checked to appear word for word in the reply |
| Five terms: fee, deliverables, usage rights, exclusivity, deadline | Both briefs | A compact five-term comparison table |
| Code does the maths, not the AI | Keta's brief | Money in cents, dates and package arithmetic all in code |
| Know when not to guess | Keta's brief | Trust labels: *Sure*, *Please check*, *Needs a human* |
| Keep linked alternatives together | Product brief | Packages are stored as units and never mixed |
| Smallest workable change ("Find My Yes") | Product brief | Search over packages: fewest changed terms, then lowest added cost |
| Never confirm early; stale versions are void | Product brief | Offers are versioned; any term change voids an earlier yes |
| Never leak the brand ceiling or the creator floor | Product brief | Outgoing drafts are checked before display |
| `arena/answers.json` output | Event portal, Keta's brief | Our own documented format, produced by the same code the app uses |
| Measured results on about 60 held-out replies | Both briefs | Keyword rules vs AI alone vs full system, with sample counts |
| OVO look and feel | Product brief | Visual language observed on ovotalent.com (section 8) |
| Use Adaption | Event portal | Small reply set made in Adaption, with a screenshot, for the Spotlight point |
| Simulate all outbound actions | Product brief | Nothing is sent; every action is labelled as simulated |

---

## 5. What we are building

### Three profiles (demo sign-in, no passwords, fictional accounts)

| Profile | Sees | We collect |
|---|---|---|
| **Talent manager** | The full workspace (three screens) and a "who sees what" panel. Private values are visible with lock tags; a screen-share mode hides them | — |
| **Brand** (fictional sportswear brand) | Their brief, shortlist status, approval requests | Goal, category, budget range, dates, creative needs, product details, and a **private** approved ceiling |
| **Creator** (fictional "Maya") | Her profile and an inbox of offer versions with Accept / Counter / Ask | Niches, platforms, audience, location, blocked categories, usage and exclusivity preferences, and a **private** fee floor |

Switching profiles proves the privacy rules on screen. Maya never sees the brand's ceiling, and the brand never sees Maya's floor.

### The manager's three screens

**01 · Brief and shortlist**
- Load a brief from our kit or paste a synthetic one. Terms are extracted and editable.
- The proposed fee is kept separate from the approved ceiling, and per-creator limits are kept separate from campaign totals. Missing terms show as "unknown", never zero.
- The shortlist is in OVO's roster style: text-only rows with name, handle, niche, platform, city and audience size (no pictures).
- Each eligible creator gets a one-sentence reason. A floor above the opening offer but within the ceiling is flagged as "gap to negotiate".
- Excluded creators show with the rule that excluded them and a suggested backup.

**02 · Reply**
- Pick a sample reply or type one. It is read against the latest offer version in that creator's thread.
- The label, the trust level and highlighted evidence are shown.
- A five-term table compares the brand offer, the creator's reply and the manager's action.
- Questions and alternative packages are kept even when the Arena record needs a single label.
- Next action:
  - Yes: verify and flag remaining approvals.
  - No: stop outreach and promote the next match.
  - Counteroffer: open Find My Yes.
  - Question: draft an answer from the brief, or ask the manager.
  - Unclear: request clarification.

**03 · Find My Yes**
- The original offer, the creator's conditions and possible revisions, side by side.
- Each package is tagged *creator-stated* or *system-suggested*.
- Live controls for the budget ceiling, minimum deliverables and minimum exclusivity, which recompute instantly.
- A *preserve budget* / *preserve scope* choice, with trade-offs explained.
- When nothing works, the conflicting constraints are named, e.g. "$300 above the ceiling".
- Draft the next message, simulate manager approval, then the status becomes *Awaiting creator's confirmation* until she explicitly accepts that version.
- A reset button repeats the demo.

### How each reply type changes the workflow

| Reply | What the system does |
|---|---|
| **Yes** | Checks it is an unambiguous acceptance of the **current** version, then flags any approvals still missing |
| **No** | Respects it, stops outreach for this offer, and shows the next eligible creator |
| **Counteroffer** | Shows all changed terms together and opens Find My Yes |
| **Question** | Drafts an answer from the brief; if the fact is missing, asks the manager or brand |
| **Unclear / mixed** | Shows the conflicting words and asks for clarification. Never counted as confirmed |

---

## 6. The worked example (must work in the demo)

**Brand terms:** $3,000 for three Instagram Reels, organic use only, 90 days of exclusivity, delivery by January 15.
**Brand limits (private):** up to $3,600, at least two Reels, at least 30 days of exclusivity.

**Maya replies:**
> "I'm in for two Reels at $3,000 or all three at $3,500. I can only do 30 days of exclusivity. Is the content organic only?"

**Expected reading:** a counteroffer with an open question. Two linked packages. The organic-use question is answered from the brief. The deadline stays visible for confirmation.

| Manager's choice | Fee | Reels | Exclusivity | Result |
|---|---|---|---|---|
| Preserve budget | $3,000 | 2 | 30 days | No extra spend, one fewer Reel |
| Preserve scope | $3,500 | 3 | 30 days | $500 extra, $100 below the ceiling |

**Live interaction:**
1. Lower the ceiling to $3,200. Only the two-Reel option survives.
2. Require three Reels. No stated option works, and the app explains the $300 gap.
3. Restore the two-Reel minimum. The draft appears:

> "Hi Maya, yes, the brand will use the content organically only. Can you confirm two Reels for $3,000, with 30 days of exclusivity and delivery by January 15?"

Status: **Awaiting Maya's confirmation.** Then sign in as Maya and accept, and the deal is confirmed for that version only.

---

## 7. What makes this different

Tools that already exist (from Keta's brief) each cover part of this:
- **Creator-side inbox agents** draft replies within a rate range.
- **Brand-side tools** find creators and send outreach.
- **Sales reply classifiers** sort replies into buckets but don't handle prices or terms.

Matchpoint is different in four ways:

1. **It treats "yes, if…" as a counteroffer, not a yes.** False confirmations are measured and reported.
2. **Linked packages stay linked.** The fee and scope the creator paired together are never split.
3. **It finds the smallest workable change**, checked against both sides' limits, and explains the trade-off.
4. **It shows its work.** Every decision carries the creator's exact words, and code checks every number.

---

## 8. OVO public context we reuse

**Observed on ovotalent.com on December 20, 2026:**
- **Positioning:** "Influencer Marketing for Consumer Brands", "Creator management", "Signed early, managed on every deal."
- **Figures shown:** 490+ creators, 12.3M combined reach, 2,000 brands.
- **Campaign formats:** "Reels · Try-ons · Paid usage". Commercial promise: "One contract and one invoice, however many creators you book."
- **Navigation:** Talent, New faces, The work, Team, For brands, Apply as a creator, Book talent.
- **Visual language:**
  - Warm paper background (`#EEECE3`), near-black ink (`#141210`), muted grey text (`#6E6A62`), hairline rules (`#D6D1C4`), and one red accent (`#FF0031`)
  - Bold italic serif headlines (Boska), a monospace font for labels, Inter for body text
  - Editorial numbering ("N°01", "01 — The walk"), headlines ending in a full stop ("The board.", "The work."), directional arrows ("View →")
  - Roster rows showing name, follower count and city
- **Site build:** hand-written HTML and CSS served through Cloudflare, with no framework detected. The hackathon portal is plain JavaScript and CSS hosted on Vercel.

**Our product proposals (not OVO practice):**
- Everything in sections 5 and 6, the trust labels, and the profile switcher.

**Rules we follow:**
- Negotiations use fictional identities only.
- Real OVO creators are never tied to invented rates, messages or preferences.
- No real form is submitted and no real person is contacted.
- The app is labelled "Matchpoint · OVO Hack 48 prototype".

---

## 9. What we are deliberately not doing

- Sending real messages, contacting real creators, or making binding offers
- Contract signing, payments, or real inbox integrations
- Showing a match score as a chance of acceptance
- Inventing demographic data or an official Arena score
- Turning a campaign-specific counteroffer into a creator's standard rate

---

## 10. Name

**Matchpoint.** In tennis, match point is the moment one point decides the match. The name covers both halves of the product:
- **Match:** finding the creators who fit the brand.
- **Point:** finding the single term that decides whether the deal happens, then waiting for the creator's own yes to win it.

The tagline stays **"What would make this a yes?"**, and the third screen keeps the name **Find My Yes**.

Names we ruled out: Handshake, Done Deal, Signed, Closer. Each suggests a commitment has already happened, which is the exact mistake this product prevents.

---

## 11. How we will know it works

| Measure | Target |
|---|---|
| The Maya demo runs end to end, live, with reset | Always |
| False confirmations (marked "yes" without genuine acceptance) | 0 on the held-out set |
| Quotes that don't appear word for word in the reply | 0 (enforced by code) |
| Shortlist hard-constraint violations | 0 |
| Intent accuracy, decision coverage, accuracy when acting alone | Measured and reported with sample counts, compared with keyword rules |
| Private limits leaked into drafts | 0 (enforced by code and tests) |

All results are from our own test set and are labelled that way. They are not official Arena scores.
