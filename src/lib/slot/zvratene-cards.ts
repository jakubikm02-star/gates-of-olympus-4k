/**
 * Authentic Slovak Zvrátené karty deck curated from /workspace/zvratene-karty-apk (CAH SK + SK Expanzia 2025/2026)
 * for the "Zvrátené karty: Talent show · Modded Code Breaker" Cashback minigame.
 */

export type HumorStyle = "cierny" | "absurd" | "politika" | "drzost";

export const HUMOR_STYLES: readonly HumorStyle[] = ["cierny", "absurd", "politika", "drzost"] as const;

export type CodeSymbolGlyph = "●" | "▲" | "◆" | "★";

export const HUMOR_STYLE_META: Record<
  HumorStyle,
  {
    label: string;
    short: string;
    badge: string;
    symbol: CodeSymbolGlyph;
    symbolName: string;
    /** Alias for symbol (kept for compatibility). */
    arrow: CodeSymbolGlyph;
    accent: string;
    judgeAsk: string;
  }
> = {
  cierny: {
    label: "Čierny humor",
    short: "Čierny",
    badge: "💀",
    symbol: "●",
    symbolName: "Kruh",
    arrow: "●",
    accent: "#ff4757",
    judgeAsk: "Porota chce čierny humor",
  },
  absurd: {
    label: "Absurdita",
    short: "Absurd",
    badge: "🤡",
    symbol: "▲",
    symbolName: "Trojuholník",
    arrow: "▲",
    accent: "#18dcff",
    judgeAsk: "Porota chce čistú absurditu",
  },
  politika: {
    label: "Politika & SK",
    short: "SK realita",
    badge: "🏛️",
    symbol: "◆",
    symbolName: "Kosoštvorec",
    arrow: "◆",
    accent: "#2ed573",
    judgeAsk: "Porota chce slovenskú realitu",
  },
  drzost: {
    label: "Drzosť",
    short: "Drzosť",
    badge: "🔥",
    symbol: "★",
    symbolName: "Hviezda",
    arrow: "★",
    accent: "#ffd32a",
    judgeAsk: "Porota chce maximálnu drzosť",
  },
};

export type WhiteCardMod = "scanner" | "chaos" | "overload";

export interface WhiteCardModMeta {
  id: WhiteCardMod;
  icon: string;
  name: string;
  shortDesc: string;
  fullDesc: string;
  accent: string;
}

export const WHITE_CARD_MOD_META: Record<WhiteCardMod, WhiteCardModMeta> = {
  scanner: {
    id: "scanner",
    icon: "📡",
    name: "SCANNER",
    shortDesc: "Hit odhalí 1 pozíciu",
    fullDesc: "Rare mod: pri hite (✓ alebo ◯) zadarmo odhalí 1 presnú neodhalenú pozíciu symbolu v FINÁLNOM KOLE.",
    accent: "#38bdf8",
  },
  chaos: {
    id: "chaos",
    icon: "🃏",
    name: "CHAOS",
    shortDesc: "Risk/bonus · ±PAŤO",
    fullDesc: "Prináša risk alebo bonus proti PAŤOvi. Presný zásah ✓ sa počíta len vtedy, keď symbol na pozícii naozaj sedí.",
    accent: "#e879f9",
  },
  overload: {
    id: "overload",
    icon: "⚡",
    name: "OVERLOAD",
    shortDesc: "Pick 2–3 zamkne ✓",
    fullDesc: "V kole s 2–3 odpoveďami pri aspoň 1× ✓ natrvalo zamkne správne trafené pozície až do 4. finálneho kola.",
    accent: "#4ade80",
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
  /** Optional Modded-mode card modifier (~25% of the dealt 16-card pool). */
  mod?: WhiteCardMod;
}

export interface ZvrateneMasterSentence {
  id: string;
  title: string;
  /** 5 text segments surrounding 4 golden slots (unlocked by ✓ in FINÁLNE KOLO). */
  segments: readonly [string, string, string, string, string];
}

export const ZVRATENE_MASTER_SENTENCES: readonly ZvrateneMasterSentence[] = [
  {
    id: "ms0",
    title: "FINÁLE TALENT SHOW",
    segments: [
      "V živom prenose Talent Show ",
      " šokoval porotu tým, že vytiahol ",
      ", spojil to s ",
      " a celé štúdio vybuchlo kvôli ",
      "!",
    ],
  },
  {
    id: "ms1",
    title: "SLOVENSKÝ REKORD",
    segments: [
      "Nová vláda schválila zákon, podľa ktorého ",
      " nahradí ",
      ", pričom každý občan dostane zadarmo ",
      " a ako bonus aj ",
      ".",
    ],
  },
  {
    id: "ms2",
    title: "ZÁSAH V PARKIZME",
    segments: [
      "O tretej ráno na sídlisku zastavil ",
      ", z kufra vyložil ",
      ", zaplatil za to cez ",
      " a nakoniec všetkých poslal riešiť ",
      ".",
    ],
  },
  {
    id: "ms3",
    title: "RECEPT Z DR. MAX BET",
    segments: [
      "Lekárnik na nočnej predpísal ",
      " v kombinácii s ",
      ", upozornil na vedľajší účinok ",
      " a na bloček pribalil ",
      ".",
    ],
  },
  {
    id: "ms4",
    title: "PRIME-TIME ŠKANDÁL",
    segments: [
      "Peter Marcipán zastavil vysielanie, lebo ",
      " zjedol ",
      " rovno pred ",
      " a režisér do toho pustil ",
      ".",
    ],
  },
  {
    id: "ms5",
    title: "KRÁĽ ULICE",
    segments: [
      "PAŤO dal dole okuliare, keď zbadal ",
      ", na beat prihodil ",
      ", rozbil celý blok cez ",
      " a zakončil to ako ",
      "!",
    ],
  },
  {
    id: "ms6",
    title: "NOČNÁ SMENA",
    segments: [
      "Na firemnom večierku sa stratil ",
      ", v kuchynke našli iba ",
      ", šéf to celé zvalil na ",
      " a účtovníčka odniesla ",
      ".",
    ],
  },
  {
    id: "ms7",
    title: "EXEKÚTOR NA DVORE",
    segments: [
      "Keď zazvonil exekútor, na stole ležal ",
      ", v práčke sa točil ",
      ", sused z balkóna kričal na ",
      " a pes medzitým zakopal ",
      ".",
    ],
  },
  {
    id: "ms8",
    title: "ZLATÝ BZUČIAK",
    segments: [
      "Aby si získal Zlatý bzučiak, musíš zmiešať ",
      ", pridať štipku ",
      ", prežiť bez ujmy ",
      " a porote naservírovať ",
      "!",
    ],
  },
  {
    id: "ms9",
    title: "BRATISLAVSKÁ KOLÓNA",
    segments: [
      "V rannej zápche na Prístavnom moste zablokoval pruh ",
      ", z okienka mával ",
      ", dopravný servis hlásil ",
      " a všetci skončili pri ",
      ".",
    ],
  },
];

import DECK from "./zvratene-deck.json" with { type: "json" };

const BLANK_RE = /_{3,}/g;

/** Counts how many sentence slots a black card actually has (1..3).
 * When the black card contains _____ blanks, the exact blank count governs (never over-filling beyond blanks).
 * For question cards without blanks, explicit pick metadata (clamped 1..3) governs. */
export function blackCardPickCount(black: Pick<ZvrateneBlackCard, "text" | "pick">): number {
  const blanks = (black.text.match(BLANK_RE) ?? []).length;
  if (blanks > 0) return Math.max(1, Math.min(3, blanks));
  return Math.max(1, Math.min(3, black.pick || 1));
}

/** Returns true ONLY if slot index `slotIndex` fills a real blank/answer on this black card (0 .. pickCount-1). */
export function isSentenceAnswerSlot(black: Pick<ZvrateneBlackCard, "text" | "pick">, slotIndex: number): boolean {
  return slotIndex >= 0 && slotIndex < blackCardPickCount(black);
}

/** Slices a list of white cards strictly to the black card's real answer slots (1..3), never overflowing into extra cards. */
export function selectSentenceSlotCards(
  black: Pick<ZvrateneBlackCard, "text" | "pick">,
  whites: readonly (ZvrateneWhiteCard | null | undefined)[],
): (ZvrateneWhiteCard | null)[] {
  const count = blackCardPickCount(black);
  return Array.from({ length: count }, (_, i) => whites[i] ?? null);
}

type RawDeck = { b: [string, number][]; w: [string, number][] };
const RAW = DECK as unknown as RawDeck;
const STYLE_BY_INDEX: readonly HumorStyle[] = ["cierny", "absurd", "politika", "drzost"];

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
  roleBadge: string;
  yesLines: readonly string[];
  noLines: readonly string[];
  goldLine: string;
}

