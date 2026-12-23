/**
 * Pure deterministic engine for "Zvrátené karty: Talent show" (4th Cashback Minigame).
 * - 3 snappy rounds × 1 click (~12-18s total)
 * - Every round features a real Slovak Black Card (question / _____) + Judges' Mood + 4 White Cards in hand
 * - ZERO artificial win cap (ZVRATENE_CAP_X = Infinity)
 * - 3/3 matching rounds = ZLATÝ BZUČIAK (Golden Buzzer jackpot + guaranteed Predpis / contraband drop)
 * - Full Golden Bonus (SIM karta) support
 */

import { emptyKontraDrop, PART_IDS, type PartBag, type PartId } from "./deck.ts";

export type KontraDrop = { parts: PartBag; tokens: number };
import {
  HUMOR_STYLES,
  ZVRATENE_BLACK_CARDS,
  ZVRATENE_JUDGES,
  ZVRATENE_WHITE_CARDS,
  type HumorStyle,
  type ZvrateneBlackCard,
  type ZvrateneWhiteCard,
} from "./zvratene-cards.ts";

export const ZVRATENE_ROUNDS = 3;
export const ZVRATENE_HAND_SIZE = 4;
/** ZERO artificial cap — consistent with all Cashback bonuses. */
export const ZVRATENE_CAP_X = Infinity;

export interface ZvrateneCardOffer {
  card: ZvrateneWhiteCard;
  /** True when card.style === round.mood */
  matchesMood: boolean;
  /** True when judges laugh anyway even if mood didn't match (surprise wildcard) */
  wildcardLaugh: boolean;
  /** Multiplier (× bet) awarded if the player plays this card */
  multX: number;
  /** Votes of the 3 judges [PAŤO, Peter Marcipán, Lekárnik]: true = ÁNO, false = red X */
  votes: readonly [boolean, boolean, boolean];
  /** Short Slovak judge reactions for each of the 3 judges */
  reactions: readonly [string, string, string];
}

export interface ZvrateneRoundDeal {
  round: number;
  black: ZvrateneBlackCard;
  mood: HumorStyle;
  hand: readonly ZvrateneCardOffer[];
}

export interface ZvrateneShowDeal {
  gold: boolean;
  rounds: readonly ZvrateneRoundDeal[];
  /** Bonus multiplier added if player hits 3/3 matching rounds (ZLATÝ BZUČIAK) */
  buzzerBonusX: number;
  /** Contraband/Predpis drop table pre-rolled deterministically by hit count (0..3) */
  dropsByHits: readonly [KontraDrop, KontraDrop, KontraDrop, KontraDrop];
  /** Cards drawn from session bags, in draw order (only when dealt from bags; used to replay the deal). */
  draws?: { black: ZvrateneBlackCard[]; white: Record<HumorStyle, ZvrateneWhiteCard[]> };
}

export interface ZvrateneRoundResult {
  round: number;
  black: ZvrateneBlackCard;
  mood: HumorStyle;
  pickedIndex: number;
  offer: ZvrateneCardOffer;
  /** Counts as a winning white card (matchesMood or wildcardLaugh) */
  hit: boolean;
  /** Strict mood match (counts toward 3/3 Golden Buzzer) */
  moodHit: boolean;
  multX: number;
  /** Code Breaker: player's 4-slot style guess this round (null = no guess, e.g. Preskočiť) */
  guess: HumorStyle[] | null;
  /** Code Breaker feedback for the guess */
  feedback: CodeBreakerFeedback | null;
  /** Code Breaker payout for this round (× bet) */
  codeX: number;
}

export interface ZvrateneOutcome {
  gold: boolean;
  rounds: readonly ZvrateneRoundResult[];
  /** Number of rounds that hit the judges' mood (0..3) */
  moodHits: number;
  /** Number of winning white cards (mood hit or wildcard laugh, 0..3) */
  hits: number;
  /** True when all 3/3 rounds hit the judges' mood */
  goldenBuzzer: boolean;
  /** Extra multiplier from Golden Buzzer (0 if not triggered) */
  buzzerBonusX: number;
  /** Uncapped total multiplier (× bet) */
  totalX: number;
  /** Contraband parts and/or Predpis tokens won */
  kontraDrops: KontraDrop;
  /** Judges' secret 4-slot humor code */
  code: HumorStyle[];
  /** True when a guess matched the secret code exactly (4× ✓) */
  cracked: boolean;
}

