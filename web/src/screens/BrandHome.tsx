import { limitsOf, useApp } from "../store";
import { money } from "../format";
import { Btn, Head, Kicker } from "../components/ui";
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
    if (ok) {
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
        <Kicker n="01">Your brief</Kicker>
        <Head sub="What OVO's booking form collects. Edit anything: the talent manager sees changes immediately. Your ceiling is never shown to creators.">{brief.brand}.</Head>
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
        <Kicker n="02">Approvals</Kicker>
        <Head sub="Requests from your talent manager that go beyond the limits you approved.">{open.length ? `${open.length} waiting.` : "Nothing waiting."}</Head>
        <ul className="approvals">
          {s.approvals.map((a) => (
            <li key={a.id} className={a.status}>
              <p>{a.text}</p>
              {a.status === "open" ? (
                <div className="row"><Btn kind="k" onClick={() => decide(a.id, true)}>Approve</Btn><Btn kind="o" onClick={() => decide(a.id, false)}>Decline</Btn></div>
              ) : <p className="m">{a.status}</p>}
            </li>
          ))}
        </ul>

        <Kicker n="03">Shortlist status</Kicker>
        <Head sub="Prices you know, and what is still open. Creators' private rates are not shown to you.">The board.</Head>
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
      </section>
    </div>
  );
}
