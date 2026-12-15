/**
 * 4KA TV · KONTRABAND NOSIČ (ULT-34, 15. 12. 2026).
 *
 * V 4KA TV (free spiny) môže obyčajná plechovka, teda taká, čo NIE JE farebná Spektrum plechovka s efektom,
 * niesť jeden kus Kontrabandu. Či je nosič, sa rozhodne hneď pri dopade (hráč ju vidí v novom vzhľade),
 * kus sa ale pripíše IBA keď plechovka naozaj vystrelí, teda keď spin vyhrá (tumble) a násobič sa použije.
 * Mŕtva plechovka (spin bez výhry) svoj kus stratí.
 *
 * Prečo len pri výhre (scripts/feature-sim/kontraband-can-sim.ts, 2 M základných spinov + 40 000 bonusov):
 *  - 4KA TV padne raz za ~395 spinov, bonus má ~16,6 spinu a ~7,9 plechovky, z toho ~3,4 (43 %) vystrelí.
 *  - Tikety dnes dávajú ~7 kusov / 1 000 spinov (5,6 tiketu × 1,25 kusu).
 *  - Pri KONTRA_CAN_P = 0,18 a zbere len pri výhre: ~1,4 nosiča viditeľných na bonus, ~0,61 kusu zobratých
 *    na bonus, teda ~1,55 kusu / 1 000 spinov (+22 % k tiketom). Bez podmienky výhry by rovnaký prínos
 *    potreboval šancu len ~7,7 % a nosič by bolo vidieť zriedka (55 % bonusov bez jediného).
 * Kus sa ťahá podľa tiketových váh (Čip 40, Gastráče 26, PAAS 15, Pokuta 11, Zlatý RJ45 5, Pervitin 3),
 * takže pomáha hlavne pri úzkych hrdlách (Čip, Gastráče). Na RP ani na výplatu spinu to nemá vplyv.
 */
import { PART_IDS, emptyParts, rollTicketPart, type PartBag, type PartId } from "./deck.ts";
import type { Cell } from "./symbols.ts";

/** Šanca, že obyčajná (nefarebná) plechovka v 4KA TV nesie kus Kontrabandu. */
export const KONTRA_CAN_P = 0.18;

/** Hod pre jednu dopadnutú plechovku. `painted` = Spektrum ju zafarbilo na efektovú plechovku → nikdy nosič. */
export function rollKontraCan(rng: () => number, painted = false): PartId | null {
  if (painted) return null;
  if (rng() >= KONTRA_CAN_P) return null;
  return rollTicketPart(rng);
}

/**
 * Označí plechovky, ktoré práve dopadli (`drops`), ako nosiče. Vracia novú mriežku (pôvodnú nemení).
 * `active` = beží 4KA TV (nie VERSUS). `isPainted` povie, či je plechovka farebná Spektrum plechovka.
 */
export function markKontraCans(
  grid: Cell[][],
  drops: readonly { r: number; c: number }[],
  rng: () => number,
  active: boolean,
  isPainted: (cell: Cell) => boolean = () => false,
): { grid: Cell[][]; marked: number } {
  if (!active || !drops.length) return { grid, marked: 0 };
  let marked = 0;
  const next = grid.map((row) => row.slice());
  for (const d of drops) {
    const cell = next[d.r]?.[d.c];
    if (!cell || cell.kind !== "mult" || cell.kontra) continue;
    const part = rollKontraCan(rng, isPainted(cell));
    if (!part) continue;
    next[d.r]![d.c] = { ...cell, kontra: part };
    marked += 1;
  }
  return { grid: next, marked };
}

/** Kusy z nosičov na doske. Zbiera sa len keď spin vyhral (`won`), inak nič (mŕtve plechovky). */
export function collectKontra(grid: readonly (readonly Cell[])[], won: boolean): { bag: PartBag; n: number; lost: number } {
  const bag = emptyParts();
  let n = 0;
  let lost = 0;
  for (const row of grid) {
    for (const cell of row) {
      if (cell.kind !== "mult" || !cell.kontra || cell.gone) continue;
      if (won) {
        bag[cell.kontra] += 1;
        n += 1;
      } else lost += 1;
    }
  }
  return { bag, n, lost };
}

export function bagSize(bag: PartBag): number {
  return PART_IDS.reduce((a, id) => a + bag[id], 0);
}
