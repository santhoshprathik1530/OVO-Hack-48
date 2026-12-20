import type { ReactNode } from "react";
import { useApp } from "../store";
import { campaignTotals } from "../campaign";
import { creatorStatus } from "./status";
import type { Deal } from "../types";
import { TERM_ROWS, termValue } from "../format";
import { Arrow } from "./ui";


function Banner({ kind, lead, children, action }: { kind: "todo" | "role" | "done"; lead: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className={`guide ${kind}`} role="status">
      <p><span className="m lead">{lead}</span> {children}</p>
      {action}
    </div>
  );
}

/** One line under the campaign bar telling the manager what to do now. */
export function NextStep() {
  const { s, brief, creator, go, patch, current } = useApp();
  const cid = s.creatorId;
  const c = creator(cid);
  const d = s.deals[cid]?.deal;
  const btn = (text: string, onClick: () => void) => <button className="btn k sm" onClick={onClick}>{text} <Arrow /></button>;
  if (s.screen === "home") {
    return s.posted
      ? <Banner kind="todo" lead="Next">Halden Athletic sent a new campaign. Open it.{btn("Open campaign", () => go("brief"))}</Banner>
      : <Banner kind="todo" lead="Next">No new campaigns yet. In the demo, post one as the brand.{btn("View as Halden Athletic", () => patch({ role: "brand" }))}</Banner>;
  }
  if (s.contacted.length === 0) {
    return <Banner kind="todo" lead="Next">Send the offer to the best {brief?.creators_wanted ?? ""} for the budget.{s.screen !== "brief" && btn("Go to shortlist", () => go("brief"))}</Banner>;
  }
  if (s.screen === "brief" && brief) {
    const t = campaignTotals(s, brief);
    const fresh = s.contacted.filter((id) => creatorStatus(s, id)[0] === "New reply");
    const declined = s.contacted.filter((id) => s.deals[id]?.deal.status === "declined");
    const name = (id: string) => creator(id)?.name.split(" ")[0];
    const open = (id: string) => btn(`Open ${name(id)}`, () => go("reply", id));
    if (t.agreedCount >= t.wanted) return <Banner kind="done" lead="Done ✓">All {t.wanted} spots agreed.</Banner>;
    if (fresh.length) return <Banner kind="todo" lead="Next">{fresh.length} new {fresh.length === 1 ? "reply" : "replies"}. Click <strong>Read all</strong> below.</Banner>;
    if (t.open > 0 && declined.length && !s.approvals.some((a) => a.kind === "fewer_creators" && a.status === "open"))
      return <Banner kind="todo" lead="Next">{declined.map(name).join(" and ")} said no. Fill the spot: options are below the list.</Banner>;
    const counter = s.contacted.find((id) => s.deals[id]?.deal.status === "countered");
    if (counter) return <Banner kind="todo" lead="Next">{name(counter)} countered. Open {name(counter)} to negotiate.{open(counter)}</Banner>;
    const confirm = s.contacted.find((id) => ["question_open", "needs_clarification", "needs_reconfirmation"].includes(s.deals[id]?.deal.status ?? ""));
    if (confirm) return <Banner kind="todo" lead="Next">{name(confirm)} needs an answer before anything is agreed.{open(confirm)}</Banner>;
    return <Banner kind="todo" lead="Next">Waiting for replies. {t.agreedCount} of {t.wanted} spots agreed.</Banner>;
  }
  if (!c || !d) return <Banner kind="todo" lead="Next">Pick a creator: <strong>Open</strong> on the shortlist.</Banner>;
  const first = c.name.split(" ")[0];
  const r = s.readings[cid]?.reading;
  const cur = current(cid);

  if (d.status === "confirmed") return <Banner kind="done" lead="Done ✓">Deal agreed with {first} on offer v{d.confirmed_version}.</Banner>;
  if (d.status === "declined") {
    return <Banner kind="todo" lead="Next">{first} said no. Fill the spot from the options below.
      {s.screen !== "reply" && btn("Go to replies", () => go("reply"))}</Banner>;
  }
  if (!r && !s.inbox.some((m) => m.creator_id === cid)) return <Banner kind="todo" lead="Next">Waiting for {first} to reply. Open another creator from the shortlist.</Banner>;
  if (!r) {
    return s.screen === "reply"
      ? <Banner kind="todo" lead="Next">Click <strong>Read reply</strong> on {first}’s message.</Banner>
      : <Banner kind="todo" lead="Next">{first} replied to your offer. Read the reply.{" "}{btn("Go to replies", () => go("reply"))}</Banner>;
  }
  if (r.label === "Counteroffer") {
    const sent = d.status === "awaiting_creator" && d.versions.length > 1;
    if (sent) {
      return <Banner kind="todo" lead="Next">New offer v{cur?.version} sent. {first} accepts or replies. See it from {first}’s side.
        {btn(`View as ${first}`, () => patch({ role: "creator", me: cid }))}</Banner>;
    }
    if (s.approvals.some((a) => a.status === "open" && a.creator_id === cid)) {
      return <Banner kind="todo" lead="Next">The brand has to approve the budget raise.
        {btn("View as Halden Athletic", () => patch({ role: "brand" }))}</Banner>;
    }
    if (s.screen !== "yes") return <Banner kind="todo" lead="Next">{first} countered. Find a deal both sides accept.{s.screen !== "reply" && btn("Negotiate", () => go("yes"))}</Banner>;
    if (s.chosen[cid]) return <Banner kind="todo" lead="Next">Check the message, then send the new offer to {first}.</Banner>;
    return <Banner kind="todo" lead="Next">Use the best option, or try “What if…?” to change the brand’s limits.</Banner>;
  }
  const toReply = s.screen !== "reply" ? btn("Go to replies", () => go("reply")) : null;
  if (r.label === "Yes") return <Banner kind="todo" lead="Next">{r.stale ? `${first} said yes to an older offer.` : "Check the reply."} Ask {first} to confirm v{cur?.version}.{toReply}</Banner>;
  if (r.label === "Question") return <Banner kind="todo" lead="Next">Send {first} the answer.{toReply}</Banner>;
  return <Banner kind="todo" lead="Next">Ask {first} what they meant. Nothing is agreed yet.{toReply}</Banner>;
}

