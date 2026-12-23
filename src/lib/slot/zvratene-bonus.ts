/**
 * Pure deterministic engine for "Zvrátené karty: Talent show · Code Breaker" (4th Cashback Minigame).
 * Faithful to WWE SuperCard Code Breaker:
 * - 16-card 4-stack pool (4× ←, 4× →, 4× ↑, 4× ↓); played cards rotate to the bottom of their stack
 * - Rounds 1–3 (clue rounds): player plays 4 white cards whose arrows form the 4-slot code guess.
 *   Feedback shows ONLY ✓ (right arrow, right spot) and ◯ (right arrow, wrong spot). No ✕, no partial code payout,
 *   and even 4× ✓ in rounds 1–3 does not end the show.
 * - Mandatory Round 4 (FINÁLNE KOLO): player plays 4 white cards as the cracked code.
 *   Each position reveals individually as ✓ (crushes PAŤO resistance up to −90%) or ✕ (boosts PAŤO).
 *   4/4 ✓ in Final Round = KÓD PRELOMENÝ + ZLATÝ BZUČIAK + guaranteed Predpis.
 * - ZERO artificial win cap (ZVRATENE_CAP_X = Infinity)
 * - Full Golden Bonus (SIM karta) support
 */

import { emptyKontraDrop, PART_IDS, type PartBag, type PartId } from "./deck.ts";
import {
  blackCardPickCount,
  HUMOR_STYLES,
  isSentenceAnswerSlot,
  selectSentenceSlotCards,
  ZVRATENE_BLACK_CARDS,
  ZVRATENE_JUDGES,
  ZVRATENE_WHITE_CARDS,
  type HumorStyle,
  type ZvrateneBlackCard,
  type ZvrateneWhiteCard,
} from "./zvratene-cards.ts";

export type KontraDrop = { parts: PartBag; tokens: number };

/** Number of clue rounds (K1–K3) before the mandatory Final Round. */
export const ZVRATENE_CLUE_ROUNDS = 3;
/** Total rounds: 3 clue rounds + 1 mandatory Final Round = 4. */
export const ZVRATENE_ROUNDS = 4;
/** 4 arrow stacks (← → ↑ ↓). */
export const ZVRATENE_HAND_SIZE = 4;
/** 4 white cards per arrow stack (16-card total pool). */
export const ZVRATENE_STACK_DEPTH = 4;
/** ZERO artificial cap — consistent with all Cashback bonuses. */
export const ZVRATENE_CAP_X = Infinity;

// ───────── Code Breaker (WWE SuperCard rules) ─────────
export const CODE_LEN = 4;
/** Hint cost in × bet (min 0.50 €) to reveal 1 unrevealed slot in FINÁLNE KOLO. */
export const ZVRATENE_HINT_COST_X = 0.5;
/** PAŤO remaining resistance % by exact matches in FINÁLNE KOLO (0..4). 4/4 = −90% (10%). */
export const PATO_POWER_BY_EXACT: readonly [number, number, number, number, number] = [150, 110, 65, 35, 10];
/** Final Round Code Breaker payout (× bet, before gold boost) by exact matches (0..4). */
export const FINAL_CODE_PAY_X: readonly [number, number, number, number, number] = [0, 2.0, 5.5, 12.0, 22.0];

export function zvrateneHintCost(bet: number): number {
  const raw = Math.max(0.5, bet * ZVRATENE_HINT_COST_X);
  return Math.round(raw * 100) / 100;
}

export interface CodeBreakerFeedback {
  exact: number;
  partial: number;
  miss: number;
}

export type FinalRoundMatches = readonly [boolean, boolean, boolean, boolean];

export interface ZvrateneCardOffer {
  card: ZvrateneWhiteCard;
  /** True when card.style === round.mood */
  matchesMood: boolean;
  /** True when judges laugh anyway even if mood didn't match (surprise wildcard) */
  wildcardLaugh: boolean;
  /** Stand-up round multiplier (× bet) awarded for the played answer */
  multX: number;
  /** Votes of the 3 judges [PAŤO, Peter Marcipán, Lekárnik]: true = ÁNO, false = red X */
  votes: readonly [boolean, boolean, boolean];
  /** Short Slovak judge reactions for each of the 3 judges */
  reactions: readonly [string, string, string];
}

