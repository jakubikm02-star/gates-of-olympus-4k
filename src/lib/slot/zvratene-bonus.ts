import { liveContrabandBonus } from "./manager-live.ts";
/**
 * Pure deterministic engine for "Zvrátené karty: Talent show · Modded Code Breaker" (4th Cashback Minigame).
 *
 * Modded mode rules:
 * - Zero dead slots: in clue rounds K1–K3, each black card tests ONLY as many code positions (1, 2, or 3)
 *   as it has blanks/answers (pick = blackCardPickCount(black)). Every played white card both fills a real
 *   sentence blank AND tests a chosen position (1..4) of the 4-slot secret arrow code (← → ↑ ↓).
 * - 16-card 4-stack pool (4× ←, 4× →, 4× ↑, 4× ↓); ~25% of dealt white cards carry a modifier:
 *   - 📡 SCANNER (~8%): on a hit (✓ or ◯) in K1–K3, reveals 1 unrevealed secret code position for free.
 *   - 🃏 CHAOS (~9%): deterministic risk/bonus vs PAŤO; ✓ still requires the symbol to match its position.
 *   - ⚡ OVERLOAD (~8%): in a pick 2–3 combo round with ≥1 exact ✓, permanently locks all ✓ positions into Final Round.
 * - 3 non-conflicting judge roles:
 *   - PAŤO: code resistance & Final Round code payout
 *   - Peter Marcipán: multX bonus for combos (pick 2–3) and modded cards
 *   - Lekárnik: diversity bonus for testing new unique arrows across K1–K3
 * - Mandatory Round 4 (FINÁLNE KOLO): 4-slot code unlocks golden slots of the "Master veta".
 *   4/4 ✓ = Master veta complete + ZLATÝ BZUČIAK + PAŤO −90% + guaranteed Predpis.
 * - ZERO artificial win cap (ZVRATENE_CAP_X = Infinity) + Full Golden Bonus (SIM karta) support.
 */

import { emptyKontraDrop, PART_IDS, type PartBag, type PartId , mergeKontraDrops, type KontraDropSummary } from "./deck.ts";
import { ZVRATENE_EXTRA_KONTRA_P, ZVRATENE_GOLD_EXTRA_KONTRA_P, rollBonusKontraChance } from "./bonus-kontra.ts";
import {
  blackCardPickCount,
  HUMOR_STYLES,
  isSentenceAnswerSlot,
  selectSentenceSlotCards,
  ZVRATENE_BLACK_CARDS,
  ZVRATENE_JUDGES,
  ZVRATENE_MASTER_SENTENCES,
  ZVRATENE_WHITE_CARDS,
  type HumorStyle,
  type WhiteCardMod,
  type ZvrateneBlackCard,
  type ZvrateneMasterSentence,
  type ZvrateneWhiteCard,
} from "./zvratene-cards.ts";
import { ZVRATENE_TRENDING_MASTER_SENTENCES } from "./zvratene-master-sentences.ts";

/** Pôvodné + trendové Master vety (FINÁLNE KOLO). */
export const ZVRATENE_ALL_MASTER_SENTENCES: readonly ZvrateneMasterSentence[] = [
  ...ZVRATENE_MASTER_SENTENCES,
  ...ZVRATENE_TRENDING_MASTER_SENTENCES,
];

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

// ───────── Code Breaker & Modded Mode Constants ─────────
export const CODE_LEN = 4;
/** Offset used to encode sparse (pick 1/2/3) round submissions in base-5 without colliding with legacy 0..255 picks. */
export const MODDED_PICK_OFFSET = 256;
/**
 * Average total Zvrátené karty win in × bet (current engine, non-gold, default picks):
 * Monte Carlo over 20 000 games of playZvratene() = 10.016× (≈10×).
 */
export const ZVRATENE_AVG_WIN_X = 10;
/** Paid ? hint cost = 50 % of the average win → 5× bet (min 0.50 €); reveals 1 unrevealed code slot. */
export const ZVRATENE_HINT_COST_X = ZVRATENE_AVG_WIN_X * 0.5;

/** Hard cap on paid ? clues per game (free 📡 SCANNER reveals remain independent). */
export const MAX_PAID_CLUES = 1;
/** PAŤO remaining resistance % by exact matches in FINÁLNE KOLO (0..4). 4/4 = −90% (10%). */
export const PATO_POWER_BY_EXACT: readonly [number, number, number, number, number] = [150, 110, 65, 35, 10];
/** Final Round Code Breaker payout (× bet, before gold boost) by exact matches (0..4). */
export const FINAL_CODE_PAY_X: readonly [number, number, number, number, number] = [0, 2.0, 5.5, 12.0, 22.0];

/** Modded white card probabilities in the 16-card pool (~25% total: 8% SCANNER, 9% CHAOS, 8% OVERLOAD). */
export const MOD_PROB_SCANNER = 0.08;
export const MOD_PROB_CHAOS = 0.09;
export const MOD_PROB_OVERLOAD = 0.08;

/** CHAOS wildcard risk/bonus vs PAŤO. */
export const CHAOS_BONUS_PATO_DELTA = -10;
export const CHAOS_RISK_PATO_DELTA = 15;
export const CHAOS_BONUS_MULT_X = 1.5;

/** Peter Marcipán: combo & modded card bonuses (× bet, before gold boost). */
export const MARCIPAN_MOD_CARD_X = 0.8;
export const MARCIPAN_COMBO_PICK2_X = 0.6;
export const MARCIPAN_COMBO_PICK3_X = 1.2;

