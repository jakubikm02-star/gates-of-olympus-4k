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
export function subscribeDeck(f: () => void): () => void {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}