export interface ZvrateneRoundDeal {
  round: number;
  isFinal: boolean;
  black: ZvrateneBlackCard;
  mood: HumorStyle;
  /** 4 style-indexed offers (matching HUMOR_STYLES order) for judge reactions & stand-up round payout. */
  hand: readonly ZvrateneCardOffer[];
}

export interface ZvrateneShowDeal {
  gold: boolean;
  rounds: readonly ZvrateneRoundDeal[];
  /** 16-card 4-stack pool: 4 unique white cards per arrow/humor style. */
  stacks: Record<HumorStyle, readonly ZvrateneWhiteCard[]>;
  /** Bonus multiplier added if player cracks the 4/4 code in FINÁLNE KOLO (ZLATÝ BZUČIAK). */
  buzzerBonusX: number;
  /** Contraband/Predpis drop table pre-rolled deterministically by final match tier (0..3). */
  dropsByHits: readonly [KontraDrop, KontraDrop, KontraDrop, KontraDrop];
  /** Cards drawn from session bags, in draw order (only when dealt from bags; used to replay the deal). */
  draws?: { black: ZvrateneBlackCard[]; white: Record<HumorStyle, ZvrateneWhiteCard[]> };
}

export interface ZvrateneRoundResult {
  round: number;
  isFinal: boolean;
  black: ZvrateneBlackCard;
  mood: HumorStyle;
  /** The 4 arrow/humor styles played in slots 1..4 (this IS the Code Breaker guess). */
  guess: HumorStyle[];
  /** The 4 actual white cards played from the 4 stacks into slots 1..4. */
  playedCards: readonly ZvrateneWhiteCard[];
  /** The 1, 2, or 3 white cards slotted into the black card's blanks/answers. */
  answerCards: readonly ZvrateneWhiteCard[];
  /** Primary style offer for judge reactions. */
  offer: ZvrateneCardOffer;
  /** Stand-up laugh hit (matchesMood or wildcardLaugh). */
  hit: boolean;
  /** Strict mood match on the answer card(s). */
  moodHit: boolean;
  /** Stand-up humor multiplier for this round (× bet). */
  multX: number;
  /** Code Breaker ✓ / ◯ feedback (used in K1–K3; no ✕ shown in K1–K3). */
  feedback: CodeBreakerFeedback;
  /** Per-position ✓/✕ matches ONLY in FINÁLNE KOLO (round 4); null in K1–K3. */
  finalMatches: FinalRoundMatches | null;
  /** Code Breaker payout: ALWAYS 0 in K1–K3; scaled by finalMatches in FINÁLNE KOLO. */
  codeX: number;
}

export interface ZvrateneOutcome {
  gold: boolean;
  rounds: readonly ZvrateneRoundResult[];
  /** Number of rounds whose answer hit the judges' mood (0..4) */
  moodHits: number;
  /** Number of winning stand-up rounds (0..4) */
  hits: number;
  /** Exact matches in FINÁLNE KOLO (0..4; 0 if Final Round not yet played). */
  finalExact: number;
  /** Per-position ✓/✕ results from FINÁLNE KOLO, or null if Final Round not yet played. */
  finalMatches: FinalRoundMatches | null;
  /** PAŤO's remaining resistance % after FINÁLNE KOLO (10% = −90% crushed on 4/4; 100% before Final). */
  patoPowerPct: number;
  /** PAŤO's resistance delta % (−90 on 4/4, +50 on 0/4; 0 before Final). */
  patoDeltaPct: number;
  /** True ONLY when FINÁLNE KOLO achieved 4/4 ✓. */
  cracked: boolean;
  /** True when code is cracked in FINÁLNE KOLO (4/4 ✓) → ZLATÝ BZUČIAK. */
  goldenBuzzer: boolean;
  /** Extra multiplier from Golden Buzzer (0 if not triggered) */
  buzzerBonusX: number;
  /** Uncapped total multiplier (× bet) */
  totalX: number;
  /** Contraband parts and/or Predpis tokens won */
  kontraDrops: KontraDrop;
  /** Judges' secret 4-slot arrow/humor code */
  code: HumorStyle[];
}

