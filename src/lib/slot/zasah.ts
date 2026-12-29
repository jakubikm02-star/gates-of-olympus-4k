import { COLS, FS_SYMBOL, PAY_SYMBOLS, SCATTER, equippedPayName, equippedPaySrc, type Cell, type PayId } from "./symbols.ts";

/** Chase boost is 2×: every ZÁSAH spin win (tumble/cascade included) pays double. */
export const ZASAH = {
  SPINS: 10,
  COST_X: 1,
  BOOST: 2,
  HITS: 4,
  STRIKES: 3,
  WINDOWS: [1, 1, 1, 2, 2, 2, 2, 3, 3, 3] as const,
  MOD_SPINS: 15,
  ESCAPE_MUL: 1.23,
  UNIK_MUL: 0.77,
  /** DAŇOVÝ BONUS (29. 12. 2026): každá výhra dopíše +23 % Top-Up do bočnej tabule (nevypláca sa hneď). */
  TOPUP: 0.23,
  /** Spiny 11–15 = Záverečné zúčtovanie („Posledné dni pred uzávierkou“). */
  FINAL_SPINS: 5,
  /** Aspoň toľko výhier v záverečnej fáze = Preplatok na dani (vyplatí celý nazbieraný Top-Up naraz). */
  PREPLATOK_WINS: 3,
} as const;

/** A symbol Finančná správa takes over for one ZÁSAH: any pay symbol or the 4KA TV scatter. */
export type FsSymId = PayId | "scatter";

/**
 * Draw weights for the FS symbol at chase start. Equal by default; tune here.
 * The strike chance per window follows how often that symbol is on the final board,
 * so the cheap symbols are the most dangerous and 4KA TV (rarest) the safest.
 */
export const FS_DRAW: readonly { id: FsSymId; w: number }[] = [
  ...PAY_SYMBOLS.map((p) => ({ id: p.id as FsSymId, w: 1 })),
  { id: "scatter", w: 1 },
];

export function rollFsSymbol(rng: () => number): FsSymId {
  let total = 0;
  for (const d of FS_DRAW) total += d.w;
  let r = rng() * total;
  for (const d of FS_DRAW) {
    r -= d.w;
    if (r < 0) return d.id;
  }
  return FS_DRAW[FS_DRAW.length - 1].id;
}

export function fsSymName(id: FsSymId): string {
  if (id === "scatter") return SCATTER.name;
  return PAY_SYMBOLS.some((p) => p.id === id) ? equippedPayName(id as PayId) : id;
}

export function fsSymSrc(id: FsSymId): string {
  if (id === "scatter") return SCATTER.src;
  return PAY_SYMBOLS.some((p) => p.id === id) ? equippedPaySrc(id as PayId) : FS_SYMBOL.src;
}

/** True when this cell is the symbol Finančná správa holds this ZÁSAH. */
export function isFsCell(cell: Cell | undefined, fsSym: FsSymId | null | undefined): boolean {
  if (!cell || !fsSym) return false;
  if (fsSym === "scatter") return cell.kind === "scatter";
  return cell.kind === "pay" && cell.payId === fsSym;
}

export type ChaseOutcome = "escape" | "unik" | "neutral";

/**
 * Predpisy (Jebalgin 400) za koniec ZÁSAHU (29. 12. 2026): úspešný zásah (4 HITy) = 2,
 * unikol si (tak-tak, 10 spinov bez výsledku) = 1 ako doteraz, chytili ťa (3 zásahy Finančnej správy) = 0, iba kontraband.
 */
export function zasahPredpisy(outcome: ChaseOutcome): number {
  return outcome === "escape" ? 2 : outcome === "neutral" ? 1 : 0;
}
export type ChaseModKind = "bezDane" | "danUrad";

export interface ChaseState {
  spin: number;
  target: PayId | null;
  hits: number;
  strikes: number;
  /** Symbol swapped to Finančná správa for the whole chase. Drawn once at the start. */
  fsSym?: FsSymId | null;
  /** Held cells for the next ZÁSAH spin. Not saved: a reload resumes with a clean board. */
  sticky?: StickyCell[];
}


