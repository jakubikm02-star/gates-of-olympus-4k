/**
 * ULT-105 · NEGARANTOVANÝ NÁHODNÝ BONUSOVÝ KONTRABAND NAPRIEČ 4 BONUSMI.
 *
 * Ekonomický audit (baseline pred ULT-105, na 1 000 základných spinov):
 *  - Tikety:           ~5,6 tiketu × 1,25 ks       ≈  7,00 ks / 1 000 spinov
 *  - 4KA TV nosiče:    ~2,53 bonusu × 0,61 ks      ≈  1,55 ks / 1 000 spinov
 *  - Cashback bonusy:  ~21 bonusov / 1 000 spinov  (pityGain: +2 mŕtvy spin, +30 za 3 scattery, cieľ 100)
 *    - KONTROLA:       garantovaný rollDrop("kontrola") = 1,50× PAAS + 0,25× Predpis
 *    - KOLESO:         garantovaný rollDrop("koleso")   = 1,50× Pokuta + 0,25× Predpis
 *    - Ž-BOX:          garantovaný rollDrop("zbox")     = 1,40× Zlatý RJ45 + 0,30× Predpis + kontraOnly schránky
 *    - ZVRÁTENÉ KARTY: dropsByHits (0/1→0, 2→0,20, 3→0,50, 4→1+Predpis) ≈ 0,35 ks/bonus
 *
 * Cieľ ULT-105: pridať vzrušujúci, NEGARANTOVANÝ náhodný bonusový kontraband do všetkých 4 bonusov
 * s jemným prítokom ~0,18–0,22 kusu navyše na 1 bonus (~0,38–0,46 kusu / 100 spinov, teda ~+10–14 %
 * celkového prítoku kontrabandu), bez narušenia ekonomiky ani vzácnosti Predpisu:
 *  - Každý extra bonusový drop dáva PRESNE 1 kus: 90 % dielik podľa tiketových váh
 *    (Čip 40 / Gastráče 26 / PAAS 15 / Pokuta 11 / Zlatý RJ45 5 / Pervitin 3) a 10 % 1× Predpis.
 *  - KONTROLA:   10 % šanca na každé peňažné políčko (payX > 0), strop 2 políčka na dosku.
 *                Hráč dostane kus LEN z políčok, ktoré skutočne trafí pred ODŤAHOM.
 *                Pri E[safes]=2,25 → ~0,21 ks/bonus (~20 % Kontrol dá aspoň 1 extra kus; ~80 % dá 0).
 *  - KOLESO:     22 % šanca na 1 extra kus pri výhernom kole (28 % pri Zlatom kolese).
 *                → ~0,22 ks/bonus (78 % Koles bez extra bonusu).
 *  - ZVRÁTENÉ:   20 % šanca na 1 extra kus pri kladnej výhre (26 % pri Zlatom móde).
 *                → ~0,20 ks/bonus (80 % hier bez extra bonusu).
 *  - Ž-BOX:      18 % šanca na 1 extra kus k bežnému výsledku (24 % pri Zlatom Ž-BOXe),
 *                pripnutý na samostatný peňažný balík (nikdy na start[0] s bundledKontra).
 *                → ~0,18 ks/bonus (82 % Ž-BOXov bez extra bonusu).
 */
import {
  PART_IDS,
  emptyParts,
  formatKontraDrop,
  hasKontraDrop,
  rollTicketPart,
  type DeckDrop,
  type KontraDropSummary,
  type PartBag,
} from "./deck.ts";

/** Šanca, že 1 extra bonusový kus je Predpis (Jebalgin 400) namiesto dielika z tiketových váh. */
export const BONUS_KONTRA_PREDPIS_P = 0.10;

/** KONTROLA: šanca na bonusový kontraband na jednom peňažnom políčku (payX > 0). */
export const KONTROLA_TILE_KONTRA_P = 0.10;
/** KONTROLA: max počet políčok s bonusovým kontrabandom na jednej 12-políčkovej doske. */
export const KONTROLA_MAX_BONUS_TILES = 2;

/** KOLESO: šanca na negarantovaný extra kontraband pri výhernom kole (bežné / zlaté). */
export const KOLESO_EXTRA_KONTRA_P = 0.22;
export const KOLESO_GOLD_EXTRA_KONTRA_P = 0.28;

/** ZVRÁTENÉ KARTY: šanca na negarantovaný extra kontraband pri kladnej výhre (bežné / zlaté). */
export const ZVRATENE_EXTRA_KONTRA_P = 0.20;
export const ZVRATENE_GOLD_EXTRA_KONTRA_P = 0.26;

/** Ž-BOX: šanca na negarantovaný extra kontraband navyše k bežnému výsledku (bežný / zlatý). */
export const ZBOX_EXTRA_KONTRA_P = 0.18;
export const ZBOX_GOLD_EXTRA_KONTRA_P = 0.24;

/** Hodí PRESNE 1 kus bonusového kontrabandu (90 % dielik podľa tiketových váh, 10 % 1× Predpis). */
export function rollSingleBonusKontra(rng: () => number): KontraDropSummary {
  const parts = emptyParts();
  let tokens = 0;
  if (rng() < BONUS_KONTRA_PREDPIS_P) {
    tokens = 1;
  } else {
    parts[rollTicketPart(rng)] += 1;
  }
  return { parts, tokens, label: formatKontraDrop({ parts, tokens }) };
}

/** Negarantovaný hod s danou pravdepodobnosťou p (0..1) → buď 1 kus alebo null. */
export function rollBonusKontraChance(rng: () => number, p: number): KontraDropSummary | null {
  if (p <= 0 || rng() >= p) return null;
  return rollSingleBonusKontra(rng);
}

/** Odpočíta b od a (clamp na 0), užitočné v UI keď chceme zobraziť základný a extra kontraband zvlášť bez duplicity. */
export function subtractKontraDrop(
  a: Pick<DeckDrop, "parts" | "tokens">,
  b: Pick<DeckDrop, "parts" | "tokens"> | null | undefined,
): { parts: PartBag; tokens: number } {
  if (!b || !hasKontraDrop(b)) return { parts: { ...a.parts }, tokens: a.tokens };
  const parts = emptyParts();
  for (const id of PART_IDS) {
    parts[id] = Math.max(0, (a.parts[id] ?? 0) - (b.parts[id] ?? 0));
  }
  return { parts, tokens: Math.max(0, (a.tokens ?? 0) - (b.tokens ?? 0)) };
}
