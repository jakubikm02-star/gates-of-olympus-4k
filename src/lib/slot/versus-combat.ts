/**
 * VERSUS súboj: damage v absolútnych HP, násobič z nazbieraných kusov a liečivé symboly.
 * Čistý modul bez Reactu a siete.
 *
 * damage = 100 × √(zobrazená sila karty / 1000) × (1 + 0,1 × nazbierané kusy)
 * Odmocnina drží súboje medzi tiermi hrateľné (páruje sa každý s každým).
 * Stávka ani výplata symbolu do damage nevstupujú.
 */
import type { Cell } from "./symbols.ts";
import type { HealTier } from "./versus-assets.ts";

/** Základný zásah karty so silou 1 000 (v HP). */
export const DAMAGE_SCALE = 100;
/** Prírastok násobiča za každý nazbieraný kus. Bez stropu. */
export const MULT_PER_PIECE = 0.1;

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Násobič z nazbieraného počtu: ×1 + 0,1 × počet, bez stropu. */
export function slotMultiplier(collected: number): number {
  const n = Number.isFinite(collected) && collected > 0 ? Math.floor(collected) : 0;
  return (10 + n) / 10;
}

/** Sila útočníka: násobič výplaty každej karty (= zobrazená sila / 1000), index 0..8. */
export type SlotPower = readonly number[];

/** Zásah v HP: sila karty × násobič z nazbieraných kusov. */
export function hitDamage(collected: number, power = 1): number {
  return r2(DAMAGE_SCALE * Math.sqrt(power > 0 ? power : 1) * slotMultiplier(collected));
}

const dec = (m: number) => (Math.round(m * 10) / 10).toFixed(1).replace(".", ",");
export function formatMult(m: number): string {
  return "×" + dec(m);
}
/** Prírastok k damage, napr. "+0,9×". */
export function formatMultBonus(m: number): string {
  return "+" + dec(Math.max(0, m - 1)) + "×";
}
export interface HealRow {
  pct: number;
  tier: HealTier;
  /** Váha v % (súčet tabuľky = 100). */
  weight: number;
}

export const HEAL_TABLE: readonly HealRow[] = [
  { pct: 5, tier: "small", weight: 30 },
  { pct: 10, tier: "small", weight: 25 },
  { pct: 15, tier: "small", weight: 17 },
  { pct: 20, tier: "medium", weight: 11 },
  { pct: 25, tier: "medium", weight: 7 },
  { pct: 30, tier: "medium", weight: 5 },
  { pct: 35, tier: "large", weight: 2.5 },
  { pct: 40, tier: "large", weight: 1.5 },
  { pct: 50, tier: "large", weight: 1 },
];

export const HEAL_TIER_NAME: Readonly<Record<HealTier, string>> = { small: "Malé", medium: "Stredné", large: "Veľké" };

/** Šanca, že na obrazovke (dopad aj každý tumble) padne liečivý symbol. Vždy najviac jeden. */
export const HEAL_DROP_P = 0.1;
/** Strop liečenia za jeden spin. */
export const MAX_SPIN_HEAL_PCT = 50;

export function healTier(pct: number): HealTier {
  return pct >= 35 ? "large" : pct >= 20 ? "medium" : "small";
}

export function rollHeal(rng: () => number): number {
  let r = rng() * 100;
  for (const row of HEAL_TABLE) {
    r -= row.weight;
    if (r < 0) return row.pct;
  }
  return HEAL_TABLE[HEAL_TABLE.length - 1]!.pct;
}

export function healDropCount(rng: () => number): number {
  return rng() < HEAL_DROP_P ? 1 : 0;
}

export function averageHealPct(): number {
  return HEAL_TABLE.reduce((a, r) => a + (r.pct * r.weight) / 100, 0);
}

/** Práve dopadnuté plechovky premení na liečivé symboly. Bez `mult`, takže nič nenásobia. */
export function markHealCans(grid: Cell[][], drops: readonly { r: number; c: number }[], rng: () => number, maxHp = 0): Cell[][] {
  if (!drops.length) return grid;
  const next = grid.map((row) => row.slice());
  for (const d of drops) {
    const cell = next[d.r]?.[d.c];
    if (!cell || cell.kind !== "mult") continue;
    const { mult: _m, ...rest } = cell;
    const heal = rollHeal(rng);
    next[d.r]![d.c] = { ...rest, heal, ...(maxHp > 0 ? { healHp: healHp(maxHp, heal) } : {}) };
  }
  return next;
}

/** Nové liečivé symboly na doske; každý sa započíta raz (podľa uid). */
export function takeNewHeals(board: readonly (readonly Cell[])[], seen: Set<number>): number[] {
  const out: number[] = [];
  for (const row of board) {
    for (const cell of row) {
      if (cell.kind === "mult" && cell.heal && !seen.has(cell.uid)) {
        seen.add(cell.uid);
        out.push(cell.heal);
      }
    }
  }
  return out;
}

/** Priebežný stav jedného spinu. */
export interface SpinBudget {
  heal: number;
  seen: Set<number>;
}
export const newSpinBudget = (): SpinBudget => ({ heal: 0, seen: new Set() });

export function spendHeal(b: SpinBudget, pct: number): number {
  const v = Math.max(0, Math.min(pct, MAX_SPIN_HEAL_PCT - b.heal));
  b.heal += v;
  return v;
}

/** Voliteľné polia kroku HP súboja. Starý krok bez nich sa správa ako doteraz. */
export interface CombatStep {
  /** Liečenie útočníka v % jeho max HP. */
  healPct?: number;
  /** 4KA bonus v HP Versus: kód náhodného efektu (1=2×dmg, 2=extra_pack, 3=poison, 4=reflect). */
  fxId?: number;
  /** Počet nových plechoviek Toluén zozbieraných na tejto doske počas Poison. */
  toluen?: number;
}

export function combatFields(st: CombatStep | null | undefined): CombatStep {
  const out: CombatStep = {};
  const h = Number(st?.healPct);
  if (Number.isFinite(h) && h > 0) out.healPct = Math.min(MAX_SPIN_HEAL_PCT, h);
  const fx = Number(st?.fxId);
  if (Number.isInteger(fx) && fx >= 1 && fx <= 4) out.fxId = fx;
  const tol = Number(st?.toluen);
  if (Number.isFinite(tol) && tol > 0) out.toluen = Math.min(30, Math.floor(tol));
  return out;
}

/** Krátky zápis HP na symbol: 950, 12,5k, 1,2M. */
export function shortHp(hp: number): string {
  const f = (n: number, s: string) => (n >= 100 ? String(Math.round(n)) : String(Math.round(n * 10) / 10).replace(".", ",")) + s;
  if (hp >= 1e6) return f(hp / 1e6, "M");
  if (hp >= 1e4) return f(hp / 1e3, "k");
  return String(Math.round(hp));
}

/** Koľko HP dá liečenie. */
export function healHp(maxHp: number, pct: number): number {
  return r2((Math.max(0, maxHp) * pct) / 100);
}
