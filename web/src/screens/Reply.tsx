import { useState } from "react";
import { api, ApiError } from "../api";
import { useApp } from "../store";
import type { Draft, Reading, Terms } from "../types";
import { TERM_ROWS, days, money, termValue, usage } from "../format";
import { Arrow, Btn, Head, Highlight, Kicker, LabelTag, SourceTag, TrustTag } from "../components/ui";

function replyCell(r: Reading, key: keyof Terms, format: string): string {
  if (r.label === "Yes") return "Accepted as offered";
  if (r.label === "No") return "Declined";
  const pk = r.packages;
  const asked = r.questions.find((q) => (key === "usage" && q.about === "usage") || (key === "deadline" && q.about === "deadline")
    || (key === "fee_cents" && q.about === "fee") || (key === "exclusivity_days" && q.about === "exclusivity") || (key === "deliverables" && q.about === "deliverables"));
  const stated = pk.filter((p) => p.stated[key] !== null && p.stated[key] !== undefined);
  if (stated.length) return stated.map((p) => termValue(p.stated, key, format)).join(" or ");
  if (key === "exclusivity_days" && r.creator_max_exclusivity_days !== null) return `${r.creator_max_exclusivity_days} days maximum`;
  if (r.global_changes[key] !== null && r.global_changes[key] !== undefined) return termValue(r.global_changes, key, format);
  if (asked) return "Asks for clarity";
  return "Unmentioned";
}

