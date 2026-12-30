/**
 * TIKETY PODĽA TIERU (29. 12. 2026).
 * A) Obtiažnosť: ciele v € a ďalšie ciele, ktoré ovplyvňuje sila zostavy alebo výhody tieru, sa prepočítajú
 *    pre každý z 27 stupňov (9 tierov × základ / + / ++), aby šanca na splnenie ostala rovnaká.
 * C) Ekonomika: čistý zisk tiketu vychádza z ceny jedného vylepšenia symbolu na danom stupni.
 */
import type { PayId } from "./symbols.ts";
import {
  DECK_TIERS, SLOTS, SLOT_SCALE, SUB_TIER_SUFFIX, TOP_TIER_END_POWER, deckPayBoost, deckPower, deckTier, perkRankOfTier, starterDeck, symbolPower,
  symbolPayMult, symbolsForSlot, tierStats, type DeckState, type ProRank, type SubTier, type SymbolDef,
} from "./deck.ts";
import { FLOOR_RATE, POISTKA_N, TUTOVKA_N, TUTOVKA_T, type BetPlan } from "./bet-ticket.ts";
import { fsSpinsOf, perkOf } from "./ranks.ts";
import { CAL_HEAT, CAL_K, CAL_PERK, CAL_POISTKA, CAL_TUTOVKA, CAL_UROK } from "./ticket-tier-tables.ts";
import { CURVE_TIER_MAX, curveBet, curvePower, curveTier, legacyUpgradeCredits, upgradeCredits } from "./upgrade-curve.ts";
import type { JobFloor } from "./spend.ts";

/** Podiel symbolu na výplate základného točenia (150 000 točení na engine). Zvyšok sú scattery, tie sa nenásobia. */
export const PAY_SHARE: Readonly<Record<PayId, number>> = {
  rj45: 0.092, router: 0.0985, hap: 0.0951, roof: 0.1003, arris: 0.0852, case: 0.0874, dacia: 0.1027, meter: 0.0921, pdf: 0.2211,
};
const SCATTER_SHARE = 1 - Object.values(PAY_SHARE).reduce((a, b) => a + b, 0);

/** Efektívny násobič výplaty valcov pre danú mapu násobičov symbolov. */
export function reelFactor(boost: Partial<Record<PayId, number>>): number {
  let k = SCATTER_SHARE;
  for (const id of Object.keys(PAY_SHARE) as PayId[]) k += PAY_SHARE[id] * (boost[id] ?? 1);
  return k;
}

export interface TierStep {
  /** 3 × index tieru + podstupeň (dnes 0..26, najviac 71). */
  step: number;
  tierIndex: number;
  sub: SubTier;
  name: string;
  maxBet: number;
  /** Referenčná sila zostavy v strede stupňa. */
  power: number;
  /** Referenčný násobič výplaty valcov. */
  factor: number;
  /** Referenčná cena jedného vylepšenia symbolu (€). */
  upgrade: number;
  /** Pôvodná referenčná cena, len na porovnanie. */
  oldUpgrade: number;
}

const AVG_SCALE = SLOTS.reduce((a, s) => a + SLOT_SCALE[s], 0) / SLOTS.length;
/** Referenčný level vylepšenia na začiatku tieru. */
export const REF_LEVEL = 1.5;
const betOf = (t: number) => DECK_TIERS[t]?.bet || curveBet(t);
/** Cena vylepšenia priemernej karty daného tieru na danom leveli. */
export function avgUpgrade(tierIndex: number, level: number, legacy = false): number {
  return legacy ? legacyUpgradeCredits(tierIndex, AVG_SCALE, level) : upgradeCredits(tierIndex, AVG_SCALE, level, betOf(curveTier(tierIndex)));
}
/**
 * Referenčná cena vylepšenia pre stupeň: priemerná karta daného tieru.
 * + a ++ stúpajú plynulo k ďalšiemu tieru (najviac na dvojnásobok cez celý tier), takže krivka nikde neklesá.
 */
