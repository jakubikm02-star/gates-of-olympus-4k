/** Four operator pots. One table. Hidden threshold, never mystery-on-tumble. */

export const POOL_ELIGIBLE_BET = 100;
export const RESERVE_RATE = 0.003;
export const PARK_COLLECT = 3;

export type TierId = "ulica" | "okres" | "kraj" | "stat";

export interface TierDef {
  id: TierId;
  name: string;
  seed: number;
  cap: number;
  contrib: number;
  winnerShare: number;
}

export const TIERS: readonly TierDef[] = [
  // ULT-112: seed = minimum v jednotkách KREDITU, cap = minimum × pôvodný pomer cap/seed. Výherca berie celý pot.
  { id: "ulica", name: "1-FTTB", seed: 5_000, cap: 18_000, contrib: 0.08, winnerShare: 1 },
  { id: "okres", name: "2-FTTB", seed: 40_000, cap: 140_000, contrib: 0.06, winnerShare: 1 },
  { id: "kraj", name: "3-FTTB", seed: 280_000, cap: 900_000, contrib: 0.05, winnerShare: 1 },
  { id: "stat", name: "4-FTTB", seed: 1_200_000, cap: 2_200_000, contrib: 0.04, winnerShare: 1 },
] as const;

export const TIER_BY_ID: Record<TierId, TierDef> = {
  ulica: TIERS[0],
  okres: TIERS[1],
  kraj: TIERS[2],
  stat: TIERS[3],
};

export const TICKET_ODDS: Record<TierId, number> = {
  ulica: 1 / 2400,
  okres: 1 / 8000,
  kraj: 1 / 22000,
  stat: 1 / 80000,
};

export const MUST_HIT_SPINS = 15;

export function rollTicket(rng: () => number, force?: TierId | null): TierId | null {
  if (force) return force;
  const r = rng();
  let acc = 0;
  for (const t of TIERS) {
    acc += TICKET_ODDS[t.id];
    if (r < acc) return t.id;
  }
  return null;
}

export function ticketResolve(
  pendingFs: boolean,
  inLive: boolean,
  ticket: TierId | null,
): "stash" | "claim" | "none" {
  if (!ticket) return "none";
  if (pendingFs || inLive) return "stash";
  return "claim";
}

export interface TierSnap {
  id: TierId;
  pool: number;
  hits: number;
  lastHit: number;
  hit: boolean;
  payout: number;
}

export interface JackpotHit {
  id: TierId;
  name: string;
  payout: number;
  table: number;
  /** Pool on the meter at the moment it paid. */
  poolBefore: number;
  /** Winner fraction, 1 or 0.7. */
  share: number;
}

export interface BoardSnap {
  pots: Record<TierId, TierSnap>;
  reserve: number;
  hits: JackpotHit[];
  credit: number;
}

function round2(n: number): number {
  return Math.max(0, Math.round(n * 100) / 100);
}

export function parseMoney(v: unknown, fallback = 0): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return round2(n);
}

export function isEligibleBet(bet: number): boolean {
  return bet >= POOL_ELIGIBLE_BET;
}

export function hiddenFloor(tier: TierDef): number {
  return round2(tier.seed + 0.15 * (tier.cap - tier.seed));
}

export function rollHidden(tier: TierDef, rng: () => number): number {
  const lo = hiddenFloor(tier);
  return round2(lo + rng() * (tier.cap - lo));
}

export function isTierHot(tier: TierDef, pool: number): boolean {
  if (tier.id === "stat") return pool >= 1_400_000;
  const span = tier.cap - tier.seed;
  if (span <= 0) return false;
  return (pool - tier.seed) / span >= 0.7;
}

export function emptyPots(): Record<TierId, TierSnap> {
  return {
    ulica: { id: "ulica", pool: 5_000, hits: 0, lastHit: 0, hit: false, payout: 0 },
    okres: { id: "okres", pool: 40_000, hits: 0, lastHit: 0, hit: false, payout: 0 },
    kraj: { id: "kraj", pool: 280_000, hits: 0, lastHit: 0, hit: false, payout: 0 },
    stat: { id: "stat", pool: 1_200_000, hits: 0, lastHit: 0, hit: false, payout: 0 },
  };
}

export function emptyBoard(): BoardSnap {
  return { pots: emptyPots(), reserve: 0, hits: [], credit: 0 };
}

export function contribution(stake: number): number {
  if (stake <= 0) return 0;
  return round2(stake * TIERS.reduce((s, t) => s + t.contrib, 0));
}

export function reserveTake(stake: number): number {
  if (stake <= 0) return 0;
  return round2(stake * RESERVE_RATE);
}

export interface SimPot {
  id: TierId;
  pool: number;
  hidden: number;
  hits: number;
}

/** Natural ticket + must-hit window. Hidden cross does not pay. */
export function simulateTable(spins: number, players = 3, bet = 100, rng: () => number = Math.random): SimPot[] {
  const pots: (SimPot & { left: number | null })[] = TIERS.map((t) => ({
    id: t.id,
    pool: t.seed,
    hidden: rollHidden(t, rng),
    hits: 0,
    left: null as number | null,
  }));
  for (let s = 0; s < spins; s++) {
    for (let p = 0; p < players; p++) {
      let ticket: TierId | null = null;
      for (let i = 0; i < TIERS.length; i++) {
        const t = TIERS[i];
        const pot = pots[i];
        pot.pool = round2(Math.min(t.cap, pot.pool + bet * t.contrib));
        if (pot.pool >= pot.hidden && pot.left == null) pot.left = MUST_HIT_SPINS;
        if (pot.left != null) pot.left -= 1;
        if (pot.left === 0 && !ticket) ticket = t.id;
      }
      if (!ticket) ticket = rollTicket(rng);
      // ULT-112: pot pod minimom (seed) nepadne; po výplate začína od 0.
      if (ticket && (pots.find((x) => x.id === ticket)?.pool ?? 0) < TIER_BY_ID[ticket].seed) ticket = null;
      if (ticket) {
        const pot = pots.find((x) => x.id === ticket);
        const def = TIER_BY_ID[ticket];
        if (pot) {
          pot.hits += 1;
          pot.pool = 0;
          pot.hidden = rollHidden(def, rng);
          pot.left = null;
        }
      }
    }
  }
  return pots;
}
