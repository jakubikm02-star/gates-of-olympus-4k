/**
 * "Dnes v automate": the short plain-language popover behind the Spektrum carton.
 * Pure: reads only the HUD snapshot (real game state), never changes it. One line per effect.
 */
import { COLORS, ROLE_MOOD, ROLE_OPPONENT, ROLE_SUPPORT, type SpectrumHud } from "./spectrum.ts";
import { formatMoney } from "./format.ts";
import { cashbackLabel } from "./cashback.ts";

/** What each colour does to the slot, without its name. Same facts as COLOR_TIP in spectrum.ts. */
export const COLOR_DOES: Readonly<Record<number, string>> = {
  0: "×2 a okolie +25 %, alebo sa pokrčí na 0×",
  1: "ostatné +35 %, alebo celá výhra do 1-FTTB",
  2: "hlásenie; dobrá: ZÁSAH s plechovkami 4KA TV",
  3: "zámok na spiny prehry, alebo tumble −30 %",
  4: "odpáli a vyplatí 2 najčastejšie symboly + tumble, alebo bar −n %",
  5: "okolie na 1 symbol, alebo blok bonusu",
  6: "zrkadlo na ďalšiu výhru, alebo výhra ×0,8",
};

/** Label printed on the carton under each can. Full names are in the popover. */
export const COLOR_SHORT: Readonly<Record<number, string>> = {
  0: "REKLAM.",
  1: "PRÍPL.",
  2: "UPOM.",
  3: "SIGNÁL",
  4: "ČAKAČ.",
  5: "SOLID.",
  6: "VERN.",
};

const ROLE_HOW: Readonly<Record<string, string>> = {
  [ROLE_MOOD]: "padá najčastejšie",
  [ROLE_SUPPORT]: "padá občas",
  [ROLE_OPPONENT]: "padá zriedka",
};

const WEATHER_DOES = [
  "farby dnes hýbu výhrou slabšie",
  "farby hýbu výhrou normálne",
  "farby občas hýbu výhrou silnejšie, do plusu aj do mínusu",
];

function fmtX(n: number): string {
  const t = Math.round(n * 10) / 10;
  return Number.isInteger(t) ? String(t) : t.toFixed(1).replace(".", ",");
}

/** 1 spin, 2–4 spiny, 5+ spinov. */
export function spinsSk(n: number): string {
  const k = Math.max(0, Math.floor(n));
  if (k === 1) return "1 spin";
  if (k >= 2 && k <= 4) return `${k} spiny`;
  return `${k} spinov`;
}

export interface SummaryLine {
  key: string;
  /** Colour dot, when the line is a colour. */
  hex?: string;
  /** Bold lead (name). */
  lead: string;
  text: string;
}

/** What the last combo did, kept for the popover after the banner is gone. */
export interface LastCombo {
  name: string;
  text: string;
  good: boolean;
}

export interface SpektrumSummary {
  title: string;
  lines: SummaryLine[];
  kicker: string;
  foot: string;
  /** What the countdowns on the carton count (always shown). */
  legend: string;
  last: LastCombo | null;
}

export interface TimerChip {
  key: string;
  /** What is counting, plain Slovak, short enough for a chip. */
  label: string;
  /** Spins left; null = a flag without a countdown. */
  spins: number | null;
  tone: "lock" | "fttb" | "pause" | "flag";
  /** Full sentence for the popover / title. */
  hint: string;
}

