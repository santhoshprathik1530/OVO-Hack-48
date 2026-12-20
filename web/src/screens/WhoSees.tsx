import { Head, Kicker } from "../components/ui";

const ROWS: [string, string, string, string][] = [
  ["The offer (fee, Reels, usage, exclusivity, due date)", "Yes", "Yes", "Yes"],
  ["Brand's max budget and limits", "Yes (locked)", "Yes", "Never"],
  ["Creator's minimum rate and limits", "Yes (locked)", "Never", "Yes"],
  ["How far over or under budget", "Yes (locked)", "Never", "Never"],
  ["Creator's messages", "Yes", "Summary only", "Own messages"],
  ["Offer versions and which was agreed", "Yes", "Status and price", "Yes"],
  ["Remembered facts (limits the creator stated, deals they confirmed)", "Yes, with source and expiry", "Never", "Yes, and can delete them"],
  ["Draft messages", "Yes (private numbers blocked)", "No", "Only what is sent"],
];

export function WhoSees() {
  return (
    <div>
      <Kicker>Privacy</Kicker>
      <Head sub="“Hide private numbers” masks them on the manager’s screen. Drafts can never include them.">Who sees what.</Head>
      <table className="terms">
        <thead><tr><th>Information</th><th>Manager</th><th>Brand</th><th>Creator</th></tr></thead>
        <tbody>{ROWS.map((r) => <tr key={r[0]}><th scope="row">{r[0]}</th><td>{r[1]}</td><td>{r[2]}</td><td>{r[3]}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