export function refUpgrade(tierIndex: number, sub: number): number {
  const t = curveTier(tierIndex);
  const at = (i: number) => upgradeCredits(i, AVG_SCALE, REF_LEVEL, betOf(i));
  const a = at(t);
  const grow = t < CURVE_TIER_MAX - 1 ? Math.min(2, Math.max(1.2, at(t + 1) / a)) : 2;
  return Math.round(a * grow ** (Math.min(2, Math.max(0, sub)) / 3));
}

function synth(slot: (typeof SLOTS)[number], t: number): SymbolDef {
  return { ...symbolsForSlot(slot)[0]!, tierIndex: t, ...tierStats(slot, t) };
}

/** Krivka cez všetky rovnomerné zostavy (tier karty × level, na Lv 10 aj PRO stupne), vyhladená jadrom okolo sily stupňa. */
function buildSteps(): TierStep[] {
  const pts: { p: number; m: number; u: number }[] = [];
  for (let t = 0; t < DECK_TIERS.length; t++) {
    const defs = SLOTS.map((s) => synth(s, t));
    for (let l = 1; l <= 10; l++) {
      const ranks: ProRank[] = l === 10 ? [0, 1, 2, 3, 4] : [0];
      const u = defs.reduce((a, d) => a + legacyUpgradeCredits(t, SLOT_SCALE[d.slot], Math.min(9, l)), 0) / 9;
      for (const r of ranks) {
        let p = 0, m = SCATTER_SHARE;
        for (const d of defs) { p += symbolPower(d, l, r); m += PAY_SHARE[d.payId] * symbolPayMult(d, l, r); }
        pts.push({ p, m, u: Math.log(u) });
      }
    }
  }
  const start = deckPower(starterDeck());
  const out: TierStep[] = [];
  for (const t of DECK_TIERS) {
    const next = DECK_TIERS[t.index + 1];
    const span = next ? next.minPower - t.minPower : TOP_TIER_END_POWER - t.minPower;
    for (const sub of [0, 1, 2] as SubTier[]) {
      const lo = Math.max(start, t.minPower + Math.round((span * sub) / 3));
      const hi = Math.max(start, t.minPower + Math.round((span * (sub + 1)) / 3));
      const x = (lo + hi) / 2;
      const bw = Math.max(60, x * 0.12);
      let sw = 0, m = 0, u = 0;
      for (const e of pts) { const w = Math.exp(-(((e.p - x) / bw) ** 2)); sw += w; m += w * e.m; u += w * e.u; }
      const prev = out[out.length - 1];
      const factor = x <= start ? 1 : Math.max(prev?.factor ?? 1, m / sw);
      const upgrade = Math.max(prev ? prev.oldUpgrade * 1.03 : 0, Math.exp(u / sw));
      out.push({ step: t.index * 3 + sub, tierIndex: t.index, sub, name: t.name + SUB_TIER_SUFFIX[sub], maxBet: t.bet, power: Math.round(x), factor: +factor.toFixed(3), upgrade: refUpgrade(t.index, sub), oldUpgrade: Math.round(upgrade) });
    }
  }
  return out;
}

let stepsCache: TierStep[] | null = null;
export function tierSteps(): readonly TierStep[] {
  return (stepsCache ??= buildSteps());
}
/** Stupne pre všetkých 24 plánovaných tierov. Nad dnešnými tiermi pokračuje sila vzorcom. */
export function plannedSteps(): TierStep[] {
  const out = tierSteps().slice();
  for (let t = DECK_TIERS.length; t < CURVE_TIER_MAX; t++) {
    for (const sub of [0, 1, 2] as SubTier[]) {
      const prev = out[out.length - 1]!;
      out.push({ step: t * 3 + sub, tierIndex: t, sub, name: `TIER ${t + 1}${SUB_TIER_SUFFIX[sub]}`, maxBet: curveBet(t), power: Math.round(curvePower(t) + ((curvePower(t + 1) > curvePower(t) ? curvePower(t + 1) - curvePower(t) : curvePower(t) - curvePower(t - 1)) * (sub + 0.5)) / 3), factor: +(prev.factor + 0.5).toFixed(3), upgrade: refUpgrade(t, sub), oldUpgrade: Math.round(prev.oldUpgrade * 1.03) });
    }
  }
  return out;
}

