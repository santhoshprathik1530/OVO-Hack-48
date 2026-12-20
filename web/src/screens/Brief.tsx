import { useEffect, useState } from "react";
import { api } from "../api";
import { limitsOf, useApp } from "../store";
import type { Brief, Shortlist, Usage } from "../types";
import { date, followers, money, pad, toCents, toInt } from "../format";
import { Arrow, Btn, Field, Head, Kicker, Private } from "../components/ui";
import { creatorStatus, StatusTag } from "../components/status";
import { FillSpot, LineupBox, useLineup } from "../components/campaign";
import { summary } from "./Reply";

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
        <legend className="m">Offer to creators</legend>
        <div className="grid2">
          <Field label="Fee per creator"><NumIn label="Proposed fee" prefix="$" value={toDollars(o.fee_cents)} onChange={(v) => setO("fee_cents", v)} /></Field>
          <Field label={`${brief.format}s`}><NumIn label="Deliverables" value={o.deliverables} onChange={(v) => setO("deliverables", v)} suffix={brief.format + "s"} /></Field>
          <Field label="Usage rights">
            <select value={o.usage ?? ""} onChange={(e) => setO("usage", (e.target.value || null) as Usage | null)}>
              <option value="">Unknown</option><option value="organic">Organic only</option><option value="paid">Paid usage</option>
            </select>
          </Field>
          <Field label="Exclusivity"><NumIn label="Exclusivity days" value={o.exclusivity_days} onChange={(v) => setO("exclusivity_days", v)} suffix="days" /></Field>
          <Field label="Due date"><input type="date" value={o.deadline ?? ""} onChange={(e) => setO("deadline", e.target.value || null)} /></Field>
        </div>
      </fieldset>
      <fieldset className="priv">
        <legend className="m">Brand’s limits · private</legend>
        <div className="grid2">
          <Field label="Max budget per creator">
            {audience === "manager" ? <Private who="Brand only"><NumIn label="Ceiling" prefix="$" value={toDollars(l.ceiling_cents)} onChange={(v) => setL("ceiling_cents", v)} /></Private>
              : <NumIn label="Ceiling" prefix="$" value={toDollars(l.ceiling_cents)} onChange={(v) => setL("ceiling_cents", v)} />}
          </Field>
          <Field label={`Min. ${brief.format}s`}><NumIn label="Minimum deliverables" value={l.min_deliverables} onChange={(v) => setL("min_deliverables", v)} /></Field>
          <Field label="Min. exclusivity"><NumIn label="Minimum exclusivity days" value={l.min_exclusivity_days} onChange={(v) => setL("min_exclusivity_days", v)} suffix="days" /></Field>
          <Field label="Latest due date"><input type="date" value={l.latest_deadline ?? ""} onChange={(e) => setL("latest_deadline", e.target.value || null)} /></Field>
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
  if (!open) return <button className="link m" onClick={() => setOpen(true)}>Paste a brief</button>;
  return (
    <div className="paste">
      <Field label="Brief text"><textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} /></Field>
      <div className="row">
        <Btn kind="k" onClick={() => run("Extracting terms", async () => {
          const p = await api.parseBrief(text, brief.format);
          const nb = { ...brief, offer: p.offer, limits: p.limits };
          updateBrief(nb);
          patch({ limits: limitsOf(nb) });
          setUnknown(p.unknown);
        })}>Fill in terms</Btn>
        <button className="link m" onClick={() => setOpen(false)}>Close</button>
      </div>
      {unknown && <p className="hint">{unknown.length ? `Marked unknown: ${unknown.join(", ").replaceAll("_", " ")}. Correct them above before matching.` : "All terms found. Check them above."}</p>}
    </div>
  );
}

