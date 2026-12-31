import type { DeckState } from "./deck";

/** Iba zobrazenie aktuálne držaných kusov. Nič neukladá ani nemení. */
export interface OwnedCounts {
  owned: boolean;
  /** Držané kusy: vlastnená karta + nevyužité duplikáty. */
  total: number;
  duplicates: number;
  /** Blueprinty ešte neodomknutého symbolu. */
  blueprints: number;
}

const clean = (n: unknown): number =>
  typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;

export function symbolCounts(
  deck: Pick<DeckState, "owned" | "blueprints">,
  id: string,
): OwnedCounts {
  const bp = clean(deck.blueprints[id]);
  if (!deck.owned[id]) return { owned: false, total: 0, duplicates: 0, blueprints: bp };
  return { owned: true, total: 1 + bp, duplicates: bp, blueprints: 0 };
}

/** Manažér: owned obsahuje všetky držané kusy verzie vrátane prvého. */
export function versionCounts(
  owned: Readonly<Record<string, number>> | undefined,
  version: string,
): OwnedCounts {
  const total = clean(owned?.[version]);
  return { owned: total > 0, total, duplicates: Math.max(0, total - 1), blueprints: 0 };
}

/** Súčet cez všetky tiery jednej postavy. Prvý kus každého tieru nie je duplikát. */
export function sumCounts(list: readonly OwnedCounts[]): OwnedCounts {
  return list.reduce<OwnedCounts>(
    (a, c) => ({
      owned: a.owned || c.owned,
      total: a.total + c.total,
      duplicates: a.duplicates + c.duplicates,
      blueprints: a.blueprints + c.blueprints,
    }),
    { owned: false, total: 0, duplicates: 0, blueprints: 0 },
  );
}

export const plural = (n: number, one: string, few: string, many: string): string =>
  n === 1 ? one : n >= 2 && n <= 4 ? few : many;

export const duplicatesText = (n: number) =>
  (n > 0 ? "+" : "") + n + " " + plural(n, "duplikát", "duplikáty", "duplikátov");
export const piecesText = (n: number) => n + " " + plural(n, "kus", "kusy", "kusov");
export const blueprintsText = (n: number) =>
  n + " " + plural(n, "blueprint", "blueprinty", "blueprintov");

export function countsTitle(c: OwnedCounts): string {
  if (!c.owned && c.blueprints > 0)
    return "Symbol ešte nevlastníš. Máš " + blueprintsText(c.blueprints) + " na odomknutie.";
  if (!c.owned) return "Zatiaľ nevlastníš: 0 kusov.";
  return "Máš " + piecesText(c.total) + ", z toho nevyužitých duplikátov: " + c.duplicates + ".";
}
