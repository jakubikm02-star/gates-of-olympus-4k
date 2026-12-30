/**
 * ULT-185: strop tierov pripravený na 24 tierov (Martin 29. 12. 2026).
 *
 * Hra má dnes 9 viditeľných tierov (KREDIT … 4-FTTB) v BASE_TIERS. Tento modul nič nezobrazuje
 * a nemení správanie tierov 1–9. Drží plán pre tiery 10–24: vzorce, ktoré pokračujú za 4-FTTB,
 * a jasne označené zástupné záznamy (placeholder) pre názov, farbu a obrázky.
 * Každý prístup k tieru cez index je bezpečný: neplatný vstup → tier 1, index nad 24 → tier 24,
 * nikdy undefined ani NaN.
 */
/** Rovnaké ako PLAN_TIER_MAX v deck.ts (bez importu, aby nevznikol kruhový import). */
const PLAN_TIER_MAX = 24;
const BET_LADDER: readonly number[] = [1, 5, 40, 200, 1000, 2000, 4000, 8000, 16000, 32000];
const BASE_TIERS: readonly { id: string; name: string; color: string; ink: string; minPower: number }[] = [
  { id: "kredit", name: "KREDIT", color: "#8d939b", ink: "#e8eaee", minPower: 0 },
  { id: "sloboda", name: "SLOBODA", color: "#c47a3a", ink: "#ffe1c0", minPower: 15339 },
  { id: "smart", name: "SMART", color: "#b7c2ce", ink: "#f4f7fb", minPower: 18712 },
  { id: "telka", name: "4KA TV", color: "#e2b01a", ink: "#fff4c4", minPower: 22831 },
  { id: "optika", name: "OPTIKA", color: "#3ec6e0", ink: "#d9f7ff", minPower: 27853 },
  { id: "duo", name: "DUO", color: "#6ea8ff", ink: "#e7f0ff", minPower: 33980 },
  { id: "fiveg", name: "5G NA DOMA", color: "#c86bff", ink: "#f6e5ff", minPower: 41457 },
  { id: "nekonecno", name: "NEKONEČNO", color: "#ff3b4e", ink: "#ffe3b0", minPower: 50577 },
  { id: "fttb4", name: "4-FTTB", color: "#ff9f1c", ink: "#fff0c8", minPower: 61703 },
];

/** Najvyšší index tieru v pláne (tier 24 → index 23). */
export const PLANNED_TIER_MAX_INDEX = PLAN_TIER_MAX - 1;

/** Bezpečný index tieru 0 … 23. Neplatné číslo → 0. */
export function clampPlannedTierIndex(tierIndex: unknown): number {
  const n = typeof tierIndex === "number" ? tierIndex : Number(tierIndex);
  if (!Number.isFinite(n)) return 0;
  return Math.min(PLANNED_TIER_MAX_INDEX, Math.max(0, Math.floor(n)));
}

/** Index v rámci dnešných viditeľných tierov 0 … 8 (bezpečný fallback pre obrázky, ktoré existujú len pre 9 tierov). */
export function clampVisibleTierIndex(tierIndex: unknown): number {
  return Math.min(BASE_TIERS.length - 1, clampPlannedTierIndex(tierIndex));
}

export interface PlannedTierDef {
  index: number;
  id: string;
  name: string;
  color: string;
  ink: string;
  minPower: number;
  betLevel: number;
  bet: number;
  /** true = zástupný tier 10–24, v hre sa nezobrazuje, kým nedostane vlastný názov a art. */
  placeholder: boolean;
}

/** Max stávka tieru: tiery 1–10 z BET_LADDER, ďalej pokračuje zdvojnásobením (tier 10 = 32 000 €, tier 24 = 524 288 000 €). */
export function plannedTierBet(tierIndex: unknown): number {
  const i = clampPlannedTierIndex(tierIndex);
  if (i < BET_LADDER.length) return BET_LADDER[i]!;
  return BET_LADDER[BET_LADDER.length - 1]! * Math.pow(2, i - (BET_LADDER.length - 1));
}

/**
 * Prah sily tieru. Tiery 1–9 sú presne dnešné prahy. Ďalej pokračuje posledný krok (+900)
 * a každý ďalší krok rastie o 150 (ako medzi DUO→5G a NEKONEČNO→4-FTTB): +1050, +1200, …
 */
export function plannedTierMinPower(tierIndex: unknown): number {
  const i = clampPlannedTierIndex(tierIndex);
  if (i < BASE_TIERS.length) return BASE_TIERS[i]!.minPower;
  let power = BASE_TIERS[BASE_TIERS.length - 1]!.minPower;
  let step = 900;
  for (let k = BASE_TIERS.length; k <= i; k++) {
    step += 150;
    power += step;
  }
  return power;
}

const PLACEHOLDER_COLORS: readonly [string, string][] = BASE_TIERS.map((t) => [t.color, t.ink] as [string, string]);

function buildPlanned(): PlannedTierDef[] {
  const out: PlannedTierDef[] = BASE_TIERS.map((t, index) => ({ ...t, index, betLevel: index + 1, bet: plannedTierBet(index), placeholder: false }));
  for (let i = BASE_TIERS.length; i < PLAN_TIER_MAX; i++) {
    const [color, ink] = PLACEHOLDER_COLORS[i % PLACEHOLDER_COLORS.length]!;
    out.push({
      index: i,
      id: "tier-" + (i + 1),
      name: "TIER " + (i + 1),
      color,
      ink,
      minPower: plannedTierMinPower(i),
      betLevel: i + 1,
      bet: plannedTierBet(i),
      placeholder: true,
    });
  }
  return out;
}

/** 24 tierov: 9 dnešných + 15 zástupných (TIER 10 … TIER 24). Nezobrazuje sa v hre. */
export const PLANNED_TIERS: readonly PlannedTierDef[] = buildPlanned();

/** Definícia tieru pre ľubovoľný index 0 … 23 (bezpečná aj pre zlý vstup). */
export function plannedTier(tierIndex: unknown): PlannedTierDef {
  return PLANNED_TIERS[clampPlannedTierIndex(tierIndex)]!;
}

/**
 * PRO násobič tieru. Tiery 1–9 sú presne dnešné hodnoty. Ďalej pokračuje posledný prírastok,
 * ktorý rastie o 0,02 (1,66→1,78 je +0,12; ďalej +0,14, +0,16, …).
 */
export function plannedProTierMult(tierIndex: unknown, base: readonly number[]): number {
  const i = clampPlannedTierIndex(tierIndex);
  if (i < base.length) return base[i]!;
  let v = base[base.length - 1]!;
  let step = Math.round((base[base.length - 1]! - base[base.length - 2]!) * 100) / 100;
  for (let k = base.length; k <= i; k++) {
    step = Math.round((step + 0.02) * 100) / 100;
    v = Math.round((v + step) * 1000) / 1000;
  }
  return v;
}
