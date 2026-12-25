import { flashManager, liveContrabandBonus, liveRoleCharacter } from "./manager-live.ts";
import { emptyKontraDrop, formatKontraDrop, mergeKontraDrops, rollDrop, rollRandomKontra, type KontraDropSummary, type PartBag } from "./deck.ts";
import { KOLESO_EXTRA_KONTRA_P, KOLESO_GOLD_EXTRA_KONTRA_P, rollBonusKontraChance } from "./bonus-kontra.ts";

/**
 * KOLESO NEŠŤASTIA: the third mode of the KONTROLA bar (navrh /workspace/koleso/navrh.md, variant A "Expres").
 * Satire of a TV wheel-and-phrase game show; every host is a fictional parody (Peter Marcipán, Jožo Pročkár,
 * Betka Frekvencová, Lukáš Adapter, JUDr. Zabavil, Daňová Danka, Kuriér Nezastihol), no real names or likeness.
 *
 * - The board shows a hidden phrase (tajnička, white cards of Zvrátené Myšlienky) on 16 columns × ≤ 4 rows,
 *   with S T N A E already shown ("Jožo daruje"). Letters fold diacritics: S shows S and Š, A shows A Á Ä …
 * - 6 spins (EXTRA ŤAH up to 9). The wheel has 16 equal slices (P = 1/16 each, what you see is what you get).
 *   Value slices pay value × occurrences of a consonant picked by the host (frequency-weighted, never the
 *   player: a player who reads the board would double the EV). Gags: ×2, BANKROT, STRATIL SI ŤAH (−1 more
 *   spin), DAŇOVÁ KONTROLA (bank ×0.77), EXEKÚCIA (×0.5), KURIÉR (parcel 0/0.5/1/2/5×), SAMOHLÁSKA ZA PENIAZE
 *   (−0.3× bank, a vowel; free when the bank cannot pay), EXTRA ŤAH (+1 spin).
 * - Solved when ≥ 55 % of the letters are visible: bank × 2 + 1.58×. Otherwise the bank is paid as is.
 * - Cap KOLESO_CAP_X × bet on the wheel part; the Sponzorský šek (KOLESO_VIP) is paid on top, untouched by
 *   BANKROT and the cap, so E[KOLESO] = E[KONTROLA] per rank (scripts/koleso-ev.ts, koleso.test.ts).
 * - The whole run is decided up front by playKoleso(rng) with the game's createRng(seed); the UI animates it.
 */

export type KSegKind = "val" | "x2" | "bankrot" | "lost" | "tax" | "exek" | "courier" | "vowel" | "extra" | "kontra";

export interface KSeg {
  kind: KSegKind;
  /** val: × bet per occurrence. */
  v?: number;
  /** Text drawn on the slice (code, not art). */
  label: string;
  /** Second line (small). */
  sub?: string;
  /** VEĽKÁ PRÉMIA: the top value slice (gold label + star). */
  prem?: boolean;
}

/**
 * The 16 slices clockwise from the pointer (slice 0 sits under the pointer at angle 0). Values and gags are
 * spread so no two gags of the same mood touch (Martin's reference wheel: red / black alternate).
 */
export const KOLESO_WHEEL: readonly KSeg[] = [
  { kind: "val", v: 0.25, label: "0,25×" },
  { kind: "bankrot", label: "BANKROT" },
  { kind: "val", v: 0.4, label: "0,4×" },
  { kind: "courier", label: "KURIÉR", sub: "balík" },
  { kind: "val", v: 0.7, label: "0,7×" },
  { kind: "tax", label: "DAŇOVÁ", sub: "KONTROLA" },
  { kind: "val", v: 0.25, label: "0,25×" },
  { kind: "extra", label: "EXTRA", sub: "ŤAH" },
  { kind: "val", v: 1.5, label: "1,5×", sub: "PRÉMIA", prem: true },
  { kind: "lost", label: "STRATIL", sub: "SI ŤAH" },
  { kind: "val", v: 0.4, label: "0,4×" },
  { kind: "vowel", label: "SAMO-", sub: "HLÁSKA" },
  { kind: "val", v: 0.25, label: "0,25×" },
  { kind: "exek", label: "EXEKÚCIA" },
  { kind: "val", v: 0.7, label: "0,7×" },
  { kind: "x2", label: "×2" },
];
export const KOLESO_SLICES = KOLESO_WHEEL.length;

/** Zlaté koleso (SIM karta zlatý bonus): 4 negatívne dieliky nahradené náhodným kontrabandom vrátane Jebalginu. */
export const KOLESO_GOLD_WHEEL: readonly KSeg[] = KOLESO_WHEEL.map((s) =>
  s.kind === "bankrot" || s.kind === "lost" || s.kind === "tax" || s.kind === "exek"
    ? { kind: "kontra", label: "KONTRABAND", sub: "dielik / Jeb." }
    : s,
);

