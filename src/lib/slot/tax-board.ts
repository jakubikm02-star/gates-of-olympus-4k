/**
 * ULT-51 DAŇOVÝ ÚRAD vyvolávacia tabuľa: čisté funkcie (node:test pokrýva tax-board.test.ts).
 * Fyzickú tabuľu renderuje Blender (scripts/build-tax-board-blender.py → public/slot/tax-board.webp),
 * živé LED čísla kreslí TaxBoard.tsx bodovou maskou 5×7 do okien LED modulov.
 * Len zobrazenie: číta ChaseMod (kind "danUrad", left) a poslednú skutočne odvedenú daň; nič nemení.
 */
import { ZASAH, type ChaseMod } from "./zasah.ts";

/** Geometria renderu, presne podľa TAX_BOARD_LAYOUT, ktorý vypíše Blender skript. */
export const TAX_BOARD = {
  /** šírka / výška samotnej tabule (bez tieňa) */
  aspect: 1.0 / 0.546,
  /** presah renderu (tieň) mimo tabule, ako podiel šírky (l, r) a výšky (t, b) tabule */
  bleed: { l: 0.05, r: 0.05, t: 0.03 / 0.546, b: 0.11 / 0.546 },
  /** LED okná (akrylové štíty) v podieloch tabule: x, y, w, h */
  windows: [
    { x: 0.018, y: 0.32234, w: 0.964, h: 0.28205 },
    { x: 0.018, y: 0.68498, w: 0.964, h: 0.28205 },
  ],
} as const;

/** LED mriežka jedného modulu: 9 riadkov bodov (7 na znak + okraj), stĺpce podľa pomeru okna. */
export const LED_ROWS = 9;
export const LED_COLS = 56;
/** Stĺpec, kde začína pravý stĺpec tabule (pod nápisom ZOSTÁVA / SPINOV v hlavičke renderu). */
export const LED_RIGHT_COL = 33;

/** Bodové písmo 5×7 (ako na úradných LED tabuliach). "#" = svieti. */
const FONT: Record<string, readonly string[]> = {
  "0": [" ### ", "#   #", "#  ##", "# # #", "##  #", "#   #", " ### "],
  "1": ["  #  ", " ##  ", "  #  ", "  #  ", "  #  ", "  #  ", " ### "],
  "2": [" ### ", "#   #", "    #", "   # ", "  #  ", " #   ", "#####"],
  "3": ["#####", "   # ", "  #  ", "   # ", "    #", "#   #", " ### "],
  "4": ["   # ", "  ## ", " # # ", "#  # ", "#####", "   # ", "   # "],
  "5": ["#####", "#    ", "#### ", "    #", "    #", "#   #", " ### "],
  "6": ["  ## ", " #   ", "#    ", "#### ", "#   #", "#   #", " ### "],
  "7": ["#####", "    #", "   # ", "  #  ", " #   ", " #   ", " #   "],
  "8": [" ### ", "#   #", "#   #", " ### ", "#   #", "#   #", " ### "],
  "9": [" ### ", "#   #", "#   #", " ####", "    #", "   # ", " ##  "],
  D: ["#### ", "#   #", "#   #", "#   #", "#   #", "#   #", "#### "],
  A: [" ### ", "#   #", "#   #", "#####", "#   #", "#   #", "#   #"],
  B: ["#### ", "#   #", "#   #", "#### ", "#   #", "#   #", "#### "],
  E: ["#####", "#    ", "#    ", "#### ", "#    ", "#    ", "#####"],
  N: ["#   #", "##  #", "# # #", "#  ##", "#   #", "#   #", "#   #"],
  Z: ["#####", "    #", "   # ", "  #  ", " #   ", "#    ", "#####"],
  "+": ["     ", "  #  ", "  #  ", "#####", "  #  ", "  #  ", "     "],
  K: ["#   #", "#  # ", "# #  ", "##   ", "# #  ", "#  # ", "#   #"],
  O: [" ### ", "#   #", "#   #", "#   #", "#   #", "#   #", " ### "],
  U: ["#   #", "#   #", "#   #", "#   #", "#   #", "#   #", " ### "],
  S: [" ####", "#    ", "#    ", " ### ", "    #", "    #", "#### "],
  "/": ["    #", "    #", "   # ", "  #  ", " #   ", "#    ", "#    "],
  ">": ["#    ", " #   ", "  #  ", "   # ", "  #  ", " #   ", "#    "],
  "-": ["     ", "     ", "     ", " ### ", "     ", "     ", "     "],
  "%": ["##   ", "##  #", "   # ", "  #  ", " #   ", "#  ##", "   ##"],
  C: [" ####", "#    ", "#    ", "#    ", "#    ", "#    ", " ####"],
  I: [" ### ", "  #  ", "  #  ", "  #  ", "  #  ", "  #  ", " ### "],
  T: ["#####", "  #  ", "  #  ", "  #  ", "  #  ", "  #  ", "  #  "],
  Y: ["#   #", "#   #", " # # ", "  #  ", "  #  ", "  #  ", "  #  "],
  P: ["#### ", "#   #", "#   #", "#### ", "#    ", "#    ", "#    "],
  L: ["#    ", "#    ", "#    ", "#    ", "#    ", "#    ", "#####"],
  R: ["#### ", "#   #", "#   #", "#### ", "# #  ", "#  # ", "#   #"],
  V: ["#   #", "#   #", "#   #", "#   #", "#   #", " # # ", "  #  "],
  "€": ["  ###", " #   ", "#### ", " #   ", "#### ", " #   ", "  ###"],
  ",": ["  ", "  ", "  ", "  ", " #", " #", "# "],
  " ": ["  ", "  ", "  ", "  ", "  ", "  ", "  "],
};

