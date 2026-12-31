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

/** Základný zásah štartovacej zostavy (sila 9 000) v HP. S kritickým zásahom (8 % ×1,5) dáva priemer ~100 HP ako doteraz. */
export const DAMAGE_SCALE = 96;
/** Referenčná sila štartovacej zostavy (9 × 1 000). */
export const STARTER_DECK_POWER = 9000;
/** Exponent krivky sily zostavy (tier krok ≈ +13,8 %, PRO ≈ +23,3 %, fortify ≈ +3/+6/+9 %). */
export const POWER_EXPONENT = 0.65;
/** Exponent „mám symbol“ pocitu: (sila karty / priemer zostavy)^0,5. */
export const SYMBOL_EXPONENT = 0.5;
/** Základná šanca na kritický zásah (8 %). */
export const CRIT_CHANCE = 0.08;
/** Násobič kritického zásahu (×1,5). */
export const CRIT_MULT = 1.5;
/** Strop pomeru základného damage silnejšieho hráča voči slabšiemu (2,5×). */
export const POWER_RATIO_CAP = 2.5;
/** Hranica posledného dychu: pod 25 % HP. */
export const LAST_BREATH_HP_RATIO = 0.25;
/** Bonus damage pri poslednom dychu (+15 %). */
export const LAST_BREATH_BONUS = 0.15;
/** Prírastok násobiča za každý nazbieraný kus. Bez stropu. */
export const MULT_PER_PIECE = 0.1;

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Násobič z nazbieraného počtu: ×1 + 0,1 × počet, bez stropu. */
export function slotMultiplier(collected: number): number {
  const n = Number.isFinite(collected) && collected > 0 ? Math.floor(collected) : 0;
  return (10 + n) / 10;
}

/** Sila útočníka: sila každej karty / 1 000, index 0..8. */
export type SlotPower = readonly number[];

/** Základný damage z celkovej sily zostavy, zastropovaný na 2,5× základu súpera. */
export function baseDeckDamage(deckPower: number, opponentDeckPower?: number): { base: number; capped: boolean } {
  const ownP = Number.isFinite(deckPower) && deckPower > 0 ? deckPower : STARTER_DECK_POWER;
  const rawOwn = DAMAGE_SCALE * Math.pow(ownP / STARTER_DECK_POWER, POWER_EXPONENT);
  if (opponentDeckPower && Number.isFinite(opponentDeckPower) && opponentDeckPower > 0) {
    const rawOpp = DAMAGE_SCALE * Math.pow(opponentDeckPower / STARTER_DECK_POWER, POWER_EXPONENT);
    const limit = rawOpp * POWER_RATIO_CAP;
    if (rawOwn > limit) return { base: limit, capped: true };
  }
  return { base: rawOwn, capped: false };
}

/** „Mám symbol“ násobič: (sila karty / priemerná sila karty v zostave)^0,5. */
export function symbolFeelMultiplier(cardPower: number, avgCardPower: number): number {
  if (!(cardPower > 0) || !(avgCardPower > 0)) return 1;
  return Math.pow(cardPower / avgCardPower, SYMBOL_EXPONENT);
}

/** Posledný dych: pod 25 % HP (a stále nažive) dáva hráč +15 % damage. */
export function isLastBreath(hp?: number, maxHp?: number): boolean {
  return typeof hp === "number" && typeof maxHp === "number" && maxHp > 0 && hp > 0 && hp / maxHp < LAST_BREATH_HP_RATIO;
}

/** Zásah v HP (zjednodušený vstup bez kontextu zostavy). */
export function hitDamage(collected: number, power = 1): number {
  const p = Number.isFinite(power) && power > 0 ? power : 1;
  return r2(DAMAGE_SCALE * Math.pow(p, POWER_EXPONENT) * slotMultiplier(collected));
}

export interface SlotHitCalcInput {
  collected: number;
  cardPower: number;
  deckPower: number;
  opponentDeckPower?: number;
  lastBreath?: boolean;
  critChance?: number;
  extraDmgMul?: number;
  rng?: () => number;
}

export interface SlotHitCalcResult {
  damage: number;
  crit: boolean;
  lastBreath: boolean;
  symMul: number;
  capped: boolean;
}

/** Plný výpočet zásahu jedného symbolu podľa nového Versus modelu. */
export function computeSlotHitDamage(input: SlotHitCalcInput): SlotHitCalcResult {
  const { base, capped } = baseDeckDamage(input.deckPower, input.opponentDeckPower);
  const avgPower = input.deckPower > 0 ? input.deckPower / 9 : 1000;
  const symMul = symbolFeelMultiplier(input.cardPower, avgPower);
  const lb = Boolean(input.lastBreath);
  const lbMul = lb ? 1 + LAST_BREATH_BONUS : 1;
  const chance = Math.max(0, Math.min(0.5, input.critChance ?? CRIT_CHANCE));
  const roll = input.rng ? input.rng() : Math.random();
  const crit = roll < chance;
  const critMul = crit ? CRIT_MULT : 1;
  const extra = Number.isFinite(input.extraDmgMul) && (input.extraDmgMul ?? 1) > 0 ? input.extraDmgMul! : 1;
  const damage = r2(base * symMul * slotMultiplier(input.collected) * lbMul * critMul * extra);
  return { damage, crit, lastBreath: lb, symMul, capped };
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
  /** 4KA bonus v HP Versus: kód náhodného efektu (1=2×dmg, 2=extra_pack, 3=poison, 4=reflect, 5=last_breath). */
  fxId?: number;
  /** Počet nových plechoviek Toluén zozbieraných na tejto doske počas Poison. */
  toluen?: number;
  /** 1 = na tejto doske padol kritický zásah (×1,5). */
  crit?: 1;
  /** 1 = útočník udrel v poslednom dychu (<25 % HP, +15 %). */
  lastBreath?: 1;
  /** Počet kusov odtiahnutých súperovi z najplnšieho metra (PIKER PARKER). */
  towed?: number;
}

export function combatFields(st: CombatStep | null | undefined): CombatStep {
  const out: CombatStep = {};
  const h = Number(st?.healPct);
  if (Number.isFinite(h) && h > 0) out.healPct = Math.min(MAX_SPIN_HEAL_PCT, h);
  const fx = Number(st?.fxId);
  if (Number.isInteger(fx) && fx >= 1 && fx <= 5) out.fxId = fx;
  const tol = Number(st?.toluen);
  if (Number.isFinite(tol) && tol > 0) out.toluen = Math.min(30, Math.floor(tol));
  if (st?.crit === 1) out.crit = 1;
  if (st?.lastBreath === 1) out.lastBreath = 1;
  const tow = Number(st?.towed);
  if (Number.isFinite(tow) && tow > 0) out.towed = Math.min(3, Math.floor(tow));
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
