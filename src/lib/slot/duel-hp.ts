/**
 * VERSUS HP BATTLE (ULT-147): pure machine HP, 9-slot damage meters, and Mortal Kombat hit rules.
 * Pure module: no React, no network, no Supabase. Never mutates deck or input arrays.
 */
import { deckTier, equippedDefs, levelOf, PART_IDS, proRankOf, SLOT_COUNT, SLOT_PAY_IDS, symbolPower, type DeckState } from "./deck.ts";
import type { LineWin } from "./engine.ts";
import type { Cell, PayId } from "./symbols.ts";
import { combatFields, computeSlotHitDamage, CRIT_CHANCE, isLastBreath, slotMultiplier, spendHeal, STARTER_DECK_POWER, takeNewHeals, type CombatStep, type SlotPower, type SpinBudget } from "./versus-combat.ts";
import { emptyVersusPassives, type AggregatedVersusPassives } from "./versus-managers.ts";
import { takeNewToluenCans } from "./versus-effects.ts";

/** HP = 800 × √(kusy zbierky). Nezávisí od stávky ani tieru. */
export const HP_MULTIPLIER = 800;
export const hpFromPieces = (pieces: number): number => Math.round(HP_MULTIPLIER * Math.sqrt(Math.max(0, pieces)));

/** 9 per-slot collected non-winning symbol counts, indexed 0..8 matching SLOT_PAY_IDS. */
export type SlotMeters = [number, number, number, number, number, number, number, number, number];

export function emptySlotMeters(): SlotMeters {
  return [0, 0, 0, 0, 0, 0, 0, 0, 0];
}

export function cloneSlotMeters(meters?: readonly number[] | null): SlotMeters {
  const out = emptySlotMeters();
  if (!meters) return out;
  for (let i = 0; i < SLOT_COUNT; i++) {
    const v = meters[i];
    out[i] = typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
  }
  return out;
}

export interface MachineHpBreakdown {
  /** Number of owned symbol cards in deck state. */
  ownedCount: number;
  /** Sum of unused duplicate blueprint counts. */
  duplicateCount: number;
  /** Sum of all 6 contraband part counts in stock. */
  contrabandCount: number;
  /** ownedCount + duplicateCount + contrabandCount. */
  totalPieces: number;
  tierIndex: number;
  tierName: string;
  /** 800 × √totalPieces. */
  maxHp: number;
}

const posInt = (n: unknown): number =>
  typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;

/**
 * Snapshot of the player's machine HP from their deck & hoard.
 * Does NOT consume any owned cards, blueprints, or contraband parts.
 * Formula: 800 × √(owned symbols + unused duplicate blueprints + contraband pieces in stock).
 */
export function calcMachineHp(deck: DeckState): MachineHpBreakdown {
  const ownedCount = Object.keys(deck.owned).length;
  let duplicateCount = 0;
  for (const n of Object.values(deck.blueprints)) {
    duplicateCount += posInt(n);
  }
  let contrabandCount = 0;
  for (const id of PART_IDS) {
    contrabandCount += posInt(deck.parts[id]);
  }
  const totalPieces = ownedCount + duplicateCount + contrabandCount;
  const { tier } = deckTier(deck);
  const maxHp = hpFromPieces(totalPieces);
  return {
    ownedCount,
    duplicateCount,
    contrabandCount,
    totalPieces,
    tierIndex: tier.index,
    tierName: tier.name,
    maxHp,
  };
}

/** Sila 9 nasadených kariet (tier + level + PRO) = zobrazená sila / 1000, index 0..8. */
export function deckSlotPower(deck: DeckState): number[] {
  const byPay = new Map<string, number>();
  equippedDefs(deck).forEach((def) => {
    byPay.set(def.payId, symbolPower(def, levelOf(deck, def.id) || 1, proRankOf(deck, def.id)) / 1000);
  });
  return SLOT_PAY_IDS.map((id) => byPay.get(id) ?? 1);
}

export interface SlotHitEvent {
  /** 0..8 matching SLOT_PAY_IDS */
  slotIndex: number;
  payId: PayId;
  /** Winning symbol count on this board (8+). */
  count: number;
  /** Slot's win amount in credits on this board (payX × bet). */
  winCredits: number;
  /** Meter count collected before this win. */
  meterBefore: number;
  /** Násobič z nazbieraného počtu (×1 + 0,1 za kus, bez stropu). */
  mult: number;
  /** Sila karty (zobrazená sila / 1000). */
  power: number;
  /** Damage v HP. */
  damage: number;
  /** Či tento zásah bol kritický (×1,5). */
  crit?: boolean;
}