/** Lekárnik: arrow diversity bonuses across K1–K3 (× bet, before gold boost). */
export const LEKARNIK_NEW_ARROW_X = 0.5;
export const LEKARNIK_ALL4_BONUS_X = 1.5;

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

export interface ChaosEvent {
  slot: number;
  cardId: string;
  outcome: "bonus" | "risk";
  patoDeltaPct: number;
  bonusX: number;
}

export interface RoundModTriggers {
  /** Secret code slot indices (0..3) revealed for free by SCANNER cards this round. */
  scannerRevealed: number[];
  /** Secret code slot indices (0..3) permanently locked into Final Round by OVERLOAD this round. */
  overloadLocked: number[];
  /** CHAOS wildcard risk/bonus events triggered this round. */
  chaosEvents: ChaosEvent[];
}

export interface RoundJudgeBonuses {
  /** PAŤO Final Round code payout (0 in K1–K3). */
  patoCodeX: number;
  /** Peter Marcipán combo + modded card multiplier bonus. */
  marcipanX: number;
  /** Lekárnik arrow diversity multiplier bonus. */
  lekarnikX: number;
  /** Extra multiplier from CHAOS bonus outcomes. */
  chaosX: number;
  /** Newly tested unique arrows discovered in this round (K1–K3). */
  newArrows: HumorStyle[];
}

export interface ZvrateneCardOffer {
  card: ZvrateneWhiteCard;
  /** True when card.style === round.mood */
  matchesMood: boolean;
  /** True when judges laugh anyway even if mood didn't match (surprise wildcard) */
  wildcardLaugh: boolean;
  /** Base stand-up round multiplier (× bet) awarded for the played answer */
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
  /** 4 style-indexed offers (matching HUMOR_STYLES order) for stand-up base payout. */
  hand: readonly ZvrateneCardOffer[];
}

export interface ZvrateneShowDeal {
  gold: boolean;
  rounds: readonly ZvrateneRoundDeal[];
  /** 16-card 4-stack pool: 4 unique white cards per arrow/humor style (~25% modded). */
  stacks: Record<HumorStyle, readonly ZvrateneWhiteCard[]>;
  /** 4-slot Master sentence for Round 4 (FINÁLNE KOLO) golden slots. */
  masterSentence: ZvrateneMasterSentence;
  /** Bonus multiplier added if player cracks the 4/4 code in FINÁLNE KOLO (ZLATÝ BZUČIAK). */
  buzzerBonusX: number;
  /** Contraband/Predpis drop table pre-rolled deterministically by final match tier (0..3). */
  dropsByHits: readonly [KontraDrop, KontraDrop, KontraDrop, KontraDrop];
  /** ULT-105: negarantovaný náhodný extra kontraband pre-rollovaný deterministicky (udelí sa pri kladnej výhre). */
  extraKontra?: KontraDropSummary;
  /** Cards drawn from session bags, in draw order (only when dealt from bags; used to replay the deal). */
  draws?: { black: ZvrateneBlackCard[]; white: Record<HumorStyle, ZvrateneWhiteCard[]> };
}

export interface ZvrateneRoundResult {
  round: number;
  isFinal: boolean;
  black: ZvrateneBlackCard;
  mood: HumorStyle;
  /** Required answer/slot count for this round (1..3 in K1–K3, 4 in Final Round). */
  pickCount: number;
  /** Sparse 4-slot submission: non-null ONLY at the tested code positions (zero dead slots!). */
  testedSlots: (HumorStyle | null)[];
  /** Sorted indices (0..3) of tested code positions in this round. */
  testedPositions: number[];
  /** Legacy-friendly list of played styles (length = pickCount in K1–K3, 4 in Final Round). */
  guess: HumorStyle[];
  /** Actual white cards played in this round (length = pickCount in K1–K3, 4 in Final Round). */
  playedCards: readonly ZvrateneWhiteCard[];
  /** Sparse 4-slot card map aligned with testedSlots (null for untested positions). */
  playedCardsBySlot: readonly (ZvrateneWhiteCard | null)[];
  /** White cards slotted into the black card's blanks/answers (identical to playedCards in K1–K3). */
  answerCards: readonly ZvrateneWhiteCard[];
  /** Primary style offer for base stand-up payout. */
  offer: ZvrateneCardOffer;
  /** Role-specific judge votes [PAŤO, Peter Marcipán, Lekárnik]. */
  votes: readonly [boolean, boolean, boolean];
  /** Role-specific Slovak judge reactions [PAŤO, Peter Marcipán, Lekárnik]. */
  reactions: readonly [string, string, string];
  /** Stand-up laugh hit (matchesMood or wildcardLaugh). */
  hit: boolean;
  /** Strict mood match on the answer card(s). */
  moodHit: boolean;
  /** Total non-Final round multiplier (base stand-up + Marcipán + Lekárnik + CHAOS). */
  multX: number;
  /** Code Breaker ✓ / ◯ feedback for the tested positions. */
  feedback: CodeBreakerFeedback;
  /** Exact-match positions (0..3) in this round. */
  exactPositions: number[];
  /** Partial-match positions (0..3) in this round. */
  partialPositions: number[];
  /** Per position (0..3): on a ✓ position, how many more times that symbol is in the code elsewhere (not ✓). Old saves: undefined. */
  exactElsewhere?: number[];
  /** Per-position ✓/✕ matches ONLY in FINÁLNE KOLO (round 4); null in K1–K3. */
  finalMatches: FinalRoundMatches | null;
  /** Code Breaker payout: ALWAYS 0 in K1–K3; scaled by finalMatches in FINÁLNE KOLO. */
  codeX: number;
  /** Modded card triggers fired in this round. */
  modTriggers: RoundModTriggers;
  /** Breakdown of judge bonuses for this round. */
  judgeBonuses: RoundJudgeBonuses;
}

