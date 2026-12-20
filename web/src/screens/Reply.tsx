import { useState } from "react";
import { ApiError } from "../api";
import { useApp } from "../store";
import type { Draft, Label, Reading, Terms } from "../types";
import { TERM_ROWS, termValue, usage } from "../format";
import { Arrow, Btn, Head, Highlight, Kicker, LABEL, LabelTag, SourceTag, TrustTag } from "../components/ui";
import { DealDone } from "../components/guide";
import { creatorStatus } from "../components/status";
import { FillSpot } from "../components/campaign";
import { Offers } from "./FindMyYes";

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
  const [how, setHow] = useState(false);
  if (!brief || !s.kit) return null;
  const cid = s.creatorId;
  const c = creator(cid)!;
  const first = c.name.split(" ")[0];
  const cur = current(cid);
  const deal = s.deals[cid];
  const saved = s.readings[cid];
  const draft: Draft | undefined = s.drafts[cid];
  const inbox = s.inbox.filter((m) => m.creator_id === cid);
  const heard = s.heard?.[cid] ?? [];
  const unread = inbox.filter((m) => !heard.includes(m.text));
  if (!deal) {
    return (
      <div className="screen reply">
        <section className="col wide empty">
          <Kicker>Reply & negotiate</Kicker>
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
    setHow(false);
    await run(`Reading ${first}’s reply`, async () => {
      try {
        await readReply(cid, text, version);
        setTyped("");
      } catch (e) {
        if (e instanceof ApiError && (e.review || e.retry)) setFailed({ text, version, msg: e.message });
        else throw e;
      }
    });
  }

  const r = saved?.reading;
  const threads = s.contacted.map((id) => creator(id)!).filter(Boolean);
  const confirmed = deal.deal.status === "confirmed";
  const changes = r ? TERM_ROWS.map((row) => ({ row, said: replyCell(r, row.key, brief.format), offered: termValue(cur?.terms, row.key, brief.format) }))
    .filter((x) => !["Not mentioned", "Accepted as offered", "Declined"].includes(x.said) && x.said !== x.offered) : [];
  const ABOUT_KEY: Record<string, keyof Terms> = { usage: "usage", deadline: "deadline", fee: "fee_cents", exclusivity: "exclusivity_days", deliverables: "deliverables" };

  return (
    <div className="screen reply">
      <section className="col">
        <div className="who-row">
          <Kicker>Reply</Kicker>
          <select value={cid} onChange={(e) => { patch({ creatorId: e.target.value }); setHow(false); setFixing(null); }} aria-label="Creator">
            {threads.map((t) => <option key={t.id} value={t.id}>{t.name} · {creatorStatus(s, t.id)[0]}</option>)}
          </select>
        </div>
        <Head sub={<>Offer v{cur?.version}: {termValue(cur?.terms, "fee_cents")} · {termValue(cur?.terms, "deliverables", brief.format)} · {termValue(cur?.terms, "exclusivity_days").toLowerCase()} exclusivity</>}>{c.name}.</Head>

        {unread.map((m) => (
          <div key={m.id} className="newreply">
            <p className="m label-s">New reply{m.offer_version < (cur?.version ?? 1) ? `, written to offer v${m.offer_version}` : ""}</p>
            <p className="msg-s">“{m.text}”</p>
            <Btn kind="k" onClick={() => read(m.text, m.offer_version)}>Read reply <Arrow /></Btn>
          </div>
        ))}

        {r && (
          <>
            <div className="tags">
              <LabelTag l={r.label} />
              {r.also.map((a) => <LabelTag key={a} l={a} minor />)}
              <TrustTag t={r.trust} />
              <SourceTag source={r.source} seconds={saved.seconds} />
              {r.stale && <span className="tag trust-needs_human">Old offer</span>}
              {s.corrections.some((x) => x.creator_id === cid && x.text === saved.text && x.to === r.label) && <span className="tag fixed">Corrected by you</span>}
              {!confirmed && fixing === null && <button className="link m fixlink" onClick={() => setFixing(r.label)}>Correct this</button>}
            </div>
            {fixing !== null && (
              <div className="fix" role="group" aria-label="Correct the reading">
                <p className="m label-s">What did {first} mean?</p>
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
            <p className="gist b">{summary(r, first, saved.replyVersion, confirmed)}</p>
            <Highlight text={saved.text} spans={r.evidence} conflicts={r.conflicts} ignoredFrom={r.ignored_from} />
            <Checks r={r} replyVersion={saved.replyVersion} current={cur?.version ?? null} first={first} open={how} onToggle={() => setHow((h) => !h)} />
            {how && <Audit r={r} replyVersion={saved.replyVersion} current={cur?.version ?? null} />}

            {changes.length > 0 && (
              <div className="changes">
                <p className="m label-s">What {first} changed</p>
                <ul>
                  {changes.map(({ row, said, offered }) => {
                    const q = r.questions.find((x) => ABOUT_KEY[x.about] === row.key);
                    return (
                      <li key={row.key}>
                        <span className="m k">{row.label}</span>
                        {said === "Asked a question"
                          ? <span>Asked: “{q?.text ?? "a question"}”</span>
                          : <span><s className="was">{offered}</s> <span aria-hidden>→</span><span className="sr"> changed to </span> <strong>{said}</strong></span>}
                        <span className="m act">{actionCell(r, row.key, cur!.terms, brief.limits.min_exclusivity_days)}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </>
        )}

        {!r && unread.length === 0 && <p className="hint">No reply from {first} yet.</p>}
        <details className="paste-reply" open={!r && unread.length === 0}>
          <summary className="m">Got a new message from {first}? Paste it</summary>
          <textarea rows={3} maxLength={1500} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={`Paste ${first}’s message`} aria-label={`Paste ${first}’s message`} />
          <Btn kind="o" disabled={!typed.trim()} onClick={() => read(typed, cur?.version ?? 1)}>Read <Arrow /></Btn>
        </details>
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
        <Kicker>{r?.label === "Counteroffer" && !confirmed ? "Negotiate" : "Next step"}</Kicker>
        {!r ? (
          <div className="empty"><p className="b">Read {first}’s reply first.</p><p>Then this side shows what to do: confirm a yes, find an offer both sides accept, or fill the spot after a no.</p></div>
        ) : confirmed ? (
          <>
            <DealDone deal={deal.deal} format={brief.format} who={first} manager />
            {draft && r.label === "Yes" && <DraftBox draft={draft} first={first} onSend={() => patch((p) => ({ drafts: { ...p.drafts, [cid]: { ...draft, sent: true } }, log: [...p.log, `Message to ${c.name} approved and sent (simulated).`] }))} />}
          </>
        ) : (
          <>
            {r.label === "Counteroffer" && <Offers />}
            {r.label === "Yes" && (
              <p>{r.stale ? <>This yes is to an older offer (v{saved.replyVersion}). The current offer is v{cur?.version}, so nothing is agreed yet.</> : <>Nothing is agreed until the reply is checked.</>} Ask {first} to confirm v{cur?.version}.</p>
            )}
            {r.label === "No" && (
              <><p>{first} said no. No more messages about this offer.</p>
                <FillSpot />
              </>
            )}
            {r.label === "Question" && <p>Answered from the brief. Anything the brief doesn’t cover goes to the brand.</p>}
            {r.label === "Unclear" && <p>Mixed signals, so nothing is agreed. Ask {first} to clarify.</p>}
            {draft && r.label !== "Counteroffer" && <DraftBox draft={draft} first={first} onSend={() => patch((p) => ({ drafts: { ...p.drafts, [cid]: { ...draft, sent: true } }, log: [...p.log, `Message to ${c.name} approved and sent (simulated).`] }))} />}
          </>
        )}
      </section>
    </div>
  );
}

function DraftBox({ draft, first, onSend }: { draft: Draft; first: string; onSend: () => void }) {
  return (
    <div className={`draft ${draft.blocked ? "blocked" : ""}`}>
      <p className="m">Message to {first} (draft)</p>
      <p className="dtext">{draft.text}</p>
      {draft.unanswered.length > 0 && <p className="hint">Needs the brand: {draft.unanswered.map((q) => `“${q}”`).join(", ")}</p>}
      {draft.blocked && <p className="hint err">{draft.block_reasons.join(" ")}</p>}
      {!draft.blocked && (draft.sent ? <p className="m sent">Sent (simulated) ✓</p> : <Btn kind="r" onClick={onSend}>Send to {first} <Arrow /></Btn>)}
    </div>
  );
}

const AS: Record<Label, string> = { Yes: "a yes", No: "a no", Counteroffer: "a counteroffer", Question: "a question", Unclear: "unclear" };

/** One line: did the code checks back Claude's reading? The full panel opens on request. */
function Checks({ r, replyVersion, current, first, open, onToggle }: { r: Reading; replyVersion: number; current: number | null; first: string; open: boolean; onToggle: () => void }) {
  if (!r.ai_label) return null;
  const quotes = `${r.evidence.length} ${r.evidence.length === 1 ? "quote" : "quotes"} found word for word`;
  let kind = "ok", text: string;
  if (r.stale) { kind = "bad"; text = `Claude read this as ${AS[r.ai_label]}, but it answers offer v${replyVersion} and the current offer is v${current}. Not counted.`; }
  else if (r.trust !== "sure") { kind = "warn"; text = `Claude read this as ${AS[r.ai_label]}, but a check didn’t pass: ${r.trust_reasons[0] ?? "please check"} ${r.trust === "needs_human" ? "You decide." : "Check it."}`; }
  else text = `Checked by code: ${quotes}, numbers match the message, answers offer v${replyVersion}.`;
  return (
    <p className={`checks ${kind}`}>
      <span aria-hidden>{kind === "ok" ? "✓" : kind === "bad" ? "✗" : "!"}</span> <span>{text}</span>{" "}
      <button className="link m" onClick={onToggle} aria-expanded={open}>{open ? "Hide details" : `How ${first}’s reply was read`}</button>
    </p>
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
