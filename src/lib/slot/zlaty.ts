/**
 * ZLATÝ BONUS (navrh-v3 kap. D, G/P1): once per day (Europe/Bratislava, server clock, lib/slot/server-day) the
 * first bar bonus (KONTROLA / Ž-BOX / KOLESO) is golden: the cap goes 30× → 100× and the ZLATÁ SIM (Martin's gold SIM card, the chip pops out) hands a
 * themed card for the drawn mode, each tuned to the same EV uplift (ZLATY_TARGET_UP × bet per bonus):
 *   KONTROLA  · ZLATÁ POKUTA  — the lowest safe tile the rank does not peek turns into a gold fine (V× bet).
 *   Ž-BOX     · ZLATÝ KURIÉR  — the roof can (kuriérsky príplatok) lands k× more often.
 *   KOLESO    · ZLATÉ VÝSEKY  — value slices and KURIÉR pay × g (same wheel path as a normal run).
 * Anti max-bet: the golden part pays on at most the player's usual stake (median of the last paid spins):
 *   cash = regularX × bet + (goldX − regularX) × min(bet, usual)   (regularX = the same run without gold).
 * The day's gold is spent only after a confirmed golden win (credited uplift > 0, and for KONTROLA the
 * ZLATÁ POKUTA tile was actually picked). A 0, a miss of the gold tile, or a run the gold did not raise
 * recharges the SIM. Payout math of a single run is unchanged.
 * Tuning and acceptance: scripts/feature-sim/zlaty-sim.ts (EV per mode × rank, RTP at 100/500/1000 spins/day).
 */
import type { BonusModeId } from "./bonus-mode.ts";
import { cfgFlag } from "./game-config.ts";
import { rankPeekIds, type PickTile } from "./pick-bonus.ts";

/** Feature flag: default ON. Off with localStorage park-flag-zlaty = "0" or ?zlaty=0 (dev / emergency). */
export const ZLATY_FLAG_DEFAULT = true;
const FLAG_KEY = "park-flag-zlaty";

export function zlatyEnabled(): boolean {
  try {
    if (typeof window !== "undefined") {
      const q = new URLSearchParams(window.location.search).get("zlaty");
      if (q === "0") return false;
      if (q === "1") return true;
      const v = window.localStorage.getItem(FLAG_KEY);
      if (v === "0") return false;
      if (v === "1") return true;
    }
  } catch {
    /* storage blocked: default */
  }
  return cfgFlag("zlaty", ZLATY_FLAG_DEFAULT);
}

/** Cap of the golden bonus (× bet), all three modes. */
export const ZLATY_CAP_X = 100;

/** EV uplift per golden bonus every mode and rank is tuned to (× bet). Was KOLESO at g = 1.6; with the letter choice + 4KA/PAAS phrases (kolesopick, 11. 10.) KOLESO needs g = 1.57 for it (Jožo picks, 800 k paired runs: +1.507; naive +1.490). */
export const ZLATY_TARGET_UP = 1.5;

/** KONTROLA · ZLATÁ POKUTA value (× bet) per rank: exact, kontrolaExactEv(goldBoard) − kontrolaExactEv = target. */
export const ZLATA_POKUTA_X: Record<string, number> = {
  kredit: 6.09,
  sloboda: 6.09,
  smart: 6.26,
  telka: 6.06,
  optika: 6.06,
  duo: 6.06,
  fiveg: 6.06,
  nekonecno: 6.01,
};

/** Ž-BOX · ZLATÝ KURIÉR: P_CAN × k per rank (zlaty-sim.ts tune, 1.5 M paired runs × 9 bisection steps per rank;
 * SMART / 4KA TV / OPTIKA / NEKONEČNO trimmed after the 20 M acceptance run). */
export const ZLATY_KURIER_K: Record<string, number> = {
  kredit: 2.17,
  sloboda: 2.17,
  smart: 2.2,
  telka: 2.16,
  optika: 2.135,
  duo: 2.08,
  fiveg: 2.04,
  nekonecno: 1.975,
};

/** KOLESO · ZLATÉ VÝSEKY: gain of value slices and KURIÉR. */
export const ZLATE_VYSEKY_G = 1.57;