export function kolesoWheel(gold?: boolean): readonly KSeg[] {
  return gold ? KOLESO_GOLD_WHEEL : KOLESO_WHEEL;
}

export const KOLESO_SPINS = 6;
export const KOLESO_SPINS_MAX = 9;
export const KOLESO_VOWEL_COST = 0.3;
export const KOLESO_TAX = 0.77;
export const KOLESO_EXEK = 0.5;
export const KOLESO_COURIER: readonly number[] = [0, 0.5, 1, 2, 5];
export const KOLESO_SOLVE_AT = 0.55;
export const KOLESO_SOLVE_MUL: number = 2;
export const KOLESO_SOLVE_FLAT = 1.58;
export const KOLESO_CAP_X = Infinity;
/** Letters shown before the first spin ("Jožo daruje S, T, N, A, E — zvyšok je spoplatnený"). */
export const KOLESO_START: readonly string[] = ["s", "t", "n", "a", "e"];
export const KOLESO_COLS = 16;
export const KOLESO_ROWS = 4;

/**
 * Sponzorský šek (× bet), paid on top of the wheel (rank perk, like KONTROLA's peek and Ž-BOX's priority parcel).
 * E[KONTROLA(rank)] − E[wheel without šek] (3.011× at solve bonus 1.58×, 4 M runs), rounded to 0.01:
 * scripts/koleso-ev.ts tune. Tuned for the old single host pick + the old phrase pool. Since the letter choice and the
 * 4KA/PAAS phrases (11. 10. 2026) KOLESO pays above KONTROLA on purpose (Martin kept the payouts; koleso-ev.ts table).
 */
export const KOLESO_VIP: Record<string, number> = {
  kredit: 0.04,
  sloboda: 0.04,
  smart: 0.21,
  telka: 0.36,
  optika: 0.44,
  duo: 0.66,
  fiveg: 0.81,
  nekonecno: 1.44,
};

/** "banka + 0,25× stávky" (or "banka ×2 + …" when the solve multiplies the bank). */
export function kolesoSolveLabel(): string {
  const f = String(KOLESO_SOLVE_FLAT).replace(".", ",");
  return KOLESO_SOLVE_MUL === 1 ? `banka + ${f}× stávky` : `banka ×${String(KOLESO_SOLVE_MUL).replace(".", ",")} + ${f}× stávky`;
}

export function kolesoVipOf(rankId: string | undefined): number {
  return (rankId && KOLESO_VIP[rankId]) || 0;
}

/**
 * Tajničky: white cards of Zvrátené Myšlienky (https://zvratene-myslienky.lovable.app, bundle
 * /assets/index-CUuOcnLK.js, white card id), quoted exactly. No brands, no real names (navrh.md 6).
 */
