import { useState } from "react";
import { ApiError } from "../api";
import { useApp } from "../store";
import type { Draft, Label, Reading, Terms } from "../types";
import { TERM_ROWS, termValue, usage } from "../format";
import { Arrow, Btn, Head, Highlight, Kicker, LABEL, LabelTag, SourceTag, TrustTag } from "../components/ui";
import { DealDone } from "../components/guide";
import { creatorStatus } from "../components/status";
import { FillSpot } from "../components/campaign";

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

const ABOUT: Record<string, string> = { usage: "usage rights", deadline: "the due date", fee: "the fee", exclusivity: "exclusivity", deliverables: "the number of posts" };

/** One plain sentence a first-time viewer can follow. */
export function summary(r: Reading, first: string, replyVersion: number, confirmed: boolean): string {
  let s: string;
  if (r.label === "Yes") s = r.stale ? `${first} said yes, but to an older offer (v${replyVersion}).` : confirmed ? `${first} said yes to offer v${replyVersion}.` : `${first} seems to say yes. Check it before it counts.`;
  else if (r.label === "No") s = `${first} said no.`;
  else if (r.label === "Counteroffer") s = r.packages.length > 1 ? `${first} will do it with changes and gave ${r.packages.length} options.` : `${first} will do it with changes.`;
  else if (r.label === "Question") s = `${first} has a question before deciding.`;
  else s = `${first}’s reply is unclear, so nothing is agreed.`;
  const abouts = [...new Set(r.questions.map((q) => ABOUT[q.about] ?? q.about.replaceAll("_", " ")))];
  if (abouts.length && r.label !== "Question") s += ` Also asked about ${abouts.join(" and ")}.`;
  return s;
}