/** Šírka znaku v bodoch (bez medzery za ním). */
export function glyphWidth(ch: string): number {
  return (FONT[ch] ?? FONT[" "])[0].length;
}

/** Šírka textu v bodoch, s 1 bodom medzery medzi znakmi. */
export function textWidth(text: string): number {
  const chars = [...text];
  return chars.reduce((s, c) => s + glyphWidth(c), 0) + Math.max(0, chars.length - 1);
}

/** Zoznam svietiacich bodov [stĺpec, riadok] textu, ktorý začína v stĺpci col a riadku row (0 = horný riadok znaku). */
export function ledDots(text: string, col: number, row = 1): [number, number][] {
  const out: [number, number][] = [];
  let x = col;
  for (const ch of text) {
    const g = FONT[ch] ?? FONT[" "];
    for (let r = 0; r < 7; r++) for (let c = 0; c < g[r].length; c++) if (g[r][c] === "#") out.push([x + c, row + r]);
    x += g[0].length + 1;
  }
  return out;
}

/** Suma dane na LED (bez ±, mínus pridá riadok): do 100 € na centy, potom celé eurá, nad 10 000 € v tisícoch. */
export function ledAmount(delta: number): string {
  const a = Math.abs(delta);
  if (a < 100) return a.toFixed(2).replace(".", ",");
  if (a < 10000) return String(Math.round(a));
  return Math.round(a / 1000) + "K";
}

export type TaxBoardTone = "red" | "green";

export interface TaxBoardRow {
  /** ľavý stĺpec (poradové číslo / suma) */
  left: string;
  /** šípka ">" medzi stĺpcami (bliká pri vyvolanom čísle) */
  arrow: boolean;
  /** pravý stĺpec (zostáva spinov / jednotka) */
  right: string;
  /** DAŇOVÝ BONUS: celý riadok jedným textom (názov fázy), bez pravého stĺpca. */
  full?: string;
}