export interface KPhrase {
  id: number;
  cat: string;
  text: string;
  /** Source tag: undefined = Zvrátené Myšlienky card, "swan-vp" = quoted SWAN terms, "4ka-vop" / "paas" = parody. */
  src?: "swan-vp" | "4ka-vop" | "paas";
}
export const KOLESO_PHRASES: readonly KPhrase[] = [
  { id: 549, cat: "PENIAZE", text: "Exekútor s lepším autom ako ja." },
  { id: 544, cat: "PENIAZE", text: "Splátky za splácanie splátok." },
  { id: 541, cat: "BÝVANIE", text: "Hypotéka na celý život." },
  { id: 551, cat: "ÚRADY", text: "Pokuta zaplatená neskoro s úrokom." },
  { id: 557, cat: "PENIAZE", text: "Výplata, čo zmizla do víkendu." },
  { id: 547, cat: "PENIAZE", text: "Nulové úspory pred penziou." },
  { id: 542, cat: "PENIAZE", text: "Investícia do kamarátovho startupu." },
  { id: 558, cat: "PRÁCA", text: "Šéf vysvetľujúci inflačnú mzdu." },
  { id: 656, cat: "PRÁCA", text: "Kolega, čo robí menej a zarába viac." },
  { id: 511, cat: "ÚRADY", text: "Dotácia na niečo, čo nefunguje." },
  { id: 516, cat: "POLITIKA", text: "Predvolebný sľub zabudnutý do piatku." },
  { id: 811, cat: "POLITIKA", text: "Starosta so sľubmi z každej kampane." },
  { id: 483, cat: "ÚRADY", text: "Štátny zamestnanec pri práci." },
  { id: 680, cat: "DOPRAVA", text: "Parkovanie v Petržalke ako vojna." },
  { id: 824, cat: "DOPRAVA", text: "Stres z parkovania trvajúci hodinu." },
  { id: 682, cat: "DOPRAVA", text: "Revízor s pokutou bez milosti." },
  { id: 690, cat: "DOPRAVA", text: "Meškajúca MHD v -15 stupňoch." },
  { id: 684, cat: "DOPRAVA", text: "Bazárové auto so skrytými chybami." },
  { id: 676, cat: "DOPRAVA", text: "STK odmietajúca prehnité auto." },
  { id: 799, cat: "TELEKOM", text: "Tarif s dátami, čo nikdy nestačia." },
  { id: 808, cat: "TELEKOM", text: "Lacný tarif so skrytými obmedzeniami." },
  { id: 782, cat: "TELEKOM", text: "Dáta vyčerpané za prvý týždeň mesiaca." },
  { id: 800, cat: "TELEKOM", text: "Skrytý poplatok objavený až vo faktúre." },
  { id: 819, cat: "DOPRAVA", text: "Parkovacie miesto drahšie ako nájom v dedine." },
  { id: 843, cat: "ŽIVOT", text: "Záchytka s päťhviezdičkovým hodnotením." },
  { id: 604, cat: "ŽIVOT", text: "Plán B, čo tiež nefunguje." },
  { id: 814, cat: "SUSEDIA", text: "Sused vediaci všetko o všetkých." },
  { id: 810, cat: "DEDINA", text: "Krčma riešiaca všetky dedinské problémy." },
  { id: 512, cat: "POLITIKA", text: "Záchranné balíčky pre milionárov." },
  { id: 655, cat: "ŽIVOT", text: "Smrť ako jediná istota v živote." },
  { id: 831, cat: "SLOVENSKO", text: "Bratislavčan, čo nikdy nebol v Košiciach." },
  { id: 832, cat: "SLOVENSKO", text: "Hrdosť na blízkosť k Viedni." },
  { id: 803, cat: "TELEKOM", text: "Zákaznícka linka presmerovávajúca do nekonečna." },
  { id: 798, cat: "PENIAZE", text: "Vernostný program po 10 rokoch s nulovou hodnotou." },
  { id: 834, cat: "PENIAZE", text: "Kávička za 4 eurá ako životný štandard." },
  { id: 828, cat: "BÝVANIE", text: "Nájom v Starom Meste ako druhá hypotéka." },
  { id: 830, cat: "DOPRAVA", text: "Prístavný most v piatok o 17:00 ako parkovisko." },
  { id: 732, cat: "RODINA", text: "Rodinný chat plný dezinformácií." },
  { id: 812, cat: "RODINA", text: "Babka pri kostole s názorom na všetko." },
  { id: 548, cat: "RODINA", text: "Pôžička od rodičov, čo sa nikdy nevráti." },
  { id: 796, cat: "TELEKOM", text: "Roaming poplatok vyšší ako celá dovolenka." },
  /* Slovné spojenia z Všeobecných podmienok SWAN na mobilné služby (platné od 1. 7. 2024). */
  { id: 9001, cat: "PODMIENKY", src: "swan-vp", text: "Zmluva na dobu neurčitú." },
  { id: 9002, cat: "PODMIENKY", src: "swan-vp", text: "Výpovedná lehota je jeden mesiac." },
  { id: 9003, cat: "PODMIENKY", src: "swan-vp", text: "Vrátiť všetky SIM karty." },
  { id: 9004, cat: "PODMIENKY", src: "swan-vp", text: "Nová SIM karta podľa cenníka." },
  { id: 9005, cat: "PODMIENKY", src: "swan-vp", text: "Aktivácia do dvoch dní." },
  { id: 9006, cat: "PODMIENKY", src: "swan-vp", text: "Rýchlosť klesne na 256 kbit." },
  { id: 9007, cat: "PODMIENKY", src: "swan-vp", text: "Podnik nezodpovedá za signál." },
  { id: 9008, cat: "PODMIENKY", src: "swan-vp", text: "Nezakladá právo odstúpiť." },
  { id: 9009, cat: "PODMIENKY", src: "swan-vp", text: "Konečné vyúčtovanie treba uhradiť." },
  { id: 9010, cat: "PODMIENKY", src: "swan-vp", text: "Podnik môže zablokovať SIM kartu." },
  { id: 9011, cat: "PODMIENKY", src: "swan-vp", text: "Kredit môže podnik znížiť." },
  { id: 9012, cat: "PODMIENKY", src: "swan-vp", text: "Roaming až po zábezpeke." },
  { id: 9013, cat: "PODMIENKY", src: "swan-vp", text: "Prenos čísla do jedného dňa." },
  { id: 9014, cat: "PODMIENKY", src: "swan-vp", text: "Faktúra po zúčtovacom období." },
  { id: 9015, cat: "PODMIENKY", src: "swan-vp", text: "Zariadenia treba vrátiť podniku." },
  { id: 9016, cat: "PODMIENKY", src: "swan-vp", text: "Ceny stanovuje platný cenník." },
  /*
   * Paródia všeobecných podmienok operátora 4KA (viazanosť, FUP, roaming, reklamácia, zmluvná pokuta, zmena podmienok
   * cez SMS, cenník s hviezdičkou …) a bratislavského parkovania PAAS (rezidentská a návštevnícka karta, zóny, kód
   * úseku, skenovacie auto, oranžová nálepka, odťah, hodinová sadzba). Vlastné texty (11. 10. 2026), bez mien osôb.
   */
  { id: 9101, cat: "4KA PODMIENKY", src: "4ka-vop", text: "Viazanosť dlhšia ako moje vzťahy." },
  { id: 9102, cat: "4KA PODMIENKY", src: "4ka-vop", text: "Neobmedzené dáta s obmedzením." },
  { id: 9103, cat: "4KA PODMIENKY", src: "4ka-vop", text: "Rýchlosť po FUP ako modem z roku 1998." },
  { id: 9104, cat: "4KA PODMIENKY", src: "4ka-vop", text: "Roaming v Chorvátsku za cenu apartmánu." },
  { id: 9105, cat: "4KA PODMIENKY", src: "4ka-vop", text: "Reklamácia vybavená do 30 dní mlčaním." },
  { id: 9106, cat: "4KA PODMIENKY", src: "4ka-vop", text: "Zmluvná pokuta za predčasnú slobodu." },
  { id: 9107, cat: "4KA PODMIENKY", src: "4ka-vop", text: "Zmena podmienok oznámená cez SMS o polnoci." },
  { id: 9108, cat: "4KA PODMIENKY", src: "4ka-vop", text: "Pokrytie podľa mapy, nie podľa reality." },
  { id: 9109, cat: "4KA PODMIENKY", src: "4ka-vop", text: "Hviezdička pri cene odkazuje na hviezdičku." },
  { id: 9110, cat: "4KA PODMIENKY", src: "4ka-vop", text: "Akciová cena platí prvé tri mesiace." },
  { id: 9111, cat: "4KA PODMIENKY", src: "4ka-vop", text: "Národný roaming u suseda za plotom." },
  { id: 9112, cat: "4KA PODMIENKY", src: "4ka-vop", text: "Podnik si vyhradzuje právo na všetko." },
  { id: 9113, cat: "4KA PODMIENKY", src: "4ka-vop", text: "Upomienka rýchlejšia ako mobilné dáta." },
  { id: 9114, cat: "4KA PODMIENKY", src: "4ka-vop", text: "Výmena SIM karty za poplatok podľa nálady." },
  { id: 9115, cat: "4KA PODMIENKY", src: "4ka-vop", text: "Zľava pre nových, cenník pre verných." },
  { id: 9116, cat: "4KA PODMIENKY", src: "4ka-vop", text: "Linka podpory: stlačte deviatku a čakajte." },
  { id: 9117, cat: "4KA PODMIENKY", src: "4ka-vop", text: "Drobné písmo dlhšie ako samotná zmluva." },
  { id: 9118, cat: "4KA PODMIENKY", src: "4ka-vop", text: "Trvanlivé médium, ktoré nikto nečíta." },
  { id: 9119, cat: "4KA PODMIENKY", src: "4ka-vop", text: "Právo odstúpiť nevzniká, lebo nevzniká." },
  { id: 9120, cat: "4KA PODMIENKY", src: "4ka-vop", text: "Výpoveď len osobne a s úsmevom." },
  { id: 9201, cat: "PAAS", src: "paas", text: "Rezidentská karta bez voľného miesta." },
  { id: 9202, cat: "PAAS", src: "paas", text: "Svokra minula návštevnícke hodiny za víkend." },
  { id: 9203, cat: "PAAS", src: "paas", text: "Skenovacie auto rýchlejšie ako MHD." },
  { id: 9204, cat: "PAAS", src: "paas", text: "Oranžová nálepka ako pozdrav od mesta." },
  { id: 9205, cat: "PAAS", src: "paas", text: "Odťahovka presnejšia ako električka." },
  { id: 9206, cat: "PAAS", src: "paas", text: "Pokuta minútu po skončení lístka." },
  { id: 9207, cat: "PAAS", src: "paas", text: "Kód úseku zistený až z pokuty." },
  { id: 9208, cat: "PAAS", src: "paas", text: "SMS parkovanie s preklepom v EČV." },
  { id: 9209, cat: "PAAS", src: "paas", text: "Krúženie okolo bloku ako večerný šport." },
  { id: 9210, cat: "PAAS", src: "paas", text: "Garážové státie drahšie ako garsónka." },
  { id: 9211, cat: "PAAS", src: "paas", text: "Vlastný dvor, ale bez vyznačeného miesta." },
  { id: 9212, cat: "PAAS", src: "paas", text: "Byt v zóne PE1, miesto v zóne PE2." },
  { id: 9213, cat: "PAAS", src: "paas", text: "Návšteva parkuje dlhšie, ako sa zdrží." },
  { id: 9214, cat: "PAAS", src: "paas", text: "Registrácia dlhšia ako samotné parkovanie." },
  { id: 9215, cat: "PAAS", src: "paas", text: "Rezident vo vlastnej zóne ako turista." },
  { id: 9216, cat: "PAAS", src: "paas", text: "Prvá pokuta odpustená, druhá s láskou." },
  { id: 9217, cat: "PAAS", src: "paas", text: "Miesto pre návštevy obsadené susedom." },
  { id: 9218, cat: "PAAS", src: "paas", text: "Susedova dodávka na troch miestach." },
  { id: 9219, cat: "PAAS", src: "paas", text: "Hodinová sadzba vyššia ako hodinová mzda." },
  { id: 9220, cat: "PAAS", src: "paas", text: "Lístok predĺžený o minútu neskoro." },
];

