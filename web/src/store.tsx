import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "./api";
import type { AppState, Brief, Creator, Deal, DealOut, InboxReply, Kit, Label, Limits, Memory, Reading, Role, Screen, Terms } from "./types";
import { creatorStatus } from "./components/status";

const KEY = "matchpoint-demo-v5";
const DEMO_BRIEF = "b_halden";
const DEMO_CREATOR = "c_maya";
// Replies already waiting when the demo opens (the rest are samples the manager can pick).
const WAITING = ["r_maya_counter", "r_priya_yes", "r_tessa_fee", "r_luis_no", "r_noah_question", "r_ivy_mixed"];

const blank: AppState = {
  role: null, screen: "home", kit: null, briefId: DEMO_BRIEF, creatorId: DEMO_CREATOR, deals: {}, readings: {},
  inbox: [], approvals: [], limits: null, preference: "fewest", chosen: {}, drafts: {}, declined: [], contacted: [],
  screenShare: false, me: DEMO_CREATOR, posted: false, memory: [], corrections: [], nudged: {}, silent: [], log: [],
};

const NEXT_ACTION: Record<Label, string> = {
  Yes: "confirm_current_version", No: "close_and_offer_next", Counteroffer: "open_find_my_yes",
  Question: "answer_from_brief", Unclear: "ask_for_clarification",
};
const today = () => new Date().toISOString().slice(0, 10);

// Priya worked with OVO before, so Matchpoint already has two facts about them: a limit in Priya's own words and a past deal.
// Same rules as anything learned live: a source, an expiry, and a past price is never a rate.
const RETURNING: Memory[] = [
  { creator_id: "c_priya", kind: "stated_limit", term: "exclusivity_days", value: 60, terms: null,
    text: "Priya accepts at most 60 days of exclusivity.", source: "Priya's reply on the Greenleaf Tea Co. offer",
    quote: "I never go past 60 days of exclusivity", recorded_on: "2026-10-02", expires_on: "2027-03-31" },
  { creator_id: "c_priya", kind: "agreed_deal", term: "deal", value: null,
    terms: { fee_cents: 240000, deliverables: 2, usage: "paid", exclusivity_days: 60, deadline: "2026-09-30" },
    text: "Agreed with Greenleaf Tea Co.: 2 Reels for $2,400, 60 days of exclusivity. A past agreement, not Priya's standard rate.",
    source: "Priya confirmed version 1 of the Greenleaf Tea Co. offer", quote: null, recorded_on: "2026-08-14", expires_on: "2027-08-14" },
];

function load(): AppState | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const saved = { ...blank, ...JSON.parse(raw) };
    return saved.screen === "yes" ? { ...saved, screen: "reply" } : saved;  // Negotiate now lives on the reply page
  } catch {
    return null;
  }
}

// The demo starts before anything happens: no campaign posted, no offers sent.
async function seed(kit: Kit): Promise<AppState> {
  const brief = kit.briefs.find((b) => b.id === DEMO_BRIEF)!;
  return { ...blank, kit, limits: limitsOf(brief), memory: RETURNING };
}

/** The scripted replies that "arrive" once an offer goes to a creator (simulated). */
// In the demo, Maya's quick yes to version 1 arrives just after version 2 goes out: the two messages crossed.
// It shows how Matchpoint treats a yes to an older offer.
const CROSSED: Record<string, string> = { c_maya: "r_maya_stale" };
export function crossedReply(kit: Kit, cid: string, inbox: InboxReply[]): InboxReply[] {
  const id = CROSSED[cid];
  if (!id || inbox.some((m) => m.id === id)) return [];
  return kit.threads.filter((t) => t.brief_id === DEMO_BRIEF && t.creator_id === cid).flatMap((t) => t.replies).filter((r) => r.id === id)
    .map((r) => ({ id: r.id, creator_id: cid, text: r.text, offer_version: r.offer_version, from_creator_view: false }));
}

