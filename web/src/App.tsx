import { useState } from "react";
import { useApp } from "./store";
import type { Role } from "./types";
import { SignIn } from "./screens/SignIn";
import { BriefScreen } from "./screens/Brief";
import { ReplyScreen } from "./screens/Reply";
import { FindMyYes } from "./screens/FindMyYes";
import { BrandHome } from "./screens/BrandHome";
import { CreatorHome } from "./screens/CreatorHome";
import { Results } from "./screens/Results";
import { BuiltBy } from "./screens/BuiltBy";
import { WhoSees } from "./screens/WhoSees";
import { NextStep, RoleBanner } from "./components/guide";
import { BudgetBar } from "./components/campaign";
import { ManagerHome } from "./screens/ManagerHome";

const VIEWS: { role: Role; me?: string; name: string; tag: string }[] = [
  { role: "creator", me: "c_maya", name: "Maya Reyes", tag: "creator" },
  { role: "creator", me: "c_priya", name: "Priya Nair", tag: "creator" },
  { role: "brand", name: "Halden Athletic", tag: "brand" },
  { role: "manager", name: "Talent manager", tag: "OVO" },
];

function Header() {
  const { s, patch, go, reset, creator } = useApp();
  const current = s.role === "creator" ? creator(s.me)?.name : VIEWS.find((v) => v.role === s.role)?.name;
  const [menu, setMenu] = useState(false);
  const tabs = [
    { id: "brief" as const, t: "Shortlist" },
    { id: "reply" as const, t: "Replies" },
    { id: "yes" as const, t: "Negotiate" },
  ];
  return (
    <header className="nav">
      <div className="wm">
        <span className="b">Matchpoint</span>
        <span className="m tagline">OVO Hack 48 prototype</span>
      </div>
      {s.role === "manager" && s.screen !== "home" && (
        <nav aria-label="Workspace">
          {tabs.map((t, i) => (
            <span key={t.id} className="step">
              {i > 0 && <span className="sep" aria-hidden>→</span>}
              <a href={`#${t.id}`} className={s.screen === t.id ? "on" : ""} aria-current={s.screen === t.id ? "page" : undefined}
                 onClick={(e) => { e.preventDefault(); go(t.id); }}>{t.t}</a>
            </span>
          ))}
        </nav>
      )}
      <div className="r">
        {s.role === "manager" && (
          <button className={`btn o sm ${s.screenShare ? "on" : ""}`} aria-pressed={s.screenShare} onClick={() => patch({ screenShare: !s.screenShare })}
                  title="Hide budgets and rates while you share your screen">
            {s.screenShare ? "Private numbers hidden" : "Hide private numbers"}
          </button>
        )}
        <div className="switch">
          <button className="btn o sm" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            {current ?? "Sign in"} <span aria-hidden>▾</span>
          </button>
          {menu && (
            <div className="menu" role="menu">
              <p className="m">View as</p>
              {VIEWS.map((v) => {
                const on = s.role === v.role && (!v.me || v.me === s.me);
                return (
                  <button key={v.name} role="menuitem" className={on ? "on" : ""} onClick={() => { patch(v.me ? { role: v.role, me: v.me } : { role: v.role }); setMenu(false); }}>
                    {v.name} <span className="m">{v.tag}</span>
                  </button>
                );
              })}
              <hr />
              <button role="menuitem" onClick={() => { patch({ role: null }); setMenu(false); }}>Main screen</button>
              <button role="menuitem" onClick={async () => { setMenu(false); await reset(); }}>Reset demo <span className="m">↺</span></button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

function CampaignBar() {
  const { s, brief, creator, go } = useApp();
  if (!brief || s.screen === "home") return null;
  const d = s.deals[s.creatorId];
  const c = creator(s.creatorId);
  const v = d?.deal.versions[d.deal.versions.length - 1];
  return (
    <section className="bar" aria-label="Campaign status">
      <div>
        <label className="camp-pick">
          <span className="m">Campaign</span>
          <select value={brief.id} onChange={(e) => e.target.value === "home" && go("home")} aria-label="Campaign">
            <option value={brief.id}>{brief.brand} · {brief.campaign}</option>
            <option value="home">← All campaigns</option>
          </select>
        </label>
        <p className="b big">{brief.campaign}.</p>
        <BudgetBar />
      </div>
      {d && c && s.screen !== "brief" && (
        <dl>
          <div><dt className="m">Creator</dt><dd>{c.name}</dd></div>
          <div><dt className="m">Offer</dt><dd>v{v?.version}</dd></div>
          <div><dt className="m">Status</dt><dd className={`status st-${d.deal.status}`}>{d.label}</dd></div>
          <div><dt className="m">Whose move</dt><dd>{d.who_acts === "nobody" ? "Done ✓" : d.who_acts === "creator" ? c.name.split(" ")[0] : d.who_acts === "manager" ? "You" : d.who_acts}</dd></div>
        </dl>
      )}
    </section>
  );
}

export default function App() {
  const { s, ready, busy, error, setError, reset } = useApp();
  const [drawer, setDrawer] = useState<"results" | "who" | "built" | null>(null);

  if (!ready || !s.kit) {
    return <main className="loading"><p className="b">Matchpoint.</p><p className="m">{error ?? "Loading the campaign…"}</p></main>;
  }
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <Header />
      {!s.role ? (
        <>
          <SignIn />
          <footer className="foot">
            <p className="m">Matchpoint · demo with made-up data · nothing is really sent</p>
            <div className="links">
              <button className="link m" onClick={() => setDrawer("results")}>Test results</button>
              <button className="link m" onClick={() => setDrawer("built")}>Built by</button>
            </div>
          </footer>
        </>
      ) : (
        <main id="main" tabIndex={-1}>
          {s.role === "manager" && <CampaignBar />}
          {s.role === "manager" ? <NextStep /> : <RoleBanner />}
          {error && (
            <div className="notice err" role="alert">
              <span>{error}</span>
              <button className="btn o sm" onClick={() => setError(null)}>Dismiss</button>
            </div>
          )}
          {s.role === "manager" && s.screen === "home" && <ManagerHome />}
          {s.role === "manager" && s.screen === "brief" && <BriefScreen />}
          {s.role === "manager" && s.screen === "reply" && <ReplyScreen />}
          {s.role === "manager" && s.screen === "yes" && <FindMyYes />}
          {s.role === "brand" && <BrandHome />}
          {s.role === "creator" && <CreatorHome />}
          <footer className="foot">
            <p className="m">Matchpoint · demo with made-up data · nothing is really sent</p>
            <div className="links">
              {s.role === "manager" && <button className="link m" onClick={() => setDrawer("who")}>Who sees what</button>}
              <button className="link m" onClick={() => setDrawer("results")}>Test results</button>
              <button className="link m" onClick={() => setDrawer("built")}>Built by</button>
              <button className="link m" onClick={() => reset()}>Reset demo ↺</button>
            </div>
          </footer>
        </main>
      )}
      {busy && <div className="busy" role="status" aria-live="polite"><span className="dot" /> {busy}</div>}
      {drawer && (
        <div className="drawer" role="dialog" aria-modal="true" aria-label={drawer === "who" ? "Who sees what" : drawer === "built" ? "Built by" : "Measured results"}>
          <div className="drawer-in">
            <button className="btn o sm close" onClick={() => setDrawer(null)} autoFocus>Close</button>
            {drawer === "results" ? <Results /> : drawer === "built" ? <BuiltBy /> : <WhoSees />}
          </div>
        </div>
      )}
    </>
  );
}