export function tierStep(step: number): TierStep {
  const all = tierSteps();
  return all[Math.max(0, Math.min(all.length - 1, Math.floor(step) || 0))]!;
}

/** Váha skutočnej zostavy oproti referencii stupňa a najväčšia povolená odchýlka od skutočnej zostavy. */
export const DECK_WEIGHT = 0.7;
export const DECK_SLACK = 0.1;

export interface TierPlan {
  step: number;
  name: string;
  tierIndex: number;
  rank: string;
  /** Skutočný násobič zostavy. */
  actual: number;
  /** Násobič, s ktorým tiket počíta. */
  factor: number;
  /** Točení medzi ZÁSAHMI oproti KREDIT (1 = rovnako). */
  heat: number;
}

function calAt(k: number): { i: number; f: number } {
  const v = Math.max(CAL_K[0]!, Math.min(CAL_K[CAL_K.length - 1]!, k));
  let i = 0;
  while (i < CAL_K.length - 2 && v > CAL_K[i + 1]!) i++;
  return { i, f: (v - CAL_K[i]!) / (CAL_K[i + 1]! - CAL_K[i]!) };
}
const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

export function spinsPerZasah(k: number): number {
  const { i, f } = calAt(k);
  return lerp(CAL_HEAT[i]!, CAL_HEAT[i + 1]!, f);
}

export function planFor(step: number, actual?: number): TierPlan {
  const s = tierStep(step);
  const a = Math.max(1, actual ?? s.factor);
  const mix = DECK_WEIGHT * a + (1 - DECK_WEIGHT) * s.factor;
  const factor = +Math.max(1, Math.min(a * (1 + DECK_SLACK), Math.max(a * (1 - DECK_SLACK), mix))).toFixed(3);
  return { step: s.step, name: s.name, tierIndex: s.tierIndex, rank: perkRankOfTier(DECK_TIERS[Math.min(s.tierIndex, DECK_TIERS.length - 1)]!.id), actual: +a.toFixed(3), factor, heat: spinsPerZasah(factor) / CAL_HEAT[0]! };
}

export function planForDeck(deck: DeckState): TierPlan {
  const info = deckTier(deck);
  return planFor(info.tier.index * 3 + info.subTier, reelFactor(deckPayBoost(deck)));
}

const snap5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);

/** Prepočet cieľa a okna. Ciele, ktoré tier neovplyvňuje (počet výhier, tumble, symbolov), ostávajú. */
export function scaleGoal(template: string, floor: JobFloor, need: number, limit: number, plan: TierPlan, rng: () => number): { need: number; limit: number } {
  const k = plan.factor;
  if (template === "zasah" || template === "hack") return { need, limit: Math.max(30, snap5(limit * plan.heat)) };
  if (template === "lup") return { need: Math.min(500, Math.max(1, Math.round(need * k))), limit: Math.max(40, snap5(limit * plan.heat)) };
  if (template === "noc") {
    // Viac voľných točení: posun cieľa úmerný navyše získaným výhram (~0,3 výhry na točenie).
    const extra = (fsSpinsOf(plan.rank) - 15) * 0.3;
    return { need: need + Math.floor(extra) + (rng() < extra % 1 ? 1 : 0), limit };
  }
  if ((template === "plechovky" || template === "signal") && perkOf(plan.rank).orbBonus > 0) {
    return { need: Math.round(need * (template === "plechovky" ? 1.15 : 1.12)), limit };
  }
  const adj = CAL_PERK[plan.rank]?.[template]?.[floor];
  if (adj) return { need: Math.max(1, need + adj[0]), limit: Math.min(Math.max(400, limit), snap5(limit * adj[1])) };
  return { need, limit };
}

