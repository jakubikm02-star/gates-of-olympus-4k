/**
 * VERSUS shared queue (versus_queue RPCs). Players never see the room code.
 * Pairing is any waiting player with any other, regardless of tier, once the any-tier queue migration is applied.
 * Until then the database functions still pair same tier only. The room code is created by the queue and used under the hood.
 */

const SUPA_URL = "https://xgpnmxkquxzbhgktjipa.supabase.co";
const SUPA_ANON =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhncG5teGtxdXh6Ymhna3RqaXBhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYzMzI1MDgsImV4cCI6MjEwMTkwODUwOH0.KrNERJS8gxc1663oN73CaZ2ZqXZOQTX-AnoMwCmWQUo";

export interface QueueBeat {
  online: number;
  searching: number;
  searchingTier: number;
  pairedWith: string | null;
  room: string | null;
}

export interface QueueSearch {
  pairedWith: string | null;
  pairedNick: string | null;
  room: string | null;
}

export interface QueueChallenge {
  playerId: string;
  nick: string;
  tier: number;
  since: number;
}

async function rpc<T>(fn: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${SUPA_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: SUPA_ANON,
      Authorization: `Bearer ${SUPA_ANON}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = data && typeof data === "object" && "message" in data ? String((data as { message?: string }).message) : "fronta zlyhala";
    throw new Error(msg);
  }
  return data as T;
}

export const versusRpc = rpc;

function row<T>(data: T[] | T | null): T | null {
  if (Array.isArray(data)) return data[0] ?? null;
  return data;
}

export async function queueBeat(id: string, nick: string, tier: number): Promise<QueueBeat> {
  const data = await rpc<Record<string, unknown>[] | Record<string, unknown>>("versus_queue_beat", { p_id: id, p_nick: nick, p_tier: tier });
  const r = row(data) ?? {};
  return {
    online: Number(r.online) || 0,
    searching: Number(r.searching) || 0,
    searchingTier: Number(r.searching_tier) || 0,
    pairedWith: typeof r.paired_with === "string" && r.paired_with ? r.paired_with : null,
    room: typeof r.room === "string" && r.room ? r.room : null,
  };
}

export async function queueSearch(id: string, nick: string, tier: number): Promise<QueueSearch> {
  const data = await rpc<Record<string, unknown>[] | Record<string, unknown>>("versus_queue_search", { p_id: id, p_nick: nick, p_tier: tier });
  const r = row(data) ?? {};
  return {
    pairedWith: typeof r.paired_with === "string" && r.paired_with ? r.paired_with : null,
    pairedNick: typeof r.paired_nick === "string" && r.paired_nick ? r.paired_nick : null,
    room: typeof r.room === "string" && r.room ? r.room : null,
  };
}

export async function queuePoll(self: string, tier: number): Promise<QueueChallenge[]> {
  const data = await rpc<Record<string, unknown>[]>("versus_queue_poll", { p_self: self, p_tier: tier });
  if (!Array.isArray(data)) return [];
  return data.map((r) => ({
    playerId: String(r.player_id ?? ""),
    nick: String(r.nick ?? "HRÁČ"),
    tier: Number(r.tier) || 0,
    since: Date.parse(String(r.since ?? "")) || Date.now(),
  })).filter((c) => c.playerId);
}

export async function queueCancel(id: string): Promise<void> {
  await rpc("versus_queue_cancel", { p_id: id });
}

/** Smaller player id hosts the hidden room, the other joins. Both phones compute the same role. */
export function matchedRole(selfId: string, partnerId: string): "host" | "guest" {
  return selfId < partnerId ? "host" : "guest";
}

const VERSUS_ID_KEY = "parkizmus.versus.player";

/** Stable phone id for the shared queue. Never the shared fallback "local-self". */
export function versusPlayerId(preferred: string): string {
  if (/^[A-Za-z0-9-]{8,64}$/.test(preferred) && preferred !== "local-self") {
    try {
      localStorage.setItem(VERSUS_ID_KEY, preferred);
    } catch {
      /* ignore */
    }
    return preferred;
  }
  try {
    const saved = localStorage.getItem(VERSUS_ID_KEY) || "";
    if (/^[A-Za-z0-9-]{8,64}$/.test(saved)) return saved;
    const made = crypto.randomUUID();
    localStorage.setItem(VERSUS_ID_KEY, made);
    return made;
  } catch {
    return crypto.randomUUID();
  }
}

/** Drop a stored pairing so opening VERSUS cannot relaunch an old room. */
export function clearVersusPairing(preferred = ""): void {
  const ids = new Set<string>();
  if (/^[A-Za-z0-9-]{8,64}$/.test(preferred) && preferred !== "local-self") ids.add(preferred);
  try {
    const saved = localStorage.getItem(VERSUS_ID_KEY) || "";
    if (/^[A-Za-z0-9-]{8,64}$/.test(saved)) ids.add(saved);
  } catch {
    /* ignore */
  }
  for (const id of ids) void queueCancel(id).catch(() => {});
}
