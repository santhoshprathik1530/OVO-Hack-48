import { useEffect, useState } from "react";
import { api } from "../api";
import { Head, Kicker } from "../components/ui";

type Row = {
  reader: string; key: string; n: number; not_measured?: string; intent_accuracy?: number; coverage?: number; acting_alone?: number;
  accuracy_when_acting?: number | null; false_confirmations?: number; no_acceptance_cases?: number; true_confirmations?: number; acceptance_cases?: number;
};
type Res = {
  available: boolean; measured_at?: string; model?: string | null; replies?: number; team_replies?: number; readers?: Row[]; note?: string;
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
          <table className="terms">
            <thead><tr><th>Reader</th><th>Intent right</th><th>Acts without a human</th><th>Right when acting alone</th><th>False confirmations</th></tr></thead>
            <tbody>{(res.readers ?? []).map((r) => r.n ? (
              <tr key={r.key}><th scope="row">{r.reader}</th><td>{pct(r.intent_accuracy)}</td><td>{pct(r.coverage)} <span className="hint">({r.acting_alone} of {r.n})</span></td>
                <td>{pct(r.accuracy_when_acting)}</td><td><strong>{r.false_confirmations}</strong> <span className="hint">of {r.no_acceptance_cases}</span></td></tr>
            ) : (
              <tr key={r.key}><th scope="row">{r.reader}</th><td colSpan={4} className="hint">Not measured: {r.not_measured}</td></tr>
            ))}</tbody>
          </table>
          <p className="hint">A false confirmation is a deal the reader would confirm although the creator did not accept the current offer version: a conditional yes, a yes to an older version, or a no.</p>
          <Kicker>Shortlist</Kicker>
          <p><strong>{res.shortlist_violations}</strong> hard-rule violations in {res.shortlist_checked} eligible picks, re-checked by separate code
            {res.shortlist_pools && <> ({Object.entries(res.shortlist_pools).map(([k, v]) => `${v.eligible_picks} from ${v.creators} ${k === "kit" ? "kit" : "randomly generated"} creators`).join(", ")})</>}.</p>
          {res.note && <p className="hint">{res.note}</p>}
        </>
      )}
      <Kicker>Arena output</Kicker>
      {answers.length ? (
        <p><code>arena/answers.json</code>: {answers.length} records · {answers.filter((a) => a.reader === "unavailable").length} not read (AI unavailable) · labels: {Object.entries(answers.reduce<Record<string, number>>((m, a) => ({ ...m, [a.label]: (m[a.label] ?? 0) + 1 }), {})).map(([k, v]) => `${k} ${v}`).join(", ")}</p>
      ) : <p>Not generated yet.</p>}
    </div>
  );
}
