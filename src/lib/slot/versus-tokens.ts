/**
 * VERSUS tokeny a cena vstupu. Čisté pravidlá. Rovnaké čísla drží server
 * (supabase/migrations/20261229_ult191_versus_tokens.sql).
 */

export const VERSUS_TOKEN_MAX = 10;
/** Štartovací stav: nový účet dostane 5, existujúci sa raz doplní aspoň na 5. */
export const VERSUS_TOKEN_START = 5;
/** n-tý vstup dňa stojí n × 10 × max bet tieru + 1 token, bez stropu. Deň sa láme o polnoci Europe/Bratislava ako denný rebríček. */
export const VERSUS_ENTRY_STEP = 10;

export type TokenSource = "ticket" | "katv" | "zasah" | "zvratene";

export const TOKEN_DROPS: Readonly<Record<TokenSource, { chance: number; label: string }>> = {
  ticket: { chance: 0.25, label: "Úspešný tiket" },
  katv: { chance: 0.1, label: "Vystrelená plechovka v 4KA TV" },
  zasah: { chance: 0.4, label: "Úspešný Zásah" },
  zvratene: { chance: 0.5, label: "Plná Master veta" },
};
export const TOKEN_SOURCES = Object.keys(TOKEN_DROPS) as TokenSource[];
/** Najviac hodov z jedného spinu 4KA TV. */
export const MAX_ROLLS = 5;

export interface TokenWallet {
  tokens: number;
  /** Deň Europe/Bratislava, ku ktorému patrí `entries`. */
  day: string;
  /** Počet zaplatených vstupov v ten deň. */
  entries: number;
  /** Štartovacie tokeny už boli pripísané. */
  started?: boolean;
}

export const emptyWallet = (): TokenWallet => ({ tokens: 0, day: "", entries: 0 });

const int = (v: unknown, max: number) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(max, n) : 0;
};

export function sanitizeWallet(raw: unknown): TokenWallet {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { tokens: int(r.tokens, VERSUS_TOKEN_MAX), day: typeof r.day === "string" ? r.day.slice(0, 10) : "", entries: int(r.entries, Number.MAX_SAFE_INTEGER), ...(r.started === true ? { started: true } : {}) };
}

/** Jednorazové doplnenie na 5. Kto má viac, o nič nepríde. */
export function grantStartTokens(w: TokenWallet): TokenWallet {
  return w.started ? w : { ...w, tokens: Math.max(w.tokens, VERSUS_TOKEN_START), started: true };
}

export function entriesToday(w: TokenWallet, day: string): number {
  return w.day === day ? w.entries : 0;
}

/** Cena n-tého vstupu dňa (n od 1). */
export function versusEntryPrice(maxBet: number, n: number): number {
  return +(Math.max(0, maxBet) * VERSUS_ENTRY_STEP * Math.max(1, Math.floor(n))).toFixed(2);
}

export interface EntryQuote {
  n: number;
  mult: number;
  price: number;
  nextPrice: number;
  tokens: number;
}

export function entryQuote(w: TokenWallet, maxBet: number, day: string): EntryQuote {
  const n = entriesToday(w, day) + 1;
  return { n, mult: n * VERSUS_ENTRY_STEP, price: versusEntryPrice(maxBet, n), nextPrice: versusEntryPrice(maxBet, n + 1), tokens: w.tokens };
}

export function rollTokens(source: TokenSource, rng: () => number, rolls = 1): number {
  let got = 0;
  for (let i = 0; i < Math.min(MAX_ROLLS, rolls); i++) if (rng() < TOKEN_DROPS[source].chance) got++;
  return got;
}

export function addTokens(w: TokenWallet, n: number): TokenWallet {
  return { ...w, tokens: int(w.tokens + n, VERSUS_TOKEN_MAX) };
}

export function spendToken(w: TokenWallet, day: string): TokenWallet | null {
  if (w.tokens < 1) return null;
  return { ...w, tokens: w.tokens - 1, day, entries: entriesToday(w, day) + 1 };
}

/** Vrátenie vstupu: token späť a ak ide o ten istý deň, aj poradie vstupu. */
export function refundToken(w: TokenWallet, paidDay: string): TokenWallet {
  const back = addTokens(w, 1);
  return w.day === paidDay ? { ...back, entries: Math.max(0, w.entries - 1) } : back;
}