export function zlataPokutaOf(rankId: string | undefined): number {
  return (rankId && ZLATA_POKUTA_X[rankId]) || ZLATA_POKUTA_X.kredit;
}
export function zlatyKurierOf(rankId: string | undefined): number {
  return (rankId && ZLATY_KURIER_K[rankId]) || ZLATY_KURIER_K.kredit;
}

/**
 * KONTROLA board turned gold: the lowest-value safe tile the rank does not peek becomes ZLATÁ POKUTA (V× bet).
 * The rank's peek stays exactly what it would be on the normal board (gold V is above every peek cap).
 */
export function goldBoard(tiles: PickTile[], peekCap: number, peekCount: number, _v: number, packName = "Balík tvojho tieru"): PickTile[] {
  const peek = new Set(rankPeekIds(tiles, peekCap, peekCount));
  let target: PickTile | null = null;
  for (const t of tiles) {
    if (t.payX <= 0 || peek.has(t.id)) continue;
    if (!target || t.payX < target.payX || (t.payX === target.payX && t.id < target.id)) target = t;
  }
  if (!target) return tiles;
  const id = target.id;
  return tiles.map((t) =>
    t.id === id
      ? { ...t, kind: "zlata", payX: 0, baseX: t.payX, packReward: true, title: "BALÍK TIERU", note: packName, zone: "Zlatá zóna" }
      : t,
  );
}

/** KONTROLA result without the gold (same picks): the gold tile counted at its normal value. */
export function kontrolaRegularX(tiles: PickTile[], revealed: boolean[], cleared: boolean, goldX: number): number {
  const g = tiles.find((t) => t.kind === "zlata");
  if (!g || !revealed[g.id] || g.packReward) return goldX;
  const sum = cleared ? goldX / 2 : goldX;
  const reg = sum - g.payX + (g.baseX ?? 0);
  return +((cleared ? reg * 2 : reg)).toFixed(4);
}

function fmtX(x: number): string {
  return `${Number.isInteger(x) ? x : x.toFixed(2).replace(/0$/, "")}×`.replace(".", ",");
}

/* ───────────── usual stake (anti max-bet) ───────────── */

/** Paid spins remembered for the usual stake. */
export const STAKE_WINDOW = 200;
/** Below this many remembered spins the bar's bet itself counts as usual (new player, fresh save). */
export const STAKE_MIN_SAMPLES = 30;

/** Median of the remembered stakes; `bet` when there are too few. */
export function usualStake(stakes: readonly number[], bet: number): number {
  const xs = stakes.filter((x) => Number.isFinite(x) && x > 0);
  if (xs.length < STAKE_MIN_SAMPLES) return bet;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : s[mid - 1];
}

/** Stake the golden part pays on. */
export function goldStakeOf(bet: number, usual: number): number {
  return Math.max(0, Math.min(bet, usual));
}

/** Cash before taxes: normal part on the bet, golden uplift on the usual stake. Never below 0. */
export function goldCash(goldX: number, regularX: number, bet: number, goldStake: number): number {
  const s = goldStakeOf(bet, goldStake);
  return Math.max(0, +(regularX * bet + (goldX - regularX) * s).toFixed(2));
}

/* ───────────── state (PlayerSave.zlaty) ───────────── */

export interface ZlatyModeStat {
  n: number;
  /** Sum of paid × bet (golden runs). */
  x: number;
}

export interface ZlatyState {
  /** Day (Europe/Bratislava) the golden bonus was used (drawn). "" = never. */
  usedDay: string;
  /** Day the "ZLATÝ BONUS DNES ČAKÁ" teaser was shown. */
  teasedDay: string;
  played: number;
  /** Sum of credited golden bonuses (€, before taxes). */
  cash: number;
  /** Sum of the golden uplift credited (€): cash − what the same run pays without gold. */
  extra: number;
  bestX: number;
  bestCash: number;
  /** Day the last golden bonus was paid (streak). */
  playedDay: string;
  /** Days in a row with a golden bonus played. */
  streak: number;
  bestStreak: number;
  byMode: Record<BonusModeId, ZlatyModeStat>;
  /** Ring of the last STAKE_WINDOW paid-spin stakes (base game, no duel, no free spins). */
  stakes: number[];
  /** Day a one-time golden refund was applied (REFUND_DAY). */
  refundDay?: string;
  /** Second one-time re-arm (fix of 15.10): day applied. */
  refund2Day?: string;
  /** Third one-time re-arm (16.–17. 10.): the day it was applied. Set once, never cleared. */
  refund3Day?: string;
  /** Day gold was claimed and its golden run has not settled yet (crash, reload, duel): re-armed on load. */
  openDay?: string;
}

