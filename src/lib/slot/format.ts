// Number#toLocaleString with options builds a fresh NumberFormat per call; the HUD formats dozens of amounts per render.
let moneyFmt: Intl.NumberFormat | null = null;

export function formatMoney(n: number): string {
  const v = Math.max(0, n);
  if (v >= 1000) {
    moneyFmt ??= new Intl.NumberFormat("sk-SK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return moneyFmt.format(v);
  }
  return v.toFixed(2);
}

export function formatX(n: number): string {
  if (n >= 100) return `${Math.round(n)}×`;
  return `${formatDec(n)}×`;
}

/** Desatinný výsledok (násobič, ×): najviac 2 desatinné miesta, slovenská čiarka, bez zbytočných núl. */
export function formatDec(n: number): string {
  const r = Math.round(n * 100) / 100;
  return String(r).replace(".", ",");
}

/**
 * ULT-119 (náhľad): skrátený zápis veľkých súm v štýle WWE SuperCard.
 * Od 1 000 000 v miliónoch: 1 900 000 → „1.9M“, 1 950 000 → „1.95M“, 1 968 000 → „1.97M“.
 * Najviac 2 desatinné miesta, desatinná bodka, bez koncových núl.
 * `from` = 100 000 zapne aj „K“ od 100 000 (1 desatinné miesto: 798 600 → „798.6K“, 123 000 → „123K“).
 * Mení len zobrazenie, nie uložené ani herné hodnoty.
 */
export function formatMoneyShort(n: number, from: 1_000_000 | 100_000 = 1_000_000): string {
  const v = Math.max(0, n);
  const trim = (x: number, d = 2) => (Math.round(x * 10 ** d) / 10 ** d).toFixed(d).replace(/\.?0+$/, "");
  if (v >= 999_995_000_000) return trim(v / 1e12) + "T";
  if (v >= 999_995_000) return trim(v / 1e9) + "B";
  if (v >= 999_950) return trim(v / 1e6) + "M";
  if (from === 100_000 && v >= 100_000) return trim(v / 1e3, 1) + "K";
  return formatMoney(v);
}
