import { Head, Kicker } from "../components/ui";

const TEAM: { name: string; photo: string; github: string; linkedin: string }[] = [
  { name: "Santhosh Kasam", photo: "/team/santhosh.jpg", github: "santhoshprathik1530", linkedin: "https://www.linkedin.com/in/kasamsanthoshprathik/" },
  { name: "Keta Patel", photo: "/team/keta.jpg", github: "keta2208", linkedin: "https://www.linkedin.com/in/keta2002/" },
];

const REPO = "https://github.com/santhoshprathik1530/OVO-Hack-48";

export function BuiltBy() {
  return (
    <div>
      <Kicker>OVO Hack 48 · Track 2</Kicker>
      <Head sub="Matchpoint was built for OVO Hack 48, Track 2: get the creator’s yes.">Built by.</Head>
      <ul className="team">
        {TEAM.map((p) => (
          <li key={p.github}>
            <img className="face" src={p.photo} alt={p.name} width={96} height={96} />
            <div>
            <p className="b name">{p.name}</p>
            <p className="m links">
              <a href={`https://github.com/${p.github}`} target="_blank" rel="noreferrer">GitHub</a>
              {p.linkedin && <a href={p.linkedin} target="_blank" rel="noreferrer">LinkedIn</a>}
            </p>
            </div>
          </li>
        ))}
      </ul>
      <p className="m"><a href={REPO} target="_blank" rel="noreferrer">Source code on GitHub</a></p>
    </div>
  );
}
