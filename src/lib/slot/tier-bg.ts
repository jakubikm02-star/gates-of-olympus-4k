/**
 * ULT-35: pozadie automatu podľa Tieru Zostavy (KREDIT … 4-FTTB).
 * Obrázky sú zmenšené kópie / odvodené varianty artu zamknutej Nočnej smeny (scripts/gen-tier-bg.py).
 * Samotná Nočná smena ostáva zamknutá, tu sa používa len jej výtvarný materiál.
 */
import { clampVisibleTierIndex } from "./tier-plan.ts";

export type TierBgOrient = "land" | "port" | "fold-land" | "fold-port";

/** Tier (1..9) → scéna Nočnej smeny, z ktorej pozadie vzniklo (na popis / test). */
export const TIER_BG_SCENES: readonly string[] = [
  "Parkovisko",
  "Podzemná garáž",
  "Mestský úrad",
  "Odťahový dvor",
  "Kabinet prednostu",
  "Ranná špička",
  "Odťahový dvor · fialový (5G)",
  "Parkovisko · karmínové (NEKONEČNO)",
  "Kabinet prednostu · zlatý (4-FTTB)",
];

export function tierBgOrient(wide: boolean, fold: string): TierBgOrient {
  const isFold = fold === "inner" || fold === "flex-v" || fold === "flex-h";
  if (isFold) return wide ? "fold-land" : "fold-port";
  return wide ? "land" : "port";
}

export function tierBgSrc(tierIndex: number, orient: TierBgOrient): string {
  // ULT-185: pozadia existujú pre tiery 1–9; tier 10–24 zatiaľ použije pozadie 4-FTTB.
  const n = clampVisibleTierIndex(tierIndex) + 1;
  return "/tier-bg/tier-" + n + "-" + orient + ".webp";
}
