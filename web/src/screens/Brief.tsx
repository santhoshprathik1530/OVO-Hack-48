import { useEffect, useState } from "react";
import { api } from "../api";
import { limitsOf, useApp } from "../store";
import type { Brief, Shortlist, Usage } from "../types";
import { date, followers, money, pad, toCents, toInt } from "../format";
import { Arrow, Btn, Field, Head, Kicker, Private } from "../components/ui";

function NumIn({ value, onChange, prefix, suffix, label }: { value: number | null; onChange: (v: number | null) => void; prefix?: string; suffix?: string; label: string }) {
  const [txt, setTxt] = useState(value === null ? "" : String(value));
  useEffect(() => setTxt(value === null ? "" : String(value)), [value]);
  return (
    <span className="num-in">
      {prefix && <span className="affix">{prefix}</span>}
      <input aria-label={label} inputMode="decimal" value={txt} placeholder="Unknown"
             onChange={(e) => setTxt(e.target.value)} onBlur={() => onChange(prefix === "$" ? toCents(txt) : toInt(txt))} />
      {suffix && <span className="affix">{suffix}</span>}
    </span>
  );
}

export function BriefEditor({ brief, onChange, audience }: { brief: Brief; onChange: (b: Brief) => void; audience: "manager" | "brand" }) {
  const o = brief.offer, l = brief.limits;
  const setO = (k: keyof typeof o, v: unknown) => onChange({ ...brief, offer: { ...o, [k]: v } });
  const setL = (k: keyof typeof l, v: unknown) => onChange({ ...brief, limits: { ...l, [k]: v } });
  const toDollars = (c: number | null) => (c === null ? null : c / 100);
  return (
    <div className="brief-ed">
      <fieldset>
        <legend className="m">Opening offer · shared with creators</legend>
        <div className="grid2">
          <Field label="Proposed fee (per creator)"><NumIn label="Proposed fee" prefix="$" value={toDollars(o.fee_cents)} onChange={(v) => setO("fee_cents", v)} /></Field>
          <Field label={`${brief.format}s`}><NumIn label="Deliverables" value={o.deliverables} onChange={(v) => setO("deliverables", v)} suffix={brief.format + "s"} /></Field>
          <Field label="Usage rights">
            <select value={o.usage ?? ""} onChange={(e) => setO("usage", (e.target.value || null) as Usage | null)}>
              <option value="">Unknown</option><option value="organic">Organic only</option><option value="paid">Paid usage</option>
            </select>
          </Field>
          <Field label="Exclusivity"><NumIn label="Exclusivity days" value={o.exclusivity_days} onChange={(v) => setO("exclusivity_days", v)} suffix="days" /></Field>
          <Field label="Delivery by"><input type="date" value={o.deadline ?? ""} onChange={(e) => setO("deadline", e.target.value || null)} /></Field>
        </div>
      </fieldset>
      <fieldset className="priv">
        <legend className="m">Approved limits · <Private who="Brand only">never sent to creators</Private></legend>
        <div className="grid2">
          <Field label="Ceiling per creator" hint="Not the campaign total">
            {audience === "manager" ? <Private who="Brand only"><NumIn label="Ceiling" prefix="$" value={toDollars(l.ceiling_cents)} onChange={(v) => setL("ceiling_cents", v)} /></Private>
              : <NumIn label="Ceiling" prefix="$" value={toDollars(l.ceiling_cents)} onChange={(v) => setL("ceiling_cents", v)} />}
          </Field>
          <Field label={`Minimum ${brief.format}s`}><NumIn label="Minimum deliverables" value={l.min_deliverables} onChange={(v) => setL("min_deliverables", v)} /></Field>
          <Field label="Minimum exclusivity"><NumIn label="Minimum exclusivity days" value={l.min_exclusivity_days} onChange={(v) => setL("min_exclusivity_days", v)} suffix="days" /></Field>
          <Field label="Latest delivery"><input type="date" value={l.latest_deadline ?? ""} onChange={(e) => setL("latest_deadline", e.target.value || null)} /></Field>
        </div>
      </fieldset>
    </div>
  );
}

function PasteBrief({ brief }: { brief: Brief }) {
  const { run, updateBrief, patch } = useApp();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("$3,000 for three Instagram Reels, organic use only, 90 days of exclusivity and delivery by January 15. The brand allows up to $3,600, at least two Reels and a minimum of 30 days of exclusivity.");
  const [unknown, setUnknown] = useState<string[] | null>(null);
  if (!open) return <button className="link m" onClick={() => setOpen(true)}>Paste a synthetic brief instead</button>;
  return (
    <div className="paste">
      <Field label="Synthetic brief text"><textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} /></Field>
      <div className="row">
        <Btn kind="k" onClick={() => run("Extracting terms", async () => {
          const p = await api.parseBrief(text, brief.format);
          const nb = { ...brief, offer: p.offer, limits: p.limits };
          updateBrief(nb);
          patch({ limits: limitsOf(nb) });
          setUnknown(p.unknown);
        })}>Extract terms</Btn>
        <button className="link m" onClick={() => setOpen(false)}>Close</button>
      </div>
      {unknown && <p className="hint">{unknown.length ? `Marked unknown: ${unknown.join(", ").replaceAll("_", " ")}. Correct them above before matching.` : "All terms found. Check them above."}</p>}
    </div>
  );
}

