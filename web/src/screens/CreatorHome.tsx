import { useState } from "react";
import { api } from "../api";
import { useApp } from "../store";
import type { Creator, Usage } from "../types";
import { TERM_ROWS, date, termValue } from "../format";
import { Arrow, Btn, Head, Kicker } from "../components/ui";
import { DealDone } from "../components/guide";

const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

function Profile({ c, onChange }: { c: Creator; onChange: (c: Creator) => void }) {
  const set = <K extends keyof Creator>(k: K, v: Creator[K]) => onChange({ ...c, [k]: v });
  const toggle = (u: Usage) => set("usage_ok", c.usage_ok.includes(u) ? c.usage_ok.filter((x) => x !== u) : [...c.usage_ok, u]);
  return (
    <div className="grid2 text-fields">
      <label className="field"><span className="m">Handle</span><input value={c.handle} onChange={(e) => set("handle", e.target.value)} /></label>
      <label className="field"><span className="m">Followers</span><input inputMode="numeric" value={c.followers} onChange={(e) => set("followers", Number(e.target.value) || 0)} /></label>
      <label className="field"><span className="m">City</span><input value={c.city} onChange={(e) => set("city", e.target.value)} /></label>
      <label className="field"><span className="m">State (US)</span><input value={c.state} maxLength={2} onChange={(e) => set("state", e.target.value.toUpperCase())} /></label>
      <label className="field"><span className="m">Niches</span><input value={c.niches.join(", ")} onChange={(e) => set("niches", list(e.target.value))} /></label>
      <label className="field"><span className="m">Platforms</span><input value={c.platforms.join(", ")} onChange={(e) => set("platforms", list(e.target.value))} /></label>
      <label className="field"><span className="m">Your minimum per Reel (private)</span>
        <input inputMode="decimal" value={c.floor_per_deliverable_cents !== null ? c.floor_per_deliverable_cents / 100 : ""} placeholder="Unknown"
               onChange={(e) => set("floor_per_deliverable_cents", e.target.value ? Math.round(Number(e.target.value) * 100) : null)} /></label>
      <label className="field"><span className="m">Most exclusivity you accept (days)</span>
        <input inputMode="numeric" value={c.max_exclusivity_days ?? ""} placeholder="Unknown" onChange={(e) => set("max_exclusivity_days", e.target.value ? Number(e.target.value) : null)} /></label>
      <label className="field"><span className="m">Categories you won't work with</span><input value={c.blocked_categories.join(", ")} onChange={(e) => set("blocked_categories", list(e.target.value))} /></label>
      <label className="field"><span className="m">Busy until</span><input type="date" value={c.busy_until ?? ""} onChange={(e) => set("busy_until", e.target.value || null)} /></label>
      <fieldset className="field"><legend className="m">Usage you allow</legend>
        {(["organic", "paid"] as Usage[]).map((u) => (
          <label key={u} className="check"><input type="checkbox" checked={c.usage_ok.includes(u)} onChange={() => toggle(u)} /> {u === "organic" ? "Organic posts" : "Paid ads"}</label>
        ))}
      </fieldset>
    </div>
  );
}

export function CreatorHome() {
  const { s, brief, creator, run, patch, setDeal, updateCreator, learn } = useApp();
  const ME = s.me;
  const [text, setText] = useState("");
  const me = creator(ME);
  if (!me || !brief) return null;
  const out = s.deals[ME];
  const d = out?.deal;
  const versions = d ? [...d.versions].reverse() : [];
  const current = d?.versions[d.versions.length - 1];
  const mine = s.memory.filter((m) => m.creator_id === ME);

  async function accept(version: number) {
    await run("Sending your yes", async () => {
      const res = await api.deal("accept", { deal: d, version });
      setDeal(ME, res);
      await learn(ME, { deal: res.deal });
      patch((p) => ({ log: [...p.log, `${me!.name} accepted version ${version}.`] }));
    });
  }

  function send(kind: "Counter" | "Question") {
    if (!text.trim() || !current) return;
    patch((p) => ({
      inbox: [...p.inbox, { id: `m_${Date.now()}`, creator_id: ME, text: text.trim(), offer_version: current.version, from_creator_view: true }],
      log: [...p.log, `${me!.name} sent a ${kind.toLowerCase()} on version ${current.version}.`],
    }));
    setText("");
  }

  return (
    <div className="screen creator">
      <section className="col">
        <Kicker>Your profile</Kicker>
        <Head sub="Your minimum rate is private. Brands never see it.">{me.name}.</Head>
        <p className="m label-s">Your details</p>
        <Profile c={me} onChange={updateCreator} />
        <div className="saved">
          <p className="m label-s">Saved about you</p>
          <p className="hint">Only limits you stated and deals you agreed. Each expires; delete any time.</p>
          {mine.length === 0 ? <p className="empty">Nothing saved yet.</p> : (
            <ul className="memory">
              {mine.map((m) => (
                <li key={m.kind + m.term + m.recorded_on + m.text}>
                  <p>{m.text}</p>
                  {m.quote && <p className="hint">You wrote: “{m.quote}”</p>}
                  <p className="m">{m.source} · {date(m.recorded_on)} · expires {date(m.expires_on)}</p>
                  <button className="btn o sm" onClick={() => patch((p) => ({ memory: p.memory.filter((x) => x !== m), log: [...p.log, `${me!.name} deleted a saved fact.`] }))}>Delete</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="col wide">
        <Kicker>Offers</Kicker>
        <Head sub={d ? "You can accept the current offer only." : undefined}>{d ? `${brief.brand}.` : "Your offers."}</Head>
        {!d && <div className="empty"><p className="b">No offers yet.</p><p>When your OVO manager sends you a brand’s offer, it shows up here.</p></div>}
        {d && <DealDone deal={d} format={brief.format} who="You" />}
        <ol className="versions">
          {versions.map((v) => {
            const isCur = v.version === current?.version;
            const confirmed = d?.confirmed_version === v.version && d?.status === "confirmed";
            return (
              <li key={v.version} className={isCur ? "cur" : "old"}>
                <header>
                  <p className="b">Version {v.version}.</p>
                  <span className="m">{v.note}</span>
                  {confirmed ? <span className="tag label-yes">You accepted this</span> : isCur ? <span className="tag">Current</span> : <span className="tag minor">Replaced</span>}
                </header>
                <dl className="tl">
                  {TERM_ROWS.map((r) => <div key={r.key}><dt className="m">{r.label}</dt><dd>{termValue(v.terms, r.key, brief.format)}</dd></div>)}
                </dl>
                {isCur && !confirmed && d?.status !== "declined" && (
                  <div className="row">
                    <Btn kind="r" onClick={() => accept(v.version)}>Accept version {v.version} <Arrow /></Btn>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        {current && d?.status !== "confirmed" && (
          <div className="compose">
            <label className="field"><span className="m">Reply to offer v{current.version}</span>
              <textarea rows={3} maxLength={1500} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Could we do 45 days of exclusivity instead?" /></label>
            <div className="row">
              <Btn kind="k" disabled={!text.trim()} onClick={() => send("Counter")}>Send counter <Arrow /></Btn>
              <Btn kind="o" disabled={!text.trim()} onClick={() => send("Question")}>Ask a question</Btn>
            </div>
            <p className="hint">Goes to your OVO manager.</p>
          </div>
        )}
      </section>
    </div>
  );
}
