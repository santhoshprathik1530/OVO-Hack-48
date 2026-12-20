import { useApp } from "../store";
import type { Role } from "../types";
import { Arrow } from "../components/ui";

const PROFILES: { role: Role; n: string; who: string; what: string; sees: string }[] = [
  { role: "manager", n: "01", who: "Talent manager", what: "OVO Talent", sees: "Shortlist, replies, Find My Yes. Sees both sides' private limits, with lock tags." },
  { role: "brand", n: "02", who: "Halden Athletic", what: "Brand", sees: "Their brief and private budget ceiling, shortlist status, approval requests." },
  { role: "creator", n: "03", who: "Maya Reyes", what: "Creator", sees: "Their own profile and private rate floor, and the offers sent to them. Never the brand's ceiling." },
];

export function SignIn() {
  const { signIn } = useApp();
  return (
    <main id="main" className="signin">
      <p className="m kicker"><span className="num">N°01</span> What would make this a yes?</p>
      <h1 className="b hero">Get the creator’s yes.</h1>
      <p className="lede">Match a brand’s offer to creators, read every reply, and find the smallest change both sides can accept. The creator keeps the final say.</p>
      <p className="m demo-note">Demo sign-in · fictional accounts · no passwords</p>
      <ul className="profiles">
        {PROFILES.map((p) => (
          <li key={p.role}>
            <button className="profile" onClick={() => signIn(p.role)}>
              <span className="m num">{p.n} — {p.what}</span>
              <span className="b name">{p.who}.</span>
              <span className="sees">{p.sees}</span>
              <span className="m go">Sign in as {p.who.split(" ")[0]} <Arrow /></span>
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}