export function BriefScreen() {
  const { s, brief, creator, run, updateBrief, patch, go, setDeal, current } = useApp();
  const [sl, setSl] = useState<Shortlist | null>(null);

  useEffect(() => {
    if (!brief || !s.kit) return;
    const t = setTimeout(() => {
      api.shortlist(brief, s.kit!.creators, s.declined, s.contacted).then((r) => setSl(r.shortlist)).catch(() => setSl(null));
    }, 150);
    return () => clearTimeout(t);
  }, [brief, s.kit, s.declined, s.contacted]);

  if (!brief) return null;
  const spot = sl?.spotlight;

  async function sendOffer(id: string) {
    const c = creator(id)!;
    await run(`Drafting the offer to ${c.name}`, async () => {
      const d = await api.deal("new", { brief_id: brief!.id, creator_id: id, creator_name: c.name, terms: brief!.offer });
      const draft = await api.draft("outreach", brief!, c, brief!.offer);
      setDeal(id, d);
      patch((p) => ({ contacted: [...p.contacted, id], drafts: { ...p.drafts, [id]: draft },
                      log: [...p.log, `Offer to ${c.name} drafted and sent (simulated).`] }));
    });
  }

  return (
    <div className="screen brief">
      <section className="col">
        <Kicker n="01">The brief</Kicker>
        <Head sub={<>{brief.goal}. Category: {brief.category}. {brief.platform} {brief.format}s.</>}>{brief.brand}.</Head>
        <dl className="facts">
          <div><dt className="m">Budget</dt><dd>{money(brief.campaign_budget_cents)} <span className="hint">campaign total · {brief.creators_wanted ?? "?"} creators</span></dd></div>
          <div><dt className="m">Niches</dt><dd>{brief.niches.join(", ")}</dd></div>
          <div><dt className="m">Audience</dt><dd>{brief.min_audience ? followers(brief.min_audience) : "?"}–{brief.max_audience ? followers(brief.max_audience) : "?"} · US</dd></div>
          <div><dt className="m">Product</dt><dd>{brief.product ?? "Unknown"}</dd></div>
        </dl>
        <p className="m label-s">Creative requirements</p>
        <ul className="reqs">{brief.creative_requirements.map((r) => <li key={r}>{r}</li>)}</ul>
        <BriefEditor brief={brief} audience="manager" onChange={(b) => { updateBrief(b); patch({ limits: limitsOf(b) }); }} />
        <PasteBrief brief={brief} />
      </section>

      <section className="col wide">
        <Kicker n="02">The shortlist</Kicker>
        <Head sub={sl ? `${sl.eligible.length} eligible · ${sl.excluded.length} excluded by hard rules · ranked by fit, not by chance of a yes.` : "Matching…"}>The board.</Head>
        <ol className="roster">
          {sl?.eligible.map((r) => {
            const c = creator(r.creator_id)!;
            const d = s.deals[c.id];
            const cur = current(c.id);
            return (
              <li key={c.id} className={c.id === s.creatorId ? "sel" : ""}>
                <span className="m n">{pad(r.rank)}</span>
                <div className="who">
                  <p className="b name">{c.name}</p>
                  <p className="m meta">{c.handle} · {c.niches.join(" · ")} · {followers(c.followers)} · {c.city}, {c.state}</p>
                  <p className="why">{r.reason}</p>
                  {r.eligibility.flags.length > 0 && (
                    <ul className="flags">
                      {r.eligibility.flags.map((f) => (
                        <li key={f}>{f.startsWith("Gap to negotiate") ? <>Gap to negotiate: <Private who="Creator only">{money(r.eligibility.gap_cents)} above the opening fee</Private></> : f}</li>
                      ))}
                    </ul>
                  )}
                  <p className="m price">Rate floor for this offer: <Private who="Creator only">{money(r.eligibility.floor_for_offer_cents)}</Private></p>
                  {s.memory.filter((m) => m.creator_id === c.id).map((m) => (
                    <p key={m.text} className="remembered"><span className="m">Remembered</span> {m.text} <span className="hint">({m.source}; until {date(m.expires_on)})</span></p>
                  ))}
                </div>
                <div className="act">
                  {d ? (
                    <>
                      <span className={`status st-${d.deal.status}`}>{d.label}</span>
                      <span className="m">v{cur?.version}</span>
                      <button className="btn o sm" onClick={() => go("reply", c.id)}>Open thread <span className="arr">→</span></button>
                    </>
                  ) : (
                    <button className="btn k sm" onClick={() => sendOffer(c.id)}>Send offer <span className="arr">→</span></button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>

        {spot && (() => {
          const star = creator(spot.creator_id)!, backup = creator(spot.backup_id)!;
          return (
            <aside className="spot">
              <p className="m">Why not {star.name}?</p>
              <p><span className="b name">{star.name}</span> <span className="m meta">{followers(star.followers)} · {star.niches.join(" · ")}</span></p>
              <p className="why">{spot.reason}</p>
              <p className="backup">Backup: <strong>{backup.name}</strong>. {spot.backup_reason.replace(/^Backup: /, "")}</p>
            </aside>
          );
        })()}

        <details className="excluded">
          <summary className="m">Excluded by hard rules ({sl?.excluded.length ?? 0})</summary>
          <ul>
            {sl?.excluded.map((e) => {
              const c = creator(e.creator_id)!;
              return <li key={c.id}><strong>{c.name}</strong> <span className="m meta">{followers(c.followers)} · {c.city}</span><span className="why">{e.reasons.join(" ")}</span></li>;
            })}
          </ul>
        </details>
        <p className="hint">Deadline {date(brief.offer.deadline)}. Ranking uses niche, format, platform and audience range only. No demographic data is assumed.</p>
        <Btn kind="k" onClick={() => go("reply", s.creatorId)}>Read {creator(s.creatorId)?.name.split(" ")[0]}’s reply <Arrow /></Btn>
      </section>
    </div>
  );
}
