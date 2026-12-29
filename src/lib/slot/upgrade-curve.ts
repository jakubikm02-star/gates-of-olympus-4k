/**
 * Krivka cien vylepšení symbolov (29. 12. 2026), pripravená na 24 tierov.
 * Cena sa počíta v násobkoch max. stávky tieru karty. Stávky a prahy sily berie z tier-plan.ts.
 */
import { clampPlannedTierIndex, plannedTierBet, plannedTierMinPower } from "./tier-plan.ts";

export const CURVE_TIER_MAX = 24;

export function curveTier(tierIndex: number): number {
  return clampPlannedTierIndex(tierIndex);
}

export function curveBet(tierIndex: number): number {
  return plannedTierBet(tierIndex);
}

export const UPGRADE_CURVE = {
  /** Cena levelu 1 → 2 v slote 1 na KREDIT, v stávkach (rovnaká ako predtým). */
  start: 40,
  /** Hodnota, ku ktorej krivka na vysokých tieroch klesá. */
  floor: 3,
  /** Aký podiel rozdielu ostane po každom ďalšom tieri. */
  decay: 0.5,
  levelExp: 1.4,
};

/** Cena levelu 1 → 2 v slote 1, v max. stávkach tieru. */
export function upgradeBets(tierIndex: number): number {
  const { start, floor, decay } = UPGRADE_CURVE;
  return floor + (start - floor) * decay ** curveTier(tierIndex);
}

/** Cena vylepšenia v €. maxBet sa dá podať, ak má tier inú stávku než rebríček. */
export function upgradeCredits(tierIndex: number, slotScale: number, level: number, maxBet = curveBet(tierIndex)): number {
  return Math.round(upgradeBets(tierIndex) * maxBet * slotScale * level ** UPGRADE_CURVE.levelExp);
}

/** Prah sily tieru v pláne 24 tierov: za 4-FTTB krok 900 rastie o 150 na každý tier. */
export function curvePower(tierIndex: number): number {
  return plannedTierMinPower(tierIndex);
}

/** Pôvodná cena. Ostáva len na ocenenie stratených levelov pri exekúcii, aby sa tá nemenila. */
export function legacyUpgradeCredits(tierIndex: number, slotScale: number, level: number): number {
  return Math.round(40 * slotScale * (1 + 0.75 * tierIndex) * level ** 1.4);
}