export interface ChaseMod {
  kind: ChaseModKind;
  left: number;
  /** DAŇOVÝ BONUS: nazbieraný Top-Up (€), vyplatí ho len Preplatok na dani. */
  pot?: number;
  /** DAŇOVÝ BONUS: výherné spiny v celom období / v záverečnej fáze (spiny 11–15). */
  wins?: number;
  finalWins?: number;
  /** DAŇOVÁ KOBRA: symbol Finančnej správy z chytenia; celé obdobie vypláca 0 €. */
  zeroSym?: FsSymId | null;
}

export interface HackWindow {
  cell: number;
  hover: number;
  result: "hit" | "fs" | "miss";
  lock: boolean;
  /** Separ zastavil tento hit Finančnej správy: okno ostáva FS, ale strike sa nepočíta. */
  cancelled?: boolean;
}

/** The target is never the FS symbol: 8 choices when FS holds a pay symbol, 9 when it holds 4KA TV. */
export function rollTarget(rng: () => number, fsSym?: FsSymId | null): PayId {
  const pool = fsSym && fsSym !== "scatter" ? PAY_SYMBOLS.filter((p) => p.id !== fsSym) : PAY_SYMBOLS;
  return pool[Math.floor(rng() * pool.length)].id;
}

export function windowCount(spinIdx: number): 1 | 2 | 3 {
  const i = Math.min(ZASAH.WINDOWS.length - 1, Math.max(0, spinIdx));
  return ZASAH.WINDOWS[i];
}

function ortho(cell: number): number[] {
  const r = Math.floor(cell / COLS);
  const c = cell % COLS;
  const out: number[] = [];
  if (r > 0) out.push((r - 1) * COLS + c);
  if (r < 4) out.push((r + 1) * COLS + c);
  if (c > 0) out.push(r * COLS + (c - 1));
  if (c < COLS - 1) out.push(r * COLS + (c + 1));
  return out;
}

export function rollWindows(
  rng: () => number,
  board: Cell[][],
  s: ChaseState,
  n: number,
  cancelFsStrike?: () => boolean,
): { windows: HackWindow[]; next: ChaseState; outcome: "escape" | "unik" | null } {
  const cells = Array.from({ length: 30 }, (_, i) => i);
  const take = Math.min(n, cells.length);
  for (let i = 0; i < take; i += 1) {
    const j = i + Math.floor(rng() * (cells.length - i));
    const swap = cells[i];
    cells[i] = cells[j];
    cells[j] = swap;
  }
  let hits = s.hits;
  let strikes = s.strikes;
  const windows: HackWindow[] = [];
  let outcome: "escape" | "unik" | null = null;
  for (let i = 0; i < take; i += 1) {
    if (outcome) break;
    const cell = cells[i];
    const neighbors = ortho(cell);
    const hover = neighbors[Math.floor(rng() * neighbors.length)];
    const row = board[Math.floor(cell / COLS)];
    const tile = row?.[cell % COLS];
    const natural = tile?.kind === "pay" && tile.payId === s.target;
    // A window on the FS symbol is a strike. Only a window on the real target is a HIT; anything else is a miss.
    if (isFsCell(tile, s.fsSym)) {
      const cancelled = Boolean(cancelFsStrike?.());
      if (!cancelled) strikes += 1;
      windows.push({ cell, hover, result: "fs", lock: false, cancelled: cancelled || undefined });
      if (!cancelled && strikes >= ZASAH.STRIKES) outcome = "unik";
    } else if (natural) {
      hits += 1;
      windows.push({ cell, hover, result: "hit", lock: false });
      if (hits >= ZASAH.HITS) outcome = "escape";
    } else {
      windows.push({ cell, hover, result: "miss", lock: false });
    }
  }
  return { windows, next: { ...s, hits, strikes }, outcome };
}

/**
 * Okamžitý násobič výhry. DAŇOVÝ BONUS (bezDane) už nič nenásobí hneď (Top-Up ide do tabule, pozri taxBonusTopUp),
 * DAŇOVÁ KOBRA (danUrad) berie −23 % ako doteraz.
 */
export function modMul(m: ChaseMod | null): number {
  if (!m || m.left <= 0) return 1;
  return m.kind === "bezDane" ? 1 : ZASAH.UNIK_MUL;
}

export function tickMod(m: ChaseMod | null): ChaseMod | null {
  if (!m) return null;
  if (m.left <= 1) return null;
  return { ...m, left: m.left - 1 };
}