/**
 * Riadky tabule počas DAŇOVÉHO ÚRADU.
 * 1. "D05 > 11": poradové číslo spinu v daňovom období (MOD_SPINS − left + 1) a koľko spinov ešte zostáva.
 * 2. posledná skutočne odvedená daň v tomto období ("-2,30 €"), kým žiadna nebola, sadzba "-23 %".
 * null, keď DAŇOVÝ ÚRAD nebeží (BEZ DANE alebo nič) – tabuľa sa vôbec nevykreslí.
 * DAŇOVÝ BONUS má rovnakú tabuľu so zelenými LED: "B03 > 12", pod tým "BONUS" a potom celý nazbieraný Top-Up "+12,30 €".
 * V spinoch 11–15 je vpravo dole počet výhier pred uzávierkou "2/3".
 */
export function taxBoardRows(mod: ChaseMod | null | undefined, total: number, lastTax: number | null): TaxBoardRow[] | null {
  return taxBoardState(mod, total, lastTax)?.rows ?? null;
}

export function taxBoardState(
  mod: ChaseMod | null | undefined,
  total: number,
  last: number | null,
): { tone: TaxBoardTone; rows: TaxBoardRow[]; phase?: string } | null {
  if (!mod || !(mod.left > 0)) return null;
  const left = Math.min(99, Math.max(0, Math.round(mod.left)));
  const serial = Math.min(99, Math.max(1, Math.round(total) - left + 1));
  const pad = (n: number) => String(n).padStart(2, "0");
  const changed = last != null && Number.isFinite(last) && Math.abs(last) >= 0.01;
  if (mod.kind === "danUrad") {
    return {
      tone: "red",
      rows: [
        { left: "D" + pad(serial), arrow: true, right: pad(left) },
        changed ? { left: "-" + ledAmount(last as number), arrow: false, right: "€" } : { left: "-23", arrow: false, right: "%" },
      ],
    };
  }
  if (mod.kind === "bezDane") {
    // DAŇOVÝ BONUS (29. 12. 2026): horná lišta nad valcami je zrušená, údaje ukazuje daňová tabuľa.
    // Spodný LED riadok strieda nazbieraný Top-Up "+12,30 €" (v spinoch 11–15 s výhrami "2/3")
    // a názov fázy: spiny 1–10 "CISTY ZISK", spiny 11–15 "UZAVIERKA" (Posledné dni pred uzávierkou).
    const pot = mod.pot ?? 0;
    const final = left <= ZASAH.FINAL_SPINS;
    const score = Math.min(9, mod.finalWins ?? 0) + "/" + ZASAH.PREPLATOK_WINS;
    const sum = "+" + ledAmount(pot);
    return {
      tone: "green",
      rows: [
        { left: "B" + pad(serial), arrow: true, right: pad(left) },
        { left: sum, arrow: false, right: final ? score : "€" },
      ],
      phase: final ? "UZAVIERKA" : "CISTY ZISK",
    };
  }
  return null;
}

/** ULT-186: vodorovná tabuľa – oba LED moduly vedľa seba v jednom rade, text tesne za sebou. */
export interface LedStripCell {
  /** [text, stĺpec, bliká] */
  parts: { text: string; col: number; blink: boolean }[];
  /** počet stĺpcov mriežky vrátane okraja */
  cols: number;
}

export function ledStripCell(row: TaxBoardRow, minCols = 0): LedStripCell {
  const pad = 2;
  const gap = row.arrow ? 3 : 2;
  const lw = textWidth(row.left);
  const rw = row.right ? textWidth(row.right) : 0;
  const used = lw + (row.arrow ? gap + 5 : 0) + (rw ? gap + rw : 0);
  const cols = Math.max(minCols, used + 2 * pad);
  let x = Math.floor((cols - used) / 2);
  const parts: LedStripCell["parts"] = [{ text: row.left, col: x, blink: false }];
  x += lw;
  if (row.arrow) {
    parts.push({ text: ">", col: x + gap, blink: true });
    x += gap + 5;
  }
  if (rw) parts.push({ text: row.right, col: x + gap, blink: false });
  return { parts, cols };
}