const FOLD: Record<string, string> = {
  á: "a", ä: "a", č: "c", ď: "d", é: "e", í: "i", ĺ: "l", ľ: "l", ň: "n", ó: "o", ô: "o", ŕ: "r", š: "s", ť: "t", ú: "u", ý: "y", ž: "z",
};
/** Approx. Slovak letter frequency (folded): the host's pick weights. */
export const KOLESO_FREQ: Record<string, number> = {
  a: 9.5, o: 9.2, e: 8.4, i: 6.6, n: 5.6, v: 4.4, s: 5.3, r: 4.4, t: 5.0, l: 4.4, k: 3.8, d: 3.6, m: 3.3, p: 2.9, u: 3.0, j: 2.0, y: 2.0,
  z: 2.3, c: 2.4, h: 2.1, b: 1.6, g: 0.3, f: 0.3, x: 0.05, w: 0.05, q: 0.02,
};
export const KOLESO_VOWELS: readonly string[] = ["a", "e", "i", "o", "u", "y"];
const CONS = Object.keys(KOLESO_FREQ).filter((c) => !KOLESO_VOWELS.includes(c));
const VOWS = Object.keys(KOLESO_FREQ).filter((c) => KOLESO_VOWELS.includes(c));
/** Letters in the used-letter row (base letters, alphabet order). */
export const KOLESO_ALPHABET: readonly string[] = "abcdefghijklmnopqrstuvwxyz".split("");

