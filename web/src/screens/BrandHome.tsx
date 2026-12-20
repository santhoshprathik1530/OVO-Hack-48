import { limitsOf, useApp } from "../store";
import { money } from "../format";
import { campaignTotals } from "../campaign";
import { Arrow, Btn, Head, Kicker } from "../components/ui";
import { BriefEditor } from "./Brief";

const BRAND_STATUS: Record<string, string> = {
  offered: "Offer sent, awaiting reply", awaiting_creator: "Revised offer sent, awaiting reply", countered: "Negotiating",
  question_open: "Creator asked a question", needs_clarification: "Clarifying with creator", needs_reconfirmation: "Reconfirming",
  revised_pending_approval: "Negotiating", confirmed: "Confirmed", declined: "Declined",
};

export function BrandHome() {
  const { s, brief, creator, updateBrief, patch } = useApp();
  if (!brief) return null;
  const open = s.approvals.filter((a) => a.status === "open");

  function decide(id: string, ok: boolean) {
    const a = s.approvals.find((x) => x.id === id)!;
    if (ok && a.kind === "fewer_creators") {
      updateBrief({ ...brief!, creators_wanted: Math.max(1, (brief!.creators_wanted ?? 1) - 1) });
    } else if (ok) {
      const ceiling = (brief!.limits.ceiling_cents ?? 0) + a.amount_cents;
      const nb = { ...brief!, limits: { ...brief!.limits, ceiling_cents: ceiling } };
      updateBrief(nb);
      patch((p) => ({ limits: { ...(p.limits ?? limitsOf(nb)), ceiling_cents: ceiling } }));
    }
    patch((p) => ({ approvals: p.approvals.map((x) => (x.id === id ? { ...x, status: ok ? "approved" : "declined" } : x)),
                    log: [...p.log, `Brand ${ok ? "approved" : "declined"}: ${a.text}`] }));
  }

  return (
    <div className="screen brand">
      <section className="col">
        <Kicker>Your campaign</Kicker>
        <Head sub="Edit anything. Your budget is never shown to creators.">{brief.brand}.</Head>
        <div className="grid2 text-fields">
          <label className="field"><span className="m">Campaign</span><input value={brief.campaign} onChange={(e) => updateBrief({ ...brief, campaign: e.target.value })} /></label>
          <label className="field"><span className="m">Goal</span><input value={brief.goal ?? ""} onChange={(e) => updateBrief({ ...brief, goal: e.target.value || null })} /></label>
          <label className="field"><span className="m">Category</span><input value={brief.category} onChange={(e) => updateBrief({ ...brief, category: e.target.value })} /></label>
          <label className="field"><span className="m">Product</span><input value={brief.product ?? ""} onChange={(e) => updateBrief({ ...brief, product: e.target.value || null })} /></label>
          <label className="field"><span className="m">Campaign budget (total)</span><input inputMode="decimal" value={brief.campaign_budget_cents !== null ? brief.campaign_budget_cents / 100 : ""} placeholder="Unknown"
                 onChange={(e) => updateBrief({ ...brief, campaign_budget_cents: e.target.value ? Math.round(Number(e.target.value) * 100) : null })} /></label>
          <label className="field"><span className="m">Creators wanted</span><input inputMode="numeric" value={brief.creators_wanted ?? ""} onChange={(e) => updateBrief({ ...brief, creators_wanted: e.target.value ? Number(e.target.value) : null })} /></label>
        </div>
        <label className="field"><span className="m">Creative requirements (one per line)</span>
          <textarea rows={3} value={brief.creative_requirements.join("\n")} onChange={(e) => updateBrief({ ...brief, creative_requirements: e.target.value.split("\n").filter(Boolean) })} /></label>
        <BriefEditor brief={brief} audience="brand" onChange={(b) => { updateBrief(b); patch({ limits: limitsOf(b) }); }} />
      </section>

      <section className="col wide">
        <Kicker>Post</Kicker>
        {!s.posted ? (
          <div className="post">
            <Head sub="Check the brief on the left, then send it to OVO. The talent manager finds the creators.">Ready to post?</Head>
            <Btn kind="r" onClick={() => patch((p) => ({ posted: true, log: [...p.log, `${brief.brand} posted “${brief.campaign}” to OVO.`] }))}>Post campaign to OVO <Arrow /></Btn>
          </div>
        ) : (
          <div className="post done">
            <Head sub="OVO’s talent manager has it. You’ll see each creator’s status below.">Posted to OVO ✓</Head>
          </div>
        )}
        {s.posted && <>
        <Kicker>Approvals</Kicker>
        <Head sub="Requests and notices about your budget or limits.">{open.length ? `${open.length} to review.` : "Nothing to review."}</Head>
        <ul className="approvals">
          {s.approvals.map((a) => (
            <li key={a.id} className={a.status}>
              <p>{a.text}</p>
              {a.status === "open" ? (
                <div className="row"><Btn kind="k" onClick={() => decide(a.id, true)}>Approve</Btn><Btn kind="o" onClick={() => decide(a.id, false)}>Decline</Btn></div>
              ) : <p className="m">{a.status === "noted" ? "For your information" : a.status}</p>}
            </li>
          ))}
        </ul>

        <Kicker>Creators</Kicker>
        <Head sub="Where each creator stands.">Status.</Head>
        <table className="terms">
          <thead><tr><th>Creator</th><th>Status</th><th>Price</th></tr></thead>
          <tbody>
            {s.contacted.map((id) => {
              const c = creator(id)!;
              const d = s.deals[id]?.deal;
              const v = d?.versions[d.versions.length - 1];
              const price = d?.status === "confirmed" ? `${money(v?.terms.fee_cents)} confirmed` : d?.status === "declined" ? "—" : `${money(v?.terms.fee_cents)} offered, not agreed`;
              return <tr key={id}><th scope="row">{c.name}</th><td>{d ? BRAND_STATUS[d.status] ?? d.status : "Not contacted"}</td><td>{price}</td></tr>;
            })}
          </tbody>
        </table>
        {s.contacted.length === 0 ? <p className="hint">No offers sent yet.</p> : (() => {
          const t = campaignTotals(s, brief);
          return <p className="total"><strong>{money(t.agreed)}</strong> agreed{t.talks ? <>, {money(t.talks)} still in talks</> : null}, of your {money(t.budget)} budget · {t.agreedCount} of {t.wanted} creators agreed.</p>;
        })()}
        </>}
      </section>
    </div>
  );
}
