/**
 * 1-FTTB rip-and-stuff (PRÍPLATOK bad / ECHO EXEKÚCIA) and ZRKADLO callout: display-only descriptors.
 * The maths lives in spectrum.ts (splitUlica, fx.mirrorX); nothing here changes a balance or a pot.
 */

/** Total length of the rip animation at normal speed (ms): tug, arc flight, impact. */
export const RIP_MS = 1500;
/** Share of RIP_MS: tug / flight end / impact end. */
export const RIP_PHASE = { tug: 0.32, fly: 0.8, end: 1 } as const;
/** ZRKADLO callout stays this long (ms). */
export const MIRROR_MS = 3600;

export interface FttbRipFx {
  id: number;
  /** Exact € ripped out of the win and stuffed into the 1-FTTB pot (cents). */
  amount: number;
  /** The whole spin win before the rip (€). */
  gross: number;
  /** What stays in the win after the rip (€). */
  net: number;
  /** The player's 1-FTTB stash after this rip (€). The pot shows pool + total once the packet lands. */
  total: number;
  /** 1 = normal speed, 0,34 = turbo, 0 = skipped (lands at once). */
  scale: number;
}

export interface MirrorFx {
  id: number;
  /** Exact extra € the stored ZRKADLO added to this spin's win. */
  amount: number;
  /** The spin win without the mirror (€). */
  base: number;
  /** base + amount (before any tax period). */
  total: number;
  /** Orb-sum units the mirror added (+3,5×). */
  used: number;
}

export function ripTimes(scale: number): { tug: number; fly: number; end: number } {
  const d = Math.max(0, RIP_MS * scale);
  return { tug: d * RIP_PHASE.tug, fly: d * RIP_PHASE.fly, end: d };
}

/** The pot value shown for the player's 1-FTTB stash: it jumps to the new total only once the packet has landed. */
export function shownStash(pending: number, rip: FttbRipFx | null, landedId: number): number {
  if (rip && landedId !== rip.id) return +(rip.total - rip.amount).toFixed(2);
  return pending;
}