/**
 * Base letter of a character (lower case, diacritics folded), null for anything that is not a letter.
 * NFC first, so a decomposed á (a + acute) matches the same offer as á. "ch" stays two letters (c, h):
 * both are in the offer pool. Comma, digit, hyphen, colon and other marks are not letters.
 */
export function kolesoBase(ch: string): string | null {
  const flat = ch.normalize("NFC");
  if ([...flat].length !== 1) return null;
  const l = flat.toLowerCase();
  const b = FOLD[l] ?? l;
  return b in KOLESO_FREQ ? b : null;
}

/** Letters the wheel can offer (the folded alphabet). Every board letter folds onto one of these. */
export function kolesoOfferable(): readonly string[] {
  return Object.keys(KOLESO_FREQ);
}

/** Board text: NFC, the phrase without its final period, upper case. */
export function kolesoBoardText(text: string): string {
  return text.normalize("NFC").replace(/\.$/, "").toLocaleUpperCase("sk");
}

/** Word wrap on KOLESO_COLS columns. null when a word or the row count does not fit. */
export function kolesoRows(text: string, cols = KOLESO_COLS, rows = KOLESO_ROWS): string[] | null {
  const out: string[] = [""];
  for (const w of kolesoBoardText(text).split(" ")) {
    if (w.length > cols) return null;
    const cur = out[out.length - 1];
    if (!cur.length) out[out.length - 1] = w;
    else if (cur.length + 1 + w.length <= cols) out[out.length - 1] = cur + " " + w;
    else out.push(w);
  }
  return out.length <= rows ? out : null;
}

/** One cell of the tajnička board. */
export interface KCell {
  /** Glyph, or "" for an empty column. */
  ch: string;
  /**
   * Reveal id of a guessable letter, in reading order (0 … n−1).
   * −1 for a blank and for anything that is not a letter (space is a blank; comma, digit,
   * hyphen, colon stay on screen from the start). Those must not take a letter id: the old
   * board counted them, so a letter after a comma no longer matched the tile the pick opened,
   * and the end-of-round reveal stopped before the last letters.
   */
  id: number;
  /** Folded base letter, null when the cell is not a guessable letter. */
  base: string | null;
}

