import { useEffect, useState } from "react";
import { api } from "../api";
import { Head, Kicker } from "../components/ui";

type Row = {
  reader: string; key: string; n: number; not_measured?: string; intent_accuracy?: number; coverage?: number; acting_alone?: number;
  accuracy_when_acting?: number | null; false_confirmations?: number; no_acceptance_cases?: number; true_confirmations?: number; acceptance_cases?: number;
};
type Res = {
  available: boolean; measured_at?: string; model?: string | null; replies?: number; team_replies?: number; readers?: Row[]; note?: string;
  fresh?: { replies: number; note: string; readers: Row[] } | null;
  speed?: Record<string, { calls: number; median_seconds: number; max_seconds: number; avg_input_tokens: number; avg_output_tokens: number }>;
  shortlist_checked?: number; shortlist_violations?: number; shortlist_pools?: Record<string, { creators: number; eligible_picks: number }>;
};

const pct = (x?: number | null) => (x == null ? "–" : `${Math.round(x * 100)}%`);

export function Results() {
  const [res, setRes] = useState<Res | null>(null);
  const [arena, setArena] = useState<Record<string, unknown> | null>(null);
  useEffect(() => {
    api.results().then((r) => setRes(r as Res)).catch(() => setRes({ available: false }));
    api.arena().then(setArena).catch(() => setArena(null));
  }, []);
  const answers = (arena?.answers as { label: string; reader: string }[] | undefined) ?? [];
  return (
    <div>
      <Kicker>Measured</Kicker>
      <Head sub="Held-out replies the app never saw while it was built. Our own measurements, not official Arena scores.">Results.</Head>
      {!res ? <p>Loading…</p> : !res.available ? <p>No results measured yet. Run <code>python -m eval.run</code>.</p> : (
        <>
          <p className="m label-s">{res.replies} replies{res.team_replies ? ` · ${res.team_replies} written by the team` : ""} · measured {res.measured_at}</p>
          <ReaderTable rows={res.readers ?? []} />
          <p className="hint">A false confirmation is a deal the reader would confirm although the creator did not accept the current offer version: a conditional yes, a yes to an older version, or a no.</p>
          <Kicker>Shortlist</Kicker>
          <p><strong>{res.shortlist_violations}</strong> hard-rule violations in {res.shortlist_checked} eligible picks, re-checked by separate code
            {res.shortlist_pools && <> ({Object.entries(res.shortlist_pools).map(([k, v]) => `${v.eligible_picks} from ${v.creators} ${k === "kit" ? "kit" : "randomly generated"} creators`).join(", ")})</>}.</p>
          {res.note && <p className="hint">{res.note}</p>}
          <Caught readers={res.readers ?? []} />
          {res.fresh && res.fresh.readers.some((r) => r.n) && (
            <>
              <Kicker>Fresh replies</Kicker>
              <p className="m label-s">{res.fresh.replies} messier replies, written after the last fixes and measured once</p>
              <ReaderTable rows={res.fresh.readers} />
              <p className="hint">{res.fresh.note}</p>
            </>
          )}
          {res.speed && Object.keys(res.speed).length > 0 && (
            <p className="hint">Speed per reply (median, one model call): {Object.entries(res.speed).map(([k, v]) =>
              `${k === "alt" ? "smaller model" : "main model"} ${v.median_seconds}s (slowest ${v.max_seconds}s), about ${v.avg_input_tokens + v.avg_output_tokens} tokens`).join(" · ")}.</p>
          )}
        </>
      )}
      <HowItWorks />
      <Kicker>Arena output</Kicker>
      {answers.length ? (
        <p><code>arena/answers.json</code>: {answers.length} records · {answers.filter((a) => a.reader === "unavailable").length} not read (AI unavailable) · labels: {Object.entries(answers.reduce<Record<string, number>>((m, a) => ({ ...m, [a.label]: (m[a.label] ?? 0) + 1 }), {})).map(([k, v]) => `${k} ${v}`).join(", ")}</p>
      ) : <p>Not generated yet.</p>}
    </div>
  );
}

