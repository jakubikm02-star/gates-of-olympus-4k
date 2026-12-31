/**
 * MAGDA OD VEDĽA (Martin 29. 12. 2026): manažérka so šancou zmeniť negatívnu plechovku na kladnú.
 *
 * Negatívne plechovky v hre sú len zlé strany farebných plechoviek PARKVOLT SPEKTRUM (základný spin).
 * Premena dá plechovke dobrú stranu tej istej farby, presne ako keby ju hodila sama.
 * Každý zlý hod má jeden pokus. FÚZIA a SPÄTNÝ ÚDER majú jeden spoločný hod, takže sa premení celá skupina.
 * ODRAZ (ECHO) zo staršej zlej plechovky sa nemení. Vo VERSUS sú plechovky len liečivé a Spektrum tam nebeží.
 */
import { COLORS, FACE_NAME, spectrumMark, type SpectrumFx, type SpectrumHooks, type SpectrumMark } from "./spectrum.ts";

export const MAGDA_NAME = "MAGDA OD VEDĽA";
export const MAGDA_POPUP_EVENT = "parkizmus:magda-popup";

/** Ako dlho je vidieť zlú stranu a ako dlho potom premenu (ms, normálna rýchlosť). */
export const MAGDA_BAD_MS = 750;
export const MAGDA_GOOD_MS = 1900;

export const MAGDA_QUIPS: readonly string[] = [
  "Toto som videla cez kukátko. Hneď to opravím.",
  "Sused, ja mám na to cédečko.",
  "Vírus nájdený. Už o tom vie celý vchod.",
  "V našom vchode sa zlé plechovky nenosia!",
  "Oskenované. A zajtra to poviem domovníkovi.",
  "Ja sa do ničoho nestarám, len som to prepla.",
  "Antivírus z roku 2003 ešte nikdy nesklamal.",
  "Tú plechovku som vydezinfikovala octom.",
];

/** Hláška podľa farby premenenej plechovky. */
export const MAGDA_COLOR_QUIP: Readonly<Record<number, string>> = {
  0: "Pokrčenú plechovku vyžehlím ako obrus na Vianoce.",
  1: "Exekútorovi som povedala, že tu nikto nebýva.",
  2: "Hlásenie? To tu podávam jedine ja.",
  3: "Signál mám z vašej wifiny. Zamkla som ju.",
  4: "Na cashback nesiahaj, ten strážim ja.",
  5: "Bonus sa neblokuje. Reťaz mám na dverách.",
  6: "Rozchod? V tomto paneláku sa nerozchádza.",
};

/** Jeden pokus na každý zlý hod. Bez aktívnej Magdy vráti undefined a Spektrum beží ako doteraz. */
export function magdaHooks(chance: number, rng: () => number): SpectrumHooks | undefined {
  if (!(chance > 0)) return undefined;
  return { rescue: () => rng() < chance };
}

export function magdaQuip(color: number, rng: () => number): string {
  const own = MAGDA_COLOR_QUIP[color];
  if (own && rng() < 0.5) return own;
  return MAGDA_QUIPS[Math.min(MAGDA_QUIPS.length - 1, Math.floor(rng() * MAGDA_QUIPS.length))]!;
}

export interface MagdaFlip {
  /** Prvá fáza: premenené plechovky ešte ukazujú zlú stranu. */
  before: SpectrumMark;
  /** Druhá fáza: skutočný výsledok s efektom premeny. */
  after: SpectrumMark;
  /** Text do „Dnes v automate“. */
  summary: string;
}

export function magdaFlip(fx: SpectrumFx, rng: () => number = Math.random): MagdaFlip | null {
  const saved = fx.cans.filter((c) => c.rescued);
  const mark = spectrumMark(fx);
  if (!saved.length || !mark) return null;
  const colors = [...new Set(saved.map((c) => c.color))];
  const group = fx.combo && !fx.combo.ring && colors.length > 1;
  const from = group ? "SPÄTNÝ ÚDER" : colors.map((c) => FACE_NAME[c]!.bad).join(" + ");
  const to = group ? "REAKCIA" : colors.map((c) => FACE_NAME[c]!.good).join(" + ");
  const quip = magdaQuip(colors[0]!, rng);

  const cans: SpectrumMark["cans"] = {};
  for (const c of fx.cans) {
    cans[c.uid] = c.rescued ? { color: c.color, good: false, label: FACE_NAME[c.color]!.bad, flip: "bad" } : mark.cans[c.uid]!;
  }
  const lead = COLORS[colors[0]!]!;
  const before: SpectrumMark = {
    ...mark,
    cans,
    combo: null,
    tone: "bad",
    sweep: false,
    boost: [],
    morph: null,
    tumbleCut: 1,
    explain: "",
    label: group ? from : `${lead.name} · ${from}`,
    flip: { phase: "bad", from, to, quip },
  };
  const after: SpectrumMark = { ...mark, flip: { phase: "good", from, to, quip } };
  const summary = `${from} → ${to}. ${quip}`;
  return { before, after, summary };
}