export interface MasterSentenceSlotState {
  index: number;
  text: string | null;
  style: HumorStyle | null;
  golden: boolean;
  lockedByOverload: boolean;
}

export interface MasterSentenceOutcome {
  sentence: ZvrateneMasterSentence;
  slots: readonly MasterSentenceSlotState[];
  unlockedCount: number;
  complete: boolean;
}

export interface JudgeSummary {
  pato: {
    powerPct: number;
    deltaPct: number;
    codeX: number;
    chaosDeltaPct: number;
  };
  marcipan: {
    multX: number;
    modCardsPlayed: number;
    comboRounds: number;
  };
  lekarnik: {
    multX: number;
    uniqueArrowsCount: number;
    allFourBonus: boolean;
  };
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
  /** PAŤO's remaining resistance % after FINÁLNE KOLO (10% base on 4/4; adjusted by CHAOS). */
  patoPowerPct: number;
  /** PAŤO's resistance delta % (−90 on 4/4, +50 on 0/4; adjusted by CHAOS). */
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
  /** ULT-105: negarantovaný náhodný extra bonusový kontraband (už zahrnutý v kontraDrops). */
  extraKontra?: KontraDropSummary;
  /** Judges' secret 4-slot arrow/humor code */
  code: HumorStyle[];
  /** Positions (0..3) revealed for free by SCANNER cards so far. */
  scannerRevealedSlots: readonly [boolean, boolean, boolean, boolean];
  /** Positions (0..3) permanently locked into Final Round by OVERLOAD so far. */
  overloadLockedSlots: readonly [boolean, boolean, boolean, boolean];
  /** Unique arrow styles tested across K1–K3 (tracked by Lekárnik). */
  uniqueArrowsTested: HumorStyle[];
  /** Summary of each judge's distinct contribution. */
  judgeSummary: JudgeSummary;
  /** Round 4 Master sentence golden-slot state. */
  masterSentence: MasterSentenceOutcome;
}

/** Classic Mastermind scoring for full arrays: exact = right arrow right slot, partial = right arrow wrong slot. */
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

/**
 * Evaluates a sparse (1, 2, 3, or 4 tested positions) Code Breaker guess.
 * - Exact ✓ only when the tested symbol equals the secret symbol on that position.
 *   CHAOS (ULT-178) no longer turns a wrong symbol into ✓; it only keeps its risk/bonus vs PAŤO.
 *   `cards` is kept in the signature for callers but does not affect the ✓ count.
 * - Partial ◯ (ULT-154): for every distinct tested arrow that is not exact ✓ but occurs in the secret code,
 *   adds the number of times that arrow occurs in the WHOLE secret code (a repeated arrow counts once per round).
 *   partialPositions lists every non-exact tested position whose arrow occurs in the secret (used by SCANNER).
 */
export function evaluatePartialCodeBreakerGuess(
  secret: readonly HumorStyle[],
  slots: readonly (HumorStyle | null)[],
  cards?: readonly (ZvrateneWhiteCard | null)[],
): { feedback: CodeBreakerFeedback; exactPositions: number[]; partialPositions: number[]; exactElsewhere: number[] } {
  void cards;
  const exactPositions: number[] = [];
  const exactSet = new Set<number>();
  let testedCount = 0;

  for (let i = 0; i < CODE_LEN; i++) {
    const st = slots[i];
    if (!st) continue;
    testedCount++;
    if (secret[i] === st) {
      exactPositions.push(i);
      exactSet.add(i);
    }
  }

  // ULT-154: ◯ = súčet výskytov testovaných symbolov v celom tajnom kóde.
  // Počíta sa každý testovaný symbol, ktorý nie je presne ✓ a v kóde sa nachádza;
  // rovnaký symbol testovaný viackrát v jednom kole sa započíta len raz.
  const secretCount = new Map<HumorStyle, number>();
  for (let i = 0; i < CODE_LEN; i++) {
    secretCount.set(secret[i], (secretCount.get(secret[i]) ?? 0) + 1);
  }

  const partialPositions: number[] = [];
  const countedStyles = new Set<HumorStyle>();
  let partial = 0;
  let miss = 0;
  for (let i = 0; i < CODE_LEN; i++) {
    const st = slots[i];
    if (!st || exactSet.has(i)) continue;
    const c = secretCount.get(st) ?? 0;
    if (c > 0) {
      partialPositions.push(i);
      if (!countedStyles.has(st)) {
        countedStyles.add(st);
        partial += c;
      }
    } else {
      miss++;
    }
  }

  const exact = exactPositions.length;
  // 29. 12. 2026: pri správnej odpovedi ✓ ukáž aj, koľkokrát je ten istý symbol v kóde ešte inde
  // (na pozíciách, ktoré v tomto kole nie sú presne ✓). 0 = nikde inde.
  const exactElsewhere: number[] = Array.from({ length: CODE_LEN }, () => 0);
  for (const i of exactPositions) {
    let n = 0;
    for (let j = 0; j < CODE_LEN; j++) if (j !== i && !exactSet.has(j) && secret[j] === slots[i]) n++;
    exactElsewhere[i] = n;
  }
  return {
    feedback: { exact, partial, miss },
    exactPositions,
    partialPositions,
    exactElsewhere,
  };
}

