import type { ReactNode } from "react";
import { useApp } from "../store";
import type { Span, Trust, Label } from "../types";

/** A private value: visible to the manager with a lock tag; masked in screen-share mode. */
export function Private({ who, children, quiet }: { who: "Brand only" | "Creator only"; children: ReactNode; quiet?: boolean }) {
  const { s } = useApp();
  return (
    <span className="private">
      {s.screenShare && s.role === "manager" ? <span className="masked" aria-label="Hidden in screen-share mode">••••</span> : children}
      {!quiet && <span className="lock" title={`Private: ${who.toLowerCase()} and the manager`}>
        <svg aria-hidden width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><rect x="5" y="11" width="14" height="10" rx="1" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
        {who}
      </span>}
    </span>
  );
}

export function Kicker({ n, children }: { n?: string; children: ReactNode }) {
  return <p className="m kicker">{n && <span className="num">{n} —</span>} {children}</p>;
}

export function Head({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="head">
      <h2 className="b">{children}</h2>
      {sub && <p className="sub">{sub}</p>}
    </div>
  );
}

const TRUST: Record<Trust, string> = { sure: "Clear", please_check: "Check this", needs_human: "You decide" };
export const TrustTag = ({ t }: { t: Trust }) => <span className={`tag trust-${t}`}>{TRUST[t]}</span>;
export const LABEL: Record<Label, string> = { Yes: "Said yes", No: "Declined", Counteroffer: "Counter", Question: "Question", Unclear: "Unclear" };
export const LabelTag = ({ l, minor }: { l: Label; minor?: boolean }) => <span className={`tag label-${l.toLowerCase()}${minor ? " minor" : ""}`}>{minor ? `+ ${LABEL[l]}` : LABEL[l]}</span>;

export function SourceTag({ source, seconds }: { source: string; seconds?: number }) {
  const text = source === "fixture" ? "Recorded AI reading" : source === "ai" ? `Read live by AI${seconds ? ` · ${seconds.toFixed(1)} s` : ""}` : source;
  return <span className={`tag source source-${source}`} title={source === "fixture" ? "Claude’s reading of this sample reply, recorded once so the demo is repeatable. Code checks ran again just now. Any other reply is read live." : "Read live by Claude, then checked by code."}>{text}</span>;
}

/** The creator's message with exact evidence highlighted. */
export function Highlight({ text, spans, conflicts = [], ignoredFrom = null }: { text: string; spans: Span[]; conflicts?: Span[]; ignoredFrom?: number | null }) {
  if (ignoredFrom != null && ignoredFrom < text.length) {
    return (
      <>
        <Highlight text={text.slice(0, ignoredFrom)} spans={spans} conflicts={conflicts} />
        <details className="ignored">
          <summary className="m">Not read: earlier emails and signature</summary>
          <blockquote className="msg">{text.slice(ignoredFrom)}</blockquote>
        </details>
      </>
    );
  }
  const marks = [...spans.map((s) => ({ ...s, k: "ev" })), ...conflicts.map((s) => ({ ...s, k: "cf" }))].sort((a, b) => a.start - b.start);
  const out: ReactNode[] = [];
  let i = 0;
  marks.forEach((m, n) => {
    if (m.start < i) return;
    if (m.start > i) out.push(text.slice(i, m.start));
    out.push(<mark key={n} className={m.k}>{text.slice(m.start, m.end)}</mark>);
    i = m.end;
  });
  out.push(text.slice(i));
  return <blockquote className="msg">{out}</blockquote>;
}

export function Arrow() {
  return <span className="arr" aria-hidden>→</span>;
}

export function Btn({ children, kind = "k", ...p }: { kind?: "k" | "o" | "r" | "w" } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button className={`btn ${kind}`} {...p}>{children}</button>;
}

export function Field({ label, children, hint }: { label: ReactNode; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="field">
      <span className="m">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

/** Screen-share mode: hide every dollar amount in a sentence unless it is public (an offered or creator-stated fee, or a difference of two). */
export function useMask(publicCents: (number | null | undefined)[]) {
  const { s } = useApp();
  const pub = publicCents.filter((x): x is number => x != null);
  const ok = new Set<number>(pub);
  pub.forEach((a) => pub.forEach((b) => a > b && ok.add(a - b)));
  return (text: string) => !(s.screenShare && s.role === "manager") ? text
    : text.replace(/\$([\d,]+(?:\.\d+)?)/g, (m, n) => (ok.has(Math.round(Number(n.replace(/,/g, "")) * 100)) ? m : "$••••"));
}
