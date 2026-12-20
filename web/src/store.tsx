import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "./api";
import type { AppState, Brief, Creator, Deal, DealOut, InboxReply, Kit, Limits, Reading, Role, Screen, Terms } from "./types";

const KEY = "matchpoint-demo-v1";
const DEMO_BRIEF = "b_halden";
const DEMO_CREATOR = "c_maya";
// Replies already waiting when the demo opens (the rest are samples the manager can pick).
const WAITING = ["r_maya_counter", "r_priya_yes", "r_tessa_fee", "r_luis_no", "r_noah_question", "r_ivy_mixed"];

const blank: AppState = {
  role: null, screen: "brief", kit: null, briefId: DEMO_BRIEF, creatorId: DEMO_CREATOR, deals: {}, readings: {},
  inbox: [], approvals: [], limits: null, preference: "fewest", chosen: {}, drafts: {}, declined: [], contacted: [],
  screenShare: false, memory: [], log: [],
};

function load(): AppState | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...blank, ...JSON.parse(raw) } : null;
  } catch {
    return null;
  }
}

async function seed(kit: Kit): Promise<AppState> {
  const brief = kit.briefs.find((b) => b.id === DEMO_BRIEF)!;
  const threads = kit.threads.filter((t) => t.brief_id === DEMO_BRIEF);
  const deals: Record<string, DealOut> = {};
  for (const t of threads) {
    const c = kit.creators.find((x) => x.id === t.creator_id)!;
    deals[c.id] = await api.deal("new", { brief_id: DEMO_BRIEF, creator_id: c.id, creator_name: c.name, terms: brief.offer });
  }
  const inbox: InboxReply[] = threads.flatMap((t) =>
    t.replies.filter((r) => WAITING.includes(r.id)).map((r) => ({ id: r.id, creator_id: t.creator_id, text: r.text, offer_version: r.offer_version, from_creator_view: false })));
  return { ...blank, kit, deals, inbox, contacted: threads.map((t) => t.creator_id), limits: limitsOf(brief) };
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
  signIn: (r: Role) => void;
  go: (screen: Screen, creatorId?: string) => void;
  reset: () => Promise<void>;
  run: <T>(label: string, f: () => Promise<T>) => Promise<T | undefined>;
  setDeal: (creatorId: string, d: DealOut) => void;
  updateBrief: (b: Brief) => void;
  updateCreator: (c: Creator) => void;
  learn: (creatorId: string, from: { reading?: Reading; deal?: Deal }) => Promise<void>;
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
      signIn: (role) => patch({ role, screen: "brief" }),
      go: (screen, creatorId) => patch(creatorId ? { screen, creatorId } : { screen }),
      reset: async () => {
        localStorage.removeItem(KEY);
        setReady(false);
        const kit = await api.kit();
        const seeded = await seed(kit);
        setS((prev) => ({ ...seeded, role: prev.role }));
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