// ───────── Code Breaker (Mastermind) ─────────
export const CODE_LEN = 4;
export const CODE_EXACT_X = 0.6;
export const CODE_PARTIAL_X = 0.25;
export interface CodeBreakerFeedback { exact: number; partial: number; miss: number }

/** Classic Mastermind scoring: exact = right style right slot, partial = right style wrong slot (no double counting). */
export function evaluateCodeBreakerGuess<T>(secret: readonly T[], guess: readonly T[]): CodeBreakerFeedback {
  const n = Math.min(secret.length, guess.length);
  let exact = 0;
  const restS = new Map<T, number>();
  const restG: T[] = [];
  for (let i = 0; i < n; i++) {
    if (secret[i] === guess[i]) exact++;
    else { restS.set(secret[i], (restS.get(secret[i]) ?? 0) + 1); restG.push(guess[i]); }
  }
  let partial = 0;
  for (const g of restG) {
    const c = restS.get(g) ?? 0;
    if (c > 0) { partial++; restS.set(g, c - 1); }
  }
  return { exact, partial, miss: n - exact - partial };
}

/** Deterministic secret code from the dealt cards (no RNG draw → existing deals/replays unchanged). */
export function zvrateneSecretCode(show: ZvrateneShowDeal): HumorStyle[] {
  let h = 2166136261;
  const key = show.rounds.map((r) => r.black.id + ":" + r.hand.map((o) => o.card.id).join(",")).join("|");
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  const out: HumorStyle[] = [];
  for (let i = 0; i < CODE_LEN; i++) { out.push(HUMOR_STYLES[h & 3]); h = (Math.imul(h ^ (h >>> 13), 2654435761) >>> 0); }
  return out;
}

/** Pick encoding: cardIdx + HAND_SIZE * (1 + guessCode). Values < HAND_SIZE = card only (no guess). */
export function encodeZvratenePick(cardIdx: number, guess: readonly HumorStyle[] | null): number {
  if (!guess) return cardIdx;
  let code = 0;
  for (let i = 0; i < CODE_LEN; i++) code = code * 4 + Math.max(0, HUMOR_STYLES.indexOf(guess[i]));
  return cardIdx + ZVRATENE_HAND_SIZE * (1 + code);
}
export function decodeZvratenePick(v: number): { cardIdx: number; guess: HumorStyle[] | null } {
  const n = Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
  const cardIdx = n % ZVRATENE_HAND_SIZE;
  const q = Math.floor(n / ZVRATENE_HAND_SIZE);
  if (q < 1 || q > 256) return { cardIdx, guess: null };
  let code = q - 1;
  const g: HumorStyle[] = [];
  for (let i = 0; i < CODE_LEN; i++) { g.unshift(HUMOR_STYLES[code % 4]); code = Math.floor(code / 4); }
  return { cardIdx, guess: g };
}

function pickFrom<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

function shuffleCopy<T>(arr: readonly T[], rng: () => number): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function rollPart(rng: () => number, highTier: boolean): PartId {
  const pool: readonly PartId[] = highTier
    ? ["pervitin", "zlaty_rj45", "pokuta", "paas"]
    : PART_IDS;
  return pickFrom(pool, rng);
}

function rollDropsByHits(rng: () => number, gold: boolean): readonly [KontraDrop, KontraDrop, KontraDrop, KontraDrop] {
  const make = (hits: number): KontraDrop => {
    const d = emptyKontraDrop();
    if (hits >= 3) {
      // 3/3 ZLATÝ BZUČIAK: guaranteed Predpis + high-tier contraband in gold mode (or Predpis / 2× high-tier in normal)
      d.tokens = 1;
      const p1 = rollPart(rng, true);
      d.parts[p1] = (d.parts[p1] ?? 0) + (gold ? 2 : 1);
      if (gold) {
        const p2 = rollPart(rng, true);
        d.parts[p2] = (d.parts[p2] ?? 0) + 1;
      }
      return d;
    }
    if (hits === 2) {
      if (gold) {
        // Gold mode 2/3: guaranteed high-tier contraband + 35% chance of Predpis
        const p = rollPart(rng, true);
        d.parts[p] = (d.parts[p] ?? 0) + 1;
        if (rng() < 0.35) d.tokens = 1;
      } else if (rng() < 0.4) {
        const p = rollPart(rng, false);
        d.parts[p] = (d.parts[p] ?? 0) + 1;
      }
      return d;
    }
    if (hits === 1) {
      if (gold && rng() < 0.5) {
        const p = rollPart(rng, false);
        d.parts[p] = (d.parts[p] ?? 0) + 1;
      } else if (!gold && rng() < 0.15) {
        const p = rollPart(rng, false);
        d.parts[p] = (d.parts[p] ?? 0) + 1;
      }
      return d;
    }
    return d;
  };
  return [make(0), make(1), make(2), make(3)];
}

