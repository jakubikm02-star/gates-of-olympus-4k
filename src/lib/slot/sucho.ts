import { RANKS } from "./ranks.ts";

/*
 * SUCHO: počítadlo platených spinov bez tiketu a liga, od ktorej by platilo (lib/slot/sucho-rtp, sucho-guard).
 * Od TIER REMAKE je SUCHO v hre vypnuté (násobič výplaty je vždy 1). ULT-40: RP časť (−1 RP za spin,
 * ochranné minimum RP) je s RP mechanikami odstránená; zostali len konštanty pre RTP model a testy.
 */

export const SUCHO_GRACE = 40;
export const SUCHO_MIN_ENTRY = 5;

function entryOf(rankId: string): number {
  return RANKS.find((r) => r.id === rankId)?.entry ?? 0;
}

/** SUCHO applies in this league (4KA TV and up). */
export function suchoLeague(rankId: string): boolean {
  return entryOf(rankId) >= SUCHO_MIN_ENTRY;
}

/** One paid spin without an active ticket: the idle counter moves by one (capped). */
export function suchoIdleStep(idle: number): number {
  return Math.min(100_000, Math.max(0, Math.floor(idle)) + 1);
}