/** Nový DAŇOVÝ BONUS (bezDane) s prázdnou tabuľou. */
export function newTaxBonus(): ChaseMod {
  return { kind: "bezDane", left: ZASAH.MOD_SPINS, pot: 0, wins: 0, finalWins: 0 };
}

/** Nová DAŇOVÁ KOBRA (danUrad): −23 % a symbol Finančnej správy vypláca 0 € celých 15 spinov. */
export function newTaxCobra(zeroSym: FsSymId | null | undefined): ChaseMod {
  return { kind: "danUrad", left: ZASAH.MOD_SPINS, zeroSym: zeroSym ?? null };
}

/** Poradové číslo spinu v období (1..15) pre spin, ktorý sa práve hrá (pred odpočtom). */
export function taxSpinNo(m: ChaseMod | null | undefined): number {
  if (!m || !(m.left > 0)) return 0;
  return Math.min(ZASAH.MOD_SPINS, Math.max(1, ZASAH.MOD_SPINS - Math.round(m.left) + 1));
}

/** Spiny 11–15: Záverečné zúčtovanie („Posledné dni pred uzávierkou“). */
export function isTaxFinalPhase(m: ChaseMod | null | undefined): boolean {
  return Boolean(m && m.kind === "bezDane" && m.left > 0 && m.left <= ZASAH.FINAL_SPINS);
}

/** Top-Up (€) jednej výhry počas DAŇOVÉHO BONUSU: 23 % z vyplatenej sumy, len kde obdobie platí (nie ZÁSAH, nie duel). */
export function taxBonusTopUp(gross: number, m: ChaseMod | null | undefined, scope: ModScope): number {
  if (!m || m.kind !== "bezDane" || !(m.left > 0) || !modApplies(scope) || !(gross > 0)) return 0;
  return +(gross * ZASAH.TOPUP).toFixed(2);
}

/**
 * Zapíše výhru do tabule DAŇOVÉHO BONUSU: Top-Up do potu; výherný spin (base / 4KA TV / kúpa) zvýši počítadlo výhier,
 * v spinoch 11–15 aj počítadlo záverečnej fázy. Bonusy z lišty (KONTROLA, Ž-BOX, …) pridajú len Top-Up.
 */
export function noteTaxBonusWin(m: ChaseMod | null, gross: number, scope: ModScope): ChaseMod | null {
  if (!m || m.kind !== "bezDane" || !(m.left > 0) || !(gross > 0) || !modApplies(scope)) return m;
  const add = taxBonusTopUp(gross, m, scope);
  const spin = modTicks(scope);
  return {
    ...m,
    pot: +((m.pot ?? 0) + add).toFixed(2),
    wins: (m.wins ?? 0) + (spin ? 1 : 0),
    finalWins: (m.finalWins ?? 0) + (spin && isTaxFinalPhase(m) ? 1 : 0),
  };
}

/**
 * Koniec DAŇOVÉHO BONUSU: aspoň 3 výhry v spinoch 11–15 = Preplatok na dani (celý pot naraz), inak Top-Up prepadne.
 */
export function settleTaxBonus(m: ChaseMod | null | undefined): { preplatok: boolean; paid: number; pot: number; finalWins: number } {
  const pot = m && m.kind === "bezDane" ? Math.max(0, +(m.pot ?? 0).toFixed(2)) : 0;
  const finalWins = m && m.kind === "bezDane" ? Math.max(0, m.finalWins ?? 0) : 0;
  const preplatok = finalWins >= ZASAH.PREPLATOK_WINS && pot > 0;
  return { preplatok, paid: preplatok ? pot : 0, pot, finalWins };
}

/** DAŇOVÁ KOBRA: symbol, ktorý v tomto spine vypláca 0 € (null mimo Kobry, v ZÁSAHU a v duele). */
export function zeroPaySym(m: ChaseMod | null | undefined, scope: ModScope): FsSymId | null {
  if (!m || m.kind !== "danUrad" || !(m.left > 0) || !modApplies(scope)) return null;
  return m.zeroSym ?? null;
}

