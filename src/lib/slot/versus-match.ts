/**
 * VERSUS online matchmaking without room codes (local preview).
 *
 * One HĽADAŤ action puts the player into the queue of their own tier. Two players of the
 * same tier who are searching are paired automatically. When someone starts searching,
 * the other players get a challenge popup "[meno] hľadá výzvu, prijať?".
 *
 * The shared queue needs a table + RPCs that do not exist in production yet
 * (supabase/migrations/20261225_ult148_versus_queue.sql, NOT applied). Until then the
 * queue lives only in this browser (localStorage + BroadcastChannel between tabs of the
 * same browser) and the UI says LOKÁLNY NÁHĽAD. Nothing here talks to Supabase.
 */

export const MATCH_PREVIEW_KEY = "park-versus-match-preview-v1";
export const MATCH_CHANNEL = "park-versus-match-preview";
/** A searching entry that stops beating drops out of the queue. */
export const SEARCH_TTL_MS = 45_000;
/** A challenge popup is offered for this long after the searcher started. */
export const CHALLENGE_FRESH_MS = 30_000;
export const CHALLENGE_SHOW_MS = 12_000;

export interface QueueEntry {
  id: string;
  nick: string;
  tier: number;
  searching: boolean;
  /** When this entry started searching (ms). */
  since: number;
  /** Last heartbeat (ms). */
  seen: number;
  /** Set once paired: the other player's id. */
  pairedWith: string | null;
  /** Simulated preview player (not a real phone). */
  sim?: boolean;
}

export interface PreviewState {
  v: 1;
  entries: QueueEntry[];
  /** Ids of challenges this phone already answered or dismissed. */
  dismissed: string[];
}

export function emptyState(): PreviewState {
  return { v: 1, entries: [], dismissed: [] };
}

export function cleanNick(nick: string): string {
  return nick.trim().slice(0, 16) || "HRÁČ";
}

/** Najvyšší tier, ktorý dnes prijíma serverová fronta VERSUS (DB CHECK 0–8). */
export const VERSUS_QUEUE_TIER_MAX = 8;

export function clampTier(tier: unknown): number {
  const n = Math.round(Number(tier));
  // ULT-185: klient je pripravený na 24 tierov. Serverová fronta má dnes CHECK tier 0–8,
  // preto sa posiela najviac 8, kým sa nepridajú ďalšie tiery (inak by zápis zlyhal).
  return Number.isFinite(n) ? Math.min(VERSUS_QUEUE_TIER_MAX, Math.max(0, n)) : 0;
}

/** Drop entries whose heartbeat is older than the TTL (paired entries stay a bit longer). */
export function prune(state: PreviewState, now: number): PreviewState {
  const entries = state.entries.filter((e) => now - e.seen <= (e.pairedWith ? SEARCH_TTL_MS * 4 : SEARCH_TTL_MS));
  return entries.length === state.entries.length ? state : { ...state, entries };
}

function upsert(entries: QueueEntry[], next: QueueEntry): QueueEntry[] {
  const i = entries.findIndex((e) => e.id === next.id);
  if (i < 0) return [...entries, next];
  return entries.map((e, k) => (k === i ? next : e));
}

/**
 * Pair searching players of the same tier, oldest first. Returns the new state.
 * Pairing is by tier only: entry price and HP scale follow the tier.
 */
export function autoPair(state: PreviewState): PreviewState {
  let entries = state.entries.map((e) => ({ ...e }));
  const byTier = new Map<number, QueueEntry[]>();
  for (const e of entries) {
    if (!e.searching || e.pairedWith) continue;
    const list = byTier.get(e.tier) ?? [];
    list.push(e);
    byTier.set(e.tier, list);
  }
  let changed = false;
  for (const list of byTier.values()) {
    list.sort((a, b) => a.since - b.since || a.id.localeCompare(b.id));
    for (let i = 0; i + 1 < list.length; i += 2) {
      const a = list[i]!;
      const b = list[i + 1]!;
      a.pairedWith = b.id;
      b.pairedWith = a.id;
      a.searching = false;
      b.searching = false;
      changed = true;
    }
  }
  entries = entries.map((e) => e);
  return changed ? { ...state, entries } : state;
}

/** Put a player into the queue (heartbeat of someone who is online but not searching). */
export function markOnline(state: PreviewState, p: { id: string; nick: string; tier: number; sim?: boolean }, now: number): PreviewState {
  const prev = state.entries.find((e) => e.id === p.id);
  const next: QueueEntry = prev
    ? { ...prev, nick: cleanNick(p.nick), tier: clampTier(p.tier), seen: now }
    : { id: p.id, nick: cleanNick(p.nick), tier: clampTier(p.tier), searching: false, since: now, seen: now, pairedWith: null, sim: p.sim };
  return { ...state, entries: upsert(state.entries, next) };
}

/** HĽADAŤ: start searching in own tier, then pair if someone of the same tier waits. */
export function startSearch(
  state: PreviewState,
  p: { id: string; nick: string; tier: number; sim?: boolean },
  now: number,
): PreviewState {
  const prev = state.entries.find((e) => e.id === p.id);
  const next: QueueEntry = {
    id: p.id,
    nick: cleanNick(p.nick),
    tier: clampTier(p.tier),
    searching: true,
    since: prev?.searching ? prev.since : now,
    seen: now,
    pairedWith: null,
    sim: p.sim ?? prev?.sim,
  };
  // Starting a new search clears an old pairing of this player and of its old partner.
  let entries = upsert(state.entries, next);
  if (prev?.pairedWith) entries = entries.map((e) => (e.id === prev.pairedWith ? { ...e, pairedWith: null } : e));
  return autoPair({ ...state, entries });
}

