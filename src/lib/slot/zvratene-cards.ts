/**
 * Authentic Slovak Zvrátené karty deck curated from /workspace/zvratene-karty-apk (CAH SK + SK Expanzia 2025/2026)
 * for the "Zvrátené karty: Talent show" Cashback minigame.
 */

export type HumorStyle = "cierny" | "absurd" | "politika" | "drzost";

export const HUMOR_STYLES: readonly HumorStyle[] = ["cierny", "absurd", "politika", "drzost"] as const;

export const HUMOR_STYLE_META: Record<
  HumorStyle,
  { label: string; short: string; badge: string; accent: string; judgeAsk: string }
> = {
  cierny: {
    label: "Čierny humor",
    short: "Čierny",
    badge: "💀",
    accent: "#c084fc",
    judgeAsk: "Porota chce čierny humor",
  },
  absurd: {
    label: "Absurdita",
    short: "Absurd",
    badge: "🤡",
    accent: "#38bdf8",
    judgeAsk: "Porota chce čistú absurditu",
  },
  politika: {
    label: "Politika & SK",
    short: "SK realita",
    badge: "🏛️",
    accent: "#f59e0b",
    judgeAsk: "Porota chce slovenskú realitu",
  },
  drzost: {
    label: "Drzosť",
    short: "Drzosť",
    badge: "🔥",
    accent: "#fb7185",
    judgeAsk: "Porota chce maximálnu drzosť",
  },
};

export interface ZvrateneBlackCard {
  id: string;
  text: string;
  kind: "blank" | "question";
  /** Number of blanks on the printed card (multi-blank cards get the answer in the first blank). */
  pick?: number;
}

export interface ZvrateneWhiteCard {
  id: string;
  text: string;
  style: HumorStyle;
}

import DECK from "./zvratene-deck.json" with { type: "json" };

/**
 * FULL authentic deck (generated from /workspace/zvratene-karty-apk: CAH SK base + SK Expanzia 2025/2026
 * from web/src/data/cards.ts, admin overrides/additions from offline/data/card-overrides.json and
 * community cards from offline/data/community-cards.json; deduplicated). Styles assigned by keywords,
 * unmatched cards spread to keep the 4 judge moods balanced.
 */
const STYLE_BY_INDEX: readonly HumorStyle[] = ["cierny", "absurd", "politika", "drzost"];
const RAW = DECK as { b: [string, number][]; w: [string, number][] };

export const ZVRATENE_BLACK_CARDS: readonly ZvrateneBlackCard[] = RAW.b.map(([text, pick], i) => ({
  id: "b" + i,
  text,
  kind: text.includes("_____") ? "blank" : "question",
  pick,
}));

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
    goldLine: "ZLATÝ BZUČIAK, BRÁCHO! Rytmus ulice hovorí jasne – ideš rovno na vrchol!",
  },
  {
    id: "marcipan",
    name: "Peter Marcipán",
    role: "TV Legenda",
    yesLines: ["Bravó, publikum šalie!", "To je čistý prime-time!", "Mlynská dolina tlieska!"],
    noLines: ["Toto vystrihneme z vysielania.", "Réžia, pustite reklamu!", "Bzučiak! Studené jak štúdio."],
    goldLine: "TRIKRÁT ÁNO A ZLATÝ BZUČIAK! Šou roka!",
  },
  {
    id: "lekarnik",
    name: "Lekárnik",
    role: "DR. MAX BET",
    yesLines: ["Na toto netreba ani predpis.", "Silnejší efekt než Jebalgin!", "Dávkovanie presne do žily."],
    noLines: ["Na taký vtip máme len Paralen.", "Slabá dávka, skúste silnejšie.", "Toto nezaberá, ďalší pacient."],
    goldLine: "ZLATÝ PREDPIS! Výdaj bez čakania!",
  },
];

/**
 * Formats a completed Black + White card joke so the UI can highlight the inserted punchline
 * directly inside the _____ blank, or cleanly below a question black card.
 */
export function formatCompletedJoke(
  black: ZvrateneBlackCard,
  white: ZvrateneWhiteCard,
): { before: string; inserted: string; after: string; isBlank: boolean } {
  const idx = black.text.indexOf("_____");
  if (idx >= 0) {
    const before = black.text.slice(0, idx);
    const after = black.text.slice(idx + 5).split("_____").join("…");
    // Strip trailing period when slotted mid-sentence (or before punctuation)
    const clean = white.text.replace(/\.+$/, "");
    const inserted = before.trim().length > 0 && !/[.!?:"„]\s*$/.test(before)
      ? clean.charAt(0).toLowerCase() + clean.slice(1)
      : clean;
    return { before, inserted, after, isBlank: true };
  }
  return { before: black.text, inserted: white.text, after: "", isBlank: false };
}