/** Classic Mastermind scoring: exact = right arrow right slot, partial = right arrow wrong slot (no double counting). */
export function evaluateCodeBreakerGuess<T>(secret: readonly T[], guess: readonly T[]): CodeBreakerFeedback {
  const n = Math.min(secret.length, guess.length);
  let exact = 0;
  const restS = new Map<T, number>();
  const restG: T[] = [];
  for (let i = 0; i < n; i++) {
    if (secret[i] === guess[i]) exact++;
    else {
      restS.set(secret[i], (restS.get(secret[i]) ?? 0) + 1);
      restG.push(guess[i]);
    }
  }
  let partial = 0;
  for (const g of restG) {
    const c = restS.get(g) ?? 0;
    if (c > 0) {
      partial++;
      restS.set(g, c - 1);
    }
  }
  return { exact, partial, miss: n - exact - partial };
}

/** Per-position ✓/✕ evaluation for FINÁLNE KOLO. */
export function evaluateFinalRoundMatches<T>(secret: readonly T[], guess: readonly T[]): FinalRoundMatches {
  return [
    secret[0] === guess[0],
    secret[1] === guess[1],
    secret[2] === guess[2],
    secret[3] === guess[3],
  ] as const;
}

/** Deterministic 4-slot secret code from the dealt show (can contain repeated arrows like ← ← → ↑). */
export function zvrateneSecretCode(show: ZvrateneShowDeal): HumorStyle[] {
  let h = 2166136261;
  const blackKey = show.rounds.map((r) => r.black.id).join(",");
  const stackKey = HUMOR_STYLES.map((st) => show.stacks[st].map((c) => c.id).join(",")).join("|");
  const key = blackKey + "#" + stackKey;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const out: HumorStyle[] = [];
  for (let i = 0; i < CODE_LEN; i++) {
    out.push(HUMOR_STYLES[h & 3]);
    h = Math.imul(h ^ (h >>> 13), 2654435761) >>> 0;
  }
  return out;
}

/** Encodes a 4-arrow round submission into a compact integer 0..255. */
export function encodeZvratenePick(guess: readonly HumorStyle[]): number {
  let code = 0;
  for (let i = 0; i < CODE_LEN; i++) {
    const idx = HUMOR_STYLES.indexOf(guess[i]);
    code = code * 4 + (idx >= 0 ? idx : 0);
  }
  return code;
}

/** Decodes a compact integer (0..255) back into a 4-arrow HumorStyle[]. */
export function decodeZvratenePick(v: number): HumorStyle[] {
  const raw = Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
  // Support legacy (>255) values gracefully by clamping modulo 256
  let code = raw % 256;
  const out: HumorStyle[] = [];
  for (let i = 0; i < CODE_LEN; i++) {
    out.unshift(HUMOR_STYLES[code % 4]);
    code = Math.floor(code / 4);
  }
  return out;
}

/**
 * Computes the exact cards played from the 4 stacks (with bottom-of-stack rotation)
 * for past rounds + current draft slots, and returns the current top card of each stack.
 */
export function computeStackState(
  stacks: Record<HumorStyle, readonly ZvrateneWhiteCard[]>,
  pastGuesses: readonly (readonly HumorStyle[])[],
  draftSlots: readonly (HumorStyle | null)[] = [],
): {
  pastCards: ZvrateneWhiteCard[][];
  draftCards: (ZvrateneWhiteCard | null)[];
  topCards: Record<HumorStyle, { card: ZvrateneWhiteCard; pointer: number; depth: number }>;
} {
  const ptr: Record<HumorStyle, number> = { cierny: 0, absurd: 0, politika: 0, drzost: 0 };
  const take = (st: HumorStyle): ZvrateneWhiteCard => {
    const arr = stacks[st];
    const card = arr[ptr[st] % arr.length];
    ptr[st] += 1;
    return card;
  };

  const pastCards: ZvrateneWhiteCard[][] = [];
  for (const g of pastGuesses) {
    const row: ZvrateneWhiteCard[] = [];
    for (let i = 0; i < CODE_LEN; i++) {
      row.push(take(g[i] ?? HUMOR_STYLES[0]));
    }
    pastCards.push(row);
  }

  const draftCards: (ZvrateneWhiteCard | null)[] = draftSlots.map((st) => (st ? take(st) : null));

  const topCards = {} as Record<HumorStyle, { card: ZvrateneWhiteCard; pointer: number; depth: number }>;
  for (const st of HUMOR_STYLES) {
    const arr = stacks[st];
    topCards[st] = {
      card: arr[ptr[st] % arr.length],
      pointer: ptr[st] % arr.length,
      depth: arr.length,
    };
  }

  return { pastCards, draftCards, topCards };
}