/** The phrase laid out on the 16-column board. Letter ids skip blanks and non-letters. */
export function kolesoGrid(text: string, cols = KOLESO_COLS): KCell[][] {
  const wrapped = kolesoRows(text) ?? [kolesoBoardText(text)];
  let id = 0;
  return wrapped.map((r) => {
    const pad = Math.floor((cols - r.length) / 2);
    const cells: KCell[] = [];
    for (let c = 0; c < cols; c++) {
      const ch = c >= pad && c < pad + r.length ? r[c - pad] : "";
      if (!ch || ch === " ") {
        cells.push({ ch: "", id: -1, base: null });
        continue;
      }
      const base = kolesoBase(ch);
      cells.push(base ? { ch, id: id++, base } : { ch, id: -1, base: null });
    }
    return cells;
  });
}

/** Guessable letter tiles in reading order. */
export function kolesoLetterTiles(text: string): { id: number; ch: string; base: string }[] {
  const out: { id: number; ch: string; base: string }[] = [];
  for (const row of kolesoGrid(text)) {
    for (const c of row) if (c.base != null) out.push({ id: c.id, ch: c.ch, base: c.base });
  }
  return out;
}

/** Tile ids a called letter opens. `letter` may be a base letter or the glyph on the tile. */
export function kolesoRevealIds(text: string, letter: string): number[] {
  const base = kolesoBase(letter);
  if (!base) return [];
  const ids: number[] = [];
  for (const t of kolesoLetterTiles(text)) if (t.base === base) ids.push(t.id);
  return ids;
}

/** Every guessable tile. The round end (solved or not) shows the whole tajnička through this. */
export function kolesoRevealAll(text: string): number[] {
  return kolesoLetterTiles(text).map((t) => t.id);
}

export interface KStep {
  /** Slice index the wheel stops on (0 … 15). */
  seg: number;
  kind: KSegKind;
  /** Where inside the slice the pointer lands (0 … 1, cosmetic, part of the seeded run). */
  jitter: number;
  /** Letter called on this spin (base letter), null when none. */
  letter: string | null;
  /** The letters offered to choose from (offer[0] = Jožo's pick), null on spins without a letter. */
  offer: string[] | null;
  /** Pick number of this spin's offer (index into KOpts.picks), −1 without a letter. */
  pickNo: number;
  /** The letter came from the player's choice (false = Jožo / auto / timeout). */
  chosen: boolean;
  /** Occurrences of the letter on the board. */
  hits: number;
  /** × bet won by this spin before multipliers (val: v × hits, courier: parcel). */
  gain: number;
  /** SAMOHLÁSKA: price paid (0 = free, "na splátky"). */
  cost: number;
  /** KURIÉR: parcel value (× bet). */
  parcel: number;
  bankBefore: number;
  bankAfter: number;
  /** Spins left after this one. */
  left: number;
  /** STRATIL SI ŤAH took one more spin. EXTRA ŤAH: false when the sponsor is out of budget (max spins). */
  extra: boolean;
  /** Share of the letters visible after this spin. */
  shown: number;
  solved: boolean;
  kontra?: KontraDropSummary;
  bonusKontra?: KontraDropSummary;
}

export interface KPlay {
  phrase: number;
  text: string;
  cat: string;
  start: readonly string[];
  steps: KStep[];
  solved: boolean;
  /** Bank at the end of the spins (× bet). */
  bankX: number;
  /** After the solve bonus, before the cap. */
  grossX: number;
  capped: boolean;
  vip: number;
  /** Paid × bet: min(grossX, cap) + vip. */
  totalX: number;
  /** Spins given in total (6 + EXTRA). */
  spins: number;
  /** Cap on the wheel part this run was played with (× bet). */
  cap: number;
  /** Gain multiplier of value slices and KURIÉR (1 = normal, ZLATÉ VÝSEKY > 1). */
  gain: number;
  gold?: boolean;
  kontraDrops: { parts: PartBag; tokens: number };
  /** ULT-105: negarantovaný náhodný extra kontraband navyše k výsledku Kolesa (už zahrnutý v kontraDrops). */
  extraKontra?: KontraDropSummary;
}

/** Size of the letter offer: the player chooses one of KOLESO_OFFER letters (Martin, 11. 10. 2026). */
export const KOLESO_OFFER = 3;

/**
 * Letter offer: up to KOLESO_OFFER distinct letters drawn frequency-weighted, without replacement, from the letters
 * not called yet (`keys` first, then `alt` when `keys` runs dry). Always consumes exactly KOLESO_OFFER rng calls,
 * so the wheel path of a seed never depends on what the player picks. offer[0] is the old single host pick
 * (same distribution), which is what Jožo / auto / timeout takes.
 */
