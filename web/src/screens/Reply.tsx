import { useState } from "react";
import { api, ApiError } from "../api";
import { useApp } from "../store";
import type { Draft, Reading, Terms } from "../types";
import { TERM_ROWS, termValue, usage } from "../format";
import { Arrow, Btn, Head, Highlight, Kicker, LabelTag, SourceTag, TrustTag } from "../components/ui";

function replyCell(r: Reading, key: keyof Terms, format: string): string {
  if (r.label === "Yes") return "Accepted as offered";
  if (r.label === "No") return "Declined";
  const pk = r.packages;
  const asked = r.questions.find((q) => (key === "usage" && q.about === "usage") || (key === "deadline" && q.about === "deadline")
    || (key === "fee_cents" && q.about === "fee") || (key === "exclusivity_days" && q.about === "exclusivity") || (key === "deliverables" && q.about === "deliverables"));
  const stated = pk.filter((p) => p.stated[key] !== null && p.stated[key] !== undefined);
  if (stated.length) return stated.map((p) => termValue(p.stated, key, format)).join(" or ");
  if (key === "exclusivity_days" && r.creator_max_exclusivity_days !== null) return `Max ${r.creator_max_exclusivity_days} days`;
  if (r.global_changes[key] !== null && r.global_changes[key] !== undefined) return termValue(r.global_changes, key, format);
  if (asked) return "Asked a question";
  return "Not mentioned";
}

function actionCell(r: Reading, key: keyof Terms, offer: Terms, minExcl: number | null): string {
  if (r.label === "Yes") return "Confirm";
  if (r.label === "No") return "Stop";
  if (r.label === "Unclear") return "Ask to clarify";
  const multi = r.packages.length > 1;
  if (key === "fee_cents" && multi) return "Compare options";
  if (key === "deliverables" && multi) return "Compare options";
  if (key === "usage" && r.questions.some((q) => q.about === "usage")) return `Answer: ${usage(offer.usage).toLowerCase()}`;
  if (key === "exclusivity_days") {
    const n = r.global_changes.exclusivity_days;
    if (n !== null && n !== offer.exclusivity_days) return minExcl !== null && n < minExcl ? `Below brand’s ${minExcl}-day min.` : `OK for brand (min. ${minExcl ?? 0})`;
  }
  if (key === "deadline" && replyCell(r, key, "") === "Not mentioned") return "Confirm in reply";
  if (r.packages.some((p) => p.stated[key] !== null) || r.global_changes[key] !== null) return "Negotiate";
  return "—";
}

