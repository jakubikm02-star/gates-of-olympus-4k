/**
 * Authentic Slovak Zvrátené karty deck curated from /workspace/zvratene-karty-apk (CAH SK + SK Expanzia 2025/2026)
 * for the "Zvrátené karty: Talent show" Cashback minigame.
 */

export type HumorStyle = "cierny" | "absurd" | "politika" | "drzost";

export const HUMOR_STYLES: readonly HumorStyle[] = ["cierny", "absurd", "politika", "drzost"] as const;

export const HUMOR_STYLE_META: Record<
  HumorStyle,
  { label: string; short: string; badge: string; arrow: "←" | "→" | "↑" | "↓"; accent: string; judgeAsk: string }
> = {
  cierny: {
    label: "Čierny humor",
    short: "Čierny",
    badge: "💀",
    arrow: "←",
    accent: "#c084fc",
    judgeAsk: "Porota chce čierny humor",
  },
  absurd: {
    label: "Absurdita",
    short: "Absurd",
    badge: "🤡",
    arrow: "→",
    accent: "#38bdf8",
    judgeAsk: "Porota chce čistú absurditu",
  },
  politika: {
    label: "Politika & SK",
    short: "SK realita",
    badge: "🏛️",
    arrow: "↑",
    accent: "#f59e0b",
    judgeAsk: "Porota chce slovenskú realitu",
  },
  drzost: {
    label: "Drzosť",
    short: "Drzosť",
    badge: "🔥",
    arrow: "↓",
    accent: "#fb7185",
    judgeAsk: "Porota chce maximálnu drzosť",
  },
};

export interface ZvrateneBlackCard {
  id: string;
  text: string;
  kind: "blank" | "question";
  /** Number of answers required on the printed black card (1, 2, or 3). */
  pick: number;
}

export interface ZvrateneWhiteCard {
  id: string;
  text: string;
  style: HumorStyle;
}

import DECK from "./zvratene-deck.json" with { type: "json" };

const BLANK_RE = /_{3,}/g;

/** Counts how many sentence slots a black card actually has (1..3).
 * When the black card contains _____ blanks, the exact blank count governs (never over-filling beyond blanks).
 * For question cards without blanks, explicit pick metadata (clamped 1..3) governs. */
export function blackCardPickCount(black: Pick<ZvrateneBlackCard, "text" | "pick">): number {
  const blanks = (black.text.match(BLANK_RE) ?? []).length;
  if (blanks > 0) return Math.min(3, blanks);
  const declared = typeof black.pick === "number" && Number.isFinite(black.pick) ? Math.floor(black.pick) : 1;
  return Math.max(1, Math.min(3, declared));
}

/** True ONLY for Code Breaker slot indices that correspond to a sentence slot on the black card. */
export function isSentenceAnswerSlot(
  black: Pick<ZvrateneBlackCard, "text" | "pick">,
  slotIndex: number,
): boolean {
  return Number.isInteger(slotIndex) && slotIndex >= 0 && slotIndex < blackCardPickCount(black);
}

/** Strictly extracts ONLY the cards placed into sentence slots (0 .. pickCount-1); ignores extra Code Breaker slots. */
export function selectSentenceSlotCards<T>(
  black: Pick<ZvrateneBlackCard, "text" | "pick">,
  slotCards: readonly (T | null | undefined)[],
): (T | null)[] {
  const count = blackCardPickCount(black);
  return Array.from({ length: count }, (_, i) => slotCards[i] ?? null);
}

/**
 * FULL authentic deck (generated from /workspace/zvratene-karty-apk: CAH SK base + SK Expanzia 2025/2026
 * from web/src/data/cards.ts, admin overrides/additions from offline/data/card-overrides.json and
 * community cards from offline/data/community-cards.json; deduplicated). Styles assigned by keywords,
 * unmatched cards spread to keep the 4 judge moods balanced.
 */
const STYLE_BY_INDEX: readonly HumorStyle[] = ["cierny", "absurd", "politika", "drzost"];
const RAW = DECK as { b: [string, number][]; w: [string, number][] };

export const ZVRATENE_BLACK_CARDS: readonly ZvrateneBlackCard[] = RAW.b.map(([text, pick], i) => {
  const blanks = (text.match(BLANK_RE) ?? []).length;
  const req = Math.max(1, Math.min(4, Math.max(blanks, pick || 1)));
  return {
    id: "b" + i,
    text,
    kind: blanks > 0 ? "blank" : "question",
    pick: req,
  };
});

export const ZVRATENE_WHITE_CARDS: readonly ZvrateneWhiteCard[] = RAW.w.map(([text, st], i) => ({
  id: "w" + i,
  text,
  style: STYLE_BY_INDEX[st] ?? "absurd",
}));

export type JudgeId = "pato" | "marcipan" | "lekarnik";

export interface JudgeDef {
  id: JudgeId;
  name: string;
  role: string;
  yesLines: readonly string[];
  noLines: readonly string[];
  goldLine: string;
}

