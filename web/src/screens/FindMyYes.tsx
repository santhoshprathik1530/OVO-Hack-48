import { useEffect, useState } from "react";
import { api } from "../api";
import { crossedReply, limitsOf, useApp } from "../store";
import { campaignTotals } from "../campaign";
import type { Option, SolveResult, Terms } from "../types";
import { TERM_ROWS, money, termValue, toCents, toInt } from "../format";
import { Arrow, Btn, Private, useMask } from "../components/ui";

function TermsList({ t, changed = [], format }: { t: Terms; changed?: string[]; format: string }) {
  return (
    <dl className="tl">
      {TERM_ROWS.map((r) => (
        <div key={r.key} className={changed.includes(r.key) ? "chg" : ""}>
          <dt className="m">{r.label}</dt><dd>{termValue(t, r.key, format)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Brand's private limits for this negotiation: edit, then Update offers. */
function LimitsBox({ open, onToggle }: { open: boolean; onToggle: (o: boolean) => void }) {
  const { s, brief, patch } = useApp();
  const limits = s.limits ?? (brief ? limitsOf(brief) : null);
  const [ceil, setCeil] = useState(""), [minN, setMinN] = useState(""), [minX, setMinX] = useState("");
  const load = () => {
    setCeil(limits?.ceiling_cents != null ? String(limits.ceiling_cents / 100) : "");
    setMinN(limits?.min_deliverables != null ? String(limits.min_deliverables) : "");
    setMinX(limits?.min_exclusivity_days != null ? String(limits.min_exclusivity_days) : "");
  };
  useEffect(load, [limits?.ceiling_cents, limits?.min_deliverables, limits?.min_exclusivity_days]);
  if (!brief || !limits) return null;
  const dirty = toCents(ceil) !== limits.ceiling_cents || toInt(minN) !== limits.min_deliverables || toInt(minX) !== limits.min_exclusivity_days;
  const apply = () => patch({ limits: { ...limits, ceiling_cents: toCents(ceil), min_deliverables: toInt(minN), min_exclusivity_days: toInt(minX) } });
  const changed = JSON.stringify(limits) !== JSON.stringify(limitsOf(brief));
  const step = (v: string, set: (x: string) => void, by: number) => set(String(Math.max(0, (Number(v) || 0) + by)));
  const pm = (v: string, set: (x: string) => void, by: number, what: string) => ({
    minus: <button type="button" className="step-btn" aria-label={`Lower ${what}`} onClick={() => step(v, set, -by)}>−</button>,
    plus: <button type="button" className="step-btn" aria-label={`Raise ${what}`} onClick={() => step(v, set, by)}>+</button> });
  const f = pm(ceil, setCeil, 100, "max fee"), n = pm(minN, setMinN, 1, `minimum ${brief.format}s`), x = pm(minX, setMinX, 15, "minimum exclusivity");
  return (
    <details className="limits" open={open} onToggle={(e) => onToggle(e.currentTarget.open)}>
      <summary><span className="b">Brand’s limits</span> <span className="m">{changed ? "changed for this deal · " : ""}private · edit to see other offers</span></summary>
      <div className="limits-in">
        <label className="field"><span className="m">Max fee per creator</span>
          <span className="stepped">{f.minus}<Private who="Brand only"><span className="num-in"><span className="affix">$</span>
            <input aria-label="Max fee per creator" inputMode="decimal" value={s.screenShare ? "" : ceil} onChange={(e) => setCeil(e.target.value)} onKeyDown={(e) => e.key === "Enter" && apply()} /></span></Private>{f.plus}</span></label>
        <label className="field"><span className="m">Min. {brief.format}s</span>
          <span className="stepped">{n.minus}<span className="num-in"><input aria-label={`Minimum ${brief.format}s`} inputMode="numeric" value={minN} onChange={(e) => setMinN(e.target.value)} onKeyDown={(e) => e.key === "Enter" && apply()} /></span>{n.plus}</span></label>
        <label className="field"><span className="m">Min. exclusivity</span>
          <span className="stepped">{x.minus}<span className="num-in"><input aria-label="Minimum exclusivity days" inputMode="numeric" value={minX} onChange={(e) => setMinX(e.target.value)} onKeyDown={(e) => e.key === "Enter" && apply()} /><span className="affix">days</span></span>{x.plus}</span></label>
        <div className="row">
          <Btn kind="k" disabled={!dirty} onClick={apply}>Update offers <Arrow /></Btn>
          {changed && <button className="link m" onClick={() => patch({ limits: limitsOf(brief) })}>Back to the brief’s limits</button>}
        </div>
      </div>
    </details>
  );
}

/** The offers that work for both sides, side by side; choose one, check the drafted message, send. */
export function Offers() {
  const { s, brief, creator, current, run, patch, setDeal } = useApp();
  const [res, setRes] = useState<SolveResult | null>(null);
  const cid = s.creatorId;
  const c = creator(cid);
  const cur = current(cid);
  const saved = s.readings[cid];
  const limits = s.limits ?? (brief ? limitsOf(brief) : null);
  // Solve against the version the reply answered, even after a revision is sent.
  const answered = s.deals[cid]?.deal.versions.find((v) => v.version === saved?.replyVersion);
  const base = answered ? { version: answered.version, terms: answered.terms } : cur;

  const [solveErr, setSolveErr] = useState(false);
  const [limitsOpen, setLimitsOpen] = useState(false);
  useEffect(() => { if (res?.no_deal) setLimitsOpen(true); }, [res?.no_deal]);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!brief || !saved || !base || !c || !limits) return;
    let live = true; // ignore answers to limits that have since changed
    const call = () => api.solve(base!.terms, { ...brief.limits, ...limits }, saved.reading,
      { max_exclusivity_days: c.max_exclusivity_days, usage_ok: c.usage_ok }, "fewest", brief.format, c.name.split(" ")[0]);
    const t = setTimeout(() => {
      call().catch(() => new Promise((r) => setTimeout(r, 600)).then(call))  // one quiet retry
        .then((r) => { if (live) { setRes(r); setSolveErr(false); } })
        .catch(() => { if (live) setSolveErr(true); });  // keep the last result on screen
    }, 60);
    return () => { live = false; clearTimeout(t); };
  }, [brief, saved, base?.version, c, limits?.ceiling_cents, limits?.min_deliverables, limits?.min_exclusivity_days, attempt]);

  const mask = useMask([base?.terms.fee_cents, ...(saved?.reading.packages.map((p) => p.terms.fee_cents) ?? []), ...(res?.options.map((o) => o.terms.fee_cents) ?? [])]);
  if (!brief || !c || !limits || !cur || !base || !saved) return null;
  const first = c.name.split(" ")[0];
  const deal = s.deals[cid];
  const draft = s.drafts[cid];
  const chosen = s.chosen[cid];
  const r = saved.reading;

  async function choose(o: Option) {
    await run("Drafting the message", async () => {
      const d = await api.draft("counter", brief!, c!, o.terms, r.questions);
      patch((p) => ({ chosen: { ...p.chosen, [cid]: o.terms }, drafts: { ...p.drafts, [cid]: d } }));
    });
  }

  async function approve() {
    if (!chosen) return;
    await run("Sending (simulated)", async () => {
      let d = await api.deal("draft", { deal: deal.deal, terms: chosen });
      d = await api.deal("approve", { deal: d.deal });
      setDeal(cid, d);
      const over = briefMax !== null && chosen.fee_cents !== null ? chosen.fee_cents - briefMax : 0;
      const total = tot.agreed + tot.talks - (tot.keep[cid] ?? 0) + (chosen.fee_cents ?? 0);
      if (over > 0) patch((p) => ({ approvals: [...p.approvals, { id: `ap_${Date.now()}`, creator_id: cid, kind: "notice", amount_cents: over, status: "noted",
        text: `${c!.name}’s offer v${d.deal.versions.length} is ${money(chosen.fee_cents)}, ${money(over)} over your ${money(briefMax)} per-creator max. The campaign total is ${money(total)}${tot.budget !== null ? `, inside your ${money(tot.budget)} budget` : ""}.` }] }));
      patch((p) => ({ log: [...p.log, `Version ${d.deal.versions.length} sent to ${c!.name} (simulated). Awaiting the creator’s confirmation.`],
                      inbox: d.deal.versions.length === 2 && p.kit ? [...p.inbox, ...crossedReply(p.kit, cid, p.inbox)] : p.inbox }));
    });
  }

  function askBrand(amount: number) {
    patch((p) => ({ approvals: [...p.approvals.filter((a) => a.status !== "open"), {
      id: `ap_${Date.now()}`, creator_id: cid, kind: "raise_ceiling", amount_cents: amount, status: "open",
      text: `Raise the budget for ${c!.name} by ${money(amount)}.` }] }));
  }

  const pending = deal?.deal.status === "awaiting_creator" && deal.deal.versions.length > 1;
  const sentVersion = deal?.deal.versions[deal.deal.versions.length - 1];
  const rec = res?.options.find((o) => o.id === res.recommended && o.feasible) ?? null;
  const others = res?.options.filter((o) => o !== rec) ?? [];
  const workable = rec ? [rec, ...others.filter((o) => o.feasible)] : [];
  const unworkable = res?.no_deal ? others : others.filter((o) => !o.feasible);
  const isChosen = (o: Option) => !!chosen && JSON.stringify(chosen) === JSON.stringify(o.terms);
  const tot = campaignTotals(s, brief);
  const briefMax = brief.limits.ceiling_cents;
  const totalWith = (o: Option) => tot.agreed + tot.talks - (tot.keep[cid] ?? 0) + (o.terms.fee_cents ?? 0);
  const overMax = (o: Option) => (briefMax !== null && o.terms.fee_cents !== null && o.terms.fee_cents > briefMax ? o.terms.fee_cents - briefMax : 0);
  const overBudget = (o: Option) => (tot.budget !== null ? Math.max(0, totalWith(o) - tot.budget) : 0);

  const card = (o: Option, best = false) => (
    <article key={o.id} className={`pkg ${o.feasible ? "ok" : "no"} ${best ? "rec top" : ""} ${isChosen(o) ? "chosen" : ""}`}>
      <header>
        <p className="b">{o.name}.</p>
        <span className="tag src">{o.source === "creator" ? `${first}’s option` : "Our suggestion"}</span>
        {best && <span className="tag rec">Best fit</span>}
        {isChosen(o) && <span className="tag chosen">Chosen ✓</span>}
      </header>
      <TermsList t={o.terms} changed={o.changed} format={brief.format} />
      <p className="sum">{o.feasible ? "✓ Works for the brand." : "✗ Doesn’t work."} {mask(o.summary)}.</p>
      {(o.notes ?? []).map((n) => <p key={n} className="note-adj">{n}</p>)}
      {o.feasible && o.headroom_cents !== null && !overMax(o) && <p className="m">Under the brand’s max by: <Private who="Brand only">{money(o.headroom_cents)}</Private></p>}
      {o.feasible && tot.budget !== null && o.terms.fee_cents !== null && (
        <p className="m campline">Campaign: <Private who="Brand only" quiet>{money(tot.agreed + tot.talks - (tot.keep[cid] ?? 0) + o.terms.fee_cents)}</Private> of <Private who="Brand only" quiet>{money(tot.budget)}</Private></p>
      )}
      {o.feasible && overMax(o) > 0 && !overBudget(o) && (
        <p className="note-adj">{money(overMax(o))} over {brief.brand}’s per-creator max of <Private who="Brand only" quiet>{money(briefMax)}</Private>, but the campaign stays inside its budget{tot.budget !== null ? <> of <Private who="Brand only" quiet>{money(tot.budget)}</Private></> : null}. {brief.brand} will be told when you send it.</p>
      )}
      {o.feasible && overBudget(o) > 0 && <p className="viol">Goes over the campaign budget by {money(overBudget(o))}. Lower the fee, or ask {brief.brand} to raise the budget.</p>}
      {o.violations.map((v) => <p key={v} className="viol">{mask(v)}</p>)}
      {o.unknowns.map((v) => <p key={v} className="hint">{v}</p>)}
      {o.feasible && !overBudget(o) && !isChosen(o) && !pending && <Btn kind={best ? "r" : "o"} onClick={() => choose(o)}>Choose {o.name} <Arrow /></Btn>}
    </article>
  );

  const message = draft && chosen && (
    <div className={`draft ${draft.blocked ? "blocked" : ""}`}>
      <p className="m">Message to {first} (draft)</p>
      <p className="dtext">{draft.text}</p>
      {draft.unanswered.length > 0 && <p className="hint">Needs the brand: {draft.unanswered.join("; ")}</p>}
      {draft.blocked ? <p className="hint err">{draft.block_reasons.join(" ")}</p> : pending && JSON.stringify(sentVersion?.terms) === JSON.stringify(chosen) ? (
        <div className="pending">
          <p className="status st-awaiting_creator">{deal.label}</p>
          <p>Nothing is agreed until {first} accepts v{sentVersion?.version}.</p>
          <button className="btn o" onClick={() => patch({ role: "creator", me: cid })}>View as {first} <Arrow /></button>
        </div>
      ) : (
        <Btn kind="r" onClick={approve}>Send offer v{(cur.version ?? 1) + 1} to {first} <Arrow /></Btn>
      )}
    </div>
  );

  return (
    <div className="offers" aria-live="polite">
      {solveErr && (
        <div className="notice warn" role="alert">
          <span>Couldn’t update the offers{res ? "; showing the last result" : ""}.</span>
          <button className="btn o sm" onClick={() => setAttempt((n) => n + 1)}>Retry</button>
        </div>
      )}
      {res && !res.no_deal && rec && (
        <>
          <p className="m label-s">Offers that work for both sides ({workable.length})</p>
          <p className="explain">{mask(res.explanation)}</p>
          <div className="pkgs">{workable.map((o) => card(o, o === rec))}</div>
          {workable.some((o) => isChosen(o) && !overBudget(o)) && message}
        </>
      )}
      {res?.no_deal && (
        <div className="nodeal">
          <p className="m label-s">No offer works yet</p>
          <p className="explain bad">{mask(res.explanation)}</p>
          {res.suggestions.length > 0 && <p className="m label-s">Ways to get to yes</p>}
          <ul className="sugg">
            {res.suggestions.map((g) => (
              <li key={g.text}>
                <span className={`tag who-${g.who_decides}`}>{g.who_decides === "brand" ? "Brand decides" : g.who_decides === "creator" ? `${first} decides` : "You decide"}</span> {mask(g.text)}
                {g.who_decides === "brand" && g.text.includes("raise the budget") && (() => {
                  const m = g.text.match(/\$([\d,]+)/);
                  const amt = m ? Number(m[1].replaceAll(",", "")) * 100 : 0;
                  return <button className="btn o sm" onClick={() => askBrand(amt)}>Ask brand</button>;
                })()}
              </li>
            ))}
          </ul>
          {s.approvals.some((a) => a.status === "open") && <p className="hint">Request sent to the brand. View as Halden Athletic to answer it.</p>}
        </div>
      )}
      {unworkable.length > 0 && (
        <div className="others">
          <p className="m label-s">{res?.no_deal ? `${first}’s options and why they don’t work` : `Options that don’t work (${unworkable.length})`}</p>
          <div className="pkgs">{unworkable.map((o) => card(o))}</div>
        </div>
      )}
      {!pending && <LimitsBox open={limitsOpen} onToggle={setLimitsOpen} />}
    </div>
  );
}
