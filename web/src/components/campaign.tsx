import { useEffect, useState } from "react";
import { api } from "../api";
import { campaignTotals } from "../campaign";
import { useApp } from "../store";
import type { Lineup, Pick } from "../types";
import { money } from "../format";
import { Arrow, Btn, Private } from "./ui";
import { lostText } from "./guide";

const $ = (c: number | null | undefined) => <Private who="Brand only" quiet>{money(c)}</Private>;

/** Where the campaign's money and spots stand, shown on every campaign screen. */
export function BudgetBar() {
  const { s, brief } = useApp();
  if (!brief || brief.campaign_budget_cents === null) return null;
  const t = campaignTotals(s, brief);
  const pct = (c: number) => `${Math.min(100, Math.max(0, (c / brief.campaign_budget_cents!) * 100))}%`;
  return (
    <div className="budget" aria-label="Campaign budget">
      <div className="meter" aria-hidden={s.screenShare}>
        {!s.screenShare && <><span className="agreed" style={{ width: pct(t.agreed) }} /><span className="talks" style={{ width: pct(t.talks) }} /></>}
      </div>
      <p className="m">
        <span><b>Agreed</b> {$(t.agreed)}</span>
        <span><b>In talks</b> {$(t.talks)}</span>
        <span><b>Left</b> {$(t.left)} of {$(t.budget)}</span>
        <span><b>Spots</b> {t.agreedCount} agreed · {t.talksCount} in talks · {t.open} open of {t.wanted}</span>
      </p>
    </div>
  );
}

/** The exact best group for the budget, recomputed as deals move. */
export function useLineup(): Lineup | null {
  const { s, brief } = useApp();
  const [lineup, setLineup] = useState<Lineup | null>(null);
  const t = brief ? campaignTotals(s, brief) : null;
  const keyKeep = JSON.stringify(t?.keep ?? {});
  useEffect(() => {
    if (!brief || !s.kit) return;
    const h = setTimeout(() => {
      api.lineup(brief, s.kit!.creators, t!.keep, [...s.declined, ...s.silent]).then(setLineup).catch(() => setLineup(null));
    }, 150);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brief, s.kit, s.declined, s.silent, keyKeep]);
  return lineup;
}

/** Before any offer: the best group for the budget, with one button to invite them. */
export function LineupBox({ lineup }: { lineup: Lineup }) {
  const { s, brief, creator, run, sendOffers } = useApp();
  if (!brief || s.contacted.length > 0 || !lineup.picks.length) return null;
  const ids = lineup.picks.map((p) => p.creator_id);
  return (
    <div className="lineup">
      <p className="m label-s">Best {lineup.wanted} for {$(lineup.budget_cents)}</p>
      <p className="b who">{ids.map((id) => creator(id)?.name.split(" ")[0]).join(", ")}.</p>
      <p className="why">{s.screenShare ? lineup.explanation.replace(/\$[\d,]+/g, "••••") : lineup.explanation} Expected cost uses each creator’s private minimum when it is above the offer.</p>
      <div className="row">
        <Btn kind="r" onClick={() => run(`Sending the offer to ${ids.length} creators`, () => sendOffers(ids))}>Send offer to the {ids.length} picks <Arrow /></Btn>
        <span className="hint">Backups stay ready if someone says no.</span>
      </div>
    </div>
  );
}

/** After a no: ways to fill the open spot, each with the new total and who has to agree. */
export function FillSpot() {
  const { s, brief, creator, run, sendOffers, patch } = useApp();
  const lineup = useLineup();
  if (!brief || !s.kit) return null;
  const t = campaignTotals(s, brief);
  const lost = s.contacted.filter((id) => s.deals[id]?.deal.status === "declined" || s.silent.includes(id));
  if (t.open === 0 || lost.length === 0 || !lineup) return null;
  if ([...lineup.kept].sort().join() !== Object.keys(t.keep).sort().join()) return null;   // still recomputing
  const pending = s.approvals.find((a) => a.kind === "fewer_creators" && a.status === "open");
  const who = (id: string) => creator(id)!.name.split(" ")[0];
  const committed = t.agreed + t.talks;
  const best: Pick | undefined = lineup.picks[0];
  const alt = lineup.backups.filter((b) => b.creator_id !== best?.creator_id)
    .sort((a, b) => a.flags.length - b.flags.length || a.expected_cents - b.expected_cents)[0];
  const invite = (p: Pick) => run(`Sending the offer to ${creator(p.creator_id)!.name}`, () => sendOffers([p.creator_id]));
  const ask = () => patch((p) => ({
    approvals: [...p.approvals, { id: `a${p.approvals.length + 1}`, creator_id: lost[lost.length - 1], kind: "fewer_creators", amount_cents: 0, status: "open",
      text: `${lostText(s, who)}. Go ahead with ${t.wanted - 1} creators instead of ${t.wanted}? The campaign total would be ${money(committed)} of ${money(t.budget)}.` }],
    log: [...p.log, `Asked ${brief.brand} to go ahead with ${t.wanted - 1} creators (simulated).`],
  }));
  const flag = (p: Pick) => p.flags.find((f) => !f.startsWith("Gap")) ?? "No known conflicts with the offer.";
  return (
    <div className="fillspot">
      <p className="m label-s">Fill the spot · {t.open} of {t.wanted} open</p>
      {pending ? <p>Waiting for {brief.brand} to agree to {t.wanted - 1} creators.</p> : (
        <ul>
          {best && (
            <li>
              <p><strong>Invite {creator(best.creator_id)!.name}</strong> <span className="tag">Best fit left</span></p>
              <p className="hint">Fit {best.score} · {flag(best)}</p>
              <p className="tot">New total {$(committed + best.expected_cents)} of {$(t.budget)} · {who(best.creator_id)} must say yes</p>
              <Btn kind="k" onClick={() => invite(best)}>Send offer to {who(best.creator_id)} <Arrow /></Btn>
            </li>
          )}
          {alt && (
            <li>
              <p><strong>Invite {creator(alt.creator_id)!.name}</strong> <span className="tag">Fewest conflicts</span></p>
              <p className="hint">Fit {alt.score} · {flag(alt)}</p>
              <p className="tot">New total {$(committed + alt.expected_cents)} of {$(t.budget)} · {who(alt.creator_id)} must say yes</p>
              <Btn kind="o" onClick={() => invite(alt)}>Send offer to {who(alt.creator_id)} <Arrow /></Btn>
            </li>
          )}
          {t.wanted > 1 && (
            <li>
              <p><strong>Go ahead with {t.wanted - 1} creators</strong></p>
              <p className="hint">Saves the open spot’s budget.</p>
              <p className="tot">Total stays {$(committed)} of {$(t.budget)} · {brief.brand} must agree</p>
              <Btn kind="o" onClick={ask}>Ask {brief.brand} <Arrow /></Btn>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