export function ReplyScreen() {
  const { s, brief, creator, current, run, patch, go, setDeal, setError, learn } = useApp();
  const [typed, setTyped] = useState("");
  const [failed, setFailed] = useState<{ text: string; version: number; msg: string } | null>(null);
  const [next, setNext] = useState<{ id: string; reason: string } | null>(null);
  if (!brief || !s.kit) return null;
  const cid = s.creatorId;
  const c = creator(cid)!;
  const cur = current(cid);
  const deal = s.deals[cid];
  const saved = s.readings[cid];
  const draft: Draft | undefined = s.drafts[cid];
  const inbox = s.inbox.filter((m) => m.creator_id === cid);
  const samples = s.kit.threads.filter((t) => t.creator_id === cid && t.brief_id === brief.id).flatMap((t) => t.replies)
    .filter((r) => !inbox.some((m) => m.id === r.id));

  async function read(text: string, version: number) {
    if (!cur) return;
    setFailed(null);
    setNext(null);
    await run(`Reading ${c.name.split(" ")[0]}’s reply`, async () => {
      try {
        const { reading } = await api.read(text, cur.terms, brief!.format, version, cur.version);
        const d = await api.deal("reply", { deal: deal.deal, reading, reply_version: version }).catch((e) => { setError((e as Error).message); return deal; });
        setDeal(cid, d);
        patch((p) => ({ readings: { ...p.readings, [cid]: { reading, text, replyVersion: version } },
                        drafts: Object.fromEntries(Object.entries(p.drafts).filter(([k]) => k !== cid)) }));
        await learn(cid, { reading });
        await followUp(reading);
      } catch (e) {
        if (e instanceof ApiError && (e.review || e.retry)) setFailed({ text, version, msg: e.message });
        else throw e;
      }
    });
  }

  async function followUp(reading: Reading) {
    const t = cur!.terms;
    let d: Draft | null = null;
    if (reading.label === "Question") d = await api.draft("question", brief!, c, t, reading.questions);
    else if (reading.label === "Unclear" || reading.stale) d = await api.draft("clarify", brief!, c, t);
    else if (reading.label === "Yes") d = await api.draft("confirm", brief!, c, t, [], cur!.version);
    if (d) patch((p) => ({ drafts: { ...p.drafts, [cid]: d! } }));
    if (reading.label === "No") {
      const declined = [...new Set([...s.declined, cid])];
      patch({ declined });
      const r = await api.shortlist(brief!, s.kit!.creators, declined, s.contacted);
      if (r.next) setNext({ id: r.next.creator_id, reason: r.next.reason });
    }
  }

  async function offerNext(id: string) {
    const nc = creator(id)!;
    await run(`Offering to ${nc.name}`, async () => {
      const d = await api.deal("new", { brief_id: brief!.id, creator_id: id, creator_name: nc.name, terms: brief!.offer });
      const dr = await api.draft("outreach", brief!, nc, brief!.offer);
      setDeal(id, d);
      patch((p) => ({ contacted: [...p.contacted, id], drafts: { ...p.drafts, [id]: dr }, creatorId: id,
                      log: [...p.log, `${c.name} declined; offer sent to ${nc.name} (simulated).`] }));
      setNext(null);
    });
  }

  const r = saved?.reading;
  const threads = s.contacted.map((id) => creator(id)!).filter(Boolean);

  return (
    <div className="screen reply">
      <nav className="threads" aria-label="Creator threads">
        {threads.map((t) => (
          <button key={t.id} className={t.id === cid ? "on" : ""} onClick={() => patch({ creatorId: t.id })}>
            <span className="b">{t.name}</span>
            <span className={`m status st-${s.deals[t.id]?.deal.status}`}>{s.deals[t.id]?.label}</span>
          </button>
        ))}
      </nav>

      <section className="col">
        <Kicker n="2">Replies</Kicker>
        <Head sub={<>Current offer (v{cur?.version}): {termValue(cur?.terms, "fee_cents")} · {termValue(cur?.terms, "deliverables", brief.format)} · {termValue(cur?.terms, "exclusivity_days").toLowerCase()} exclusivity</>}>{c.name}.</Head>
        {inbox.length > 0 && <p className="m label-s">New reply</p>}
        <ul className="inbox">
          {inbox.map((m) => (
            <li key={m.id}>
              <p className="msg-s">“{m.text}”</p>
              <p className="m">To offer v{m.offer_version}</p>
              <Btn kind="k" onClick={() => read(m.text, m.offer_version)}>Read reply <Arrow /></Btn>
            </li>
          ))}
        </ul>
        {samples.length > 0 && (
          <details className="samples">
            <summary className="m">More example replies ({samples.length})</summary>
            <ul className="inbox">
              {samples.map((m) => (
                <li key={m.id}>
                  <p className="msg-s">“{m.text}”</p>
                  <p className="m">To offer v{m.offer_version}</p>
                  <button className="btn o sm" onClick={() => read(m.text, m.offer_version)}>Read <span className="arr">→</span></button>
                </li>
              ))}
            </ul>
          </details>
        )}
        <label className="field">
          <span className="m">Or paste a reply</span>
          <textarea rows={3} maxLength={1500} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Paste the creator’s message" />
        </label>
        <Btn kind="o" disabled={!typed.trim()} onClick={() => read(typed, cur?.version ?? 1)}>Read <Arrow /></Btn>
        {failed && (
          <div className="notice warn" role="alert">
            <p><strong>Couldn’t read this reply.</strong> {failed.msg} Nothing was changed.</p>
            <div className="row">
              <Btn kind="k" onClick={() => read(failed.text, failed.version)}>Retry</Btn>
              <button className="btn o" onClick={() => setFailed(null)}>I’ll read it myself</button>
            </div>
          </div>
        )}
      </section>

      <section className="col wide" aria-live="polite">
        {!r ? (
          <div className="empty"><p className="b">Pick a reply.</p><p>Matchpoint shows what the creator agreed to, what they changed and what they asked.</p></div>
        ) : (
          <>
            <div className="tags">
              <LabelTag l={r.label} />
              {r.also.map((a) => <LabelTag key={a} l={a} minor />)}
              <TrustTag t={r.trust} />
              <SourceTag source={r.source} />
              {r.stale && <span className="tag trust-needs_human">Old offer</span>}
            </div>
            <Highlight text={saved.text} spans={r.evidence} conflicts={r.conflicts} />
            {r.trust_reasons.length > 0 && <ul className="reasons">{r.trust_reasons.map((x) => <li key={x}>{x}</li>)}</ul>}
            {r.dropped_quotes.length > 0 && <p className="hint">Rejected quotes not found in the message: {r.dropped_quotes.map((q) => `“${q}”`).join(", ")}</p>}

            <table className="terms">
              <caption className="m">Our offer vs {c.name.split(" ")[0]}’s reply</caption>
              <thead><tr><th></th><th>We offered</th><th>{c.name.split(" ")[0]} said</th><th>To do</th></tr></thead>
              <tbody>
                {TERM_ROWS.map((row) => (
                  <tr key={row.key}>
                    <th scope="row">{row.label}</th>
                    <td>{termValue(cur?.terms, row.key, brief.format)}</td>
                    <td className={replyCell(r, row.key, brief.format) === "Not mentioned" ? "dim" : "hl"}>{replyCell(r, row.key, brief.format)}</td>
                    <td>{actionCell(r, row.key, cur!.terms, brief.limits.min_exclusivity_days)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {r.packages.length > 1 && <p className="note">{c.name.split(" ")[0]} gave {r.packages.length} options. Each price goes with its own number of {brief.format}s.</p>}
            {r.questions.length > 0 && (
              <div className="qs">
                <p className="m label-s">{c.name.split(" ")[0]} asked</p>
                <ul>{r.questions.map((q) => <li key={q.text}>“{q.text}”</li>)}</ul>
              </div>
            )}

            <div className="next">
              <p className="m label-s">Next step</p>
              {r.label === "Counteroffer" && (
                <><p>{c.name.split(" ")[0]} countered. Find a deal that works for both sides.</p>
                  <Btn kind="r" onClick={() => go("yes")}>Negotiate <Arrow /></Btn></>
              )}
              {r.label === "Yes" && !r.stale && deal?.deal.status === "confirmed" && (
                <p>Clear yes to offer v{deal.deal.confirmed_version}, within the brand’s budget. Deal agreed.</p>
              )}
              {r.label === "Yes" && (r.stale || deal?.deal.status !== "confirmed") && (
                <p>This yes is to an older offer (v{saved.replyVersion}). The current offer is v{cur?.version}, so nothing is agreed yet. Ask {c.name.split(" ")[0]} to confirm v{cur?.version}.</p>
              )}
              {r.label === "No" && (
                <><p>{c.name.split(" ")[0]} said no. No more messages about this offer.</p>
                  {next && (() => { const nc = creator(next.id)!; return (
                    <div className="nextc"><p><strong>Next best match: {nc.name}.</strong></p>
                      <Btn kind="k" onClick={() => offerNext(next.id)}>Send offer to {nc.name.split(" ")[0]} <Arrow /></Btn></div>); })()}
                </>
              )}
              {r.label === "Question" && <p>Answered from the brief. Anything the brief doesn’t cover goes to the brand.</p>}
              {r.label === "Unclear" && <p>Mixed signals, so nothing is agreed. Ask {c.name.split(" ")[0]} to clarify.</p>}
              {draft && (
                <div className={`draft ${draft.blocked ? "blocked" : ""}`}>
                  <p className="m">Draft reply</p>
                  <p className="dtext">{draft.text}</p>
                  {draft.unanswered.length > 0 && <p className="hint">Needs the brand: {draft.unanswered.map((q) => `“${q}”`).join(", ")}</p>}
                  {draft.blocked && <p className="hint err">{draft.block_reasons.join(" ")}</p>}
                  {!draft.blocked && <Btn kind="o" onClick={() => patch((p) => ({ log: [...p.log, `Message to ${c.name} approved and sent (simulated).`] }))}>Send</Btn>}
                </div>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