function arrivals(kit: Kit, ids: string[]): InboxReply[] {
  return kit.threads.filter((t) => t.brief_id === DEMO_BRIEF && ids.includes(t.creator_id)).flatMap((t) =>
    t.replies.filter((r) => WAITING.includes(r.id)).map((r) => ({ id: r.id, creator_id: t.creator_id, text: r.text, offer_version: r.offer_version, from_creator_view: false })));
}

export const limitsOf = (b: Brief): Limits => ({
  ceiling_cents: b.limits.ceiling_cents, min_deliverables: b.limits.min_deliverables, min_exclusivity_days: b.limits.min_exclusivity_days,
});

interface Ctx {
  s: AppState;
  ready: boolean;
  busy: string | null;
  error: string | null;
  setError: (e: string | null) => void;
  patch: (p: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
  brief: Brief | null;
  creator: (id: string) => Creator | undefined;
  current: (creatorId: string) => { version: number; terms: Terms } | null;
  signIn: (r: Role, me?: string) => void;
  go: (screen: Screen, creatorId?: string) => void;
  reset: () => Promise<void>;
  run: <T>(label: string, f: () => Promise<T>) => Promise<T | undefined>;
  setDeal: (creatorId: string, d: DealOut) => void;
  updateBrief: (b: Brief) => void;
  updateCreator: (c: Creator) => void;
  learn: (creatorId: string, from: { reading?: Reading; deal?: Deal }) => Promise<void>;
  sendOffers: (ids: string[]) => Promise<void>;
  readReply: (creatorId: string, text: string, version: number) => Promise<Reading>;
  readAll: () => Promise<{ read: number; failed: string[] }>;
  correct: (creatorId: string, label: Label) => Promise<void>;
  nudge: (creatorId: string) => string;
  markNoReply: (creatorId: string) => void;
}

const AppCtx = createContext<Ctx | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<AppState>(() => load() ?? blank);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const latest = useRef(s);
  latest.current = s;

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      try {
        if (!s.kit) {
          const kit = await api.kit();
          const seeded = await seed(kit);
          setS((prev) => ({ ...seeded, role: prev.role }));
        }
      } catch (e) {
        setError(`Could not load the demo data: ${(e as Error).message}`);
      } finally {
        setReady(true);
      }
    })();
  }, [s.kit]);

  useEffect(() => {
    if (s.kit) localStorage.setItem(KEY, JSON.stringify(s));
  }, [s]);

  const patch = useCallback((p: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => {
    setS((prev) => ({ ...prev, ...(typeof p === "function" ? p(prev) : p) }));
  }, []);

  const run = useCallback(async <T,>(label: string, f: () => Promise<T>) => {
    setBusy(label);
    setError(null);
    try {
      return await f();
    } catch (e) {
      setError((e as Error).message);
      return undefined;
    } finally {
      setBusy(null);
    }
  }, []);

  // After a reading: draft the next message, and stop outreach on a no.
  const followUp = useCallback(async (cid: string, reading: Reading, b: Brief, c: Creator, terms: Terms, version: number) => {
    let d = null;
    if (reading.label === "Question") d = await api.draft("question", b, c, terms, reading.questions);
    else if (reading.label === "Unclear" || reading.stale) d = await api.draft("clarify", b, c, terms);
    else if (reading.label === "Yes") d = await api.draft("confirm", b, c, terms, [], version);
    if (d) patch((p) => ({ drafts: { ...p.drafts, [cid]: d! } }));
    if (reading.label === "No") patch((p) => ({ declined: [...new Set([...p.declined, cid])], log: [...p.log, `${c.name} said no to the offer.`] }));
  }, [patch]);

  const value = useMemo<Ctx>(() => {
    const brief = s.kit?.briefs.find((b) => b.id === s.briefId) ?? null;
    const value: Ctx = {
      s, ready, busy, error, setError, patch, brief, run,
      creator: (id) => s.kit?.creators.find((c) => c.id === id),
      current: (id) => {
        const d = s.deals[id]?.deal;
        if (!d) return null;
        const v = d.versions[d.versions.length - 1];
        return { version: v.version, terms: v.terms };
      },
      signIn: (role, me) => patch(me ? { role, me, screen: "home" } : { role, screen: "home" }),
      go: (screen, creatorId) => patch(creatorId ? { screen, creatorId } : { screen }),
      reset: async () => {
        localStorage.removeItem(KEY);
        setReady(false);
        const kit = await api.kit();
        const seeded = await seed(kit);
        setS((prev) => ({ ...seeded, role: prev.role, me: prev.me }));
        setReady(true);
      },
      setDeal: (id, d) => patch((p) => ({ deals: { ...p.deals, [id]: d } })),
      updateBrief: (b) => patch((p) => ({ kit: p.kit && { ...p.kit, briefs: p.kit.briefs.map((x) => (x.id === b.id ? b : x)) } })),
      learn: async (creatorId, from) => {
        const cur = latest.current;
        const c = cur.kit?.creators.find((x) => x.id === creatorId);
        const b = cur.kit?.briefs.find((x) => x.id === cur.briefId);
        if (!c || !b) return;
        try {
          const res = await api.memory({ memory: cur.memory, creator_id: creatorId, first_name: c.name.split(" ")[0], brand: b.brand, format: b.format, ...from });
          if (res.learned) patch({ memory: res.memory });
        } catch { /* memory is best-effort; the deal flow never depends on it */ }
      },
      sendOffers: async (ids) => {
        const cur = latest.current;
        const b = cur.kit?.briefs.find((x) => x.id === cur.briefId);
        if (!cur.kit || !b) return;
        const todo = ids.filter((id) => !cur.deals[id]);
        // What a creator told us before shapes their opening offer (e.g. an exclusivity limit), inside the brand's limits.
        const made = await Promise.all(todo.map((id) => {
          const c = cur.kit!.creators.find((x) => x.id === id)!;
          return api.deal("new", { brief_id: b.id, creator_id: id, creator_name: c.name, terms: b.offer, memory: cur.memory, today: today() });
        }));
        const shaped = made.filter((d) => d.deal.versions[0].note !== "Opening offer").map((d) => `${d.deal.creator_name}: ${d.deal.versions[0].note}`);
        const kit = cur.kit;
        patch((p) => ({
          deals: { ...p.deals, ...Object.fromEntries(todo.map((id, i) => [id, made[i]])) },
          contacted: [...p.contacted, ...todo],
          inbox: [...p.inbox, ...arrivals(kit, todo)],
          log: [...p.log, `Offer sent to ${todo.length} creator${todo.length === 1 ? "" : "s"} (simulated).`, ...shaped],
        }));
      },
      readReply: async (cid, text, version) => {
        const cur = latest.current;
        const b = cur.kit!.briefs.find((x) => x.id === cur.briefId)!;
        const c = cur.kit!.creators.find((x) => x.id === cid)!;
        const dOut = cur.deals[cid];
        const v = dOut.deal.versions[dOut.deal.versions.length - 1];
        const started = performance.now();
        const { reading } = await api.read(text, v.terms, b.format, version, v.version);
        const seconds = Math.round((performance.now() - started) / 100) / 10;
        const d = await api.deal("reply", { deal: dOut.deal, reading, reply_version: version }).catch((e) => { setError((e as Error).message); return dOut; });
        patch((p) => ({ deals: { ...p.deals, [cid]: d }, readings: { ...p.readings, [cid]: { reading, text, replyVersion: version, seconds } },
                        heard: { ...p.heard, [cid]: [...(p.heard?.[cid] ?? []), text] },
                        drafts: Object.fromEntries(Object.entries(p.drafts).filter(([k]) => k !== cid)) }));
        await value.learn(cid, { reading });
        await followUp(cid, reading, b, c, v.terms, v.version);
        return reading;
      },
      readAll: async () => {
        const cur = latest.current;
        const ids = cur.contacted.filter((id) => creatorStatus(cur, id)[0] === "New reply");
        const failed: string[] = [];
        let read = 0;
        for (const id of ids) {
          const m = [...latest.current.inbox].reverse().find((x) => x.creator_id === id)!;
          try {
            await value.readReply(id, m.text, m.offer_version);
            read += 1;
          } catch {
            failed.push(cur.kit!.creators.find((x) => x.id === id)!.name);
          }
        }
        return { read, failed };
      },
      correct: async (cid, label) => {
        const cur = latest.current;
        const saved = cur.readings[cid];
        let dOut = cur.deals[cid];
        if (!saved || !dOut) return;
        if (dOut.deal.status === "confirmed") throw new Error("This deal is already agreed, so the reading can’t be changed here.");
        const b = cur.kit!.briefs.find((x) => x.id === cur.briefId)!;
        const c = cur.kit!.creators.find((x) => x.id === cid)!;
        const was = saved.reading.label;
        const reading: Reading = { ...saved.reading, label, also: [], trust: "sure", next_action: saved.reading.stale ? "reconfirm_current_version" : NEXT_ACTION[label],
          trust_reasons: [`Corrected by you: Matchpoint read this as ${was}.`] };
        const v = dOut.deal.versions[dOut.deal.versions.length - 1];
        if (dOut.deal.status === "declined") {   // undoing a "No": reopen the offer the creator was answering
          dOut = await api.deal("new", { brief_id: b.id, creator_id: cid, creator_name: c.name, terms: v.terms, note: v.note });
        }
        const d = await api.deal("reply", { deal: dOut.deal, reading, reply_version: saved.replyVersion });
        patch((p) => ({
          deals: { ...p.deals, [cid]: d }, readings: { ...p.readings, [cid]: { ...saved, reading } },
          declined: label === "No" ? [...new Set([...p.declined, cid])] : p.declined.filter((x) => x !== cid),
          drafts: Object.fromEntries(Object.entries(p.drafts).filter(([k]) => k !== cid)),
          corrections: [...p.corrections, { creator_id: cid, from: was, to: label, text: saved.text }],
          log: [...p.log, `You corrected the reading of ${c.name}’s reply: ${was} → ${label}.`],
        }));
        await followUp(cid, reading, b, c, v.terms, v.version);
      },
      nudge: (cid) => {
        const cur = latest.current;
        const b = cur.kit!.briefs.find((x) => x.id === cur.briefId)!;
        const c = cur.kit!.creators.find((x) => x.id === cid)!;
        const v = cur.deals[cid]!.deal.versions.at(-1)!;
        const by = new Date(Date.now() + 3 * 864e5).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
        const text = `Hi ${c.name.split(" ")[0]}, just checking you saw ${b.brand}’s offer (version ${v.version}). `
          + `Happy to answer any questions. Could you let us know by ${by} whether it works for you?`;
        patch((p) => ({ nudged: { ...p.nudged, [cid]: today() }, log: [...p.log, `Follow-up sent to ${c.name}: “${text}”`] }));
        return text;
      },
      markNoReply: (cid) => {
        const c = latest.current.kit!.creators.find((x) => x.id === cid)!;
        patch((p) => ({ silent: [...new Set([...p.silent, cid])], log: [...p.log, `${c.name} didn’t reply. Their spot is open again.`] }));
      },
      updateCreator: (c) => patch((p) => ({ kit: p.kit && { ...p.kit, creators: p.kit.creators.map((x) => (x.id === c.id ? c : x)) } })),
    };
    return value;
  }, [s, ready, busy, error, patch, run, followUp]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside provider");
  return c;
}