export function BriefScreen() {
  const { s, brief, creator, run, updateBrief, patch, go, sendOffers, readAll, nudge, markNoReply } = useApp();
  const [sl, setSl] = useState<Shortlist | null>(null);
  const [readNote, setReadNote] = useState<string | null>(null);
  const lineup = useLineup();

  useEffect(() => {
    if (!brief || !s.kit) return;
    const t = setTimeout(() => {
      // A creator who said no to this campaign stays in the list, marked Declined, so the manager sees the no.
      api.shortlist(brief, s.kit!.creators, s.declined.filter((id) => !s.contacted.includes(id)), s.contacted).then((r) => setSl(r.shortlist)).catch(() => setSl(null));
    }, 150);
    return () => clearTimeout(t);
  }, [brief, s.kit, s.declined, s.contacted]);

  if (!brief) return null;
  const spot = sl?.spotlight;
  const fresh = s.contacted.filter((id) => creatorStatus(s, id)[0] === "New reply");
  const picks = new Set(lineup?.picks.map((p) => p.creator_id) ?? []);
  const send = (ids: string[]) => run(ids.length === 1 ? `Sending the offer to ${creator(ids[0])?.name}` : `Sending the offer to ${ids.length} creators`, () => sendOffers(ids));

  return (
    <div className="screen brief">
      <section className="col">
        <Kicker>Brief</Kicker>
        <Head sub={<>{brief.goal}.</>}>{brief.brand}.</Head>
        <dl className="facts">
          <div><dt className="m">Budget</dt><dd><Private who="Brand only" quiet>{money(brief.campaign_budget_cents)}</Private> <span className="hint">total · {brief.creators_wanted ?? "?"} creators</span></dd></div>
          <div><dt className="m">Niches</dt><dd>{brief.niches.join(", ")}</dd></div>
          <div><dt className="m">Audience</dt><dd>{brief.min_audience ? followers(brief.min_audience) : "?"}–{brief.max_audience ? followers(brief.max_audience) : "?"} · US</dd></div>
          <div><dt className="m">Product</dt><dd>{brief.product ?? "Unknown"}</dd></div>
        </dl>
        <p className="m label-s">Content must</p>
        <ul className="reqs">{brief.creative_requirements.map((r) => <li key={r}>{r}</li>)}</ul>
        <BriefEditor brief={brief} audience="manager" onChange={(b) => { updateBrief(b); patch({ limits: limitsOf(b) }); }} />
        <PasteBrief brief={brief} />
      </section>

      <section className="col wide">
        <Kicker>Shortlist</Kicker>
        <Head sub={sl ? `${sl.eligible.length} creators fit the brief · ${sl.excluded.length} ruled out` : "Matching…"}>Best matches.</Head>
        {lineup && <LineupBox lineup={lineup} />}
        {fresh.length > 0 && (
          <div className="sendall">
            <Btn kind="r" onClick={() => run(`Reading ${fresh.length} replies`, async () => {
              const r = await readAll();
              setReadNote(r.failed.length ? `Read ${r.read}. Couldn’t read ${r.failed.join(", ")}: open them to retry or read them yourself.` : null);
            })}>Read all {fresh.length} new {fresh.length === 1 ? "reply" : "replies"} <Arrow /></Btn>
            <span className="hint">Claude reads each one, code checks it. Nothing is agreed until a creator says yes to the exact offer.</span>
          </div>
        )}
        {readNote && <p className="hint err">{readNote}</p>}
        <div className="roster-head m" aria-hidden><span>#</span><span>Creator</span><span>Their min. rate · private</span><span>Status</span></div>
        <ol className="roster">
          {sl?.eligible.map((r) => {
            const c = creator(r.creator_id)!;
            const d = s.deals[c.id];
            const saved = s.memory.filter((m) => m.creator_id === c.id && !m.source.includes(brief.brand));  // from earlier campaigns
            const limit = saved.find((m) => m.kind === "stated_limit" && m.term === "exclusivity_days" && m.value !== null && m.value < (brief.offer.exclusivity_days ?? 0));
            const note = d?.deal.versions[0].note;
            const reading = s.readings[c.id];
            const first = c.name.split(" ")[0];
            return (
              <li key={c.id} className={c.id === s.creatorId && d ? "sel" : ""}>
                <span className="m n">{pad(r.rank)}</span>
                <div className="who">
                  <p><span className="b name">{c.name}</span>
                    {!d && picks.has(c.id) && <span className="tag pick">Pick</span>}
                    {!d && !picks.has(c.id) && lineup && <span className="tag minor">Backup</span>}
                    {saved.length > 0 && <span className="tag ret" title={saved.map((m) => `${m.text} (until ${date(m.expires_on)})`).join("\n")}>Returning</span>}</p>
                  <p className="m meta" title={r.reason}>{followers(c.followers)} followers · {c.city}, {c.state} · Fit {r.score}</p>
                  {reading && <p className="verdict">{summary(reading.reading, first, reading.replyVersion, d?.deal.status === "confirmed")}</p>}
                  {d && s.nudged[c.id] && !reading && !s.silent.includes(c.id) && <p className="memo">Followed up: asked {first} to reply within 3 days.</p>}
                  {s.silent.includes(c.id) && <p className="verdict">{first} didn’t reply after a follow-up. The spot is open again.</p>}
                  {!reading && limit && (d && note && note !== "Opening offer"
                    ? <p className="memo">Offer set to {limit.value} days of exclusivity: {first} told us “{limit.quote}”.</p>
                    : <p className="memo">Saved: {first} accepts at most {limit.value} days of exclusivity. The offer will say {limit.value}.</p>)}
                </div>
                <div className="rate"><Private who="Creator only" quiet>{money(r.eligibility.floor_for_offer_cents)}</Private></div>
                <div className="act">
                  <StatusTag s={s} id={c.id} />
                  {d && ["Waiting", "Followed up"].includes(creatorStatus(s, c.id)[0]) && (s.nudged[c.id]
                    ? <button className="link m quietact" onClick={() => markNoReply(c.id)}>No reply</button>
                    : <button className="link m quietact" onClick={() => nudge(c.id)}>Follow up</button>)}
                  {d ? <button className="btn o sm" onClick={() => go("reply", c.id)}>Open <span className="arr">→</span></button>
                     : <button className="btn k sm" onClick={() => send([c.id])}>Send offer <span className="arr">→</span></button>}
                </div>
              </li>
            );
          })}
        </ol>

        <FillSpot />

        {spot && (() => {
          const star = creator(spot.creator_id)!, backup = creator(spot.backup_id)!;
          return (
            <aside className="spot">
              <p><span className="tag stt stt-declined">Not available</span> <span className="b name">{star.name}</span> <span className="m meta">{followers(star.followers)} followers</span></p>
              <p className="why">{spot.reason}</p>
              <p className="backup">Try instead: <strong>{backup.name}</strong>, similar audience and free now.</p>
            </aside>
          );
        })()}

        <details className="excluded">
          <summary className="m">Ruled out ({sl?.excluded.length ?? 0})</summary>
          <ul>
            {sl?.excluded.map((e) => {
              const c = creator(e.creator_id)!;
              return <li key={c.id}><strong>{c.name}</strong> <span className="m meta">{followers(c.followers)} · {c.city}</span><span className="why">{e.reasons.join(" ")}</span></li>;
            })}
          </ul>
        </details>
      </section>
    </div>
  );
}