/** Nad týmto násobičom je limit straty POISTKY len pár točení, preto sa neponúka. */
export const POISTKA_MAX_K = 3;
export function goalOffered(template: string, plan: TierPlan | undefined): boolean {
  return !(plan && template === "poistka" && plan.factor > POISTKA_MAX_K);
}

/** BURZA: cieľ s rovnakou šancou pri násobiči k. */
export function scaleBet(plan: BetPlan, floor: JobFloor, k: number): BetPlan {
  if (k <= 1.001) return plan;
  const { i, f } = calAt(k);
  if (plan.mode === "tutovka") {
    const ti = Math.max(0, TUTOVKA_T[floor].indexOf(plan.goalX));
    const pos = (plan.n - TUTOVKA_N[floor][0]) / 10;
    const at = (row: readonly number[]) => { const a = Math.min(row.length - 1, Math.floor(pos)); const b = Math.min(row.length - 1, a + 1); return lerp(row[a]!, row[b]!, pos - a); };
    const g = lerp(at(CAL_TUTOVKA[floor][i]![ti]!), at(CAL_TUTOVKA[floor][i + 1]![ti]!), f);
    return { ...plan, goalX: Math.max(plan.goalX, Math.round(g * 2) / 2) };
  }
  const row = Math.round((plan.n - POISTKA_N[floor][0]) / 5);
  const tab = plan.mode === "poistka" ? CAL_POISTKA[floor] : CAL_UROK[floor];
  const g = lerp(tab[i]![row] ?? tab[i]![0]!, tab[i + 1]![row] ?? tab[i + 1]![0]!, f);
  return { ...plan, goalX: plan.mode === "poistka" ? Math.ceil(g * 2) / 2 : Math.floor(g * 2) / 2 };
}

/* ───────── C) Ekonomika ───────── */

/**
 * Jednotka zisku (čistý zisk stredného tiketu) = 65 % referenčnej ceny vylepšenia na danom stupni.
 * Na KREDIT to dáva stredný vklad okolo 130 €, podobne ako pôvodne.
 */
export const ECON = {
  upgradeShare: 0.65,
  /** Čistý zisk úspešného tiketu v jednotkách. */
  profit: { lacna: 0.4, stred: 1, draha: 2.5 } as Record<JobFloor, number>,
  /** Očakávaná návratnosť na 1 € vkladu. */
  ret: { lacna: 1.2, stred: 1.15, draha: 1.1 } as Record<JobFloor, number>,
  /** Neobmedzený OTRS: priemerná návratnosť ostáva približne na pôvodnej úrovni (~1,08). */
  mysteryRet: 1.08,
  /** Najviac tento podiel kreditu ide do vkladu. */
  bankCap: 0.6,
};

/** Jednotka zisku v € pri max. stávke tieru. */
export function econUnit(step: number): number {
  return ECON.upgradeShare * tierStep(step).upgrade;
}

/** Násobok výplaty pre danú šancu. */
export function payXFor(floor: JobFloor, p = FLOOR_RATE[floor]): number {
  return Math.max(1.2, Math.min(4, ECON.ret[floor] / Math.max(0.05, p)));
}

/** Vklad a násobok výplaty. Pod max. stávkou tieru sa vklad úmerne zmenší. */
export function econStake(step: number, floor: JobFloor, bet: number, credit: number, jitter = 1, mystery = false, odds?: number): { stake: number; payX: number } {
  const s = tierStep(step);
  const daily = payXFor(floor);
  // odds = vlastná šanca požiadavky DR. MAX BET: vklad podľa pásma, výplata doladená na návratnosť pásma.
  const payX = mystery ? Math.max(1.4, ECON.mysteryRet / FLOOR_RATE[floor]) : odds ? ECON.ret[floor] / odds : daily;
  const share = Math.min(1, Math.max(0.01, bet) / s.maxBet);
  const want = ((econUnit(step) * ECON.profit[floor]) / (daily - 1)) * share * jitter;
  const bank = credit > 0 ? credit : want * 2;
  return { stake: Math.min(bank * ECON.bankCap, Math.max(bet * 3, want)), payX };
}