/**
 * Non-repeating shuffle bag: hands out every item once (in shuffled order) before any item repeats,
 * then reshuffles the full set. Used session-wide so consecutive Cashback plays keep showing fresh cards.
 */
export interface CardBag<T> {
  next(avoid?: ReadonlySet<string>): T;
}

export class ShuffleBag<T extends { id: string }> implements CardBag<T> {
  private order: T[] = [];
  private pos = 0;
  cycles = 0;
  private readonly items: readonly T[];
  private readonly rng: () => number;
  constructor(items: readonly T[], rng: () => number = Math.random) {
    this.items = items;
    this.rng = rng;
  }
  get size(): number {
    return this.items.length;
  }
  get left(): number {
    return this.order.length - this.pos;
  }
  /** Next item not in avoid (avoid only matters right at a reshuffle boundary). */
  next(avoid?: ReadonlySet<string>): T {
    if (this.pos >= this.order.length) {
      this.order = shuffleCopy(this.items, this.rng);
      this.pos = 0;
      this.cycles++;
      if (avoid && avoid.size) {
        // keep the just-used cards away from the head of the new cycle
        const head = this.order.filter((c) => !avoid.has(c.id));
        const tail = this.order.filter((c) => avoid.has(c.id));
        this.order = [...head, ...tail];
      }
    }
    return this.order[this.pos++];
  }
}

export interface ZvrateneBags {
  black: CardBag<ZvrateneBlackCard>;
  white: Record<HumorStyle, CardBag<ZvrateneWhiteCard>>;
}

/** Bags that replay exactly the bag draws of an already dealt show (same seed => same hands & multipliers). */
export function replayBags(show: ZvrateneShowDeal): ZvrateneBags | undefined {
  const d = show.draws;
  if (!d) return undefined;
  const list = <T>(arr: T[]): CardBag<T> => {
    let i = 0;
    return { next: () => arr[Math.min(i++, arr.length - 1)] };
  };
  const white = {} as Record<HumorStyle, CardBag<ZvrateneWhiteCard>>;
  for (const st of HUMOR_STYLES) white[st] = list(d.white[st]);
  return { black: list(d.black), white };
}

export function createZvrateneBags(rng: () => number = Math.random): ZvrateneBags {
  const white = {} as Record<HumorStyle, ShuffleBag<ZvrateneWhiteCard>>;
  for (const st of HUMOR_STYLES) white[st] = new ShuffleBag(ZVRATENE_WHITE_CARDS.filter((c) => c.style === st), rng);
  return { black: new ShuffleBag(ZVRATENE_BLACK_CARDS, rng), white };
}

let sessionBags: ZvrateneBags | null = null;
/** Session-wide bags (one per page session): every black / white card shows once before any repeats. */
export function zvrateneSessionBags(): ZvrateneBags {
  if (!sessionBags) sessionBags = createZvrateneBags();
  return sessionBags;
}

/**
 * Deals a complete 3-round Zvrátené karty Talent Show deterministically from rng.
 */