/**
 * Where a payout or a spin comes from, for the BEZ DANE / DAŇOVÝ ÚNIK period:
 * base = paid base spin, fs = free spin inside 4KA TV (triggered or bought), buy = the bought 4KA TV
 * entry spin, pick = KONTROLA payout, chase = ZÁSAH spin (has its own BOOST), duel = duel spin (escrow).
 */
export type ModScope = "base" | "fs" | "buy" | "pick" | "chase" | "duel";

/** Scope of one spin. Order matters: ZÁSAH first, then a duel round (also its free spins), then fs / buy / base. */
export function roundModScope(r: { chasing: boolean; duel: boolean; free: boolean; buy: boolean }): ModScope {
  if (r.chasing) return "chase";
  if (r.duel) return "duel";
  if (r.free) return "fs";
  if (r.buy) return "buy";
  return "base";
}

/** The ±23 % hits every payout while the period runs, except ZÁSAH chase spins and duel spins. */
export function modApplies(scope: ModScope): boolean {
  return scope !== "chase" && scope !== "duel";
}

/** Every played spin counts the period down, free spins included. KONTROLA is no spin (its trigger spin already counted). */
export function modTicks(scope: ModScope): boolean {
  return scope === "base" || scope === "fs" || scope === "buy";
}

/** Payout after the period modifier, rounded to cents; delta = net − gross (display). */
export function applyMod(gross: number, m: ChaseMod | null, scope: ModScope): { net: number; delta: number } {
  const mul = modApplies(scope) ? modMul(m) : 1;
  const net = +(gross * mul).toFixed(2);
  return { net, delta: +(net - gross).toFixed(2) };
}

/** One spin of the period: the modifier it pays with, and the period left after it. */
export function stepMod(m: ChaseMod | null, scope: ModScope): { mul: number; next: ChaseMod | null } {
  const mul = modApplies(scope) ? modMul(m) : 1;
  return { mul, next: modTicks(scope) ? tickMod(m) : m };
}

function readNum(v: unknown, fallback: number): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

/** Old saves stored pursuitLeft instead of chaseSpin. An invalid target is dropped. */
export function readChaseFields(raw: Record<string, unknown>): {
  chaseSpin: number;
  chaseTarget: PayId | null;
  chaseHits: number;
  chaseStrikes: number;
  chaseFsSym: FsSymId | null;
} {
  const ids = new Set(PAY_SYMBOLS.map((p) => p.id));
  const hadChase = Object.prototype.hasOwnProperty.call(raw, "chaseSpin");
  let chaseSpin = -1;
  if (hadChase) chaseSpin = Math.min(10, Math.max(-1, Math.floor(readNum(raw.chaseSpin, -1))));
  else if (Math.floor(readNum(raw.pursuitLeft, 0)) > 0) chaseSpin = 0;
  const targetOk = typeof raw.chaseTarget === "string" && ids.has(raw.chaseTarget as PayId);
  const fsOk = raw.chaseFsSym === "scatter" || (typeof raw.chaseFsSym === "string" && ids.has(raw.chaseFsSym as PayId));
  const fsSym = chaseSpin >= 0 && fsOk ? (raw.chaseFsSym as FsSymId) : null;
  return {
    chaseSpin,
    chaseTarget: chaseSpin >= 0 && targetOk && raw.chaseTarget !== fsSym ? (raw.chaseTarget as PayId) : null,
    chaseHits: chaseSpin >= 0 ? Math.min(3, Math.max(0, Math.floor(readNum(raw.chaseHits, 0)))) : 0,
    chaseStrikes: chaseSpin >= 0 ? Math.min(2, Math.max(0, Math.floor(readNum(raw.chaseStrikes, 0)))) : 0,
    chaseFsSym: fsSym,
  };
}

/** 4KA TV triggered by a ZÁSAH spin: every free-spin win of that bonus pays this many times. */
export const ZASAH_FS_MUL = 2;

/**
 * Whether a 4KA TV starting now is a ZÁSAH bonus (×2): the spin that triggered it was a ZÁSAH spin.
 * Never for a bought bonus and never in a duel (ZÁSAH does not run there anyway).
 */
export function fsZasahArmed(r: { triggerChasing: boolean; bought: boolean; duel: boolean }): boolean {
  return r.triggerChasing && !r.bought && !r.duel;
}