export interface CombatContext {
  /** Celková sila útočníkovej zostavy (súčet 9 kariet). Ak chýba, dopočíta sa zo SlotPower × 1000. */
  deckPower?: number;
  /** Celková sila súperovej zostavy (pre strop pomeru 2,5×). */
  opponentDeckPower?: number;
  /** Aktuálne HP útočníka (pre posledný dych <25 % HP). */
  attackerHp?: number;
  /** Max HP útočníka (pre posledný dych <25 % HP). */
  attackerMaxHp?: number;
  /** Posledný dych zo 4KA bonusu: +15 % sa pripočíta pri vyhodnotení ťahu, tu sa započíta pasív manažéra. */
  bonusLastBreath?: boolean;
  /** Zastropované pasívy aktívnych manažérov vo Versus. */
  passives?: AggregatedVersusPassives;
  /** Voliteľný RNG pre deterministické testy a simulácie. */
  rng?: () => number;
  /** Či už v tomto spine padol zásah (pre pasív „prvý zásah v spine“). */
  isFirstHitInSpin?: boolean;
}

export interface MeterStepResult {
  meters: SlotMeters;
  /** Non-winning symbol counts added to each slot on this board. */
  added: SlotMeters;
  /** Slots that won (8+) on this board. */
  hits: SlotHitEvent[];
  /** Total damage dealt on this board step. */
  damage: number;
  /** Či na doske padol aspoň jeden kritický zásah. */
  crit?: boolean;
  /** Či bol útočník v poslednom dychu (<25 % HP). */
  lastBreath?: boolean;
  /** Počet kusov odtiahnutých súperovi (PIKER PARKER). */
  towed?: number;
  /** ID manažéra pre krátky flash, ak jeho pasív prispel k zásahu. */
  managerFlash?: string;
}

/**
 * Process one stopped board (initial reel stop or tumble board) for the 9 slot damage meters:
 * - If a slot's symbol appears (< 8, not winning), add its count to that slot's meter.
 * - If a slot wins (8+), damage = base hit × multiplier from the collected count (versus-combat.ts),
 *   then the whole collected count of that slot burns. Winning symbols are NOT added to the meter.
 * - An empty meter still hits, with ×1.
 */
export function stepHpMeters(
  meters: readonly number[],
  board: readonly (readonly Cell[])[],
  wins: readonly LineWin[],
  bet: number,
  power?: SlotPower,
  ctx?: CombatContext,
): MeterStepResult {
  const nextMeters = cloneSlotMeters(meters);
  const added = emptySlotMeters();
  const hits: SlotHitEvent[] = [];

  const counts = new Map<PayId, number>();
  for (let r = 0; r < board.length; r++) {
    const row = board[r]!;
    for (let c = 0; c < row.length; c++) {
      const cell = row[c]!;
      if (cell.evidence) continue;
      if (cell.kind === "pay" && cell.payId) {
        counts.set(cell.payId, (counts.get(cell.payId) ?? 0) + 1);
      }
    }
  }

  const winByPay = new Map<PayId, LineWin>();
  for (const w of wins) {
    if (w.payId !== "scatter") winByPay.set(w.payId, w);
  }

  const pSum = power && power.length === SLOT_COUNT ? power.reduce((a, b) => a + (b > 0 ? b : 1), 0) * 1000 : STARTER_DECK_POWER;
  const ownDeckPower = ctx?.deckPower && ctx.deckPower > 0 ? ctx.deckPower : pSum;
  const oppDeckPower = ctx?.opponentDeckPower && ctx.opponentDeckPower > 0 ? ctx.opponentDeckPower : undefined;
  const lb = isLastBreath(ctx?.attackerHp, ctx?.attackerMaxHp);
  const pas = ctx?.passives ?? emptyVersusPassives();
  const rng = ctx?.rng ?? Math.random;
  let firstHitLeft = ctx?.isFirstHitInSpin ?? true;

  let totalDamage = 0;
  let anyCrit = false;
  let towed = 0;
  let managerFlash = "";

  for (let i = 0; i < SLOT_COUNT; i++) {
    const payId = SLOT_PAY_IDS[i]!;
    const win = winByPay.get(payId);
    const count = counts.get(payId) ?? 0;
    if (win) {
      const meterBefore = nextMeters[i]!;
      const winCredits = +(win.payX * bet).toFixed(2);
      const pw = power?.[i] ?? 1;
      let passiveBonus = pas.flatDmg;
      if (meterBefore === 0 && pas.zeroPieceDmg > 0) passiveBonus += pas.zeroPieceDmg;
      if (i <= 3 && pas.lowSlotDmg > 0) passiveBonus += pas.lowSlotDmg;
      if (i >= 4 && pas.highSlotDmg > 0) passiveBonus += pas.highSlotDmg;
      if ((lb || (ctx?.bonusLastBreath && (ctx.attackerHp ?? 0) > 0)) && pas.lastBreathDmg > 0) passiveBonus += pas.lastBreathDmg;
      if (meterBefore >= 5 && pas.midMeterDmg > 0) passiveBonus += pas.midMeterDmg;
      if (meterBefore >= 10 && pas.highMeterDmg > 0) passiveBonus += pas.highMeterDmg;
      if (firstHitLeft && pas.firstHitDmg > 0) passiveBonus += pas.firstHitDmg;
      firstHitLeft = false;

      const hitCalc = computeSlotHitDamage({
        collected: meterBefore,
        cardPower: pw * 1000,
        deckPower: ownDeckPower,
        opponentDeckPower: oppDeckPower,
        lastBreath: lb,
        critChance: CRIT_CHANCE + pas.critBonus,
        extraDmgMul: 1 + passiveBonus,
        rng,
      });
      if (hitCalc.crit) anyCrit = true;
      if ((passiveBonus > 0 || (hitCalc.crit && pas.critBonus > 0)) && !managerFlash) {
        managerFlash = pas.leadCharacter;
      }
      if (pas.towChance > 0 && towed === 0 && rng() < pas.towChance) {
        towed = 1;
        managerFlash = pas.towCharacter || pas.leadCharacter;
      }
      nextMeters[i] = 0;
      hits.push({
        slotIndex: i,
        payId,
        count: win.count,
        winCredits,
        meterBefore,
        mult: slotMultiplier(meterBefore),
        power: pw,
        damage: hitCalc.damage,
        ...(hitCalc.crit ? { crit: true } : {}),
      });
      totalDamage = +(totalDamage + hitCalc.damage).toFixed(2);
    } else if (count > 0 && count < 8) {
      nextMeters[i] = nextMeters[i]! + count;
      added[i] = count;
    }
  }

  return {
    meters: nextMeters,
    added,
    hits,
    damage: totalDamage,
    ...(anyCrit ? { crit: true } : {}),
    ...(lb && totalDamage > 0 ? { lastBreath: true } : {}),
    ...(towed > 0 ? { towed } : {}),
    ...(managerFlash ? { managerFlash } : {}),
  };
}

