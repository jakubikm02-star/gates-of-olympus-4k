/** Náhodné slovenské EČV len ako vizuálny efekt na lístku KONTROLY.
 * Formát okresných značiek: https://sk.wikipedia.org/wiki/Evidenčné_číslo_vozidiel_na_Slovensku
 * Od 1. 1. 2023 sa nové značky vydávajú celoštátne, okresné značky však na cestách zostali.
 */
export const SPZ_DISTRICTS = [
  "BA", "BL", "BT", "BB", "BC", "BJ", "BN", "BR", "BS", "BY",
  "CA", "DK", "DS", "DT", "GA", "GL", "HC", "HE", "IL", "KA",
  "KE", "KK", "KM", "KN", "KS", "LC", "LE", "LM", "LV", "MA",
  "MI", "ML", "MT", "MY", "NM", "NO", "NR", "NZ", "PB", "PD",
  "PE", "PK", "PN", "PO", "PP", "PT", "PU", "RA", "RK", "RS",
  "RV", "SA", "SB", "SC", "SE", "SI", "SK", "SL", "SN", "SO",
  "SP", "SV", "TN", "TO", "TR", "TS", "TT", "TV", "VK", "VT",
  "ZA", "ZC", "ZH", "ZM", "ZV",
] as const;

const BRATISLAVA = ["BA", "BL"] as const;
const OTHER_DISTRICTS = SPZ_DISTRICTS.filter((d) => d !== "BA" && d !== "BL");
const LETTERS = "ABCDEFGHIJKLMNOPRSTUVZ";
export const SPZ_BLOCKED = new Set(["AS", "SS", "HH", "NS", "KK", "FU", "FN", "SH", "HF", "KT", "DB", "ZC", "IS"]);
const SUFFIXES: string[] = [];
for (const a of LETTERS) {
  for (const b of LETTERS) {
    const pair = a + b;
    if (!SPZ_BLOCKED.has(pair)) SUFFIXES.push(pair);
  }
}

function pick<T>(items: readonly T[], random: () => number): T {
  return items[Math.min(items.length - 1, Math.floor(random() * items.length))];
}

export function generateSpz(random: () => number = Math.random): string {
  const district = random() < 0.6 ? pick(BRATISLAVA, random) : pick(OTHER_DISTRICTS, random);
  const number = String(1 + Math.min(998, Math.floor(random() * 999))).padStart(3, "0");
  return district + " " + number + " " + pick(SUFFIXES, random);
}

let previousSpz: string | null = null;

/** Každé kolo dostane inú značku, než malo predchádzajúce kolo. */
export function nextRoundSpz(): string {
  let plate = generateSpz();
  while (plate === previousSpz) plate = generateSpz();
  previousSpz = plate;
  return plate;
}