/** Every active timer / waiting effect of the carton, named. The chips under the carton and the popover read this. */
export function timerChips(hud: SpectrumHud): TimerChip[] {
  const out: TimerChip[] = [];
  if (hud.lock && hud.lock.spins > 0) {
    out.push({
      key: "lock",
      label: `Zámok ×${fmtX(hud.lock.val)}`,
      spins: hud.lock.spins,
      tone: "lock",
      hint: `Zámok plechovky ×${fmtX(hud.lock.val)}: ešte ${spinsSk(hud.lock.spins)} sa pripočíta ku každej výhre.`,
    });
  }
  if (hud.fttb > 0) {
    out.push({
      key: "fttb",
      label: "2–4 FTTB ×2 šanca",
      spins: hud.fttb,
      tone: "fttb",
      hint: `2-FTTB, 3-FTTB a 4-FTTB: dvojnásobná šanca na lístok ešte ${spinsSk(hud.fttb)}. 1-FTTB ostáva bez zmeny.`,
    });
  }
  if (hud.comboWait > 0) {
    out.push({
      key: "pause",
      label: "Pauza kombá",
      spins: hud.comboWait,
      tone: "pause",
      hint: `Pauza kombá: ešte ${spinsSk(hud.comboWait)} sa nespustí kombo zo svietiacej farby z minulého spinu. Kombo z farieb na jednej ploche ide vždy.`,
    });
  }
  if ((hud.mirror ?? 0) > 0) {
    out.push({ key: "mirror", label: `Zrkadlo +${fmtX(hud.mirror)}`, spins: null, tone: "flag", hint: "ZRKADLO čaká na najbližšiu výhru." });
  }
  if (hud.yellowArm) {
    out.push({ key: "yellow", label: "ZÁSAH: 4KA TV plechovky", spins: null, tone: "flag", hint: "Najbližší ZÁSAH bude mať plechovky ako 4KA TV." });
  }
  if (hud.bonusBlock) {
    out.push({ key: "block", label: "Blok bonusu", spins: null, tone: "flag", hint: "Najbližší spin nespustí 4KA TV." });
  }
  return out;
}

export function spektrumSummary(hud: SpectrumHud, last: LastCombo | null = null): SpektrumSummary {
  const lines: SummaryLine[] = [];
  for (const r of hud.roles) {
    const c = COLORS[r.id];
    if (!c) continue;
    const left = hud.lit[r.id] ?? 0;
    const how = ROLE_HOW[r.role] ?? "";
    const when = left > 0 ? `Svieti ešte ${spinsSk(left)}.` : "Teraz nesvieti.";
    lines.push({
      key: `c${r.id}`,
      hex: c.hex,
      lead: c.name,
      text: `${COLOR_DOES[r.id] ?? ""}${how ? ` (${how})` : ""}. ${when}`,
    });
  }
  const wi = Math.min(2, Math.max(0, hud.weather | 0));
  lines.push({ key: "w", lead: `Počasie ${hud.weatherLabel || "Bežný"}:`, text: `${WEATHER_DOES[wi]}.` });
  if (hud.fttb > 0) lines.push({ key: "f", lead: "2–4 FTTB", text: `2-FTTB, 3-FTTB a 4-FTTB: dvojnásobná šanca ešte ${spinsSk(hud.fttb)}. 1-FTTB bez zmeny.` });
  if (hud.comboWait > 0) {
    lines.push({ key: "pz", lead: "Pauza kombá", text: `ešte ${spinsSk(hud.comboWait)}: svietiaca farba z minulého spinu zatiaľ nespustí kombo.` });
  }
  if (hud.cashback > 0) {
    lines.push({ key: "cb", lead: `Cashback ${cashbackLabel(hud.cashback)}`, text: "čaká na najbližší Cashback bonus (KONTROLA, Ž-BOX alebo KOLESO)." });
  }
  if (hud.lock && hud.lock.spins > 0) lines.push({ key: "l", lead: `Zámok ×${fmtX(hud.lock.val)}`, text: `drží ešte ${spinsSk(hud.lock.spins)}, pripočíta sa ku každej výhre.` });
  if (hud.yellowArm) lines.push({ key: "y", lead: "4KA TV plechovky", text: "najbližší ZÁSAH bude mať plechovky ako bonus." });
  if (hud.bonusBlock) lines.push({ key: "b", lead: "Blok bonusu", text: "najbližší spin nespustí 4KA TV." });
  const store = (hud.carry ?? 0) + (hud.mirror ?? 0);
  if (store > 0) lines.push({ key: "k", lead: `Prenos +${fmtX(store)}`, text: "ZRKADLO čaká na najbližšiu výhru." });
  if (hud.pending > 0) lines.push({ key: "p", lead: "Odložené", text: `${formatMoney(hud.pending)} z PRÍPLATKU čaká na 1-FTTB.` });
  return {
    title: "DNES V AUTOMATE",
    kicker: "Čo ti automat dnes namiešal",
    lines,
    foot: "Len v základnej hre. 2 farby = REAKCIA, rovnaké = FÚZIA, opačné = SKRAT, 3 farby = ŽIVÁ VODA.",
    legend: "Číslo „sp“ pod plechovkou = koľko spinov farba ešte svieti. Kým svieti, môže sa spojiť s ďalšou farbou.",
    last,
  };
}