export function kolesoOffer(rng: () => number, keys: readonly string[], alt: readonly string[], called: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (let k = 0; k < KOLESO_OFFER; k++) {
    const r0 = rng();
    const pool = keys.some((c) => !called.has(c) && !out.includes(c)) ? keys : alt;
    let tot = 0;
    for (const c of pool) if (!called.has(c) && !out.includes(c)) tot += KOLESO_FREQ[c];
    if (tot <= 0) continue;
    let r = r0 * tot;
    let last: string | null = null;
    for (const c of pool) {
      if (called.has(c) || out.includes(c)) continue;
      last = c;
      r -= KOLESO_FREQ[c];
      if (r < 0) break;
    }
    if (last) out.push(last);
  }
  return out;
}

/** What a picker (sim policy / UI) knows when it chooses. `cnt` is the hidden answer: only sims may read it. */
export interface KPickInfo {
  vowel: boolean;
  pickNo: number;
  called: ReadonlySet<string>;
  cnt: Readonly<Record<string, number>>;
  /** Spins left after this one, letters visible so far, letters on the board. */
  left: number;
  shown: number;
  letters: number;
}
export type KPicker = (offer: readonly string[], info: KPickInfo) => string;

const r4 = (x: number) => Math.round(x * 1e6) / 1e6;

export interface KOpts {
  vip?: number;
  /** Tuning hooks (scripts/koleso-ev.ts). */
  solveFlat?: number;
  phrase?: number;
  /** ZLATÉ VÝSEKY (lib/slot/zlaty): value slices and KURIÉR pay × gain. Same rng path as a normal run. */
  gain?: number;
  /** Cap on the wheel part (× bet). Default KOLESO_CAP_X; ZLATÝ BONUS raises it to ZLATY_CAP_X. */
  cap?: number;
  /**
   * The player's letter choices by pick number (one per letter offer, in order). Missing / not in the offer =
   * auto (offer[0], Jožo's pick). Saved with the pending bar, so a reload replays the same choices.
   */
  picks?: readonly (string | null | undefined)[];
  /** Sim policy (scripts/koleso-ev.ts); `picks` win over it. */
  picker?: KPicker;
  /** Zlaté koleso (SIM karta): negatívne dieliky nahradí náhodný kontraband vrátane Jebalginu. */
  gold?: boolean;
}

