import { useApp } from "../store";
import { money } from "../format";
import { Arrow, Btn, Head, Kicker } from "../components/ui";

export function ManagerHome() {
  const { s, brief, go, patch } = useApp();
  if (!brief || !s.kit) return null;
  const past = s.kit.briefs.find((b) => b.id === "b_greenleaf");
  const sent = s.contacted.length;
  const replies = new Set(s.inbox.map((m) => m.creator_id)).size;
  return (
    <div className="screen home">
      <section className="col wide">
        <Kicker>Campaigns</Kicker>
        <Head sub="Campaigns brands sent to OVO.">Your campaigns.</Head>
        <p className="m label-s">New</p>
        {!s.posted ? (
          <div className="empty camp-empty">
            <p>No new campaigns yet.</p>
            <button className="btn o sm" onClick={() => patch({ role: "brand" })}>View as Halden Athletic <Arrow /></button>
          </div>
        ) : (
          <ul className="camps">
            <li className="camp new">
              <div>
                <p className="m">{brief.brand} · received today</p>
                <p className="b name">{brief.campaign}.</p>
                <p className="meta">{brief.product} · {money(brief.campaign_budget_cents)} total · {brief.creators_wanted} creators · {brief.platform} {brief.format}s</p>
              </div>
              <div className="act">
                <span className={`tag stt ${sent ? "stt-wait" : "stt-new"}`}>{sent ? `${sent} offers sent · ${replies} replies` : "New"}</span>
                <Btn kind="k" onClick={() => go("brief")}>Open campaign <Arrow /></Btn>
              </div>
            </li>
          </ul>
        )}
        {past && (
          <>
            <p className="m label-s">Past</p>
            <ul className="camps">
              <li className="camp old">
                <div>
                  <p className="m">{past.brand} · August 2026</p>
                  <p className="b name">{past.campaign}.</p>
                  <p className="meta">Closed · 1 deal agreed (Priya Nair)</p>
                </div>
                <div className="act"><span className="tag stt stt-agreed">Done</span></div>
              </li>
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