/** Shown when the brand or creator view is open, so viewers know whose screen this is. */
export function RoleBanner() {
  const { s, patch, creator } = useApp();
  if (s.role !== "brand" && s.role !== "creator") return null;
  const d = s.deals[s.me]?.deal;
  const who = s.role === "brand" ? "Halden Athletic, the brand" : `${creator(s.me)?.name}, a creator`;
  let hint = "";
  if (s.role === "creator") {
    hint = !d ? "No offers yet." : d.status === "confirmed" ? "Deal agreed ✓" : d.status === "declined" ? "" : `Next: accept offer v${d.versions.length} or reply.`;
  } else {
    const open = s.approvals.filter((a) => a.status === "open").length;
    hint = !s.posted ? "Next: check the brief and post the campaign." : open ? `Next: approve or decline ${open === 1 ? "the request" : `${open} requests`}.` : "";
  }
  return (
    <Banner kind="role" lead="Viewing as" action={<button className="btn w sm" onClick={() => patch({ role: "manager" })}>Back to talent manager</button>}>
      <strong>{who}.</strong> This is what they see. {hint}
    </Banner>
  );
}

/** The payoff: final agreed terms. */
export function DealDone({ deal, format, who }: { deal: Deal; format: string; who: string }) {
  const v = deal.versions.find((x) => x.version === deal.confirmed_version);
  if (deal.status !== "confirmed" || !v) return null;
  return (
    <section className="done-card" aria-label="Deal agreed">
      <p className="m">Deal agreed · offer v{v.version}</p>
      <p className="b big">{who} said yes. ✓</p>
      <dl className="tl">
        {TERM_ROWS.map((r) => <div key={r.key}><dt className="m">{r.label}</dt><dd>{termValue(v.terms, r.key, format)}</dd></div>)}
      </dl>
    </section>
  );
}
