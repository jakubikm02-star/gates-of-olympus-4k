/**
 * Which tax-period sound slot a paid win plays (lib/slot/audio playTaxMod). Pure, node:test covers it.
 * DAŇOVÝ ÚRAD took from the win → "taxDebuff"; BEZ DANE added to it → "taxBuff"; no change → none.
 */
export const TAX_DEBUFF_CUE = "taxDebuff";
export const TAX_BUFF_CUE = "taxBuff";

export function taxCueFor(delta: number): typeof TAX_DEBUFF_CUE | typeof TAX_BUFF_CUE | null {
  if (!Number.isFinite(delta) || Math.abs(delta) < 0.01) return null;
  return delta < 0 ? TAX_DEBUFF_CUE : TAX_BUFF_CUE;
}

export type TaxSlot = typeof TAX_DEBUFF_CUE | typeof TAX_BUFF_CUE;

/** Each slot has two recordings (public/sfx/pack): one is picked at random every time the slot fires. */
export const TAX_VARIANTS: Readonly<Record<TaxSlot, readonly [string, string]>> = {
  taxDebuff: ["taxDebuff", "taxDebuff2"],
  taxBuff: ["taxBuff", "taxBuff2"],
};

/** 50 / 50 pick between the slot's two files. `rng` is injectable for tests. */
export function pickTaxVariant(slot: TaxSlot, rng: () => number = Math.random): string {
  const v = TAX_VARIANTS[slot];
  return v[rng() < 0.5 ? 0 : 1];
}

export interface TaxPlayerDeps {
  /** Starts the file; `done` must run when it ends. Returns its length in ms, or null when nothing started (no sound loaded). */
  start: (key: string, done: () => void) => number | null;
  rng?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
  /** Slack added to the file length before the safety cleanup frees the slot. */
  slackMs?: number;
}

/**
 * Strict per-slot guard: while one recording of a slot is playing, the same slot never starts again
 * (neither variant, no overlay). The slot is freed by the `ended` callback, and by a safety timer
 * (length + slack) in case the end event never arrives. Debuff and buff are independent slots.
 */
export function createTaxPlayer(deps: TaxPlayerDeps) {
  const rng = deps.rng ?? Math.random;
  const setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((id) => clearTimeout(id as ReturnType<typeof setTimeout>));
  const slack = deps.slackMs ?? 1500;
  const busy = new Set<TaxSlot>();
  const timers = new Map<TaxSlot, unknown>();

  const release = (slot: TaxSlot, token: number, tokens: Map<TaxSlot, number>) => {
    if (tokens.get(slot) !== token) return;
    busy.delete(slot);
    if (timers.has(slot)) clearTimer(timers.get(slot));
    timers.delete(slot);
  };
  const tokens = new Map<TaxSlot, number>();

  return {
    isBusy: (slot: TaxSlot): boolean => busy.has(slot),
    /** true when a recording started; false when the slot is still playing or has no sound loaded. */
    play(slot: TaxSlot): boolean {
      if (busy.has(slot)) return false;
      const first = pickTaxVariant(slot, rng);
      const v = TAX_VARIANTS[slot];
      const order = [first, first === v[0] ? v[1] : v[0]];
      for (const key of order) {
        const token = (tokens.get(slot) ?? 0) + 1;
        tokens.set(slot, token);
        busy.add(slot);
        const ms = deps.start(key, () => release(slot, token, tokens));
        if (ms == null) {
          busy.delete(slot);
          continue;
        }
        if (busy.has(slot)) {
          timers.set(slot, setTimer(() => release(slot, token, tokens), Math.max(0, ms) + slack));
        }
        return true;
      }
      return false;
    },
  };
}

/**
 * Daňové zvuky (+ / −) hrajú najviac na 1 náhodnom spine z obdobia (max 15 spinov po ZÁSAHU).
 * `pickTaxCueSpin(left)` vyberie hodnotu `left` (zostávajúce spiny vrátane aktuálneho), na ktorej zvuk zaznie.
 */
export function pickTaxCueSpin(left: number, rng: () => number = Math.random): number {
  const n = Math.max(1, Math.floor(left));
  return 1 + Math.floor(Math.min(0.999999, Math.max(0, rng())) * n);
}

/** true, keď je tento spin (podľa zostávajúcich spinov obdobia) ten vybraný. */
export function taxCueAllowed(left: number | null | undefined, picked: number | null): boolean {
  if (picked == null || left == null) return false;
  return left === picked;
}

/**
 * 15-spinový rozpočet pre daňovú hlášku (BEZ DANE / DAŇOVÝ ÚRAD):
 * - zaručene zaznie aspoň 1× za 15-spinové obdobie (aj keby padli samé mŕtve spiny),
 * - nikdy nezaznie viac ako 2× za 15-spinové obdobie,
 * - nikdy sa nespustí dvakrát na tom istom spine.
 */
export interface TaxCueBudget {
  played: number;
  firstAt: number;
  secondAt: number | null;
  lastLeft: number | null;
}

export const TAX_CUE_MAX_PER_PERIOD = 2;

export function armTaxCueBudget(totalSpins: number, rng: () => number = Math.random): TaxCueBudget {
  const n = Math.max(1, Math.floor(totalSpins));
  const r1 = Math.min(0.999999, Math.max(0, rng()));
  const r2 = Math.min(0.999999, Math.max(0, rng()));
  const r3 = Math.min(0.999999, Math.max(0, rng()));
  // First target in upper ~65% of the period so the first win in the period reliably catches it.
  const minFirst = Math.max(1, Math.ceil(n * 0.4));
  const firstAt = minFirst + Math.floor(r1 * (n - minFirst + 1));
  // ~55% chance of a second cue later in the period, spaced at least 3 spins after firstAt.
  const maxSecond = firstAt - 3;
  const secondAt = maxSecond >= 1 && r2 < 0.55 ? 1 + Math.floor(r3 * maxSecond) : null;
  return { played: 0, firstAt, secondAt, lastLeft: null };
}

export function shouldPlayTaxCue(
  budget: TaxCueBudget,
  left: number | null | undefined,
  isWin: boolean,
): boolean {
  if (left == null || !Number.isFinite(left)) return false;
  if (budget.played >= TAX_CUE_MAX_PER_PERIOD) return false;
  if (budget.lastLeft === left) return false;
  if (budget.played === 0) {
    if (isWin && left <= budget.firstAt) return true;
    // Last spin of the 15-spin period: guarantee at least 1 cue even if no earlier spin won.
    if (!isWin && left <= 1) return true;
    return false;
  }
  if (budget.played === 1 && budget.secondAt != null) {
    return isWin && left <= budget.secondAt;
  }
  return false;
}

export function noteTaxCuePlayed(budget: TaxCueBudget, left: number): TaxCueBudget {
  return { ...budget, played: budget.played + 1, lastLeft: left };
}