/** One whole KOLESO run, decided up front (deterministic per rng). */
export function playKoleso(rng: () => number, opts: KOpts = {}): KPlay {
  const vip = opts.vip ?? 0;
  const solveFlat = opts.solveFlat ?? KOLESO_SOLVE_FLAT;
  const start = KOLESO_START;
  const g = opts.gain ?? 1;
  const gold = Boolean(opts.gold);
  const wheel = kolesoWheel(gold);
  const cap = opts.cap ?? KOLESO_CAP_X;
  let kontraDrops = emptyKontraDrop();
  const pi = opts.phrase ?? Math.min(KOLESO_PHRASES.length - 1, Math.floor(rng() * KOLESO_PHRASES.length));
  const ph = KOLESO_PHRASES[pi];
  const cnt: Record<string, number> = {};
  let letters = 0;
  for (const ch of ph.text.normalize("NFC")) {
    const b = kolesoBase(ch);
    if (b) {
      cnt[b] = (cnt[b] ?? 0) + 1;
      letters++;
    }
  }
  const called = new Set<string>();
  let shown = 0;
  const reveal = (c: string) => {
    called.add(c);
    const n = cnt[c] ?? 0;
    shown += n;
    return n;
  };
  for (const c of start) reveal(c);
  let bank = 0;
  let left = KOLESO_SPINS;
  let given = KOLESO_SPINS;
  let solved = false;
  const steps: KStep[] = [];
  let pickNo = 0;
  const choose = (vowel: boolean): { letter: string | null; offer: string[]; no: number; chosen: boolean } => {
    const offer = vowel ? kolesoOffer(rng, VOWS, CONS, called) : kolesoOffer(rng, CONS, VOWS, called);
    const no = pickNo++;
    if (!offer.length) return { letter: null, offer, no, chosen: false };
    const want = opts.picks?.[no];
    if (want && offer.includes(want)) return { letter: want, offer, no, chosen: true };
    if (opts.picker) {
      const p = opts.picker(offer, { vowel, pickNo: no, called, cnt, left, shown, letters });
      if (offer.includes(p)) return { letter: p, offer, no, chosen: p !== offer[0] };
    }
    return { letter: offer[0], offer, no, chosen: false };
  };
  while (left > 0 && !solved) {
    left--;
    const seg = Math.min(KOLESO_SLICES - 1, Math.floor(rng() * KOLESO_SLICES));
    const jitter = rng();
    const s = wheel[seg];
    const before = bank;
    let letter: string | null = null;
    let offer: string[] | null = null;
    let no = -1;
    let chosen = false;
    let hits = 0;
    let gain = 0;
    let cost = 0;
    let parcel = 0;
    let extra = false;
    let kontra: KontraDropSummary | undefined = undefined;
    if (s.kind === "val") {
      ({ letter, offer, no, chosen } = choose(false));
      if (letter) {
        hits = reveal(letter);
        gain = (s.v ?? 0) * hits * g;
        bank += gain;
      }
    } else if (s.kind === "x2") bank *= 2;
    else if (s.kind === "bankrot") bank = 0;
    else if (s.kind === "lost") {
      extra = left > 0;
      left = Math.max(0, left - 1);
    } else if (s.kind === "tax") bank *= KOLESO_TAX;
    else if (s.kind === "exek") bank *= KOLESO_EXEK;
    else if (s.kind === "courier") {
      parcel = KOLESO_COURIER[Math.min(KOLESO_COURIER.length - 1, Math.floor(rng() * KOLESO_COURIER.length))];
      gain = parcel * g;
      bank += gain;
    } else if (s.kind === "vowel") {
      ({ letter, offer, no, chosen } = choose(true));
      if (letter) {
        if (bank >= KOLESO_VOWEL_COST) {
          cost = KOLESO_VOWEL_COST;
          bank -= cost;
        }
        hits = reveal(letter);
      }
    } else if (s.kind === "extra") {
      if (given < KOLESO_SPINS_MAX) {
        left++;
        given++;
        extra = true;
      }
    } else if (s.kind === "kontra") {
      const kd = rollRandomKontra(rng, { jebalginChance: 0.4, extraChance: 0.35 });
      kontraDrops = mergeKontraDrops(kontraDrops, kd);
      kontra = kd;
    }
    bank = r4(bank);
    const share = letters ? shown / letters : 1;
    if (share >= KOLESO_SOLVE_AT) solved = true;
    steps.push({ seg, kind: s.kind, jitter, letter, offer, pickNo: no, chosen, hits, gain: r4(gain), cost, parcel, bankBefore: before, bankAfter: bank, left, extra, shown: share, solved, ...(kontra ? { kontra } : {}) });
  }
  // Garantovaný kontraband Kolesa pripojený k dieliku kolesa a jeho efektu (prenesený z konca Cashback bonusu).
  if (steps.length > 0) {
    const guar = rollDrop("koleso", rng, liveContrabandBonus());
    const bk: KontraDropSummary = { parts: guar.parts, tokens: guar.tokens, label: formatKontraDrop(guar) };
    const idx =
      steps.findIndex((st) => st.kind === "courier" || st.kind === "x2" || st.kind === "extra" || st.kind === "kontra") >= 0
        ? steps.findIndex((st) => st.kind === "courier" || st.kind === "x2" || st.kind === "extra" || st.kind === "kontra")
        : steps.findIndex((st) => st.kind === "val" && st.hits > 0) >= 0
          ? steps.findIndex((st) => st.kind === "val" && st.hits > 0)
          : 0;
    steps[idx] = { ...steps[idx], bonusKontra: bk };
    kontraDrops = mergeKontraDrops(kontraDrops, guar);
  }
  const grossX = r4(solved ? bank * KOLESO_SOLVE_MUL + solveFlat : bank);
  const capped = grossX > cap;
  const totalX = r4((Number.isFinite(cap) ? Math.min(grossX, cap) : grossX) + vip);
  // ULT-105: negarantovaný náhodný extra bonusový kontraband (hodený až na konci, aby neposúval existujúci RNG tok).
  const extraKontra =
    grossX > 0 || totalX > 0
      ? rollBonusKontraChance(rng, Math.min(1, (gold ? KOLESO_GOLD_EXTRA_KONTRA_P : KOLESO_EXTRA_KONTRA_P) + liveContrabandBonus())) ?? undefined
      : undefined;
  if (extraKontra) kontraDrops = mergeKontraDrops(kontraDrops, extraKontra);
  return { phrase: pi, text: ph.text, cat: ph.cat, start, steps, solved, bankX: bank, grossX, capped, vip, totalX, spins: given, cap, gain: g, gold, kontraDrops, ...(extraKontra ? { extraKontra } : {}) };
}

/** Letters visible on the board after `n` steps (start letters + every called letter so far). */
export function kolesoCalledAfter(play: KPlay, n: number): Set<string> {
  const s = new Set<string>(play.start);
  for (const st of play.steps.slice(0, n)) if (st.letter) s.add(st.letter);
  return s;
}