export interface RoundSlotAssignment {
  slotIndex: number;
  /** True ONLY for slots that fill a blank/answer on the current black card (0 .. pickCount-1). */
  isSentenceSlot: boolean;
  /** 0-based blank/answer index on the black card, or null for Code-Breaker-only slots. */
  sentenceIndex: number | null;
  style: HumorStyle | null;
  /** White card text ONLY for sentence slots; always null for Code-Breaker-only arrow slots. */
  card: ZvrateneWhiteCard | null;
}

/**
 * Maps the 4 Code Breaker draft slots onto the current black card:
 * ONLY slots 0 .. blackCardPickCount(black)-1 carry white cards into the sentence;
 * remaining slots are arrow-only Code Breaker slots (card = null).
 */
export function computeRoundSlotAssignments(
  black: Pick<ZvrateneBlackCard, "text" | "pick">,
  draftSlots: readonly (HumorStyle | null)[],
  draftCards: readonly (ZvrateneWhiteCard | null)[],
): RoundSlotAssignment[] {
  return Array.from({ length: CODE_LEN }, (_, slotIndex) => {
    const isSentence = isSentenceAnswerSlot(black, slotIndex);
    const style = draftSlots[slotIndex] ?? null;
    return {
      slotIndex,
      isSentenceSlot: isSentence,
      sentenceIndex: isSentence ? slotIndex : null,
      style,
      card: isSentence && style ? (draftCards[slotIndex] ?? null) : null,
    };
  });
}