function actionCell(r: Reading, key: keyof Terms, offer: Terms, minExcl: number | null): string {
  if (r.label === "Yes") return "Verify and confirm";
  if (r.label === "No") return "Stop outreach";
  if (r.label === "Unclear") return "Ask to clarify";
  const multi = r.packages.length > 1;
  if (key === "fee_cents" && multi) return "Keep fee and scope paired";
  if (key === "deliverables" && multi) return "Compare both packages";
  if (key === "usage" && r.questions.some((q) => q.about === "usage")) return `Confirm from the brief: ${usage(offer.usage).toLowerCase()}`;
  if (key === "exclusivity_days") {
    const n = r.global_changes.exclusivity_days;
    if (n !== null && n !== offer.exclusivity_days) return minExcl !== null && n < minExcl ? `Below the brand's ${minExcl}-day minimum` : `Reduce to ${days(n).toLowerCase()}`;
  }
  if (key === "deadline" && replyCell(r, key, "") === "Unmentioned") return "Ask to confirm";
  if (r.packages.some((p) => p.stated[key] !== null) || r.global_changes[key] !== null) return "Check in Find My Yes";
  return "Unchanged";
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
        <Kicker n="02">The reply</Kicker>
        <Head sub={<>Read against the latest offer, version {cur?.version}: {termValue(cur?.terms, "fee_cents")} for {termValue(cur?.terms, "deliverables", brief.format)}, {termValue(cur?.terms, "exclusivity_days").toLowerCase()} exclusivity.</>}>{c.name}.</Head>
        {inbox.length > 0 && <p className="m label-s">Waiting in the inbox</p>}
        <ul className="inbox">
          {inbox.map((m) => (
            <li key={m.id}>
              <p className="msg-s">“{m.text}”</p>
              <p className="m">Answers version {m.offer_version}{m.from_creator_view ? " · sent from Maya's view" : ""}</p>
              <Btn kind="k" onClick={() => read(m.text, m.offer_version)}>Read this reply <Arrow /></Btn>
            </li>
          ))}
        </ul>
        {samples.length > 0 && (
          <details className="samples">
            <summary className="m">Sample replies ({samples.length})</summary>
            <ul className="inbox">
              {samples.map((m) => (
                <li key={m.id}>
                  <p className="msg-s">“{m.text}”</p>
                  <p className="m">Answers version {m.offer_version}</p>
                  <button className="btn o sm" onClick={() => read(m.text, m.offer_version)}>Read <span className="arr">→</span></button>
                </li>
              ))}
            </ul>
          </details>
        )}
        <label className="field">
          <span className="m">Or type a reply from {c.name.split(" ")[0]}</span>
          <textarea rows={3} maxLength={1500} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Paste or type the creator's message" />
        </label>
        <Btn kind="o" disabled={!typed.trim()} onClick={() => read(typed, cur?.version ?? 1)}>Read typed reply <Arrow /></Btn>
        {failed && (
          <div className="notice warn" role="alert">
            <p><strong>Not read.</strong> {failed.msg} Nothing was guessed, and the deal status is unchanged.</p>
            <div className="row">
              <Btn kind="k" onClick={() => read(failed.text, failed.version)}>Retry</Btn>
              <button className="btn o" onClick={() => setFailed(null)}>Review it myself</button>
            </div>
          </div>
        )}
      </section>

      <section className="col wide" aria-live="polite">
        {!r ? (
          <div className="empty"><p className="b">Pick a reply to read.</p><p>Matchpoint labels it, highlights the exact words behind the label, and compares all five terms.</p></div>
        ) : (
          <>
            <div className="tags">
              <LabelTag l={r.label} />
              {r.also.map((a) => <LabelTag key={a} l={a} minor />)}
              <TrustTag t={r.trust} />
              <SourceTag source={r.source} />
              {r.stale && <span className="tag trust-needs_human">Stale version</span>}
            </div>
            <Highlight text={saved.text} spans={r.evidence} conflicts={r.conflicts} />
            {r.trust_reasons.length > 0 && <ul className="reasons">{r.trust_reasons.map((x) => <li key={x}>{x}</li>)}</ul>}
            {r.dropped_quotes.length > 0 && <p className="hint">Rejected quotes not found in the message: {r.dropped_quotes.map((q) => `“${q}”`).join(", ")}</p>}

            <table className="terms">
              <caption className="m">Five terms · offer version {cur?.version} vs the reply</caption>
              <thead><tr><th>Term</th><th>Brand offer</th><th>Creator’s reply</th><th>Manager action</th></tr></thead>
              <tbody>
                {TERM_ROWS.map((row) => (
                  <tr key={row.key}>
                    <th scope="row">{row.label}</th>
                    <td>{termValue(cur?.terms, row.key, brief.format)}</td>
                    <td className={replyCell(r, row.key, brief.format) === "Unmentioned" ? "dim" : "hl"}>{replyCell(r, row.key, brief.format)}</td>
                    <td>{actionCell(r, row.key, cur!.terms, brief.limits.min_exclusivity_days)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {r.packages.length > 1 && <p className="note">{c.name.split(" ")[0]} gave {r.packages.length} linked packages. Fee and scope stay paired: mixing the lower fee with the larger package would misstate the creator’s terms.</p>}
            {r.questions.length > 0 && (
              <div className="qs">
                <p className="m label-s">Questions kept</p>
                <ul>{r.questions.map((q) => <li key={q.text}>“{q.text}” <span className="m">about {q.about}</span></li>)}</ul>
              </div>
            )}

            <div className="next">
              <p className="m label-s">Next action</p>
              {r.label === "Counteroffer" && (
                <><p>All changed terms are shown together. Find the smallest change that could work for both sides.</p>
                  <Btn kind="r" onClick={() => go("yes")}>Open Find My Yes <Arrow /></Btn></>
              )}
              {r.label === "Yes" && !r.stale && deal?.deal.status === "confirmed" && (
                <p>Unambiguous yes to version {deal.deal.confirmed_version}. These terms are within the brand's approved limits, so no further approval is needed. Next: the agreement (simulated).</p>
              )}
              {r.label === "Yes" && (r.stale || deal?.deal.status !== "confirmed") && (
                <p>This yes refers to version {saved.replyVersion}, but version {cur?.version} is current. It is not counted as confirmed. Ask {c.name.split(" ")[0]} to confirm the current version.</p>
              )}
              {r.label === "No" && (
                <><p>Declined. Outreach to {c.name.split(" ")[0]} for this offer is stopped.</p>
                  {next && (() => { const nc = creator(next.id)!; return (
                    <div className="nextc"><p><strong>Next eligible: {nc.name}.</strong> {next.reason}</p>
                      <Btn kind="k" onClick={() => offerNext(next.id)}>Offer to {nc.name.split(" ")[0]} (simulated) <Arrow /></Btn></div>); })()}
                </>
              )}
              {r.label === "Question" && <p>Answered from the brief where possible. Anything the brief doesn't say goes to the brand: nothing is invented.</p>}
              {r.label === "Unclear" && <p>The reply mixes signals. It is not counted as a decision. Ask for clarification.</p>}
              {draft && (
                <div className={`draft ${draft.blocked ? "blocked" : ""}`}>
                  <p className="m">Draft for your review · not sent</p>
                  <p className="dtext">{draft.text}</p>
                  {draft.unanswered.length > 0 && <p className="hint">Needs the brand: {draft.unanswered.map((q) => `“${q}”`).join(", ")}</p>}
                  {draft.blocked && <p className="hint err">{draft.block_reasons.join(" ")}</p>}
                  {!draft.blocked && <Btn kind="o" onClick={() => patch((p) => ({ log: [...p.log, `Message to ${c.name} approved and sent (simulated).`] }))}>Approve &amp; send (simulated)</Btn>}
                </div>
              )}
              {r.label !== "Counteroffer" && <p className="hint">Current: {money(cur?.terms.fee_cents)} · status: {deal?.label}</p>}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