export function dealZvrateneShow(
  rng: () => number,
  opts?: { gold?: boolean; gain?: number; bags?: ZvrateneBags },
): ZvrateneShowDeal {
  const bags = opts?.bags;
  const draws = bags
    ? { black: [] as ZvrateneBlackCard[], white: { cierny: [], absurd: [], politika: [], drzost: [] } as Record<HumorStyle, ZvrateneWhiteCard[]> }
    : undefined;
  const gold = Boolean(opts?.gold);
  const gain = opts?.gain ?? (gold ? 1.55 : 1);

  const blacks: ZvrateneBlackCard[] = [];
  if (bags) {
    const used = new Set<string>();
    while (blacks.length < ZVRATENE_ROUNDS) {
      const c = bags.black.next(used);
      draws!.black.push(c);
      if (used.has(c.id)) continue;
      used.add(c.id);
      blacks.push(c);
    }
  } else blacks.push(...shuffleCopy(ZVRATENE_BLACK_CARDS, rng).slice(0, ZVRATENE_ROUNDS));
  const usedWhiteIds = new Set<string>();

  const byStyle: Record<HumorStyle, ZvrateneWhiteCard[]> = {
    cierny: shuffleCopy(ZVRATENE_WHITE_CARDS.filter((c) => c.style === "cierny"), rng),
    absurd: shuffleCopy(ZVRATENE_WHITE_CARDS.filter((c) => c.style === "absurd"), rng),
    politika: shuffleCopy(ZVRATENE_WHITE_CARDS.filter((c) => c.style === "politika"), rng),
    drzost: shuffleCopy(ZVRATENE_WHITE_CARDS.filter((c) => c.style === "drzost"), rng),
  };

  const takeCard = (style: HumorStyle): ZvrateneWhiteCard => {
    if (bags) {
      for (let guard = 0; guard < 8; guard++) {
        const c = bags.white[style].next(usedWhiteIds);
        draws!.white[style].push(c);
        if (!usedWhiteIds.has(c.id)) {
          usedWhiteIds.add(c.id);
          return c;
        }
      }
    }
    const pool = byStyle[style];
    while (pool.length > 0) {
      const c = pool.pop()!;
      if (!usedWhiteIds.has(c.id)) {
        usedWhiteIds.add(c.id);
        return c;
      }
    }
    // Fallback if pool exhausted
    const any = ZVRATENE_WHITE_CARDS.find((c) => c.style === style) ?? ZVRATENE_WHITE_CARDS[0];
    return any;
  };

  const moods = shuffleCopy(HUMOR_STYLES, rng).slice(0, ZVRATENE_ROUNDS);
  const rounds: ZvrateneRoundDeal[] = [];

  for (let r = 0; r < ZVRATENE_ROUNDS; r++) {
    const mood = moods[r];
    const otherStyles = HUMOR_STYLES.filter((s) => s !== mood);
    // 1 or 2 cards in hand match the judges' mood (more exciting tactical read)
    const matchCount = rng() < 0.45 ? 2 : 1;
    const rawCards: ZvrateneWhiteCard[] = [];
    for (let i = 0; i < matchCount; i++) rawCards.push(takeCard(mood));
    for (let i = matchCount; i < ZVRATENE_HAND_SIZE; i++) {
      const st = otherStyles[(i + r) % otherStyles.length];
      rawCards.push(takeCard(st));
    }
    const shuffledHand = shuffleCopy(rawCards, rng);

    const hand: ZvrateneCardOffer[] = shuffledHand.map((card) => {
      const matchesMood = card.style === mood;
      const wildcardLaugh = !matchesMood && rng() < 0.22;

      let multX: number;
      let votes: [boolean, boolean, boolean];

      if (matchesMood) {
        // Strong hit: 2.0× – 5.2× base (scaled by gain in gold mode), 3× ÁNO! (or 2× ÁNO on rare low roll)
        const base = 2.0 + rng() * 3.2;
        multX = round2(base * gain);
        const allThree = rng() < 0.82;
        if (allThree) {
          votes = [true, true, true];
        } else {
          const skeptic = Math.floor(rng() * 3);
          votes = [skeptic !== 0, skeptic !== 1, skeptic !== 2];
        }
      } else if (wildcardLaugh) {
        // Surprise laugh: 1.2× – 2.4× base, 2× ÁNO + 1× X
        const base = 1.2 + rng() * 1.2;
        multX = round2(base * gain);
        const redIdx = Math.floor(rng() * 3);
        votes = [redIdx !== 0, redIdx !== 1, redIdx !== 2];
      } else {
        // Miss: consolation applause 0.45× – 1.05× base, 2–3× red X
        const base = 0.45 + rng() * 0.6;
        multX = round2(base * (gold ? 1.35 : 1));
        const oneYes = rng() < 0.4;
        if (oneYes) {
          const yesIdx = Math.floor(rng() * 3);
          votes = [yesIdx === 0, yesIdx === 1, yesIdx === 2];
        } else {
          votes = [false, false, false];
        }
      }

      const reactions: [string, string, string] = [
        pickFrom(votes[0] ? ZVRATENE_JUDGES[0].yesLines : ZVRATENE_JUDGES[0].noLines, rng),
        pickFrom(votes[1] ? ZVRATENE_JUDGES[1].yesLines : ZVRATENE_JUDGES[1].noLines, rng),
        pickFrom(votes[2] ? ZVRATENE_JUDGES[2].yesLines : ZVRATENE_JUDGES[2].noLines, rng),
      ];

      return { card, matchesMood, wildcardLaugh, multX, votes, reactions };
    });

    rounds.push({ round: r, black: blacks[r], mood, hand });
  }

  // Golden Buzzer jackpot bonus for 3/3 matching rounds (uncapped!)
  const buzzerBonusX = round2((15 + rng() * 25) * (gold ? 1.5 : 1));
  const dropsByHits = rollDropsByHits(rng, gold);

  return { gold, rounds, buzzerBonusX, dropsByHits, ...(draws ? { draws } : {}) };
}