export function emptyZlaty(): ZlatyState {
  return {
    usedDay: "",
    teasedDay: "",
    played: 0,
    cash: 0,
    extra: 0,
    bestX: 0,
    bestCash: 0,
    playedDay: "",
    streak: 0,
    bestStreak: 0,
    byMode: { kontrola: { n: 0, x: 0 }, zbox: { n: 0, x: 0 }, koleso: { n: 0, x: 0 }, zvratene: { n: 0, x: 0 } },
    stakes: [],
  };
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const num = (v: unknown, lo = 0, hi = 1e12) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0);

export function sanitizeZlaty(raw: unknown): ZlatyState {
  const z = emptyZlaty();
  if (!raw || typeof raw !== "object") return z;
  const r = raw as Record<string, unknown>;
  z.usedDay = typeof r.usedDay === "string" && DAY_RE.test(r.usedDay) ? r.usedDay : "";
  z.teasedDay = typeof r.teasedDay === "string" && DAY_RE.test(r.teasedDay) ? r.teasedDay : "";
  z.played = Math.floor(num(r.played, 0, 1e7));
  z.cash = +num(r.cash).toFixed(2);
  z.extra = +num(r.extra, -1e12).toFixed(2);
  z.bestX = num(r.bestX, 0, 1e4);
  z.bestCash = num(r.bestCash);
  z.playedDay = typeof r.playedDay === "string" && DAY_RE.test(r.playedDay) ? r.playedDay : "";
  z.streak = Math.floor(num(r.streak, 0, 1e5));
  z.bestStreak = Math.max(z.streak, Math.floor(num(r.bestStreak, 0, 1e5)));
  const bm = (r.byMode && typeof r.byMode === "object" ? r.byMode : {}) as Record<string, unknown>;
  for (const m of ["kontrola", "zbox", "koleso", "zvratene"] as const) {
    const s = (bm[m] && typeof bm[m] === "object" ? bm[m] : {}) as Record<string, unknown>;
    z.byMode[m] = { n: Math.floor(num(s.n, 0, 1e7)), x: num(s.x, 0, 1e9) };
  }
  if (typeof r.refundDay === "string" && DAY_RE.test(r.refundDay)) z.refundDay = r.refundDay;
  if (typeof r.refund2Day === "string" && DAY_RE.test(r.refund2Day)) z.refund2Day = r.refund2Day;
  if (typeof r.refund3Day === "string" && DAY_RE.test(r.refund3Day)) z.refund3Day = r.refund3Day;
  if (typeof r.openDay === "string" && DAY_RE.test(r.openDay)) z.openDay = r.openDay;
  z.stakes = Array.isArray(r.stakes) ? r.stakes.filter((x): x is number => typeof x === "number" && Number.isFinite(x) && x > 0).slice(-STAKE_WINDOW) : [];
  return z;
}

/** A golden bonus is still waiting today. Day strings compare lexically (YYYY-MM-DD). */
export function goldWaiting(z: ZlatyState, today: string, enabled = true): boolean {
  return enabled && DAY_RE.test(today) && z.usedDay < today;
}

/**
 * The bar filled with the gold waiting: reserve today's gold with the pending bonus.
 * `usedDay` here is only the reservation. `settleGold` spends it after a golden win, or `rechargeGold` /
 * `abortGold` puts it back. A crash mid-run keeps `openDay` so a reload can arm it again.
 */
export function claimGold(z: ZlatyState, today: string): ZlatyState {
  return { ...z, usedDay: today, openDay: today };
}

export function noteStake(z: ZlatyState, bet: number): ZlatyState {
  if (!(bet > 0)) return z;
  const stakes = z.stakes.length >= STAKE_WINDOW ? [...z.stakes.slice(1 - STAKE_WINDOW), bet] : [...z.stakes, bet];
  return { ...z, stakes };
}

function prevDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d - 1));
  return t.toISOString().slice(0, 10);
}