/**
 * Per-position ✓/✕ evaluation for FINÁLNE KOLO (OVERLOAD locks stay ✓).
 * CHAOS (ULT-178) does not turn a wrong symbol into ✓; ✓ only when the symbol matches (or the slot is OVERLOAD-locked).
 */
export function evaluateFinalRoundMatches<T>(
  secret: readonly T[],
  guess: readonly T[],
  cards?: readonly (ZvrateneWhiteCard | null)[],
  locked?: readonly boolean[],
): FinalRoundMatches {
  void cards;
  return [
    Boolean(locked?.[0]) || secret[0] === guess[0],
    Boolean(locked?.[1]) || secret[1] === guess[1],
    Boolean(locked?.[2]) || secret[2] === guess[2],
    Boolean(locked?.[3]) || secret[3] === guess[3],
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

function deterministicHash(seedKey: string): number {
  let h = 2166136261;
  for (let i = 0; i < seedKey.length; i++) {
    h ^= seedKey.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** Encodes a full 4-arrow round submission into a compact integer 0..255. */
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
  if (raw >= MODDED_PICK_OFFSET) {
    const sparse = decodeZvrateneRoundSubmission(raw);
    return sparse.map((s) => s ?? HUMOR_STYLES[0]);
  }
  let code = raw % 256;
  const out: HumorStyle[] = [];
  for (let i = 0; i < CODE_LEN; i++) {
    out.unshift(HUMOR_STYLES[code % 4]);
    code = Math.floor(code / 4);
  }
  return out;
}

/**
 * Encodes a Modded-mode round submission (1, 2, 3, or 4 non-null slots) into a compact integer.
 * - Full 4-slot submissions encode to 0..255 (100% compatible with legacy encodeZvratenePick).
 * - Sparse 1..3-slot submissions encode to MODDED_PICK_OFFSET + base5 (256..880).
 */
export function encodeZvrateneRoundSubmission(slots: readonly (HumorStyle | null)[]): number {
  const allFilled = slots.length >= CODE_LEN && slots.slice(0, CODE_LEN).every((s) => s != null);
  if (allFilled) {
    return encodeZvratenePick(slots.slice(0, CODE_LEN) as HumorStyle[]);
  }
  let code = 0;
  for (let i = 0; i < CODE_LEN; i++) {
    const st = slots[i];
    const digit = st ? HUMOR_STYLES.indexOf(st) + 1 : 0;
    code = code * 5 + (digit >= 0 ? digit : 0);
  }
  return MODDED_PICK_OFFSET + code;
}

/**
 * Decodes a compact integer back into a 4-slot sparse submission (HumorStyle | null)[].
 * - Values >= MODDED_PICK_OFFSET decode as base-5 sparse slots (0 = untested, 1..4 = style).
 * - Values 0..255 decode as legacy base-4 full 4-slot submissions.
 */
export function decodeZvrateneRoundSubmission(v: number): (HumorStyle | null)[] {
  const raw = Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
  if (raw >= MODDED_PICK_OFFSET) {
    let code = (raw - MODDED_PICK_OFFSET) % 625;
    const out: (HumorStyle | null)[] = [];
    for (let i = 0; i < CODE_LEN; i++) {
      const d = code % 5;
      out.unshift(d === 0 ? null : HUMOR_STYLES[d - 1]);
      code = Math.floor(code / 5);
    }
    return out;
  }
  return decodeZvratenePick(raw);
}

/**
 * Picks smart default target code positions (0..3) for a clue round of `pickCount` (1..3):
 * prioritizes positions that are neither OVERLOAD-locked nor already revealed, then revealed-but-unlocked, then locked.
 */
export function defaultTargetPositions(
  pickCount: number,
  lockedSlots: readonly boolean[] = [false, false, false, false],
  revealedSlots: readonly boolean[] = [false, false, false, false],
): number[] {
  const need = Math.max(1, Math.min(CODE_LEN, pickCount));
  const tier1: number[] = [];
  const tier2: number[] = [];
  const tier3: number[] = [];
  for (let i = 0; i < CODE_LEN; i++) {
    if (!lockedSlots[i] && !revealedSlots[i]) tier1.push(i);
    else if (!lockedSlots[i]) tier2.push(i);
    else tier3.push(i);
  }
  return [...tier1, ...tier2, ...tier3].slice(0, need).sort((a, b) => a - b);
}

/**
 * Normalizes a decoded round submission to match the round's exact slot count:
 * - In K1–K3: keeps strictly `pickCount` (1..3) non-null slots (zero dead slots!).
 * - In Final Round: ensures all 4 slots are filled, forcing OVERLOAD-locked slots to `code[i]`.
 */
function normalizeRoundSubmission(
  decoded: readonly (HumorStyle | null)[],
  isFinal: boolean,
  pickCount: number,
  code: readonly HumorStyle[],
  overloadLocked: readonly boolean[],
): (HumorStyle | null)[] {
  const out: (HumorStyle | null)[] = [
    decoded[0] ?? null,
    decoded[1] ?? null,
    decoded[2] ?? null,
    decoded[3] ?? null,
  ];
  if (isFinal) {
    for (let i = 0; i < CODE_LEN; i++) {
      if (overloadLocked[i]) out[i] = code[i];
      else if (!out[i]) out[i] = HUMOR_STYLES[0];
    }
    return out;
  }
  // Clue round: keep strictly pickCount (1..3) non-null slots
  const filledIdx: number[] = [];
  for (let i = 0; i < CODE_LEN; i++) {
    if (out[i] != null) filledIdx.push(i);
  }
  if (filledIdx.length > pickCount) {
    for (let k = pickCount; k < filledIdx.length; k++) {
      out[filledIdx[k]] = null;
    }
  } else if (filledIdx.length < pickCount) {
    for (let i = 0; i < CODE_LEN && filledIdx.length < pickCount; i++) {
      if (out[i] == null) {
        out[i] = HUMOR_STYLES[0];
        filledIdx.push(i);
      }
    }
  }
  return out;
}

/**
 * Computes the exact cards played from the 4 stacks (with bottom-of-stack rotation)
 * for past sparse/full rounds + current draft slots, and returns the current top card of each stack.
 * Only non-null slots draw a card from their stack.
 */
export function computeStackState(
  stacks: Record<HumorStyle, readonly ZvrateneWhiteCard[]>,
  pastSubmissions: readonly (readonly (HumorStyle | null)[])[],
  draftSlots: readonly (HumorStyle | null)[] = [],
): {
  pastCards: (ZvrateneWhiteCard | null)[][];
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

  const pastCards: (ZvrateneWhiteCard | null)[][] = [];
  for (const g of pastSubmissions) {
    const row: (ZvrateneWhiteCard | null)[] = [];
    for (let i = 0; i < CODE_LEN; i++) {
      const st = g[i];
      row.push(st ? take(st) : null);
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
  /** True for active target slots in this round (which all fill a real sentence/Master blank). */
  isSentenceSlot: boolean;
  /** 0-based blank/answer index on the black card (or Master sentence), or null when slot is not targeted this round. */
  sentenceIndex: number | null;
  style: HumorStyle | null;
  /** White card text for active slots; null for untested positions. */
  card: ZvrateneWhiteCard | null;
}

/**
 * Maps the 4 code positions onto the current round's active targets:
 * - When `activeTargets` is provided (Modded mode K1–K3), ONLY the targeted `pick` positions are active
 *   and every single active position maps 1:1 to a real blank on the black card (ZERO dead slots!).
 * - When `activeTargets` is omitted (legacy callers), falls back to slots 0..pickCount-1.
 */
export function computeRoundSlotAssignments(
  black: Pick<ZvrateneBlackCard, "text" | "pick">,
  draftSlots: readonly (HumorStyle | null)[],
  draftCards: readonly (ZvrateneWhiteCard | null)[],
  activeTargets?: readonly number[],
  isFinal = false,
): RoundSlotAssignment[] {
  if (isFinal) {
    return Array.from({ length: CODE_LEN }, (_, slotIndex) => {
      const style = draftSlots[slotIndex] ?? null;
      return {
        slotIndex,
        isSentenceSlot: true,
        sentenceIndex: slotIndex,
        style,
        card: style ? (draftCards[slotIndex] ?? null) : null,
      };
    });
  }
  const targets = activeTargets
    ? [...activeTargets].sort((a, b) => a - b)
    : Array.from({ length: blackCardPickCount(black) }, (_, i) => i);
  const targetRank = new Map<number, number>();
  targets.forEach((pos, idx) => targetRank.set(pos, idx));

  return Array.from({ length: CODE_LEN }, (_, slotIndex) => {
    const rank = targetRank.get(slotIndex);
    const isSentence = rank !== undefined && (activeTargets ? true : isSentenceAnswerSlot(black, slotIndex));
    const style = isSentence ? (draftSlots[slotIndex] ?? null) : null;
    return {
      slotIndex,
      isSentenceSlot: isSentence,
      sentenceIndex: isSentence ? (rank ?? slotIndex) : null,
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

/**
 * Returns true when the player can still purchase a paid ? clue in this game.
 * Enforces MAX_PAID_CLUES (max 1× per game); free 📡 SCANNER reveals are tracked separately.
 */
export function canUsePaidClue(
  paidCluesUsed: number,
  effectiveRevealed: readonly boolean[],
): boolean {
  if (paidCluesUsed >= MAX_PAID_CLUES) return false;
  for (let i = 0; i < CODE_LEN; i++) {
    if (!effectiveRevealed[i]) return true;
  }
  return false;
}

/**
 * Picks 1 random unrevealed slot index (0..3) for a paid ? clue while enforcing MAX_PAID_CLUES.
 * Returns null if the paid clue cap is reached or all 4 positions are already revealed.
 */
export function pickPaidClueSlot(
  paidCluesUsed: number,
  effectiveRevealed: readonly boolean[],
  rng: () => number = Math.random,
): number | null {
  if (!canUsePaidClue(paidCluesUsed, effectiveRevealed)) return null;
  return pickUnrevealedHintSlot(effectiveRevealed, rng);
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

function rollWhiteCardMod(rng: () => number): WhiteCardMod | undefined {
  const r = rng();
  if (r < MOD_PROB_SCANNER) return "scanner";
  if (r < MOD_PROB_SCANNER + MOD_PROB_CHAOS) return "chaos";
  if (r < MOD_PROB_SCANNER + MOD_PROB_CHAOS + MOD_PROB_OVERLOAD) return "overload";
  return undefined;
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
 * Deals a complete 4-round Zvrátené karty Modded Code Breaker show deterministically from rng:
 * - 4 unique black cards (3 clue rounds with pick 1/2/3 + 1 Final Round)
 * - 16 unique white cards arranged in 4 stacks (4 per arrow/humor style), ~25% with SCANNER / CHAOS / OVERLOAD mods
 * - 1 Master sentence for Round 4 golden slots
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

  // Build 16-card 4-stack pool (4× ←, 4× →, 4× ↑, 4× ↓) with ~25% deterministic Modded cards
  const stacks = {} as Record<HumorStyle, ZvrateneWhiteCard[]>;
  for (const st of HUMOR_STYLES) {
    const arr: ZvrateneWhiteCard[] = [];
    for (let k = 0; k < ZVRATENE_STACK_DEPTH; k++) {
      const baseCard = takeCard(st);
      const mod = rollWhiteCardMod(rng);
      arr.push(mod ? { ...baseCard, mod } : { ...baseCard });
    }
    stacks[st] = arr;
  }

  const masterSentence = pickFrom(ZVRATENE_ALL_MASTER_SENTENCES, rng);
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
  // ULT-105: negarantovaný náhodný extra kontraband (hodený až po existujúcich RNG volaniach).
  const extraKontra = rollBonusKontraChance(rng, Math.min(1, (gold ? ZVRATENE_GOLD_EXTRA_KONTRA_P : ZVRATENE_EXTRA_KONTRA_P) + liveContrabandBonus())) ?? undefined;

  return {
    gold,
    rounds,
    stacks,
    masterSentence,
    buzzerBonusX,
    dropsByHits,
    ...(extraKontra ? { extraKontra } : {}),
    ...(draws ? { draws } : {}),
  };
}

/**
 * Resolves a dealt Zvrátené karty Modded Code Breaker show given the player's encoded round picks (0..4 rounds).
 * - Clue rounds K1–K3: tests strictly `pickCount` (1..3) chosen positions, applies SCANNER / CHAOS / OVERLOAD,
 *   awards Peter Marcipán combo/mod bonuses & Lekárnik arrow diversity bonuses.
 * - Mandatory Round 4 (FINÁLNE KOLO): locks OVERLOAD slots as ✓, evaluates 4 golden slots of the Master veta,
 *   applies PAŤO resistance & Final Round payout, and triggers ZLATÝ BZUČIAK on 4/4 ✓.
 */
export function resolveZvrateneShow(
  show: ZvrateneShowDeal,
  picks: readonly number[],
): ZvrateneOutcome {
  const code = zvrateneSecretCode(show);
  const gain = show.gold ? 1.55 : 1;
  const playedCount = Math.min(picks.length, show.rounds.length);

  const scannerRevealedSlots: [boolean, boolean, boolean, boolean] = [false, false, false, false];
  const overloadLockedSlots: [boolean, boolean, boolean, boolean] = [false, false, false, false];
  const testedArrowsSet = new Set<HumorStyle>();
  let allFourBonusAwarded = false;

  const stackPtr: Record<HumorStyle, number> = { cierny: 0, absurd: 0, politika: 0, drzost: 0 };
  const takeFromStack = (st: HumorStyle): ZvrateneWhiteCard => {
    const arr = show.stacks[st];
    const card = arr[stackPtr[st] % arr.length];
    stackPtr[st] += 1;
    return card;
  };

  const results: ZvrateneRoundResult[] = [];
  let moodHits = 0;
  let hits = 0;
  let sumX = 0;
  let finalExact = 0;
  let finalMatches: FinalRoundMatches | null = null;
  let patoPowerPct = 100;
  let patoDeltaPct = 0;
  let chaosPatoDeltaPct = 0;
  let patoCodeTotalX = 0;
  let marcipanTotalX = 0;
  let marcipanModCards = 0;
  let marcipanComboRounds = 0;
  let lekarnikTotalX = 0;
  let cracked = false;

  let finalPlayedBySlot: (ZvrateneWhiteCard | null)[] = [null, null, null, null];
  let finalGuessStyles: (HumorStyle | null)[] = [null, null, null, null];

  for (let r = 0; r < playedCount; r++) {
    const deal = show.rounds[r];
    const pickCount = deal.isFinal ? CODE_LEN : blackCardPickCount(deal.black);
    const decoded = decodeZvrateneRoundSubmission(picks[r] ?? 0);
    const testedSlots = normalizeRoundSubmission(decoded, deal.isFinal, pickCount, code, overloadLockedSlots);

    const testedPositions: number[] = [];
    const guess: HumorStyle[] = [];
    const playedCards: ZvrateneWhiteCard[] = [];
    const playedCardsBySlot: (ZvrateneWhiteCard | null)[] = [null, null, null, null];

    for (let i = 0; i < CODE_LEN; i++) {
      const st = testedSlots[i];
      if (!st) continue;
      testedPositions.push(i);
      guess.push(st);
      const card = takeFromStack(st);
      playedCards.push(card);
      playedCardsBySlot[i] = card;
    }

    const answerCards = deal.isFinal
      ? playedCards
      : selectSentenceSlotCards(deal.black, playedCards).filter((c): c is ZvrateneWhiteCard => c !== null);

    // Primary stand-up offer based on the first played style
    const primaryStyle = guess[0] ?? HUMOR_STYLES[0];
    const offerIdx = HUMOR_STYLES.indexOf(primaryStyle);
    const offer = deal.hand[offerIdx >= 0 ? offerIdx : 0];
    const moodHit = answerCards.some((c) => c.style === deal.mood);
    const hit = moodHit || offer.wildcardLaugh;
    if (moodHit) moodHits++;
    if (hit) hits++;

    // Code Breaker evaluation: ✓ only when the symbol matches its position
    const { feedback, exactPositions, partialPositions, exactElsewhere } = evaluatePartialCodeBreakerGuess(
      code,
      testedSlots,
      playedCardsBySlot,
    );

    // ── Modded card triggers ──
    const scannerRevealed: number[] = [];
    const overloadLocked: number[] = [];
    const chaosEvents: ChaosEvent[] = [];
    let roundChaosX = 0;
    let roundModCount = 0;

    for (const pos of testedPositions) {
      const card = playedCardsBySlot[pos];
      if (!card?.mod) continue;
      roundModCount++;

      // 🃏 CHAOS risk/bonus vs PAŤO (does not grant ✓)
      if (card.mod === "chaos") {
        const h = deterministicHash(`${code.join("")}:${deal.black.id}:${r}:${pos}:${card.id}`);
        const isBonus = (h & 1) === 0;
        const delta = isBonus ? CHAOS_BONUS_PATO_DELTA : CHAOS_RISK_PATO_DELTA;
        const bonusX = isBonus ? round2(CHAOS_BONUS_MULT_X * gain) : 0;
        chaosPatoDeltaPct += delta;
        roundChaosX = round2(roundChaosX + bonusX);
        chaosEvents.push({
          slot: pos,
          cardId: card.id,
          outcome: isBonus ? "bonus" : "risk",
          patoDeltaPct: delta,
          bonusX,
        });
      }

      // 📡 SCANNER free reveal on hit (✓ or ◯) in clue rounds K1–K3
      if (!deal.isFinal && card.mod === "scanner") {
        const cardHit = exactPositions.includes(pos) || partialPositions.includes(pos);
        if (cardHit) {
          // Prefer slots neither revealed nor overload-locked, then any unrevealed slot
          const candidates: number[] = [];
          for (let i = 0; i < CODE_LEN; i++) {
            if (!scannerRevealedSlots[i] && !overloadLockedSlots[i]) candidates.push(i);
          }
          const fallback: number[] = [];
          for (let i = 0; i < CODE_LEN; i++) {
            if (!scannerRevealedSlots[i]) fallback.push(i);
          }
          const pool = candidates.length > 0 ? candidates : fallback;
          if (pool.length > 0) {
            const h = deterministicHash(`scan:${code.join("")}:${r}:${pos}:${card.id}`);
            const chosen = pool[h % pool.length];
            scannerRevealedSlots[chosen] = true;
            scannerRevealed.push(chosen);
          }
        }
      }
    }

    // ⚡ OVERLOAD: in clue rounds with pick 2–3 combo and ≥1 exact ✓, permanently lock all ✓ positions
    const hasOverload = playedCards.some((c) => c.mod === "overload");
    if (!deal.isFinal && pickCount >= 2 && hasOverload && exactPositions.length >= 1) {
      for (const pos of exactPositions) {
        if (!overloadLockedSlots[pos]) {
          overloadLockedSlots[pos] = true;
          overloadLocked.push(pos);
        }
      }
    }

    // ── 3 Non-conflicting Judge Bonuses ──
    // 1) Peter Marcipán: combos (pick 2–3 in K1–K3) + modded cards played
    const comboX = !deal.isFinal
      ? pickCount >= 3
        ? MARCIPAN_COMBO_PICK3_X
        : pickCount === 2
          ? MARCIPAN_COMBO_PICK2_X
          : 0
      : 0;
    if (!deal.isFinal && pickCount >= 2) marcipanComboRounds++;
    marcipanModCards += roundModCount;
    const marcipanX = round2((comboX + roundModCount * MARCIPAN_MOD_CARD_X) * gain);
    marcipanTotalX = round2(marcipanTotalX + marcipanX);

    // 2) Lekárnik: diversity bonus for newly tested unique arrows in K1–K3
    const newArrows: HumorStyle[] = [];
    let lekarnikRawX = 0;
    if (!deal.isFinal) {
      for (const st of guess) {
        if (!testedArrowsSet.has(st)) {
          testedArrowsSet.add(st);
          newArrows.push(st);
          lekarnikRawX += LEKARNIK_NEW_ARROW_X;
        }
      }
      if (!allFourBonusAwarded && testedArrowsSet.size === HUMOR_STYLES.length) {
        allFourBonusAwarded = true;
        lekarnikRawX += LEKARNIK_ALL4_BONUS_X;
      }
    }
    const lekarnikX = round2(lekarnikRawX * gain);
    lekarnikTotalX = round2(lekarnikTotalX + lekarnikX);

    // 3) PAŤO: code resistance & Final Round code payout
    let roundFinalMatches: FinalRoundMatches | null = null;
    let codeX = 0;

    if (deal.isFinal) {
      const fullGuess = testedSlots.map((s) => s ?? HUMOR_STYLES[0]);
      roundFinalMatches = evaluateFinalRoundMatches(code, fullGuess, playedCardsBySlot, overloadLockedSlots);
      finalMatches = roundFinalMatches;
      finalExact = roundFinalMatches.filter(Boolean).length;
      finalPlayedBySlot = playedCardsBySlot;
      finalGuessStyles = fullGuess;
      const basePato = PATO_POWER_BY_EXACT[finalExact];
      patoPowerPct = Math.max(5, Math.min(180, basePato + chaosPatoDeltaPct));
      patoDeltaPct = patoPowerPct - 100;
      codeX = round2(FINAL_CODE_PAY_X[finalExact] * gain);
      patoCodeTotalX = codeX;
      cracked = finalExact === CODE_LEN;
    } else {
      // Update live PAŤO resistance during clue rounds if CHAOS shifted it
      patoPowerPct = Math.max(5, Math.min(180, 100 + chaosPatoDeltaPct));
      patoDeltaPct = patoPowerPct - 100;
    }

    // Role-specific judge votes & reactions
    const patoVote = deal.isFinal ? finalExact >= 3 : feedback.exact >= 1;
    const marcipanVote = marcipanX > 0;
    const lekarnikVote = deal.isFinal ? testedArrowsSet.size >= 3 || finalExact >= 3 : newArrows.length > 0;
    const votes: readonly [boolean, boolean, boolean] = [patoVote, marcipanVote, lekarnikVote];

    const hLine = deterministicHash(`react:${deal.black.id}:${r}:${guess.join(",")}`);
    const patoLine = deal.isFinal && cracked
      ? ZVRATENE_JUDGES[0].goldLine
      : patoVote
        ? ZVRATENE_JUDGES[0].yesLines[hLine % ZVRATENE_JUDGES[0].yesLines.length]
        : ZVRATENE_JUDGES[0].noLines[hLine % ZVRATENE_JUDGES[0].noLines.length];
    const marcipanLine = deal.isFinal && cracked
      ? ZVRATENE_JUDGES[1].goldLine
      : marcipanVote
        ? ZVRATENE_JUDGES[1].yesLines[hLine % ZVRATENE_JUDGES[1].yesLines.length]
        : ZVRATENE_JUDGES[1].noLines[hLine % ZVRATENE_JUDGES[1].noLines.length];
    const lekarnikLine = deal.isFinal && cracked
      ? ZVRATENE_JUDGES[2].goldLine
      : lekarnikVote
        ? ZVRATENE_JUDGES[2].yesLines[hLine % ZVRATENE_JUDGES[2].yesLines.length]
        : ZVRATENE_JUDGES[2].noLines[hLine % ZVRATENE_JUDGES[2].noLines.length];

    const roundMultX = round2(offer.multX + marcipanX + lekarnikX + roundChaosX);
    sumX += roundMultX + codeX;

    results.push({
      round: r,
      isFinal: deal.isFinal,
      black: deal.black,
      mood: deal.mood,
      pickCount,
      testedSlots,
      testedPositions,
      guess,
      playedCards,
      playedCardsBySlot,
      answerCards,
      offer,
      votes,
      reactions: [patoLine, marcipanLine, lekarnikLine],
      hit,
      moodHit,
      multX: roundMultX,
      feedback,
      exactPositions,
      partialPositions,
      exactElsewhere,
      finalMatches: roundFinalMatches,
      codeX,
      modTriggers: {
        scannerRevealed,
        overloadLocked,
        chaosEvents,
      },
      judgeBonuses: {
        patoCodeX: codeX,
        marcipanX,
        lekarnikX,
        chaosX: roundChaosX,
        newArrows,
      },
    });
  }

  const goldenBuzzer = cracked;
  const buzzerBonusX = goldenBuzzer ? show.buzzerBonusX : 0;
  // ZERO artificial cap
  const totalX = round2(sumX + buzzerBonusX);
  const dropIdx = finalExact >= 4 ? 3 : finalExact === 3 ? 2 : finalExact === 2 ? 1 : 0;
  const baseDrop = show.dropsByHits[dropIdx];
  const extraKontra = totalX > 0 ? show.extraKontra : undefined;
  const mergedDrop = extraKontra ? mergeKontraDrops(baseDrop, extraKontra) : baseDrop;
  const kontraDrops: KontraDrop = {
    parts: { ...mergedDrop.parts },
    tokens: mergedDrop.tokens,
  };

  const masterSlots: MasterSentenceSlotState[] = Array.from({ length: CODE_LEN }, (_, idx) => ({
    index: idx,
    text: finalPlayedBySlot[idx]?.text ?? null,
    style: finalGuessStyles[idx] ?? null,
    golden: Boolean(finalMatches?.[idx]),
    lockedByOverload: overloadLockedSlots[idx],
  }));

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
    ...(extraKontra ? { extraKontra } : {}),
    code,
    scannerRevealedSlots,
    overloadLockedSlots,
    uniqueArrowsTested: [...testedArrowsSet],
    judgeSummary: {
      pato: {
        powerPct: patoPowerPct,
        deltaPct: patoDeltaPct,
        codeX: patoCodeTotalX,
        chaosDeltaPct: chaosPatoDeltaPct,
      },
      marcipan: {
        multX: marcipanTotalX,
        modCardsPlayed: marcipanModCards,
        comboRounds: marcipanComboRounds,
      },
      lekarnik: {
        multX: lekarnikTotalX,
        uniqueArrowsCount: testedArrowsSet.size,
        allFourBonus: allFourBonusAwarded,
      },
    },
    masterSentence: {
      sentence: show.masterSentence,
      slots: masterSlots,
      unlockedCount: finalExact,
      complete: cracked,
    },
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