/** What the code checks changed, worked out from the measured rows. */
function Caught({ readers }: { readers: Row[] }) {
  const ai = readers.find((r) => r.key === "ai_only" && r.n);
  const sys = readers.find((r) => r.key === "system" && r.n);
  if (!ai || !sys) return null;
  const toPerson = sys.n - (sys.acting_alone ?? 0);
  return (
    <div className="caught">
      <Kicker>What the checks change</Kicker>
      <p>The AI alone would have confirmed <strong>{ai.false_confirmations}</strong> deal{ai.false_confirmations === 1 ? "" : "s"} the creator never agreed to.
        With the code checks: <strong>{sys.false_confirmations}</strong>. The price: {toPerson} of {sys.n} replies go to a person instead of being handled alone.
        When Matchpoint acts alone it was right {pct(sys.accuracy_when_acting)} of the time.</p>
      <p className="hint">The first run used checks written beforehand (93% intent right, 0 false confirmations, 71% handled alone).
        We then fixed two general gaps it showed: fees written in words, and refusing exclusivity outright. The numbers above
        include those fixes, so they flatter this set a little. The fresh replies below are the clean test.</p>
    </div>
  );
}

const READ_EXAMPLE = `curl -X POST https://ovo-hack-48-matchpoint.vercel.app/api/read \\
  -H 'content-type: application/json' \\
  -d '{"text": "Love it! Happy to do the three Reels for $3,000.",
       "offer": {"fee_cents": 300000, "deliverables": 3, "usage": "organic",
                 "exclusivity_days": 60, "deadline": "2027-01-15"},
       "reply_version": 1, "current_version": 2}'`;

const READ_ANSWER = `"label": "Yes",
"trust": "needs_human",
"trust_reasons": ["This yes answers version 1; the current offer is version 2."],
"evidence": [{"quote": "Happy to do the three Reels for $3,000.", "start": 9, "end": 48}],
"next_action": "reconfirm_current_version"`;

/** The pipeline, said plainly: the AI proposes, code verifies and decides. */
function HowItWorks() {
  return (
    <div className="how">
      <Kicker>How it works</Kicker>
      <p className="b">The AI proposes. Code checks and decides.</p>
      <ol>
        <li><b>Read.</b> The AI labels the reply (yes, no, counter, question, unclear) and must quote the exact words behind every claim.</li>
        <li><b>Check.</b> Code confirms each quote is really in the message, every number it read appears in the text, and a yes answers the current offer version. Anything that fails goes to a person.</li>
        <li><b>Decide.</b> Code, not the AI, picks who to invite (it checks every possible group against the budget), tests counters against the brand’s private limits, and decides when a deal counts.</li>
        <li><b>Learn.</b> Limits a creator states are saved with the quote and shape their next offer. The manager can correct any reading; corrections are logged.</li>
      </ol>
      <Kicker>Try the API</Kicker>
      <p className="hint">A yes to an old offer version. The AI reads “Yes”; the code check stops it.</p>
      <pre className="code">{READ_EXAMPLE}</pre>
      <pre className="code out">{READ_ANSWER}</pre>
      <p className="hint">Also: <code>POST /api/shortlist</code>, <code>POST /api/lineup</code> (best group for a budget), <code>POST /api/solve</code> (offers that work for both sides).</p>
    </div>
  );
}

function ReaderTable({ rows }: { rows: Row[] }) {
  return (
    <table className="terms">
      <thead><tr><th>Reader</th><th>Intent right</th><th>Acts without a human</th><th>Right when acting alone</th><th>False confirmations</th></tr></thead>
      <tbody>{rows.map((r) => r.n ? (
        <tr key={r.key}><th scope="row">{r.reader}</th><td>{pct(r.intent_accuracy)}</td><td>{pct(r.coverage)} <span className="hint">({r.acting_alone} of {r.n})</span></td>
          <td>{pct(r.accuracy_when_acting)}</td><td><strong>{r.false_confirmations}</strong> <span className="hint">of {r.no_acceptance_cases}</span></td></tr>
      ) : (
        <tr key={r.key}><th scope="row">{r.reader}</th><td colSpan={4} className="hint">Not measured: {r.not_measured}</td></tr>
      ))}</tbody>
    </table>
  );
}
