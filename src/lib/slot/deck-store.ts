/**
 * Zdieľaný stav ZOSTAVY (localStorage parkizmus.deck.v1) pre CarPlayDeck, HUD (Tier bar) aj use-slot-game
 * (stávky, výplaty, dropy, exekúcia). Bez Reactu a bez siete.
 */
import { loadDeck, saveDeck, starterDeck, type DeckState } from "./deck.ts";

export const SERVER_DECK: DeckState = starterDeck();
let deckCache: DeckState | null = null;
const subs = new Set<() => void>();

export function getDeck(): DeckState {
  if (!deckCache) deckCache = loadDeck();
  return deckCache;
}
export function getServerDeck(): DeckState {
  return SERVER_DECK;
}
export function setDeck(next: DeckState): void {
  deckCache = next;
  saveDeck(next);
  subs.forEach((f) => f());
}
/** Úprava nad aktuálnym stavom (dropy, exekúcia). */
export function updateDeck(fn: (s: DeckState) => DeckState): DeckState {
  const next = fn(getDeck());
  setDeck(next);
  return next;
}
/* ───── Stlmenie červených bodiek upgradu („nechcem upgrade“): len UI preferencia, nie stav hry ───── */

export const MUTE_UPGRADES_KEY = "parkizmus.deck.muteUpgradeDots.v1";
let muteCache: boolean | null = null;
const muteSubs = new Set<() => void>();
export function getMuteUpgrades(): boolean {
  if (muteCache === null) {
    try {
      muteCache = (globalThis as { localStorage?: { getItem(k: string): string | null } }).localStorage?.getItem(MUTE_UPGRADES_KEY) === "1";
    } catch {
      muteCache = false;
    }
  }
  return muteCache;
}
export function getServerMuteUpgrades(): boolean {
  return false;
}
export function setMuteUpgrades(v: boolean): void {
  muteCache = v;
  try {
    (globalThis as { localStorage?: { setItem(k: string, v: string): void } }).localStorage?.setItem(MUTE_UPGRADES_KEY, v ? "1" : "0");
  } catch {
    /* bez úložiska ostane len v pamäti */
  }
  muteSubs.forEach((f) => f());
}
export function subscribeMuteUpgrades(f: () => void): () => void {
  muteSubs.add(f);
  return () => {
    muteSubs.delete(f);
  };
}

export function subscribeDeck(f: () => void): () => void {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}
