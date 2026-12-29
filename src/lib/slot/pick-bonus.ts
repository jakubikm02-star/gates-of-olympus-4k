import { liveContrabandBonus } from "./manager-live.ts";
import {
  emptyKontraDrop,
  formatKontraDrop,
  hasKontraDrop,
  mergeKontraDrops,
  type KontraDropSummary,
} from "./deck.ts";
import {
  KONTROLA_MAX_BONUS_TILES,
  KONTROLA_TILE_KONTRA_P,
  rollSingleBonusKontra,
} from "./bonus-kontra.ts";

export type PickKind = "listok" | "pokuta" | "zona" | "odtah" | "zlata";

export interface PickTile {
  id: number;
  kind: PickKind;
  payX: number;
  title: string;
  note: string;
  zone: string;
  /** ZLATÁ POKUTA (lib/slot/zlaty): the tile's normal value before it turned gold. */
  baseX?: number;
  /** Zlatý bonus Kontroly: balík hráčovho aktuálneho tieru namiesto peňažného lístka. */
  packReward?: boolean;
  /** ULT-105: negarantovaný náhodný bonusový kontraband skrytý na peňažnom políčku (pripíše sa len ak hráč políčko trafí). */
  bonusKontra?: KontraDropSummary;
  /** ULT-204: ODŤAH odvrátený vlastným manažérom (krátky názov meny). */
  cmSaved?: string;
}

export const PICK_BAYS = 12;
export const PITY_GOAL = 100;

export type PityMap = Record<string, number>;

export function pityKey(bet: number): string {
  return String(bet);
}

export function readPity(map: PityMap, bet: number): number {
  const n = map[pityKey(bet)];
  return typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
}

export function bumpPity(map: PityMap, bet: number, add: number): PityMap {
  if (add === 0) return map;
  const key = pityKey(bet);
  const next = readPity(map, bet) + add;
  return { ...map, [key]: Math.max(0, next) };
}

/** Consume the bar for the current bet — no leftover after KONTROLA. */
export function spendPity(map: PityMap, bet: number): PityMap {
  return { ...map, [pityKey(bet)]: 0 };
}

/** PORT: only dead spins and 3 zo 4 charge KONTROLA. Wins give 0. */
export function pityGain(scatterPeak: number, dead: boolean): number {
  if (scatterPeak >= 4) return 0;
  if (scatterPeak >= 3) return 30;
  if (dead) return 2;
  return 0;
}

/** 3 ODŤAH among 12; pick until first tow. E[safes]=9/4=2.25, avg prize 1.333 → EV ≈ 3×. */
const BAG: readonly Omit<PickTile, "id">[] = [
  { kind: "listok", payX: 0.2, title: "LÍSTOK", note: "0:30", zone: "1020 · Nábrežie 1" },
  { kind: "listok", payX: 0.4, title: "LÍSTOK", note: "1:00", zone: "5001 · Dvory 4" },
  { kind: "listok", payX: 0.5, title: "LÍSTOK", note: "1:00", zone: "2010 · Staré mesto" },
  { kind: "listok", payX: 0.6, title: "LÍSTOK", note: "2:00", zone: "3012 · Sever 2" },
  { kind: "listok", payX: 0.8, title: "LÍSTOK", note: "celý deň", zone: "4040 · Sídlisko" },
  { kind: "listok", payX: 1, title: "LÍSTOK", note: "rezident", zone: "1001 · Centrum" },
  { kind: "pokuta", payX: 2, title: "POKUTA", note: "bez lístka", zone: "Zákaz zastavenia" },
  { kind: "pokuta", payX: 5, title: "POKUTA", note: "zákaz vjazdu", zone: "Modrá zóna" },
  { kind: "zona", payX: 1.5, title: "ZÓNA", note: "príplatok", zone: "Zóna A" },
  { kind: "odtah", payX: 0, title: "ODŤAH", note: "koniec", zone: "Odťahová služba" },
  { kind: "odtah", payX: 0, title: "ODŤAH", note: "koniec", zone: "Odťahová služba" },
  { kind: "odtah", payX: 0, title: "ODŤAH", note: "koniec", zone: "Odťahová služba" },
];

export function dealPickBoard(rng: () => number): PickTile[] {
  const bag = BAG.map((t) => ({ ...t }));
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = bag[i];
    bag[i] = bag[j];
    bag[j] = tmp;
  }
  const tiles: PickTile[] = bag.map((t, id) => ({ ...t, id }));
  // ULT-105: negarantovaný bonusový kontraband na peňažných políčkach (hodený až po zamiešaní, max `2` na dosku).
  let bonusCount = 0;
  for (const t of tiles) {
    if (bonusCount >= KONTROLA_MAX_BONUS_TILES) break;
    if (t.payX <= 0) continue;
    if (rng() < Math.min(1, KONTROLA_TILE_KONTRA_P + liveContrabandBonus())) {
      t.bonusKontra = rollSingleBonusKontra(rng);
      bonusCount += 1;
    }
  }
  return tiles;
}

/** Zozbiera bonusový kontraband IBA z políčok, ktoré hráč skutočne trafil (pred ODŤAHOM). */
export function collectPickedBonusKontra(
  tiles: readonly PickTile[],
  pickedIds: ReadonlySet<number> | readonly number[],
): KontraDropSummary | null {
  const picked = pickedIds instanceof Set ? pickedIds : new Set(pickedIds);
  let acc = emptyKontraDrop();
  for (const t of tiles) {
    if (!picked.has(t.id)) continue;
    if (t.kind === "odtah" || !t.bonusKontra) continue;
    acc = mergeKontraDrops(acc, t.bonusKontra);
  }
  if (!hasKontraDrop(acc)) return null;
  return { parts: acc.parts, tokens: acc.tokens, label: formatKontraDrop(acc) };
}

/** Safe prices the rank may show before the first tap. Never an ODŤAH. */
export function rankPeekIds(tiles: PickTile[], cap: number, count: number): number[] {
  if (cap <= 0 || count <= 0) return [];
  return tiles
    .filter((t) => t.payX > 0 && t.payX <= cap + 1e-9)
    .sort((a, b) => b.payX - a.payX || a.id - b.id)
    .slice(0, count)
    .map((t) => t.id);
}