/**
 * One free spin's payout in bet multiples. Order (fixed, tested):
 * gross X (clusters × Mbps) → ×2 ZÁSAH → MAX WIN cap → tax period ±23 % (applyMod, on the capped amount).
 * The ×2 is applied once per free spin; the trigger spin keeps its own ZÁSAH BOOST (also 2×) instead.
 */
export function fsSpinX(x: number, zasah: boolean, remainX: number): { paidX: number; hitMax: boolean } {
  let paidX = Math.max(0, x) * (zasah ? ZASAH_FS_MUL : 1);
  let hitMax = false;
  if (paidX >= remainX) {
    paidX = Math.max(0, remainX);
    hitMax = true;
  }
  return { paidX, hitMax };
}

/** A held ZÁSAH cell: position, symbol, and whether it is an EVIDENCE target (pays nothing). */
export interface StickyCell {
  r: number;
  c: number;
  sym: FsSymId;
  evidence: boolean;
}

/**
 * EVIDENCE: once a ZÁSAH spin has settled (all tumbles done), every target cell is stamped EVIDENCE.
 * EVIDENCE cells never pay. FS cells get no stamp. The board itself is not mutated.
 */
export function markEvidence(board: Cell[][], s: ChaseState): Cell[][] {
  return board.map((row) =>
    row.map((t) => (t?.kind === "pay" && s.target != null && t.payId === s.target && !isFsCell(t, s.fsSym) && !t.evidence ? { ...t, evidence: true } : t)),
  );
}

/**
 * Sticky rule: if every window of the spin missed, all target (EVIDENCE) cells and all FS cells of the
 * settled board stay in place for the next spin. A HACK or a strike releases everything: clean next spin.
 */
export function stickyCells(board: Cell[][], s: ChaseState, windows: readonly HackWindow[]): StickyCell[] {
  if (windows.some((w) => w.result === "hit" || w.result === "fs")) return [];
  const out: StickyCell[] = [];
  for (let r = 0; r < board.length; r += 1) {
    for (let c = 0; c < board[r].length; c += 1) {
      const t = board[r][c];
      if (!t) continue;
      if (isFsCell(t, s.fsSym)) out.push({ r, c, sym: s.fsSym!, evidence: false });
      else if (t.kind === "pay" && s.target && t.payId === s.target) out.push({ r, c, sym: s.target, evidence: true });
    }
  }
  return out;
}

/** Puts the held cells on a freshly generated grid (new uids, pinned; targets stay EVIDENCE). */
export function applySticky(grid: Cell[][], sticky: readonly StickyCell[] | undefined, uid: () => number): Cell[][] {
  if (!sticky || sticky.length === 0) return grid;
  const g = grid.map((row) => row.slice());
  for (const k of sticky) {
    if (!g[k.r] || k.c < 0 || k.c >= g[k.r].length) continue;
    const base: Cell = k.sym === "scatter" ? { uid: uid(), kind: "scatter" } : { uid: uid(), kind: "pay", payId: k.sym };
    g[k.r][k.c] = { ...base, pin: true, ...(k.evidence ? { evidence: true } : {}) };
  }
  return g;
}

/**
 * Held cells the reels may draw over a spinning board. Only a ZÁSAH spin applies them (applySticky):
 * a 4KA TV that interrupts the ZÁSAH spins clean boards, so its free spins must not show them.
 * The cells stay in ChaseState and come back on the next ZÁSAH spin.
 */
export function shownSticky(s: ChaseState | null | undefined, inFs: boolean): readonly StickyCell[] | null {
  if (!s || inFs || !s.sticky?.length) return null;
  return s.sticky;
}

/** Next ZÁSAH spin: held cells after an all-miss spin; a HACK or strike releases them and draws a new target. */
export function advanceChase(
  rng: () => number,
  board: Cell[][],
  live: ChaseState,
  rolled: { windows: readonly HackWindow[]; next: ChaseState },
): ChaseState {
  const released = rolled.windows.some((w) => w.result === "hit" || (w.result === "fs" && !w.cancelled));
  const target = released || !live.target ? rollTarget(rng, rolled.next.fsSym) : live.target;
  return { ...rolled.next, spin: live.spin + 1, target, sticky: released ? [] : stickyCells(board, live, rolled.windows) };
}
