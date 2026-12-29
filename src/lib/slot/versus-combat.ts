/**
 * VERSUS súboj: násobič z nazbieraných kusov a liečivé symboly namiesto násobičových plechoviek.
 * Čistý modul bez Reactu a siete. Damage aj liečenie sú v % maximálneho HP, aby súboj naprieč
 * tiermi (stávka 1 € až 16 000 €) nebol okamžité K.O. ani nekonečný.
 */
import type { Cell } from "./symbols.ts";
import type { HealTier } from "./versus-assets.ts";

/** Základný zásah pri výhre 1× stávka a násobiči ×1, v % max HP súpera. */
export const HIT_BASE_PCT = 8;
/** Koľko nazbieraných kusov pridá +1× k násobiču. */
export const PIECES_PER_MULT = 40;
/** Strop násobiča. */
export const MAX_SLOT_MULT = 6;
/** Strop jedného zásahu (jedna výhra slotu), v % max HP. */
export const MAX_HIT_PCT = 35;
/** Strop damage za celý spin vrátane tumble, v % max HP. */
export const MAX_SPIN_PCT = 50;

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Násobič z nazbieraného počtu: ×1 + počet / 40, najviac ×6. */
export function slotMultiplier(collected: number): number {
  const n = Number.isFinite(collected) && collected > 0 ? Math.floor(collected) : 0;
  return r2(Math.min(MAX_SLOT_MULT, 1 + n / PIECES_PER_MULT));
}

/** Základ zásahu v % max HP. Štvrtá odmocnina stlmí rozdiel medzi symbolmi (0,25× až 50× stávka), aby rozhodoval hlavne násobič. */
export function hitBasePct(payX: number): number {
  return payX > 0 ? HIT_BASE_PCT * Math.min(1.8, Math.pow(payX, 0.25)) : 0;
}

/** Damage jednej výhry v % max HP súpera. */
export function hitPct(payX: number, collected: number): number {
  return r2(Math.min(MAX_HIT_PCT, hitBasePct(payX) * slotMultiplier(collected)));
}

export function formatMult(m: number): string {
  return "×" + (Math.round(m * 10) / 10).toFixed(1).replace(".", ",");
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
export function markHealCans(grid: Cell[][], drops: readonly { r: number; c: number }[], rng: () => number): Cell[][] {
  if (!drops.length) return grid;
  const next = grid.map((row) => row.slice());
  for (const d of drops) {
    const cell = next[d.r]?.[d.c];
    if (!cell || cell.kind !== "mult") continue;
    const { mult: _m, ...rest } = cell;
    next[d.r]![d.c] = { ...rest, heal: rollHeal(rng) };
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

/** Priebežné stropy jedného spinu. */
export interface SpinBudget {
  dmg: number;
  heal: number;
  seen: Set<number>;
}
export const newSpinBudget = (): SpinBudget => ({ dmg: 0, heal: 0, seen: new Set() });

export function spendDamage(b: SpinBudget, pct: number): number {
  const v = r2(Math.max(0, Math.min(pct, MAX_SPIN_PCT - b.dmg)));
  b.dmg = r2(b.dmg + v);
  return v;
}
export function spendHeal(b: SpinBudget, pct: number): number {
  const v = Math.max(0, Math.min(pct, MAX_SPIN_HEAL_PCT - b.heal));
  b.heal += v;
  return v;
}

/** Voliteľné polia kroku HP súboja. Starý krok bez nich sa správa ako doteraz. */
export interface CombatStep {
  /** Damage v % max HP cieľa. */
  dmgPct?: number;
  /** Liečenie útočníka v % jeho max HP. */
  healPct?: number;
}

export function combatFields(st: CombatStep | null | undefined): CombatStep {
  const out: CombatStep = {};
  const d = Number(st?.dmgPct);
  const h = Number(st?.healPct);
  if (Number.isFinite(d) && d > 0) out.dmgPct = Math.min(MAX_SPIN_PCT, d);
  if (Number.isFinite(h) && h > 0) out.healPct = Math.min(MAX_SPIN_HEAL_PCT, h);
  return out;
}

/** Absolútne HP z percent. */
export function pctOfHp(maxHp: number, pct: number): number {
  return r2((Math.max(0, maxHp) * pct) / 100);
}
