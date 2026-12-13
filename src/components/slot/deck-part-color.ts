import { DECK_PARTS, type PartDef, type PartId } from "@/lib/slot/deck";

/** Farba žiarenia podľa vzácnosti dielika (jediný zdroj pravdy pre karty, ikony aj odhalenie balíčka). */
export const PART_RARITY_COLOR: Readonly<Record<PartDef["rarity"], string>> = {
  najčastejší: "#9fb4d6",
  častý: "#4fd0e0",
  stredný: "#6aa8ff",
  vzácny: "#b57cff",
  najvzácnejší: "#ffcf5a",
};

export const partColor = (id: PartId): string => PART_RARITY_COLOR[DECK_PARTS[id].rarity];
