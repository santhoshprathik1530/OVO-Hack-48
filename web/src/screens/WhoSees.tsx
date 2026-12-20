import { Head, Kicker } from "../components/ui";

const ROWS: [string, string, string, string][] = [
  ["Opening offer (fee, deliverables, usage, exclusivity, deadline)", "Yes", "Yes", "Yes"],
  ["Brand's approved ceiling and minimums", "Yes (lock tag)", "Yes", "Never"],
  ["Creator's rate floor and private limits", "Yes (lock tag)", "Never", "Yes"],
  ["Headroom and gap amounts", "Yes (lock tag)", "Never", "Never"],
  ["Creator's messages and quoted evidence", "Yes", "Summary only", "Own messages"],
  ["Offer versions and which one was accepted", "Yes", "Status and price", "Yes"],
  ["Remembered facts (limits the creator stated, deals they confirmed)", "Yes, with source and expiry", "Never", "Yes, and can delete them"],
  ["Outgoing drafts", "Yes, checked for private amounts", "No", "Only what is sent"],
];

export function WhoSees() {
  return (
    <div>
      <Kicker>Privacy</Kicker>
      <Head sub="Screen-share mode hides every private value on the manager's screen. Drafts are blocked if they contain a private amount.">Who sees what.</Head>
      <table className="terms">
        <thead><tr><th>Information</th><th>Manager</th><th>Brand</th><th>Creator</th></tr></thead>
        <tbody>{ROWS.map((r) => <tr key={r[0]}><th scope="row">{r[0]}</th><td>{r[1]}</td><td>{r[2]}</td><td>{r[3]}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