export const ZVRATENE_JUDGES: readonly JudgeDef[] = [
  {
    id: "pato",
    name: "PAŤO",
    role: "Kráľ ulice · Porotca",
    yesLines: [
      "Jóóó, to je flow, brácho! Áno jak sviňa!",
      "Toto je bomba z bloku, dávam ÁNO a ešte aj respekt!",
      "Takýto punchline som naposledy počul na sídlisku o tretej ráno.",
      "Áno! Okuliare dole, lebo to svieti viac jak moja bunda.",
    ],
    noLines: [
      "Brácho, to bolo slabšie jak Wi-Fi v pajzli.",
      "Ne-ne-ne. Ani na lokálke by to nepustili.",
      "Toto neni rap, toto je hlásenie z obecného rozhlasu.",
      "X! Choď si to ešte pocvičiť pred zrkadlom v Tescu.",
    ],
    goldLine: "ZLATÝ BZUČIAK, BRÁCHO! Kód prelomený, môj odpor je na nule!",
  },
  {
    id: "marcipan",
    name: "Peter Marcipán",
    role: "TV Legenda",
    yesLines: ["Bravó, publikum šalie!", "To je čistý prime-time!", "Mlynská dolina tlieska!"],
    noLines: ["Toto vystrihneme z vysielania.", "Réžia, pustite reklamu!", "Bzučiak! Studené jak štúdio."],
    goldLine: "KÓD PRELOMENÝ A ZLATÝ BZUČIAK! Šou roka!",
  },
  {
    id: "lekarnik",
    name: "Lekárnik",
    role: "DR. MAX BET",
    yesLines: ["Na toto netreba ani predpis.", "Silnejší efekt než Jebalgin!", "Dávkovanie presne do žily."],
    noLines: ["Na taký vtip máme len Paralen.", "Slabá dávka, skúste silnejšie.", "Toto nezaberá, ďalší pacient."],
    goldLine: "ZLATÝ PREDPIS! Kód sedí na miligram!",
  },
];

function cleanInlineAnswer(whiteText: string, preceding: string): string {
  const clean = whiteText.replace(/\.+$/, "");
  if (preceding.trim().length > 0 && !/[.!?:"„]\s*$/.test(preceding)) {
    return clean.charAt(0).toLowerCase() + clean.slice(1);
  }
  return clean;
}

export interface JokeSegment {
  kind: "text" | "answer" | "blank";
  text: string;
  index?: number;
}

export interface FormattedJokeParts {
  isBlank: boolean;
  requiredAnswers: number;
  segments: JokeSegment[];
  answers: (string | null)[];
}

/**
 * Formats a Black Card with 0, 1, 2, or 3 White Card answers filled live into every _____ blank
 * (or cleanly listed as 1. / 2. odpoveď beneath a question card).
 */
export function formatCompletedJokeParts(
  black: ZvrateneBlackCard,
  whites: readonly (ZvrateneWhiteCard | null | undefined)[],
): FormattedJokeParts {
  const requiredAnswers = blackCardPickCount(black);
  const slotWhites = selectSentenceSlotCards(black, whites);
  const parts = black.text.split(BLANK_RE);
  if (parts.length > 1) {
    const segments: JokeSegment[] = [];
    const answers: (string | null)[] = [];
    const blankCount = Math.min(requiredAnswers, parts.length - 1);
    for (let i = 0; i < parts.length; i++) {
      if (parts[i]) segments.push({ kind: "text", text: parts[i] });
      if (i < blankCount) {
        const w = slotWhites[i];
        if (w) {
          const inserted = cleanInlineAnswer(w.text, parts[i]);
          segments.push({ kind: "answer", text: inserted, index: i });
          answers.push(inserted);
        } else {
          segments.push({ kind: "blank", text: blankCount > 1 ? `${i + 1}. odpoveď` : "odpoveď", index: i });
          answers.push(null);
        }
      }
    }
    return { isBlank: true, requiredAnswers, segments, answers };
  }

  const answers = slotWhites.map((w) => w?.text ?? null);
  return {
    isBlank: false,
    requiredAnswers,
    segments: [{ kind: "text", text: black.text }],
    answers,
  };
}

/**
 * Legacy-compatible single/multi-card joke formatter.
 */
export function formatCompletedJoke(
  black: ZvrateneBlackCard,
  white: ZvrateneWhiteCard | readonly ZvrateneWhiteCard[],
): { before: string; inserted: string; after: string; isBlank: boolean; parts: FormattedJokeParts } {
  const list = Array.isArray(white) ? white : [white];
  const parts = formatCompletedJokeParts(black, list);
  if (parts.isBlank) {
    const firstAnsIdx = parts.segments.findIndex((s) => s.kind === "answer");
    const before = firstAnsIdx > 0 ? parts.segments.slice(0, firstAnsIdx).map((s) => s.text).join("") : "";
    const inserted = firstAnsIdx >= 0 ? parts.segments[firstAnsIdx].text : "";
    const after = firstAnsIdx >= 0 ? parts.segments.slice(firstAnsIdx + 1).map((s) => s.text).join("") : "";
    return { before, inserted, after, isBlank: true, parts };
  }
  const joined = parts.answers.filter((a): a is string => Boolean(a)).join(" · ");
  return { before: black.text, inserted: joined, after: "", isBlank: false, parts };
}