/**
 * Pure resolution from a dealt show + player's 3 card choices (indices 0..3).
 * Clamps invalid indices to 0; if fewer than 3 picks are supplied, fills remaining with 0.
 */
export function resolveZvrateneShow(show: ZvrateneShowDeal, picks: readonly number[]): ZvrateneOutcome {
  const results: ZvrateneRoundResult[] = [];
  let moodHits = 0;
  let hits = 0;
  let sumX = 0;
  const code = zvrateneSecretCode(show);
  let cracked = false;

  for (let r = 0; r < show.rounds.length; r++) {
    const deal = show.rounds[r];
    const dec = decodeZvratenePick(typeof picks[r] === "number" ? picks[r] : 0);
    const pickedIndex = Math.max(0, Math.min(deal.hand.length - 1, dec.cardIdx));
    const feedback = dec.guess ? evaluateCodeBreakerGuess(code, dec.guess) : null;
    if (feedback && feedback.exact === CODE_LEN) cracked = true;
    const codeX = feedback ? round2((feedback.exact * CODE_EXACT_X + feedback.partial * CODE_PARTIAL_X) * (show.gold ? 1.35 : 1)) : 0;
    sumX += codeX;
    const offer = deal.hand[pickedIndex];
    const moodHit = offer.matchesMood;
    const hit = offer.matchesMood || offer.wildcardLaugh;
    if (moodHit) moodHits++;
    if (hit) hits++;
    sumX += offer.multX;
    results.push({
      round: r,
      black: deal.black,
      mood: deal.mood,
      pickedIndex,
      offer,
      hit,
      moodHit,
      multX: offer.multX,
      guess: dec.guess,
      feedback,
      codeX,
    });
  }

  const goldenBuzzer = moodHits === ZVRATENE_ROUNDS || cracked;
  const buzzerBonusX = goldenBuzzer ? show.buzzerBonusX : 0;
  // ZERO artificial cap
  const totalX = round2(sumX + buzzerBonusX);
  const dropIdx = Math.max(0, Math.min(3, moodHits));
  const baseDrop = show.dropsByHits[dropIdx];
  const kontraDrops: KontraDrop = {
    parts: { ...baseDrop.parts },
    tokens: baseDrop.tokens,
  };

  return {
    gold: show.gold,
    rounds: results,
    moodHits,
    hits,
    goldenBuzzer,
    buzzerBonusX,
    totalX,
    kontraDrops,
    code,
    cracked,
  };
}

/** Convenience wrapper for tests and settlement: deal + resolve in one call. */
export function playZvratene(
  rng: () => number,
  opts?: { gold?: boolean; gain?: number; picks?: readonly number[] },
): { show: ZvrateneShowDeal; outcome: ZvrateneOutcome } {
  const show = dealZvrateneShow(rng, opts);
  const picks = opts?.picks ?? [0, 0, 0];
  const outcome = resolveZvrateneShow(show, picks);
  return { show, outcome };
}
