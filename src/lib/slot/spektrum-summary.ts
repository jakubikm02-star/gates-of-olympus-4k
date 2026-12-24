/**
 * "Dnes v automate": the short plain-language popover behind the Spektrum carton.
 * Pure: reads only the HUD snapshot (real game state), never changes it. One line per effect.
 */
import { COLORS, ECHO_FRAC, ECHO_NAME, ROLE_MOOD, ROLE_OPPONENT, ROLE_SUPPORT, type SpectrumHud } from "./spectrum.ts";
import { formatMoney } from "./format.ts";
import { deckTier } from "./deck.ts";
import { getDeck } from "./deck-store.ts";
import { tierPotLabel } from "./tier-pots.ts";
import { ticketLabel } from "./ticket-names.ts";
import { cashbackLabel } from "./cashback.ts";
import { CAN_FACES, SPEKTRUM_RULES, type FaceText } from "./spektrum-faces.ts";

/** What each colour does to the slot, without its name. Same facts as COLOR_TIP in spectrum.ts. */
export const COLOR_DOES: Readonly<Record<number, string>> = {
  0: "×2 a okolie +25 %, alebo sa pokrčí na 0×",
  1: "ostatné +35 %, alebo celá výhra do najmenšieho potu",
  2: "hlásenie; dobrá: ZÁSAH s plechovkami 4KA TV",
  3: "zámok na náhodný počet spinov, alebo tumble −30 %",
  4: "odpáli a vyplatí 2 najčastejšie symboly + tumble, alebo bar −n %",
  5: "okolie na 1 symbol, alebo blok bonusu",
  6: "ZRKADLO: +35 % plechovky k ďalšej výhre, alebo výhra ×0,8",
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
  const t = Math.round(n * 100) / 100;
  return String(t).replace(".", ",");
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
  /** Colour lines: the two faces, labelled DOBRÁ / ZLÁ (short name + effect). */
  good?: FaceText;
  bad?: FaceText;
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
  tone: "lock" | "pause" | "flag";
  /** Full sentence for the popover / title. */
  hint: string;
  /** Short plain-Slovak line printed under the label on the chip. */
  sub?: string;
}

/** Plain Slovak: exactly what a waiting ZRKADLO does on the next win. */
export function mirrorHint(m: number): string {
  const total = 20 + m;
  return `ZRKADLO +${fmtX(m)}× čaká na najbližšiu výhru: k súčtu plechoviek sa pripočíta +${fmtX(m)}× (35 % z plechovky VERNOSŤ). Napr. pri súčte plechoviek 20× vyplatí ${fmtX(total)}× namiesto 20×. Na výhre uvidíš „ZRKADLO +€“.`;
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
    out.push({
      key: "mirror",
      label: `ZRKADLO +${fmtX(hud.mirror)}× čaká`,
      spins: null,
      tone: "flag",
      hint: mirrorHint(hud.mirror),
      sub: "na ďalšiu výhru pridá +" + fmtX(hud.mirror) + "× k súčtu",
    });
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
      text: `${how ? `${how}. ` : ""}${when}`,
      good: CAN_FACES[r.id]?.good,
      bad: CAN_FACES[r.id]?.bad,
    });
  }
  const wi = Math.min(2, Math.max(0, hud.weather | 0));
  lines.push({ key: "w", lead: `Počasie ${hud.weatherLabel || "Bežný"}:`, text: `${WEATHER_DOES[wi]}.` });
  if (hud.comboWait > 0) {
    lines.push({ key: "pz", lead: "Pauza kombá", text: `ešte ${spinsSk(hud.comboWait)}: svietiaca farba z minulého spinu zatiaľ nespustí kombo.` });
  }
  if (hud.cashback > 0) {
    lines.push({ key: "cb", lead: `Cashback ${cashbackLabel(hud.cashback)}`, text: "čaká na najbližší Cashback bonus (KONTROLA, Ž-BOX alebo KOLESO)." });
  }
  if (hud.lock && hud.lock.spins > 0) lines.push({ key: "l", lead: `Zámok ×${fmtX(hud.lock.val)}`, text: `drží ešte ${spinsSk(hud.lock.spins)}, pripočíta sa ku každej výhre.` });
  if (hud.yellowArm) lines.push({ key: "y", lead: "4KA TV plechovky", text: "najbližší ZÁSAH bude mať plechovky ako bonus." });
  if (hud.bonusBlock) lines.push({ key: "b", lead: "Blok bonusu", text: "najbližší spin nespustí 4KA TV." });
  if ((hud.mirror ?? 0) > 0) lines.push({ key: "k", hex: COLORS[6]?.hex, lead: `ZRKADLO +${fmtX(hud.mirror)}×`, text: mirrorHint(hud.mirror) });
  if ((hud.carry ?? 0) > 0) lines.push({ key: "kc", lead: `Prenos +${fmtX(hud.carry)}`, text: "DRŽÁK čaká na najbližšiu výhru: pripočíta sa k súčtu plechoviek." });
  for (const id of hud.echo ?? []) {
    const c = COLORS[id];
    if (!c) continue;
    lines.push({
      key: `e${id}`,
      hex: c.hex,
      lead: `ODRAZ ${c.name}`,
      text: `ďalšia plechovka dostane ${Math.round(ECHO_FRAC * 100)} % zlej strany: ${CAN_FACES[id]?.echo ?? ECHO_NAME[id] ?? ""}.`,
    });
  }
  if (hud.pending > 0) lines.push({ key: "p", lead: "Odložené", text: `${formatMoney(hud.pending)} z PRÍPLATKU čaká na ${tierPotLabel(deckTier(getDeck()).tier.index, "ulica", ticketLabel("ulica"))}.` });
  return {
    title: "DNES V AUTOMATE",
    kicker: "Čo ti automat dnes namiešal",
    lines,
    foot: `${SPEKTRUM_RULES.odds} ${SPEKTRUM_RULES.combos}`,
    legend: `„sp“ = koľko spinov farba ešte svieti. ${SPEKTRUM_RULES.echo}`,
    last,
  };
}