/** Picks 1 random unrevealed slot index (0..3) for the ? Hint button, or null if all 4 are already revealed. */
export function pickUnrevealedHintSlot(
  revealed: readonly boolean[],
  rng: () => number = Math.random,
): number | null {
  const hidden: number[] = [];
  for (let i = 0; i < CODE_LEN; i++) {
    if (!revealed[i]) hidden.push(i);
  }
  if (hidden.length === 0) return null;
  return hidden[Math.floor(rng() * hidden.length) % hidden.length];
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
  const make = (tier: number): KontraDrop => {
    const d = emptyKontraDrop();
    if (tier >= 3) {
      // 4/4 ZLATÝ BZUČIAK: guaranteed Predpis + high-tier contraband
      d.tokens = 1;
      const p1 = rollPart(rng, true);
      d.parts[p1] = (d.parts[p1] ?? 0) + (gold ? 2 : 1);
      if (gold) {
        const p2 = rollPart(rng, true);
        d.parts[p2] = (d.parts[p2] ?? 0) + 1;
      }
      return d;
    }
    if (tier === 2) {
      // 3/4 in Final Round
      if (gold) {
        const p = rollPart(rng, true);
        d.parts[p] = (d.parts[p] ?? 0) + 1;
        if (rng() < 0.35) d.tokens = 1;
      } else if (rng() < 0.5) {
        const p = rollPart(rng, false);
        d.parts[p] = (d.parts[p] ?? 0) + 1;
      }
      return d;
    }
    if (tier === 1) {
      // 2/4 in Final Round
      if (gold && rng() < 0.5) {
        const p = rollPart(rng, false);
        d.parts[p] = (d.parts[p] ?? 0) + 1;
      } else if (!gold && rng() < 0.2) {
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

/** Bags that replay exactly the bag draws of an already dealt show (same seed => same stacks & multipliers). */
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
  for (const st of HUMOR_STYLES) {
    white[st] = new ShuffleBag(ZVRATENE_WHITE_CARDS.filter((c) => c.style === st), rng);
  }
  return { black: new ShuffleBag(ZVRATENE_BLACK_CARDS, rng), white };
}

let sessionBags: ZvrateneBags | null = null;
/** Session-wide bags (one per page session): every black / white card shows once before any repeats. */
export function zvrateneSessionBags(): ZvrateneBags {
  if (!sessionBags) sessionBags = createZvrateneBags();
  return sessionBags;
}

/**
 * Deals a complete 4-round Zvrátené karty Code Breaker show deterministically from rng:
 * - 4 unique black cards (3 clue rounds + 1 Final Round)
 * - 16 unique white cards arranged in 4 stacks (4 per arrow/humor style)
 */
export function dealZvrateneShow(
  rng: () => number,
  opts?: { gold?: boolean; gain?: number; bags?: ZvrateneBags },
): ZvrateneShowDeal {
  const bags = opts?.bags;
  const draws = bags
    ? {
        black: [] as ZvrateneBlackCard[],
        white: { cierny: [], absurd: [], politika: [], drzost: [] } as Record<HumorStyle, ZvrateneWhiteCard[]>,
      }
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
  } else {
    blacks.push(...shuffleCopy(ZVRATENE_BLACK_CARDS, rng).slice(0, ZVRATENE_ROUNDS));
  }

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
    return ZVRATENE_WHITE_CARDS.find((c) => c.style === style) ?? ZVRATENE_WHITE_CARDS[0];
  };

  // Build 16-card 4-stack pool (4× ←, 4× →, 4× ↑, 4× ↓)
  const stacks = {} as Record<HumorStyle, ZvrateneWhiteCard[]>;
  for (const st of HUMOR_STYLES) {
    const arr: ZvrateneWhiteCard[] = [];
    for (let k = 0; k < ZVRATENE_STACK_DEPTH; k++) {
      arr.push(takeCard(st));
    }
    stacks[st] = arr;
  }

  const moods = shuffleCopy(HUMOR_STYLES, rng);
  const rounds: ZvrateneRoundDeal[] = [];

  for (let r = 0; r < ZVRATENE_ROUNDS; r++) {
    const mood = moods[r % moods.length];
    const isFinal = r === ZVRATENE_ROUNDS - 1;
    const hand: ZvrateneCardOffer[] = HUMOR_STYLES.map((st) => {
      const card = stacks[st][r % stacks[st].length];
      const matchesMood = st === mood;
      const wildcardLaugh = !matchesMood && rng() < 0.25;

      let baseX: number;
      let votes: [boolean, boolean, boolean];
      if (matchesMood) {
        const roll = rng();
        if (roll < 0.1) baseX = 3.2 + rng() * 1.8;
        else if (roll < 0.45) baseX = 1.6 + rng() * 1.1;
        else baseX = 0.9 + rng() * 0.7;
        votes = rng() < 0.78 ? [true, true, true] : [true, true, false];
      } else if (wildcardLaugh) {
        baseX = 0.7 + rng() * 0.6;
        votes = [true, rng() < 0.6, true];
      } else {
        baseX = 0.25 + rng() * 0.35;
        const sympathy = rng() < 0.35;
        votes = [false, sympathy, false];
      }

      const reactions: [string, string, string] = [
        pickFrom(votes[0] ? ZVRATENE_JUDGES[0].yesLines : ZVRATENE_JUDGES[0].noLines, rng),
        pickFrom(votes[1] ? ZVRATENE_JUDGES[1].yesLines : ZVRATENE_JUDGES[1].noLines, rng),
        pickFrom(votes[2] ? ZVRATENE_JUDGES[2].yesLines : ZVRATENE_JUDGES[2].noLines, rng),
      ];

      return {
        card,
        matchesMood,
        wildcardLaugh,
        multX: round2(baseX * gain),
        votes,
        reactions,
      };
    });

    rounds.push({
      round: r,
      isFinal,
      black: blacks[r],
      mood,
      hand,
    });
  }

  // Uncapped Golden Buzzer bonus for cracking 4/4 in FINÁLNE KOLO
  const buzzerRoll = rng();
  const baseBuzzerX =
    buzzerRoll < 0.12
      ? 35 + rng() * 30
      : buzzerRoll < 0.45
        ? 22 + rng() * 13
        : 15 + rng() * 7;
  const buzzerBonusX = round2(baseBuzzerX * gain);

  const dropsByHits = rollDropsByHits(rng, gold);

  return {
    gold,
    rounds,
    stacks,
    buzzerBonusX,
    dropsByHits,
    ...(draws ? { draws } : {}),
  };
}

/**
 * Resolves the player's submitted round picks (0..4 integers encoded via encodeZvratenePick)
 * deterministically into the full Code Breaker outcome.
 */
export function resolveZvrateneShow(show: ZvrateneShowDeal, picks: readonly number[]): ZvrateneOutcome {
  const code = zvrateneSecretCode(show);
  const count = Math.min(picks.length, show.rounds.length);
  const guesses: HumorStyle[][] = [];
  for (let r = 0; r < count; r++) {
    guesses.push(decodeZvratenePick(picks[r]));
  }
  const { pastCards } = computeStackState(show.stacks, guesses);

  const results: ZvrateneRoundResult[] = [];
  let moodHits = 0;
  let hits = 0;
  let sumX = 0;
  let finalExact = 0;
  let finalMatches: FinalRoundMatches | null = null;
  let patoPowerPct = 100;
  let patoDeltaPct = 0;
  let cracked = false;

  for (let r = 0; r < count; r++) {
    const deal = show.rounds[r];
    const guess = guesses[r];
    const playedCards = pastCards[r];
    const answerCards = selectSentenceSlotCards(deal.black, playedCards).filter(
      (c): c is ZvrateneWhiteCard => c !== null,
    );

    const feedback = evaluateCodeBreakerGuess(code, guess);
    const primaryStyle = answerCards.find((c) => c.style === deal.mood)?.style ?? guess[0];
    const offer = deal.hand[HUMOR_STYLES.indexOf(primaryStyle)] ?? deal.hand[0];
    const moodHit = answerCards.some((c) => c.style === deal.mood);
    const hit = moodHit || offer.wildcardLaugh;
    if (moodHit) moodHits++;
    if (hit) hits++;

    let roundFinalMatches: FinalRoundMatches | null = null;
    let codeX = 0;

    if (deal.isFinal) {
      roundFinalMatches = evaluateFinalRoundMatches(code, guess);
      finalMatches = roundFinalMatches;
      finalExact = roundFinalMatches.filter(Boolean).length;
      patoPowerPct = PATO_POWER_BY_EXACT[finalExact];
      patoDeltaPct = patoPowerPct - 100;
      codeX = round2(FINAL_CODE_PAY_X[finalExact] * (show.gold ? 1.55 : 1));
      cracked = finalExact === CODE_LEN;
    }

    sumX += offer.multX + codeX;

    results.push({
      round: r,
      isFinal: deal.isFinal,
      black: deal.black,
      mood: deal.mood,
      guess,
      playedCards,
      answerCards,
      offer,
      hit,
      moodHit,
      multX: offer.multX,
      feedback,
      finalMatches: roundFinalMatches,
      codeX,
    });
  }

  const goldenBuzzer = cracked;
  const buzzerBonusX = goldenBuzzer ? show.buzzerBonusX : 0;
  // ZERO artificial cap
  const totalX = round2(sumX + buzzerBonusX);
  const dropIdx = finalExact >= 4 ? 3 : finalExact === 3 ? 2 : finalExact === 2 ? 1 : 0;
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
    finalExact,
    finalMatches,
    patoPowerPct,
    patoDeltaPct,
    cracked,
    goldenBuzzer,
    buzzerBonusX,
    totalX,
    kontraDrops,
    code,
  };
}

/** Convenience wrapper for tests and settlement: deal + resolve in one call. */
export function playZvratene(
  rng: () => number,
  opts?: { gold?: boolean; gain?: number; picks?: readonly number[] },
): { show: ZvrateneShowDeal; outcome: ZvrateneOutcome } {
  const show = dealZvrateneShow(rng, opts);
  const picks = opts?.picks ?? [0, 0, 0, 0];
  const outcome = resolveZvrateneShow(show, picks);
  return { show, outcome };
}
