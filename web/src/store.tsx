import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "./api";
import type { AppState, Brief, Creator, Deal, DealOut, InboxReply, Kit, Limits, Memory, Reading, Role, Screen, Terms } from "./types";

const KEY = "matchpoint-demo-v3";
const DEMO_BRIEF = "b_halden";
const DEMO_CREATOR = "c_maya";
// Replies already waiting when the demo opens (the rest are samples the manager can pick).
const WAITING = ["r_maya_counter", "r_priya_yes", "r_tessa_fee", "r_luis_no", "r_noah_question", "r_ivy_mixed"];

const blank: AppState = {
  role: null, screen: "home", kit: null, briefId: DEMO_BRIEF, creatorId: DEMO_CREATOR, deals: {}, readings: {},
  inbox: [], approvals: [], limits: null, preference: "fewest", chosen: {}, drafts: {}, declined: [], contacted: [],
  screenShare: false, me: DEMO_CREATOR, posted: false, memory: [], log: [],
};

// Priya worked with OVO before, so Matchpoint already has two facts about them: a limit in Priya's own words and a past deal.
// Same rules as anything learned live: a source, an expiry, and a past price is never a rate.
const RETURNING: Memory[] = [
  { creator_id: "c_priya", kind: "stated_limit", term: "exclusivity_days", value: 90, terms: null,
    text: "Priya accepts at most 90 days of exclusivity.", source: "Priya's reply on the Greenleaf Tea Co. offer",
    quote: "I never go past 90 days of exclusivity", recorded_on: "2026-10-02", expires_on: "2027-03-31" },
  { creator_id: "c_priya", kind: "agreed_deal", term: "deal", value: null,
    terms: { fee_cents: 240000, deliverables: 2, usage: "paid", exclusivity_days: 60, deadline: "2026-09-30" },
    text: "Agreed with Greenleaf Tea Co.: 2 Reels for $2,400, 60 days of exclusivity. A past agreement, not Priya's standard rate.",
    source: "Priya confirmed version 1 of the Greenleaf Tea Co. offer", quote: null, recorded_on: "2026-08-14", expires_on: "2027-08-14" },
];

function load(): AppState | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...blank, ...JSON.parse(raw) } : null;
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

  const value = useMemo<Ctx>(() => {
    const brief = s.kit?.briefs.find((b) => b.id === s.briefId) ?? null;
    return {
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
        const made = await Promise.all(todo.map((id) => {
          const c = cur.kit!.creators.find((x) => x.id === id)!;
          return api.deal("new", { brief_id: b.id, creator_id: id, creator_name: c.name, terms: b.offer });
        }));
        const kit = cur.kit;
        patch((p) => ({
          deals: { ...p.deals, ...Object.fromEntries(todo.map((id, i) => [id, made[i]])) },
          contacted: [...p.contacted, ...todo],
          inbox: [...p.inbox, ...arrivals(kit, todo)],
          log: [...p.log, `Offer sent to ${todo.length} creator${todo.length === 1 ? "" : "s"} (simulated).`],
        }));
      },
      updateCreator: (c) => patch((p) => ({ kit: p.kit && { ...p.kit, creators: p.kit.creators.map((x) => (x.id === c.id ? c : x)) } })),
    };
  }, [s, ready, busy, error, patch, run]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside provider");
  return c;
}
