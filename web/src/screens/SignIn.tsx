import { useApp } from "../store";
import type { Role } from "../types";
import { Arrow } from "../components/ui";

const PROFILES: { role: Role; me?: string; n: string; who: string; what: string; sees: string }[] = [
  { role: "creator", me: "c_maya", n: "01", who: "Maya Reyes", what: "Creator · new", sees: "Sets their rates and limits. Accepts or counters offers." },
  { role: "creator", me: "c_priya", n: "02", who: "Priya Nair", what: "Creator · returning", sees: "Worked with OVO before. Sees what Matchpoint saved about them." },
  { role: "brand", n: "03", who: "Halden Athletic", what: "Brand", sees: "Sets the brief and budget. Approves anything over budget." },
  { role: "manager", n: "04", who: "Talent manager", what: "OVO Talent", sees: "Finds creators, reads replies, negotiates the deal." },
];

export function SignIn() {
  const { signIn } = useApp();
  return (
    <main id="main" className="signin">
      <p className="m kicker"><span className="num">N°01</span> For talent managers</p>
      <h1 className="b hero">Get the creator’s yes.</h1>
      <p className="lede">Send a brand’s offer to the right creators, understand every reply, and close the deal both sides can agree to.</p>
      <p className="m demo-note">Pick a view · demo accounts</p>
      <ul className="profiles">
        {PROFILES.map((p) => (
          <li key={p.who}>
            <button className="profile" onClick={() => signIn(p.role, p.me)}>
              <span className="m num">{p.n} — {p.what}</span>
              <span className="b name">{p.who}.</span>
              <span className="sees">{p.sees}</span>
              <span className="m go">Open <Arrow /></span>
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}