/**
 * Jeden krok živého HP súboja: metre + damage + liečenie z nových symbolov.
 * `step` ide do fronty ťahov aj súperovi.
 */
export function combatStep(
  budget: SpinBudget,
  meters: readonly number[],
  board: readonly (readonly Cell[])[],
  wins: readonly LineWin[],
  bet: number,
  power?: SlotPower,
  /** Percentuálny bonus manažéra na damage (×1 = bez bonusu, zastropovaný). */
  dmgMul = 1,
  ctx?: CombatContext,
): MeterStepResult & { heals: number[]; healPct: number; toluen: number; step: { meters: SlotMeters; damage: number } & CombatStep } {
  const res = stepHpMeters(meters, board, wins, bet, power, ctx);
  const heals = takeNewHeals(board, budget.seen);
  const healBonus = ctx?.passives?.healBonus ?? 0;
  const rawHeal = heals.reduce((a, b) => a + b, 0) * (1 + Math.min(0.15, Math.max(0, healBonus)));
  const healPct = Math.round(spendHeal(budget, rawHeal) * 100) / 100;
  const toluen = takeNewToluenCans(board, budget.seen);
  // Zastropovaný bonus manažérov (max +8 % ak nebol započítaný v pasívoch).
  const safeMul = ctx?.passives ? 1 : Math.min(1.08, Math.max(1, dmgMul));
  const damage = Math.round(res.damage * safeMul * 100) / 100;
  const stepFx: CombatStep = {
    healPct,
    toluen,
    ...(res.crit ? { crit: 1 as const } : {}),
    ...(res.lastBreath ? { lastBreath: 1 as const } : {}),
    ...(res.towed ? { towed: res.towed } : {}),
  };
  return { ...res, damage, heals, healPct, toluen, step: { meters: res.meters, damage, ...combatFields(stepFx) } };
}

export type HitSeverity = "none" | "hit" | "heavy" | "brutal" | "finish";

/** Classify a damage hit for Mortal Kombat style visual callouts. */
export function hitSeverity(damage: number, targetMaxHp: number, targetHpAfter: number): HitSeverity {
  if (!(damage > 0)) return "none";
  if (targetHpAfter <= 0) return "finish";
  const ratio = targetMaxHp > 0 ? damage / targetMaxHp : 0;
  if (ratio >= 0.35) return "brutal";
  if (ratio >= 0.15) return "heavy";
  return "hit";
}

export function hitCallout(severity: HitSeverity): string {
  switch (severity) {
    case "finish":
      return "FATALITY · K.O.!";
    case "brutal":
      return "BRUTAL HIT!";
    case "heavy":
      return "SUPER KOMBO!";
    case "hit":
      return "ZÁSAH!";
    default:
      return "";
  }
}

export function formatHp(hp: number): string {
  const rounded = Math.max(0, Math.round(hp));
  return rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}