export function ReplyScreen() {
  const { s, brief, creator, current, run, patch, go, readReply, correct } = useApp();
  const [typed, setTyped] = useState("");
  const [failed, setFailed] = useState<{ text: string; version: number; msg: string } | null>(null);
  const [fixing, setFixing] = useState<Label | null>(null);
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
  if (!deal) {
    return (
      <div className="screen reply">
        <section className="col wide empty">
          <Kicker>Replies</Kicker>
          <Head sub="Send the offer from the shortlist first. Replies show up here.">No replies yet.</Head>
          <Btn kind="k" onClick={() => go("brief")}>Go to shortlist <Arrow /></Btn>
        </section>
      </div>
    );
  }

  async function read(text: string, version: number) {
    if (!cur) return;
    setFailed(null);
    setFixing(null);
    await run(`Reading ${c.name.split(" ")[0]}’s reply`, async () => {
      try {
        await readReply(cid, text, version);
      } catch (e) {
        if (e instanceof ApiError && (e.review || e.retry)) setFailed({ text, version, msg: e.message });
        else throw e;
      }
    });
  }

  const r = saved?.reading;
  const threads = s.contacted.map((id) => creator(id)!).filter(Boolean);

  return (
    <div className="screen reply">
      <section className="col">
        <Kicker>Replies</Kicker>
        <label className="field pick">
          <span className="m">Creator</span>
          <select value={cid} onChange={(e) => patch({ creatorId: e.target.value })} aria-label="Creator">
            {threads.map((t) => <option key={t.id} value={t.id}>{t.name} · {creatorStatus(s, t.id)[0]}</option>)}
          </select>
        </label>
        <Head sub={<>Current offer (v{cur?.version}): {termValue(cur?.terms, "fee_cents")} · {termValue(cur?.terms, "deliverables", brief.format)} · {termValue(cur?.terms, "exclusivity_days").toLowerCase()} exclusivity</>}>{c.name}.</Head>
        {inbox.length > 0 && <p className="m label-s">{inbox.length > 1 ? "Replies" : "Reply"}</p>}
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
              <SourceTag source={r.source} seconds={saved.seconds} />
              {r.stale && <span className="tag trust-needs_human">Old offer</span>}
              {s.corrections.some((x) => x.creator_id === cid && x.text === saved.text && x.to === r.label) && <span className="tag fixed">Corrected by you</span>}
              {deal.deal.status !== "confirmed" && fixing === null && <button className="link m fixlink" onClick={() => setFixing(r.label)}>Correct this</button>}
            </div>
            {fixing !== null && (
              <div className="fix" role="group" aria-label="Correct the reading">
                <p className="m label-s">What did {c.name.split(" ")[0]} mean?</p>
                <div className="seg">
                  {(["Yes", "No", "Counteroffer", "Question", "Unclear"] as Label[]).map((l) => (
                    <button key={l} className={fixing === l ? "on" : ""} aria-pressed={fixing === l} onClick={() => setFixing(l)}>{l === "Counteroffer" ? "Counter" : l}</button>
                  ))}
                </div>
                <div className="row">
                  <Btn kind="k" disabled={fixing === r.label} onClick={() => run("Saving your correction", async () => { await correct(cid, fixing); setFixing(null); })}>Save correction</Btn>
                  <button className="link m" onClick={() => setFixing(null)}>Cancel</button>
                </div>
                <p className="hint">Your reading replaces Matchpoint’s and is logged. A yes still only counts on the current offer version.</p>
              </div>
            )}
            <p className="gist b">{summary(r, c.name.split(" ")[0], saved.replyVersion, deal?.deal.status === "confirmed")}</p>
            <Highlight text={saved.text} spans={r.evidence} conflicts={r.conflicts} ignoredFrom={r.ignored_from} />
            <Audit r={r} replyVersion={saved.replyVersion} current={cur?.version ?? null} />

            {(() => {
              const changes = TERM_ROWS.map((row) => ({ row, said: replyCell(r, row.key, brief.format), offered: termValue(cur?.terms, row.key, brief.format) }))
                .filter((x) => !["Not mentioned", "Accepted as offered", "Declined"].includes(x.said) && x.said !== x.offered);
              return changes.length > 0 && (
                <div className="changes">
                  <p className="m label-s">What {c.name.split(" ")[0]} changed</p>
                  <ul>
                    {changes.map(({ row, said, offered }) => (
                      <li key={row.key}>
                        <span className="m k">{row.label}</span>
                        {said === "Asked a question" ? <span>Asked a question</span> : <span><s className="was">{offered}</s> <span aria-hidden>→</span><span className="sr"> changed to </span> <strong>{said}</strong></span>}
                        <span className="m act">{actionCell(r, row.key, cur!.terms, brief.limits.min_exclusivity_days)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })()}

            <details className="full">
              <summary className="m">Compare all terms</summary>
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
            </details>

            {r.packages.length > 1 && <p className="note">{c.name.split(" ")[0]} gave {r.packages.length} options. Each price goes with its own number of {brief.format}s.</p>}
            {r.questions.length > 0 && (
              <div className="qs">
                <p className="m label-s">{c.name.split(" ")[0]} asked</p>
                <ul>{r.questions.map((q) => <li key={q.text}>“{q.text}”</li>)}</ul>
              </div>
            )}

            <div className="next">
              <p className="m label-s">Your move</p>
              {r.label === "Counteroffer" && deal?.deal.status !== "confirmed" && (
                <><p>{c.name.split(" ")[0]} countered. Find a deal that works for both sides.</p>
                  <Btn kind="r" onClick={() => go("yes")}>Negotiate <Arrow /></Btn></>
              )}
              {deal?.deal.status === "confirmed" && <DealDone deal={deal.deal} format={brief.format} who={c.name.split(" ")[0]} manager />}
              {r.label === "Yes" && deal?.deal.status !== "confirmed" && (
                <p>{r.stale ? <>This yes is to an older offer (v{saved.replyVersion}). The current offer is v{cur?.version}, so nothing is agreed yet.</> : <>Nothing is agreed until the reply is checked.</>} Ask {c.name.split(" ")[0]} to confirm v{cur?.version}.</p>
              )}
              {r.label === "No" && (
                <><p>{c.name.split(" ")[0]} said no. No more messages about this offer.</p>
                  <FillSpot />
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
                  {!draft.blocked && (draft.sent
                    ? <p className="m sent">Sent (simulated) ✓</p>
                    : <Btn kind="o" onClick={() => patch((p) => ({ drafts: { ...p.drafts, [cid]: { ...draft, sent: true } }, log: [...p.log, `Message to ${c.name} approved and sent (simulated).`] }))}>Send</Btn>)}
                </div>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

// What the model would do with its own label, and what Matchpoint does after the checks.
const ACT: Record<Label, string> = {
  Yes: "count it as a yes", No: "close the thread", Counteroffer: "open a negotiation",
  Question: "answer the question", Unclear: "ask what they meant",
};

/** Claude's reading, then each code check, then the result: where the checks overrule the model, it shows. */
function Audit({ r, replyVersion, current }: { r: Reading; replyVersion: number; current: number | null }) {
  if (!r.ai_label) return null;
  const changed = r.ai_label !== r.label || r.trust !== "sure";
  const numbers = r.packages.length > 0 || Object.values(r.global_changes ?? {}).some((v) => v != null);
  const result = r.stale ? `ask for a yes to v${current}` : r.trust === "needs_human" ? "wait for you" : r.trust === "please_check" ? `${ACT[r.label]}, after you check` : ACT[r.label];
  return (
    <div className={`audit ${changed ? "overruled" : ""}`}>
      <p className="m label-s">Claude’s reading, then the code checks</p>
      <ol>
        <li><span className="m k">Claude</span> <span>{LABEL[r.ai_label]}. On its own, it would {ACT[r.ai_label]}.</span></li>
        <li><span className="m k">Quotes</span> <span>{r.evidence.length} found word for word in the message{r.dropped_quotes.length > 0 ? `; ${r.dropped_quotes.length} rejected: ${r.dropped_quotes.map((q) => `“${q}”`).join(", ")}` : ""}.</span></li>
        {numbers && <li><span className="m k">Numbers</span> <span>Every price, count and day re-read from those quotes.</span></li>}
        <li><span className="m k">Version</span> <span>{r.stale ? `Answers v${replyVersion}; the current offer is v${current}. Not counted.` : `Answers offer v${replyVersion}.`}</span></li>
        {r.trust_reasons.filter((x) => !x.startsWith("This yes answers version")).map((x) => <li key={x}><span className="m k">Check</span> <span>{x}</span></li>)}
        <li className="res"><span className="m k">Result</span> <span><strong>{LABEL[r.label]}</strong>, {r.trust === "sure" ? "clear" : r.trust === "please_check" ? "check this" : "you decide"}: Matchpoint will {result}.</span></li>
      </ol>
      <details className="json">
        <summary className="m">The reading as JSON (what the API returns)</summary>
        <pre>{JSON.stringify(r, null, 2)}</pre>
      </details>
    </div>
  );
}
