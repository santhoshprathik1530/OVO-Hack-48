import { useEffect, useState } from "react";
import { api } from "../api";
import { limitsOf, useApp } from "../store";
import type { Option, Preference, SolveResult, Terms } from "../types";
import { TERM_ROWS, money, termValue, toCents, toInt } from "../format";
import { Arrow, Btn, Head, Kicker, Private, useMask } from "../components/ui";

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
  if (!brief || !c || !cur || !base || !limits) return null;
  const first = c.name.split(" ")[0];
  const deal = s.deals[cid];
  const draft = s.drafts[cid];
  const chosen = s.chosen[cid];
  const setLimits = (p: Partial<typeof limits>) => patch({ limits: { ...limits, ...p } });

  if (!saved || saved.reading.label !== "Counteroffer") {
    return (
      <div className="screen yes">
        <section className="col wide empty">
          <Kicker n="03">Find My Yes</Kicker>
          <Head sub={`Read a counteroffer from ${first} first. Find My Yes compares the original offer with the creator's conditions.`}>Nothing to solve yet.</Head>
          <Btn kind="k" onClick={() => go("reply")}>Go to the reply <Arrow /></Btn>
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
      patch((p) => ({ log: [...p.log, `Version ${d.deal.versions.length} sent to ${c!.name} (simulated). Awaiting the creator’s confirmation.`] }));
    });
  }

  function askBrand(amount: number) {
    patch((p) => ({ approvals: [...p.approvals.filter((a) => a.status !== "open"), {
      id: `ap_${Date.now()}`, creator_id: cid, kind: "raise_ceiling", amount_cents: amount, status: "open",
      text: `Raise the ceiling for ${c!.name} by ${money(amount)} to accept the stated package.` }] }));
  }

  const pending = deal?.deal.status === "awaiting_creator" && deal.deal.versions.length > 1;
  const sentVersion = deal?.deal.versions[deal.deal.versions.length - 1];

  return (
    <div className="screen yes">
      <section className="col">
        <Kicker n="03">Find My Yes</Kicker>
        <Head sub="Edit a limit and every package is rechecked at once.">What would make this a yes?</Head>
        <div className="controls">
          <label className="field">
            <span className="m">Budget ceiling per creator</span>
            <Private who="Brand only">
              <span className="num-in"><span className="affix">$</span>
                <input aria-label="Budget ceiling" inputMode="decimal" value={s.screenShare ? "" : ceilTxt} onChange={(e) => setCeilTxt(e.target.value)}
                       onBlur={() => setLimits({ ceiling_cents: toCents(ceilTxt) })} onKeyDown={(e) => e.key === "Enter" && setLimits({ ceiling_cents: toCents(ceilTxt) })} />
              </span>
            </Private>
          </label>
          <label className="field"><span className="m">Minimum {brief.format}s</span>
            <Stepper label={`Minimum ${brief.format}s`} value={limits.min_deliverables} onChange={(v) => setLimits({ min_deliverables: v })} /></label>
          <label className="field"><span className="m">Minimum exclusivity</span>
            <Stepper label="Minimum exclusivity" step={15} suffix="days" value={limits.min_exclusivity_days} onChange={(v) => setLimits({ min_exclusivity_days: v })} /></label>
          <div className="field">
            <span className="m">Preserve</span>
            <div className="seg" role="radiogroup" aria-label="What to preserve">
              {([["fewest", "Fewest changes"], ["budget", "Budget"], ["scope", "Scope"]] as [Preference, string][]).map(([k, t]) => (
                <button key={k} role="radio" aria-checked={s.preference === k} className={s.preference === k ? "on" : ""} onClick={() => patch({ preference: k })}>{t}</button>
              ))}
            </div>
          </div>
          <button className="link m" onClick={() => patch({ limits: limitsOf(brief) })}>Restore the brief's limits</button>
        </div>

        <div className="orig">
          <p className="m label-s">Original offer · version {base.version}</p>
          <TermsList t={base.terms} format={brief.format} />
        </div>
        <div className="conds">
          <p className="m label-s">{first}’s conditions · creator-stated</p>
          <ul>
            {r.packages.map((p, i) => <li key={i}><strong>Package {String.fromCharCode(65 + i)}:</strong> “{p.evidence.map((e) => e.quote).join(" … ")}”</li>)}
            {r.creator_max_exclusivity_days !== null && <li><strong>Exclusivity:</strong> at most {r.creator_max_exclusivity_days} days</li>}
            {r.questions.map((q) => <li key={q.text}><strong>Asks:</strong> “{q.text}”</li>)}
          </ul>
        </div>
      </section>

      <section className="col wide" aria-live="polite">
        {solveErr && (
          <div className="notice warn" role="alert">
            <span>Couldn’t recheck the packages{res ? "; showing the last result" : ""}.</span>
            <button className="btn o sm" onClick={() => setAttempt((n) => n + 1)}>Retry</button>
          </div>
        )}
        {res && <p className={`explain ${res.no_deal ? "bad" : ""}`}>{mask(res.explanation)}</p>}
        <div className="pkgs">
          {res?.options.map((o) => (
            <article key={o.id} className={`pkg ${o.feasible ? "ok" : "no"} ${res.recommended === o.id ? "rec" : ""} ${chosen && JSON.stringify(chosen) === JSON.stringify(o.terms) ? "chosen" : ""}`}>
              <header>
                <p className="b">{o.name}.</p>
                <span className="tag src">{o.source === "creator" ? `Stated by ${first}` : "System suggestion"}</span>
                {res.recommended === o.id && <span className="tag rec">Recommended</span>}
              </header>
              <TermsList t={o.terms} changed={o.changed} format={brief.format} />
              <p className="sum">{o.feasible ? "✓ Works for both sides." : "✗ Doesn't fit."} {mask(o.summary)}.</p>
              {o.feasible && o.headroom_cents !== null && <p className="m">Headroom: <Private who="Brand only">{money(o.headroom_cents)}</Private></p>}
              {o.violations.map((v) => <p key={v} className="viol">{mask(v)}</p>)}
              {o.unknowns.map((v) => <p key={v} className="hint">{v}</p>)}
              <p className="m">{o.changed.length} changed: {o.changed.map((k) => TERM_ROWS.find((t) => t.key === k)?.label.toLowerCase()).join(", ")}</p>
              {o.feasible && <Btn kind={res.recommended === o.id ? "k" : "o"} onClick={() => choose(o)}>Use {o.name} <Arrow /></Btn>}
            </article>
          ))}
        </div>

        {res?.no_deal && (
          <div className="nodeal">
            <p className="m label-s">No feasible package</p>
            <ul>{res.conflicts.map((x) => <li key={x}>{mask(x)}</li>)}</ul>
            {res.suggestions.length > 0 && <p className="m label-s">Possible ways forward · not offered by {first}</p>}
            <ul className="sugg">
              {res.suggestions.map((g) => (
                <li key={g.text}>
                  <span className={`tag who-${g.who_decides}`}>{g.who_decides === "brand" ? "Brand decides" : g.who_decides === "creator" ? `${first} decides` : "You decide"}</span> {mask(g.text)}
                  {g.who_decides === "brand" && g.text.includes("raise the ceiling") && (() => {
                    const m = g.text.match(/\$([\d,]+)/);
                    const amt = m ? Number(m[1].replaceAll(",", "")) * 100 : 0;
                    return <button className="btn o sm" onClick={() => askBrand(amt)}>Ask the brand (simulated)</button>;
                  })()}
                </li>
              ))}
            </ul>
            {s.approvals.some((a) => a.status === "open") && <p className="hint">Approval request open: switch to the brand profile to answer it.</p>}
          </div>
        )}

        {draft && chosen && (
          <div className={`draft ${draft.blocked ? "blocked" : ""}`}>
            <p className="m">Draft for your review · checked for private numbers</p>
            <p className="dtext">{draft.text}</p>
            {draft.unanswered.length > 0 && <p className="hint">Needs the brand: {draft.unanswered.join("; ")}</p>}
            {draft.blocked ? <p className="hint err">{draft.block_reasons.join(" ")}</p> : pending && JSON.stringify(sentVersion?.terms) === JSON.stringify(chosen) ? (
              <div className="pending">
                <p className="status st-awaiting_creator">{deal.label}</p>
                <p>Version {sentVersion?.version} stays pending until {first} explicitly accepts that exact version.</p>
                <button className="btn o" onClick={() => patch({ role: "creator" })}>See what {first} receives <Arrow /></button>
              </div>
            ) : (
              <Btn kind="r" onClick={approve}>Approve &amp; send version {(cur.version ?? 1) + 1} (simulated) <Arrow /></Btn>
            )}
          </div>
        )}
        {deal?.deal.status === "confirmed" && <p className="status st-confirmed big">{deal.label}. {first} accepted this exact version.</p>}
      </section>
    </div>
  );
}
