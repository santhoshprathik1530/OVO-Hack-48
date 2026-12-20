import { useEffect, useState } from "react";
import { api } from "../api";
import { crossedReply, limitsOf, useApp } from "../store";
import { campaignTotals } from "../campaign";
import type { Option, Preference, SolveResult, Terms } from "../types";
import { TERM_ROWS, money, termValue, toCents, toInt } from "../format";
import { Arrow, Btn, Head, Kicker, Private, useMask } from "../components/ui";
import { DealDone } from "../components/guide";

function Stepper({ value, onChange, label, suffix, step = 1 }: { value: number | null; onChange: (v: number | null) => void; label: string; suffix?: string; step?: number }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button aria-label={`Decrease ${label}`} onClick={() => onChange(Math.max(0, (value ?? 0) - step))}>−</button>
      <input aria-label={label} value={value ?? ""} placeholder="?" inputMode="numeric" onChange={(e) => onChange(toInt(e.target.value))} />
      <button aria-label={`Increase ${label}`} onClick={() => onChange((value ?? 0) + step)}>+</button>
      {suffix && <span className="m">{suffix}</span>}
    </div>
  );
}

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

export function FindMyYes() {
  const { s, brief, creator, current, run, patch, go, setDeal } = useApp();
  const [res, setRes] = useState<SolveResult | null>(null);
  const [ceilTxt, setCeilTxt] = useState("");
  const cid = s.creatorId;
  const c = creator(cid);
  const cur = current(cid);
  const saved = s.readings[cid];
  const limits = s.limits ?? (brief ? limitsOf(brief) : null);
  // Solve against the version the reply answered, even after a revision is sent.
  const answered = s.deals[cid]?.deal.versions.find((v) => v.version === saved?.replyVersion);
  const base = answered ? { version: answered.version, terms: answered.terms } : cur;

  useEffect(() => setCeilTxt(limits?.ceiling_cents != null ? String(limits.ceiling_cents / 100) : ""), [limits?.ceiling_cents]);

  const [solveErr, setSolveErr] = useState(false);
  const [whatIf, setWhatIf] = useState(false);
  useEffect(() => { if (res?.no_deal) setWhatIf(true); }, [res?.no_deal]);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!brief || !saved || !base || !c || !limits) return;
    let live = true; // ignore answers to limits that have since changed
    const call = () => api.solve(base!.terms, { ...brief.limits, ...limits }, saved.reading,
      { max_exclusivity_days: c.max_exclusivity_days, usage_ok: c.usage_ok }, s.preference, brief.format, c.name.split(" ")[0]);
    const t = setTimeout(() => {
      call().catch(() => new Promise((r) => setTimeout(r, 600)).then(call))  // one quiet retry
        .then((r) => { if (live) { setRes(r); setSolveErr(false); } })
        .catch(() => { if (live) setSolveErr(true); });  // keep the last result on screen
    }, 60);
    return () => { live = false; clearTimeout(t); };
  }, [brief, saved, base?.version, c, limits?.ceiling_cents, limits?.min_deliverables, limits?.min_exclusivity_days, s.preference, attempt]);

  const mask = useMask([base?.terms.fee_cents, ...(saved?.reading.packages.map((p) => p.terms.fee_cents) ?? []), ...(res?.options.map((o) => o.terms.fee_cents) ?? [])]);
  if (!brief || !c || !limits) return null;
  const first = c.name.split(" ")[0];
  const deal = s.deals[cid];
  const draft = s.drafts[cid];
  const chosen = s.chosen[cid];
  const setLimits = (p: Partial<typeof limits>) => patch({ limits: { ...limits, ...p } });

  if (!cur || !base || !saved || saved.reading.label !== "Counteroffer") {
    const agreed = deal?.deal.status === "confirmed";
    return (
      <div className="screen yes">
        <section className="col wide empty">
          <Kicker>Negotiate</Kicker>
          {agreed ? (
            <>
              <Head sub={`${first} accepted the offer as it was, so there is nothing to negotiate.`}>{c.name}.</Head>
              <DealDone deal={deal.deal} format={brief.format} who={first} manager />
            </>
          ) : (
            <>
              <Head sub={!deal ? "Send the offer from the shortlist first." : `Read ${first}’s reply first. Negotiate opens when ${first} counters.`}>Nothing to negotiate yet.</Head>
              <Btn kind="k" onClick={() => go(!deal ? "brief" : "reply")}>{!deal ? "Go to shortlist" : "Go to replies"} <Arrow /></Btn>
            </>
          )}
        </section>
      </div>
    );
  }
  const r = saved.reading;

  async function choose(o: Option) {
    await run("Drafting the revised offer", async () => {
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
  const confirmed = deal?.deal.status === "confirmed";
  const tot = campaignTotals(s, brief);

  const card = (o: Option, big = false) => (
    <article key={o.id} className={`pkg ${o.feasible ? "ok" : "no"} ${big ? "rec top" : ""} ${isChosen(o) ? "chosen" : ""}`}>
      <header>
        <p className="b">{o.name}.</p>
        <span className="tag src">{o.source === "creator" ? `${first}’s option` : "Our suggestion"}</span>
        {big && <span className="tag rec">Best fit</span>}
        {isChosen(o) && <span className="tag chosen">Chosen ✓</span>}
      </header>
      <TermsList t={o.terms} changed={o.changed} format={brief.format} />
      <p className="sum">{o.feasible ? "✓ Works for the brand." : "✗ Doesn’t work."} {mask(o.summary)}.</p>
      {o.feasible && o.headroom_cents !== null && <p className="m">Under budget by: <Private who="Brand only">{money(o.headroom_cents)}</Private></p>}
      {o.feasible && tot.budget !== null && o.terms.fee_cents !== null && (
        <p className="m campline">Campaign: <Private who="Brand only" quiet>{money(tot.agreed + tot.talks - (tot.keep[cid] ?? 0) + o.terms.fee_cents)}</Private> of <Private who="Brand only" quiet>{money(tot.budget)}</Private></p>
      )}
      {o.violations.map((v) => <p key={v} className="viol">{mask(v)}</p>)}
      {o.unknowns.map((v) => <p key={v} className="hint">{v}</p>)}
      {o.feasible && !confirmed && !isChosen(o) && <Btn kind={big ? "r" : "o"} onClick={() => choose(o)}>Choose {o.name} <Arrow /></Btn>}
    </article>
  );

  const message = draft && chosen && !confirmed && (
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
    <div className="screen yes">
      <section className="col">
        <Kicker>Negotiate</Kicker>
        <Head sub={`What ${first} asked for, and our offer.`}>{c.name}.</Head>
        <div className="conds">
          <p className="m label-s">{first} asked for</p>
          <ul>
            {r.packages.map((p, i) => <li key={i}><strong>Option {String.fromCharCode(65 + i)}:</strong> “{p.evidence.map((e) => e.quote).join(" … ")}”</li>)}
            {r.creator_max_exclusivity_days !== null && <li><strong>Exclusivity:</strong> max {r.creator_max_exclusivity_days} days</li>}
            {r.questions.map((q) => <li key={q.text}><strong>Question:</strong> “{q.text}”</li>)}
          </ul>
        </div>
        <div className="orig">
          <p className="m label-s">Our offer (v{base.version})</p>
          <TermsList t={base.terms} format={brief.format} />
        </div>

        <details className="whatif" open={whatIf} onToggle={(e) => setWhatIf(e.currentTarget.open)}>
          <summary><span className="b">What if…?</span> <span className="m">Change the brand’s limits</span></summary>
          <div className="controls">
            <label className="field">
              <span className="m">Brand’s max budget</span>
              <Private who="Brand only">
                <span className="num-in"><span className="affix">$</span>
                  <input aria-label="Budget ceiling" inputMode="decimal" value={s.screenShare ? "" : ceilTxt} onChange={(e) => setCeilTxt(e.target.value)}
                         onBlur={() => setLimits({ ceiling_cents: toCents(ceilTxt) })} onKeyDown={(e) => e.key === "Enter" && setLimits({ ceiling_cents: toCents(ceilTxt) })} />
                </span>
              </Private>
            </label>
            <label className="field"><span className="m">Brand’s min. {brief.format}s</span>
              <Stepper label={`Minimum ${brief.format}s`} value={limits.min_deliverables} onChange={(v) => setLimits({ min_deliverables: v })} /></label>
            <label className="field"><span className="m">Brand’s min. exclusivity</span>
              <Stepper label="Minimum exclusivity" step={15} suffix="days" value={limits.min_exclusivity_days} onChange={(v) => setLimits({ min_exclusivity_days: v })} /></label>
            <div className="field">
              <span className="m">Prioritise</span>
              <div className="seg" role="radiogroup" aria-label="What to prioritise">
                {([["fewest", "Fewest changes"], ["budget", "Lowest cost"], ["scope", `Most ${brief.format}s`]] as [Preference, string][]).map(([k, t]) => (
                  <button key={k} role="radio" aria-checked={s.preference === k} className={s.preference === k ? "on" : ""} onClick={() => patch({ preference: k })}>{t}</button>
                ))}
              </div>
            </div>
            <button className="link m" onClick={() => patch({ limits: limitsOf(brief) })}>Reset limits</button>
          </div>
        </details>
      </section>

      <section className="col wide" aria-live="polite">
        {solveErr && (
          <div className="notice warn" role="alert">
            <span>Couldn’t update the options{res ? "; showing the last result" : ""}.</span>
            <button className="btn o sm" onClick={() => setAttempt((n) => n + 1)}>Retry</button>
          </div>
        )}
        {confirmed && <DealDone deal={deal.deal} format={brief.format} who={first} manager />}

        {!confirmed && res && !res.no_deal && rec && (
          <>
            <p className="m label-s">Offers that work for both sides ({workable.length})</p>
            <p className="explain">{mask(res.explanation)}</p>
            <div className="pkgs">{workable.map((o) => card(o, o === rec))}</div>
            {workable.some(isChosen) && message}
          </>
        )}

        {!confirmed && res?.no_deal && (
          <div className="nodeal">
            <p className="m label-s">No option works yet</p>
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

        {!confirmed && unworkable.length > 0 && (
          <div className="others">
            <p className="m label-s">{res?.no_deal ? `${first}’s options and why they don’t work` : `Options that don’t work (${unworkable.length})`}</p>
            <div className="pkgs">{unworkable.map((o) => card(o))}</div>
          </div>
        )}
      </section>
    </div>
  );
}
