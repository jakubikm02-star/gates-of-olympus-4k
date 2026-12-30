/**
 * VERSUS HP BATTLE (ULT-147): pure machine HP, 9-slot damage meters, and Mortal Kombat hit rules.
 * Pure module: no React, no network, no Supabase. Never mutates deck or input arrays.
 */
import { deckTier, equippedDefs, levelOf, PART_IDS, proRankOf, SLOT_COUNT, SLOT_PAY_IDS, symbolPower, type DeckState } from "./deck.ts";
import type { LineWin } from "./engine.ts";
import type { Cell, PayId } from "./symbols.ts";
import { combatFields, hitDamage, slotMultiplier, spendHeal, takeNewHeals, type CombatStep, type SlotPower, type SpinBudget } from "./versus-combat.ts";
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
}

export interface MeterStepResult {
  meters: SlotMeters;
  /** Non-winning symbol counts added to each slot on this board. */
  added: SlotMeters;
  /** Slots that won (8+) on this board. */
  hits: SlotHitEvent[];
  /** Total damage dealt on this board step. */
  damage: number;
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

  let totalDamage = 0;
  for (let i = 0; i < SLOT_COUNT; i++) {
    const payId = SLOT_PAY_IDS[i]!;
    const win = winByPay.get(payId);
    const count = counts.get(payId) ?? 0;
    if (win) {
      const meterBefore = nextMeters[i]!;
      const winCredits = +(win.payX * bet).toFixed(2);
      const pw = power?.[i] ?? 1;
      const damage = hitDamage(meterBefore, pw);
      nextMeters[i] = 0;
      hits.push({
        slotIndex: i,
        payId,
        count: win.count,
        winCredits,
        meterBefore,
        mult: slotMultiplier(meterBefore),
        power: pw,
        damage,
      });
      totalDamage = +(totalDamage + damage).toFixed(2);
    } else if (count > 0 && count < 8) {
      nextMeters[i] = nextMeters[i]! + count;
      added[i] = count;
    }
  }

  return { meters: nextMeters, added, hits, damage: totalDamage };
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
  /** Percentuálny bonus manažéra na damage (×1 = bez bonusu). */
  dmgMul = 1,
): MeterStepResult & { heals: number[]; healPct: number; toluen: number; step: { meters: SlotMeters; damage: number } & CombatStep } {
  const res = stepHpMeters(meters, board, wins, bet, power);
  const heals = takeNewHeals(board, budget.seen);
  const healPct = spendHeal(budget, heals.reduce((a, b) => a + b, 0));
  const toluen = takeNewToluenCans(board, budget.seen);
  const damage = Math.round(res.damage * Math.max(1, dmgMul) * 100) / 100;
  return { ...res, damage, heals, healPct, toluen, step: { meters: res.meters, damage, ...combatFields({ healPct, toluen }) } };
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