/** Stop searching / leave the queue pairing. */
export function stopSearch(state: PreviewState, id: string, now: number): PreviewState {
  const me = state.entries.find((e) => e.id === id);
  if (!me) return state;
  const partner = me.pairedWith;
  const entries = state.entries.map((e) =>
    e.id === id
      ? { ...e, searching: false, pairedWith: null, seen: now }
      : partner && e.id === partner
        ? { ...e, pairedWith: null }
        : e,
  );
  return { ...state, entries };
}

export function searchingCount(state: PreviewState, tier?: number): number {
  return state.entries.filter((e) => e.searching && !e.pairedWith && (tier === undefined || e.tier === tier)).length;
}

export function onlineCount(state: PreviewState): number {
  return state.entries.length;
}

export function myEntry(state: PreviewState, id: string): QueueEntry | null {
  return state.entries.find((e) => e.id === id) ?? null;
}

export function partnerOf(state: PreviewState, id: string): QueueEntry | null {
  const me = myEntry(state, id);
  if (!me?.pairedWith) return null;
  return myEntry(state, me.pairedWith);
}

/**
 * The newest fresh challenge from someone else who is still searching in the same tier.
 * Different tiers are not offered: the pairing is same-tier only.
 */
export function pendingChallenge(state: PreviewState, self: { id: string; tier: number }, now: number): QueueEntry | null {
  const me = myEntry(state, self.id);
  if (me?.pairedWith) return null;
  const list = state.entries
    .filter(
      (e) =>
        e.id !== self.id &&
        e.searching &&
        !e.pairedWith &&
        e.tier === clampTier(self.tier) &&
        now - e.since <= CHALLENGE_FRESH_MS &&
        !state.dismissed.includes(challengeKey(e)),
    )
    .sort((a, b) => b.since - a.since);
  return list[0] ?? null;
}

export function challengeKey(e: QueueEntry): string {
  return `${e.id}@${e.since}`;
}

export function dismissChallenge(state: PreviewState, e: QueueEntry): PreviewState {
  const key = challengeKey(e);
  if (state.dismissed.includes(key)) return state;
  return { ...state, dismissed: [...state.dismissed, key].slice(-40) };
}

export function challengeText(nick: string): string {
  return `${cleanNick(nick)} hľadá výzvu, prijať?`;
}

/**
 * PRIJAŤ: I start searching too. If the challenger still waits in my tier, autoPair joins us.
 */
export function acceptChallenge(
  state: PreviewState,
  self: { id: string; nick: string; tier: number },
  challenge: QueueEntry,
  now: number,
): PreviewState {
  return startSearch(dismissChallenge(state, challenge), self, now);
}

/** Simulated crowd for the local preview, so the counters and the popup have something to show. */
export function seedPreviewCrowd(state: PreviewState, selfTier: number, now: number): PreviewState {
  if (state.entries.some((e) => e.sim)) return state;
  const crowd: { id: string; nick: string; tier: number; searching: boolean }[] = [
    { id: "sim-online-1", nick: "JANO", tier: selfTier, searching: false },
    { id: "sim-online-2", nick: "PETA", tier: (selfTier + 1) % 9, searching: false },
    { id: "sim-online-3", nick: "LACO", tier: (selfTier + 3) % 9, searching: false },
    { id: "sim-online-4", nick: "EVKA", tier: selfTier, searching: false },
    { id: "sim-online-5", nick: "MISHO", tier: (selfTier + 5) % 9, searching: false },
    // Searching, but in another tier: counts as searching, never pairs with me.
    { id: "sim-search-x", nick: "FERO", tier: (selfTier + 2) % 9, searching: true },
  ];
  let s = state;
  for (const c of crowd) {
    s = c.searching
      ? startSearch(s, { ...c, sim: true }, now - 5_000)
      : markOnline(s, { ...c, sim: true }, now);
    // Keep simulated players from expiring during a preview session.
    s = { ...s, entries: s.entries.map((e) => (e.id === c.id ? { ...e, seen: now + 6 * 3_600_000 } : e)) };
  }
  return s;
}

/** A simulated player of my tier starts searching: the popup shows up. */
export function simulateChallenge(state: PreviewState, selfTier: number, now: number, nick = "ZUZKA"): PreviewState {
  const id = "sim-challenger";
  const base = { ...state, entries: state.entries.filter((e) => e.id !== id), dismissed: state.dismissed.filter((k) => !k.startsWith(id + "@")) };
  const s = startSearch(base, { id, nick, tier: selfTier, sim: true }, now);
  return { ...s, entries: s.entries.map((e) => (e.id === id ? { ...e, seen: now + 6 * 3_600_000 } : e)) };
}

export function readState(): PreviewState {
  try {
    const raw = localStorage.getItem(MATCH_PREVIEW_KEY);
    if (!raw) return emptyState();
    const p = JSON.parse(raw) as Partial<PreviewState>;
    if (!p || !Array.isArray(p.entries)) return emptyState();
    return { v: 1, entries: p.entries.filter((e) => e && typeof e.id === "string"), dismissed: Array.isArray(p.dismissed) ? p.dismissed : [] };
  } catch {
    return emptyState();
  }
}

export function writeState(state: PreviewState): void {
  try {
    localStorage.setItem(MATCH_PREVIEW_KEY, JSON.stringify(state));
  } catch {
    /* private mode */
  }
  try {
    const bc = new BroadcastChannel(MATCH_CHANNEL);
    bc.postMessage("changed");
    bc.close();
  } catch {
    /* no BroadcastChannel */
  }
}

/** Read, change, write. Returns the new state. */
export function updateState(fn: (s: PreviewState) => PreviewState, now = Date.now()): PreviewState {
  const next = fn(prune(readState(), now));
  writeState(next);
  return next;
}
