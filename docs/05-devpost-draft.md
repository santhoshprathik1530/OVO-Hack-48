# Devpost draft — Matchpoint

**Track:** 2 · Get the creator's yes
**Tagline:** What would make this a yes?

## Inspiration
Brand deals stall in the inbox. A talent manager sends one offer to several creators and gets back a mix of yeses, nos, questions and "yes, if…". Each reply has to be read carefully, checked against limits the brand set privately, and answered without leaking either side's numbers. The costly mistake is confirming a deal the creator never actually agreed to.

## What it does
Matchpoint is a talent manager's workspace with three screens:
- **01 Brief & shortlist:** ranks creators who fit the brief, explains every exclusion, and picks the best group for the campaign budget by checking every possible group. **Read all** reads every new reply at once; after a no, **Fill the spot** offers the best fit left, the backup with the fewest conflicts, or going ahead with fewer, each with the new campaign total.
- **02 Reply:** reads a creator's message, labels it (Yes, No, Counteroffer, Question, Unclear), highlights the exact words behind the reading, compares all five deal terms, and says what to do next.
- **03 Find My Yes:** compares each package the creator offered with the brand's approved limits, finds the smallest change both sides can accept, explains any dead end in one sentence, and drafts the reply.

Brands and creators each have their own view and edit their own information. Offers are versioned, and a deal is confirmed only when the creator accepts an exact version. Private numbers carry lock tags, never appear in drafts, and are masked in screen-share mode. Matchpoint remembers only limits a creator stated in their own words and deals they confirmed, each with a source and an expiry; a saved limit shapes that creator's next opening offer. The creator can delete any of it. The manager can correct any reading, and the correction is logged.

## How we built it
- **AI:** Claude reads replies into a structured schema. Code then verifies it: quotes must appear word for word, numbers are re-parsed from those quotes, a "yes" that changes terms becomes a counteroffer, and a yes to an older version needs a human.
- **Engine (Python):** an exact search for the best group of creators within the budget, a solver for Find My Yes, a deal state machine, drafts with a privacy guard, and memory rules.
- **App:** a FastAPI API that holds no state, and a React front end in OVO's visual style (text only, no images). Demo state lives in each visitor's browser.
- **Data:** a fictional US data kit generated for the project: 4 briefs, 24 creators and the demo threads.
- **Evaluation:** held-out replies, scored across three readers (keyword rules, AI alone, and AI with code checks), plus an independent re-check of every shortlist pick.

## Challenges
- Keeping linked terms together: "two Reels at $3,000 or three at $3,500" must never become "three Reels at $3,000".
- Making "yes" mean yes: conditional and stale yeses look like acceptances to simple rules.
- Showing private numbers to the manager without leaking them into drafts or a shared screen.

## Accomplishments
- Zero hard-rule violations across 285 shortlist picks (including 1,000 random creators), checked by separate code.
- On 45 held-out replies, the AI alone would have confirmed 3 deals the creator never agreed to (each a yes to an older offer version). With our code checks: 0. Keyword rules: 9.
- On 40 fresh, messier replies measured once (email threads, slang, "3 grand"): 0 false confirmations, and every reply Matchpoint handled alone was read right. Anything it couldn't verify went to a person.
- A reply is read in about 1.8 seconds.
- The full demo works by keyboard and on a phone-sized screen.

## What we learned
The value isn't the label. It's knowing when not to act alone, and showing the exact evidence when it does.

## What's next
Real inbox integration, contract generation from the confirmed version, and team-written evaluation replies.

## Built with
Python, FastAPI, Pydantic, Anthropic API (Claude), React, TypeScript, Vite.

## Links
- Demo: https://ovo-hack-48-matchpoint.vercel.app/
- Code: https://github.com/santhoshprathik1530/OVO-Hack-48 (must be public before submitting)
- Video: VIDEO_URL

---

## Portal submission form (crm.ovotalent.com/hackathon → Project)

Paste these into the two required text boxes. The form also asks for the track (Track 2), the public repo, the public YouTube or Vimeo demo (2–3 minutes) and the Devpost project page, and a tick confirming the repo has setup instructions and `arena/answers.json`.

**AI tools and how you used them**
> Claude (Anthropic API) runs inside the app: it reads each creator reply into a structured reading (label, options, term changes, questions, exact-quote evidence). Code then checks every reading: quotes must appear word for word, numbers are re-parsed from the quotes, a yes that changes a term becomes a counter, a yes to an older offer goes to a person. Negotiation, eligibility, drafts and privacy checks are plain code with no AI call. Claude Code was used by the team to plan, write and test the prototype during the event.

**Reused code**
> None. All application code was written during the event. We use open-source libraries as dependencies only (FastAPI, Pydantic, Uvicorn, the Anthropic Python SDK, pytest, React, Vite, TypeScript) and open-licensed fonts via Fontsource (Inter, DM Mono, Fraunces). All demo data is synthetic and was generated for this project.
