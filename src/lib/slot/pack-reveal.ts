import {
  DECK_PARTS,
  symbolDef,
  symbolPayMult,
  symbolDisplayPower,
  DECK_TIERS,
  MAX_PRO_RANK,
  PRO_RANK_NAMES,
  type RevealItem,
  type TierDef,
} from "./deck.ts";
import { managerVersion } from "./managers.ts";

/**
 * ULT-50: Pure logika pre sekvenčné otváranie balíčkov (WWE SuperCard choreografia).
 * Tri úrovne odhalenia:
 * - common: bežné dieliky (rýchly 2D horizontálny slide)
 * - support: stredné / bonusové dropy (slide + 3 zlaté aura prstence)
 * - high: blueprinty a najvzácnejšie kusy (starburst + silueta → reflektory + rub → 3D Y-flip + lens flare → iskry + stats panel + NOVÁ/DUPLICITA)
 */
export type RevealChoreo = "common" | "support" | "high";
export type HighStep = "starburst" | "approach" | "flip" | "revealed";

export const TEAR_COMPLETE_THRESHOLD = 0.72;
export const TAP_MAX_PX = 12;

export function classifyReveal(item: RevealItem, premiumManagers = false): RevealChoreo {
  if (item.kind === "blueprint") return "high";
  if (item.kind === "manager") return premiumManagers ? "high" : "support";
  const r = DECK_PARTS[item.id].rarity;
  if (r === "najvzácnejší") return "high";
  if (r === "stredný" || r === "vzácny") return "support";
  return "common";
}

export function remainingCount(total: number, currentIndex: number): number {
  return Math.max(0, total - 1 - currentIndex);
}

/**
 * Mapuje horizontálne potiahnutie prstom/myšou doprava (dx v px) na pokrok trhania [0, 1].
 * Na menších aj väčších obrazovkách je gesto prirodzené (~100–200 px).
 */
export function computeTearProgress(dx: number, packWidth: number): number {
  if (!Number.isFinite(dx) || dx <= 0) return 0;
  const target = Math.max(96, Math.min(200, (Number.isFinite(packWidth) && packWidth > 0 ? packWidth : 200) * 0.62));
  return Math.min(1, Math.max(0, dx / target));
}

export interface CardBadge {
  text: string;
  kind: "new" | "dupe" | "pro" | "ultra" | "count";
}

export function highRarityBadge(item: RevealItem): CardBadge {
  if (item.kind === "blueprint") {
    if (!item.duplicate) return { text: "NOVÁ", kind: "new" };
    if (item.unlockStage) {
      return {
        text: PRO_RANK_NAMES[item.unlockStage],
        kind: item.unlockStage >= MAX_PRO_RANK ? "ultra" : "pro",
      };
    }
    return { text: "DUPLICITA", kind: "dupe" };
  }
  if (item.kind === "manager") return { text: item.duplicate ? "DUPLICITA" : "NOVÝ", kind: item.duplicate ? "dupe" : "new" };
  return { text: "+" + item.n, kind: "count" };
}

export interface CardStatRow {
  label: string;
  value: string;
}

export function cardStats(item: RevealItem, packTier: TierDef): CardStatRow[] {
  if (item.kind === "blueprint") {
    const def = symbolDef(item.id);
    if (!def) {
      return [{ label: "TIER", value: packTier.name }];
    }
    const t = DECK_TIERS[Math.max(0, Math.min(DECK_TIERS.length - 1, def.tierIndex))] ?? packTier;
    const mult = symbolPayMult(def, 1).toFixed(2).replace(".", ",");
    return [
      { label: "TIER", value: t.name },
      { label: "SLOT", value: "Slot " + def.slot },
      { label: "SILA", value: String(symbolDisplayPower(def, 1)) },
      { label: "VÝPLATA", value: "×" + mult },
    ];
  }
  if (item.kind === "manager") {
    const v = managerVersion(item.id);
    return [
      { label: "TYP", value: "MANAŽÉR" },
      { label: "TIER", value: v ? (DECK_TIERS[v.tierIndex]?.name ?? packTier.name) : packTier.name },
      { label: "STAV", value: item.duplicate ? "DUPLICITA" : "NOVÝ" },
    ];
  }
  const part = DECK_PARTS[item.id];
  return [
    { label: "VZÁCNOSŤ", value: part.rarity.toUpperCase() },
    { label: "ZDROJ", value: part.source },
    { label: "POČET", value: "×" + item.n },
  ];
}