export const ZVRATENE_JUDGES: readonly JudgeDef[] = [
  {
    id: "pato",
    name: "PAŤO",
    role: "Odpor kódu",
    roleBadge: "🛡️ Odpor kódu",
    yesLines: [
      "Jebem na to, brácho, toto je piča dobrý! ÁNO, kurva!",
      "Kurva, toto je bomba z bloku! Dávam ÁNO, kokot!",
      "Do piče, takýto punchline som naposledy počul na sídlisku o tretej ráno.",
      "Áno, kurva! Okuliare dole, lebo to jebe viac jak moja bunda.",
    ],
    noLines: [
      "Kurva, brácho, to bolo slabšie jak Wi-Fi v pajzli.",
      "Nie, piča. Ani na lokálke by takú sračku nepustili.",
      "Toto neni rap, kokot, toto je jebnuté hlásenie z obecného rozhlasu.",
      "X, kokot! Choď si to do piče ešte pocvičiť pred zrkadlom v Tescu.",
    ],
    goldLine: "ZLATÝ BZUČIAK, KURVA! Ideš rovno na vrchol, brácho, do piče!",
  },
  {
    id: "marcipan",
    name: "Peter Marcipán",
    role: "Kombo & Mod ×",
    roleBadge: "✨ Kombo & Mod ×",
    yesLines: [
      "Modovaná karta v prime-time! Pridávam násobiteľ!",
      "Bravó, kombo jak z Mlynskej doliny — extra ×!",
      "Štúdio šalie, modifikátory fungujú naplno!",
    ],
    noLines: [
      "Bez mod karty či komba je to len repríza.",
      "Skús zahrať 📡 / 🃏 / ⚡ alebo 2–3× kombo pre extra ×!",
      "Réžia čaká na poriadny modovaný ťah.",
    ],
    goldLine: "MASTER VETA A ZLATÝ BZUČIAK! Najväčšie kombo večera!",
  },
  {
    id: "lekarnik",
    name: "Lekárnik",
    role: "Diverzita symbolov",
    roleBadge: "🧪 Diverzita symbolov",
    yesLines: [
      "Nový symbol v teste! Čisté spektrum, pridávam bonus!",
      "Pestré dávkovanie symbolov — presne podľa predpisu!",
      "Výborná diverzita, telo aj kód reagujú na miligram!",
    ],
    noLines: [
      "Rovnaký symbol sme už testovali — skús iný tvar!",
      "Bez nového symbolu len základná dávka.",
      "Pre bonus diverzity prestriedaj ● ▲ ◆ ★!",
    ],
    goldLine: "ZLATÝ PREDPIS! Master veta sedí na miligram!",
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
