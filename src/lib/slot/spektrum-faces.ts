/**
 * SPEKTRUM plechovky v krátkych slovách (ULT-34, 15. 12. 2026). Jeden zdroj pre kartón, plochu aj Pravidlá.
 * Každá farba má DOBRÚ a ZLÚ stranu, 50 / 50. `name` je to, čo svieti na plechovke (FACE_NAME v spectrum.ts),
 * `does` je účinok v pár slovách. Čísla sú z applyFace / applyEcho v spectrum.ts (overené testom).
 */
import { COLORS, ECHO_FRAC, FACE_NAME } from "./spectrum.ts";

export interface FaceText {
  /** Názov strany, presne ako na plechovke. */
  name: string;
  /** Účinok, max ~5 slov. */
  does: string;
}

export interface CanFaces {
  id: number;
  color: string;
  hex: string;
  good: FaceText;
  bad: FaceText;
  /** Slabší ODRAZ zlej strany na ďalšiu plechovku (45 %). */
  echo: string;
}

const RAW: Readonly<Record<number, { good: string; bad: string; echo: string }>> = {
  0: { good: "plechovka ×2, okolie +25 %", bad: "len táto plechovka 0×", echo: "najsilnejšia plechovka −45 %" },
  1: { good: "ostatné plechovky +35 %", bad: "celá výhra do 1-FTTB", echo: "45 % výhry do 1-FTTB" },
  2: { good: "ďalší ZÁSAH s plechovkami", bad: "výhra ×0,65 a +35 ZÁSAH", echo: "výhra ×0,84" },
  3: { good: "zamkne plechovku na spiny prehry", bad: "každý tumble −30 %", echo: "každý tumble −13,5 %" },
  4: { good: "odpáli 2 symboly + tumble", bad: "Cashback bar −hodnota %", echo: "bar −45 % hodnoty" },
  5: { good: "okolie na 1 symbol, znova vyhodnotí", bad: "4KA TV sa nespustí", echo: "45 % šanca blok 4KA TV" },
  6: { good: "+35 % plechovky na ďalšiu výhru", bad: "výhra ×0,8, zásoba preč", echo: "zásoba −45 %, výhra ×0,91" },
};

export const CAN_FACES: readonly CanFaces[] = COLORS.map((c) => ({
  id: c.id,
  color: c.name,
  hex: c.hex,
  good: { name: FACE_NAME[c.id]!.good, does: RAW[c.id]!.good },
  bad: { name: FACE_NAME[c.id]!.bad, does: RAW[c.id]!.bad },
  echo: RAW[c.id]!.echo,
}));

/** Pravidlá v jednom riadku. */
export const SPEKTRUM_RULES = {
  odds: "Každá plechovka: dobrá alebo zlá, 50 / 50.",
  echo: `ODRAZ: svietiaca zlá strana dá ďalšej plechovke ${Math.round(ECHO_FRAC * 100)} % svojho účinku.`,
  combos: "2 farby = REAKCIA, rovnaké = FÚZIA, opačné = SKRATOVÝ VÝBUCH.",
  where: "Len v základnej hre. V 4KA TV, ZÁSAHU, kúpe a VERSUS nie.",
  rp: "Na RP nemá vplyv.",
} as const;