/** A golden bonus paid: stats. `day` = the day it was claimed (pending.goldDay). */
export function recordGold(
  z: ZlatyState,
  r: { mode: BonusModeId; x: number; cash: number; extra: number; day: string },
): ZlatyState {
  const last = z.playedDay;
  const streak = last && last === prevDay(r.day) ? z.streak + 1 : last === r.day ? Math.max(1, z.streak) : 1;
  const bm = { ...z.byMode, [r.mode]: { n: z.byMode[r.mode].n + 1, x: +(z.byMode[r.mode].x + r.x).toFixed(4) } };
  return {
    ...z,
    played: z.played + 1,
    cash: +(z.cash + r.cash).toFixed(2),
    extra: +(z.extra + r.extra).toFixed(2),
    bestX: Math.max(z.bestX, r.x),
    bestCash: Math.max(z.bestCash, r.cash),
    playedDay: r.day > last ? r.day : last,
    streak,
    bestStreak: Math.max(z.bestStreak, streak),
    byMode: bm,
  };
}

/**
 * Confirmed golden win. The 15. 10. fix looked at `cash` (the whole bonus, ordinary tickets included), so a
 * KONTROLA that missed ZLATÁ POKUTA still spent the day whenever another tile paid. The golden win is the
 * credited uplift (`extra` > 0). `hit: false` is an explicit miss of ZLATÁ POKUTA and never spends the day.
 * A zero payout does not spend it either.
 */
export function goldenWin(r: { cash: number; extra: number; hit?: boolean }): boolean {
  if (!(r.cash > 0) || !(r.extra > 0)) return false;
  if (r.hit === false) return false;
  return true;
}

/**
 * A golden run settled. Only a confirmed golden win spends the day's gold. Anything else (0, missed
 * ZLATÁ POKUTA, gold that did not raise the pay) recharges the SIM, so the next bar bonus is golden again.
 */
export function settleGold(
  z: ZlatyState,
  r: { mode: BonusModeId; x: number; cash: number; extra: number; day: string; hit?: boolean },
): { z: ZlatyState; recharged: boolean } {
  const closed = { ...z, openDay: undefined };
  if (goldenWin(r)) return { z: recordGold(closed, r), recharged: false };
  return { z: rechargeGold(closed, r.day), recharged: true };
}

/**
 * A reserved golden run was thrown away before it paid (max win, duel, crash, KONTROLA closed mid-pick).
 * The SIM is armed again. A pending Ž-BOX / KOLESO that will still replay must not call this.
 */
export function abortGold(z: ZlatyState, day: string): ZlatyState {
  return { ...rechargeGold(z, day), openDay: undefined };
}

/**
 * On load. A golden run still saved on the pending bonus is replayed and is not a finished spend.
 * Anything else (KONTROLA already cleared its pending row, a crash, a duel) is armed again.
 */
export function goldOnLoad(z: ZlatyState | null | undefined, pendingHasGold: boolean, today: string): ZlatyState {
  const base = z ?? emptyZlaty();
  if (pendingHasGold) return base;
  return reviveGold(base, today);
}

/** Golden SIM charged again for `day` (the gold is waiting; the teaser may show again). */
export function rechargeGold(z: ZlatyState, day: string): ZlatyState {
  if (!DAY_RE.test(day) || z.usedDay < day) return z;
  const back = prevDay(day);
  return { ...z, usedDay: back, teasedDay: z.teasedDay >= day ? back : z.teasedDay };
}

/** One-time refund: a golden bonus spent on this day (before the recharge rule shipped) is armed again. */
export const REFUND_DAY = "2026-10-15";

export function refundGold(z: ZlatyState, today: string): ZlatyState {
  if (today !== REFUND_DAY || z.refundDay === REFUND_DAY || z.usedDay !== today) return z;
  return { ...rechargeGold(z, today), refundDay: REFUND_DAY };
}

/**
 * On load (no golden bonus pending): one rule for every path. Gold claimed today whose run never settled
 * (closed mid-bonus, duel) is armed again. Plus the second one-time re-arm of 15.10 (the first refund could
 * end at 0 on a client that missed the recharge): old saves cannot tell a 0 run from a paid one.
 */
export function reviveGold(z: ZlatyState, today: string): ZlatyState {
  let out = refundGold(z, today);
  if (out.openDay && out.openDay === today && out.usedDay === today) out = { ...rechargeGold(out, today), openDay: undefined };
  if (today === REFUND_DAY && out.refund2Day !== REFUND_DAY) {
    out = { ...(out.usedDay === today ? rechargeGold(out, today) : out), refund2Day: REFUND_DAY };
  }
  return refund3Gold(out, today);
}

