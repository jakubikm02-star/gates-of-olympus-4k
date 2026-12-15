/**
 * ULT-35: skutočné symboly Zostavy, ktoré mal hráč pri najväčšej výhre dňa (Tabuľa).
 * Snímka = 9 vybavených kariet (id + level) v čase nového denného maxima.
 * Lokálne sa ukladá pre vlastný riadok (bez DB). Pre ostatných hráčov by ju musel niesť server
 * v best_recipe.deck — návrh SQL je v /workspace/ult35-notes/, zatiaľ neschválený, takže server ju zahadzuje.
 */
import { DECK_SYMBOLS, MAX_LEVEL, symbolArt, symbolDef, levelOf, type DeckState } from "./deck.ts";
import { type PayId } from "./symbols.ts";
import { SLOT_PAY_IDS } from "./deck.ts";

export interface DeckSnap {
  /** equipped[slot - 1] = id karty */
  ids: string[];
  /** level karty v slote (1..10) */
  lv: number[];
}

const KEY = "park-best-deck";
const IDS = new Set(DECK_SYMBOLS.map((s) => s.id));

export function snapshotDeck(state: DeckState): DeckSnap {
  return {
    ids: state.equipped.slice(0, 9),
    lv: state.equipped.slice(0, 9).map((id) => Math.max(1, levelOf(state, id) || 1)),
  };
}

/** Overenie tvaru: 9 známych kariet, každá vo svojom slote, level 1..10. Inak null. */
export function cleanDeckSnap(raw: unknown): DeckSnap | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (!Array.isArray(o.ids) || o.ids.length !== 9) return null;
  const ids: string[] = [];
  const lv: number[] = [];
  for (let i = 0; i < 9; i++) {
    const id = o.ids[i];
    if (typeof id !== "string" || !IDS.has(id)) return null;
    const def = symbolDef(id);
    if (!def || def.slot !== i + 1) return null;
    ids.push(id);
    const l = Array.isArray(o.lv) ? Number(o.lv[i]) : 1;
    lv.push(Number.isFinite(l) ? Math.min(MAX_LEVEL, Math.max(1, Math.round(l))) : 1);
  }
  return { ids, lv };
}

export function writeBestDeck(day: string, snap: DeckSnap): void {
  try {
    localStorage.setItem(KEY, day + "\t" + JSON.stringify(snap));
  } catch {
    /* ignore */
  }
}

export function readBestDeck(day: string): DeckSnap | null {
  try {
    const raw = localStorage.getItem(KEY) ?? "";
    const cut = raw.indexOf("\t");
    if (cut < 0 || raw.slice(0, cut) !== day) return null;
    return cleanDeckSnap(JSON.parse(raw.slice(cut + 1)));
  } catch {
    return null;
  }
}

/** Art karty, ktorá bola v slote daného pay symbolu; null = základná KREDIT karta (pôvodný art) alebo bez snímky. */
export function snapArtFor(snap: DeckSnap | null, pay: PayId): string | null {
  if (!snap) return null;
  const slot = SLOT_PAY_IDS.indexOf(pay);
  if (slot < 0) return null;
  const def = symbolDef(snap.ids[slot]!);
  if (!def || def.tierIndex === 0) return null;
  return symbolArt(def, snap.lv[slot] ?? 1);
}

export function snapNameFor(snap: DeckSnap | null, pay: PayId): string | null {
  if (!snap) return null;
  const slot = SLOT_PAY_IDS.indexOf(pay);
  if (slot < 0) return null;
  return symbolDef(snap.ids[slot]!)?.name ?? null;
}
