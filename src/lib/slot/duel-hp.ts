/**
 * VERSUS HP BATTLE (ULT-147): pure machine HP, 9-slot damage meters, and Mortal Kombat hit rules.
 * Pure module: no React, no network, no Supabase. Never mutates deck or input arrays.
 */
import { deckTier, PART_IDS, SLOT_COUNT, SLOT_PAY_IDS, type DeckState } from "./deck.ts";
import type { LineWin } from "./engine.ts";
import type { Cell, PayId } from "./symbols.ts";

/** HP multiplier on top of (total pieces × player's tier bet). */
export const HP_MULTIPLIER = 10;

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
  tierBet: number;
  /** totalPieces × tierBet × 10. */
  maxHp: number;
}

const posInt = (n: unknown): number =>
  typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;

/**
 * Snapshot of the player's machine HP from their deck & hoard.
 * Does NOT consume any owned cards, blueprints, or contraband parts.
 * Formula: (owned symbols + unused duplicate blueprints + contraband pieces in stock) × tier bet × 10.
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
  const tierBet = tier.bet;
  const maxHp = Math.round(totalPieces * tierBet * HP_MULTIPLIER * 100) / 100;
  return {
    ownedCount,
    duplicateCount,
    contrabandCount,
    totalPieces,
    tierIndex: tier.index,
    tierName: tier.name,
    tierBet,
    maxHp,
  };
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
  /** Damage dealt = winCredits × meterBefore (0 when meterBefore is 0). */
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
 * - If a slot wins (8+), damage = slot's win in credits × meter collected before this win,
 *   then reset that slot's meter to 0. Winning symbols are NOT added to the meter.
 * - If meter before the win is 0, damage is 0.
 */
export function stepHpMeters(
  meters: readonly number[],
  board: readonly (readonly Cell[])[],
  wins: readonly LineWin[],
  bet: number,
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
      const damage = meterBefore > 0 ? +(winCredits * meterBefore).toFixed(2) : 0;
      nextMeters[i] = 0;
      hits.push({
        slotIndex: i,
        payId,
        count: win.count,
        winCredits,
        meterBefore,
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