/**
 * One-time refund for gold spent on 15. 10. or 16. 10. (the day was consumed on a zero / missed ZLATÁ POKUTA).
 * Loads on 16. 10. or 17. 10. (Europe/Bratislava) re-arm once: usedDay and openDay are cleared.
 * `refund3Day` is the day it fired, so a second load does nothing.
 */
export const REFUND3_LOAD = ["2026-10-16", "2026-10-17"] as const;
export const REFUND3_USED = ["2026-10-15", "2026-10-16"] as const;

export function refund3Gold(z: ZlatyState, today: string): ZlatyState {
  if (z.refund3Day) return z;
  if (!(REFUND3_LOAD as readonly string[]).includes(today)) return z;
  if (!(REFUND3_USED as readonly string[]).includes(z.usedDay)) return z;
  const teased = (REFUND3_USED as readonly string[]).includes(z.teasedDay) ? "" : z.teasedDay;
  return { ...z, usedDay: "", openDay: undefined, teasedDay: teased, refund3Day: today };
}

/** Save-shaped fields the refund needs. Kept structural so this module does not import the player save. */
export interface Refund3Save {
  zlaty?: ZlatyState;
  updatedAt: number;
  bonusPending?: { gold?: unknown } | null;
}

/**
 * Apply the 16. 10. refund on a save. A pending golden run is left alone (it still plays).
 * When the refund fires, `updatedAt` moves forward so an older mirror copy cannot write the spent day back.
 * Returns the same object when nothing changed.
 */
export function stampRefund3<T extends Refund3Save>(save: T, today: string, now = Date.now()): T {
  if (save.bonusPending?.gold) return save;
  const prev = save.zlaty ?? emptyZlaty();
  const next = refund3Gold(prev, today);
  if (next === prev) return save;
  return { ...save, zlaty: next, updatedAt: Math.max(now, (save.updatedAt || 0) + 1) };
}

/* ───────────── texts ───────────── */

export interface ZlatyCard {
  mode: BonusModeId;
  title: string;
  kicker: string;
  rule: (opts: { v: number; k: number; g: number }) => string;
  short: string;
}

export const ZLATY_CARDS: Record<BonusModeId, ZlatyCard> = {
  kontrola: {
    mode: "kontrola",
    title: "ZLATÝ BALÍK",
    kicker: "KONTROLA",
    rule: () => `Jeden bod na mape ukrýva balík tvojho aktuálneho tieru. Nájdi ho skôr ako odťah.`,
    short: "balík tvojho tieru na mape",
  },
  zbox: {
    mode: "zbox",
    title: "ZLATÝ Ž-BOX",
    kicker: "Ž-BOX",
    rule: ({ k }) => `Kuriérsky príplatok chodí ${fmtX(k)} častejšie a náhodné okná dávajú kontraband (vrátane Jebalginu). Bez stropu výhry.`,
    short: "kontraband v oknách a príplatok častejšie",
  },
  koleso: {
    mode: "koleso",
    title: "ZLATÉ KOLESO",
    kicker: "KOLESO",
    rule: ({ g }) => `Negatívne dieliky nahrádza náhodný kontraband vrátane Jebalginu a hodnotové výseky platia ${fmtX(g)}. Bez stropu výhry.`,
    short: "kontraband namiesto negatívnych dielikov",
  },
  zvratene: {
    mode: "zvratene",
    title: "ZLATÝ BZUČIAK",
    kicker: "ZVRÁTENÉ KARTY",
    rule: () => `Porota platí vyššie násobitele, pri 2/3 máš garantovaný kontraband a 3/3 spúšťa Zlatý bzučiak s Predpisom. Bez stropu výhry.`,
    short: "vyššie násobitele poroty a Zlatý bzučiak",
  },
};

/** Golden info for one bonus run, saved with the pending bonus and passed to the overlays. */
export interface GoldRun {
  day: string;
  /** Usual stake at the moment the bar filled (the golden part pays on min(bet, stake)). */
  stake: number;
}

export function sanitizeGoldRun(raw: unknown): GoldRun | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.day !== "string" || !DAY_RE.test(r.day)) return null;
  const stake = typeof r.stake === "number" && Number.isFinite(r.stake) && r.stake > 0 ? r.stake : 0;
  if (!stake) return null;
  return { day: r.day, stake };
}
