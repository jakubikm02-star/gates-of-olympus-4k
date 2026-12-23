/**
 * BURZA tickets (ULT-33): TUTOVKA, POISTKA, ÚROKOVÁ SADZBA.
 *
 * All three bet on the player's own net result (wins − paid spins, in € at the ticket's locked bet) over a
 * spin window. The odds come from the real engine: scripts/feature-sim/bet-sim.ts measured one paid base
 * spin (a natural 4KA TV folded into its trigger spin) on 300 000 spins → BET_SPIN_DIST (dead rate + 48
 * equal-probability bins of the paying spins, bin means keep the RTP). The tables below are Monte Carlo
 * quantiles of that distribution (100 000+ paths per cell).
 *
 * Fair: every BURZA ticket returns per € what the floor's other tickets do. POISTKA and ÚROKOVÁ SADZBA
 * are tuned to the floor's clear rate; TUTOVKA has its own odds (touching +X is never as likely as the
 * cheap floors) so its payout is scaled by floorRate / odds and the expected payout stays the same.
 */
import type { JobFloor, Span } from "./spend.ts";

export type BetMode = "tutovka" | "poistka" | "urok";
export const BET_MODES: readonly BetMode[] = ["tutovka", "poistka", "urok"];

/** Clear rate of the classic single tickets per floor (ticket-ranges sim). */
export const FLOOR_RATE: Record<JobFloor, number> = { lacna: 0.766, stred: 0.593, draha: 0.396 };

/** One paid base spin in × bet: 0 with 1 − pay, else one of the bins (uniform). */
export const BET_SPIN_DIST = {
  pay: 0.2856,
  dead: 0.7144,
  rtp: 1.2157,
  bins: [0.25,0.25,0.25,0.25,0.25,0.25,0.254,0.4,0.4,0.4,0.4,0.4,0.492,0.5,0.5,0.5,0.641,0.75,0.75,0.777,0.8,0.8,0.863,0.912,1,1,1.009,1.132,1.214,1.314,1.484,1.5,1.549,1.765,1.976,2,2.125,2.416,2.535,2.885,3.375,4.068,5.074,6.937,9.754,11.125,18.7,106.277],
} as const;

export function drawSpinX(rng: () => number): number {
  if (rng() >= BET_SPIN_DIST.pay) return 0;
  const b = BET_SPIN_DIST.bins;
  return b[Math.min(b.length - 1, Math.floor(rng() * b.length))] ?? 0;
}

/** TUTOVKA: P(net touches +T × bet within N spins), N = 20, 25 … 120. */
export const TOUCH_N0 = 20;
export const TOUCH: Record<number, readonly number[]> = {"2":[0.383,0.418,0.446,0.47,0.492,0.512,0.53,0.548,0.563,0.577,0.591,0.605,0.617,0.629,0.64,0.651,0.661,0.671,0.681,0.691,0.701],"3":[0.353,0.388,0.417,0.442,0.465,0.485,0.504,0.522,0.538,0.553,0.568,0.582,0.595,0.607,0.62,0.631,0.641,0.652,0.663,0.673,0.683],"4":[0.326,0.361,0.39,0.415,0.439,0.46,0.479,0.498,0.514,0.53,0.546,0.56,0.574,0.587,0.6,0.611,0.622,0.634,0.644,0.655,0.666],"5":[0.302,0.337,0.366,0.392,0.416,0.438,0.458,0.477,0.494,0.511,0.527,0.542,0.556,0.569,0.582,0.594,0.606,0.618,0.629,0.641,0.652],"6":[0.281,0.316,0.345,0.372,0.396,0.418,0.439,0.458,0.476,0.493,0.51,0.525,0.54,0.554,0.567,0.58,0.592,0.604,0.616,0.627,0.639],"8":[0.246,0.28,0.309,0.336,0.361,0.385,0.406,0.427,0.445,0.463,0.48,0.496,0.512,0.527,0.541,0.554,0.567,0.58,0.593,0.605,0.618],"10":[0.214,0.247,0.276,0.303,0.329,0.353,0.375,0.397,0.416,0.434,0.452,0.47,0.486,0.502,0.517,0.531,0.544,0.558,0.571,0.584,0.597],"12":[0.19,0.222,0.251,0.279,0.304,0.329,0.352,0.374,0.394,0.412,0.431,0.449,0.466,0.482,0.498,0.512,0.527,0.541,0.554,0.568,0.581],"15":[0.164,0.195,0.224,0.251,0.277,0.302,0.325,0.347,0.367,0.387,0.406,0.424,0.442,0.459,0.475,0.49,0.506,0.52,0.534,0.548,0.562],"20":[0.131,0.161,0.189,0.216,0.242,0.266,0.29,0.313,0.334,0.354,0.374,0.393,0.411,0.429,0.447,0.462,0.478,0.494,0.509,0.523,0.538]};

/** POISTKA: loss limit (× bet) the net stays above with the floor's rate. Rows: N = first, +5 … */
export const POISTKA_N: Record<JobFloor, Span> = { lacna: [15, 30], stred: [20, 40], draha: [30, 60] };
export const POISTKA_L: Record<JobFloor, readonly number[]> = {
  lacna: [11.89, 15.13, 18.17, 21.05],
  stred: [12.89, 15.18, 17.46, 19.5, 21.61],
  draha: [12.94, 14.44, 15.8, 17.18, 18.45, 19.73, 20.84],
};
/** ÚROKOVÁ SADZBA: final net (× bet) reached with the floor's rate. Same rows as POISTKA. */
export const UROK_N: Record<JobFloor, Span> = POISTKA_N;
export const UROK_G: Record<JobFloor, readonly number[]> = {
  lacna: [-11.68, -14.79, -17.57, -20.26],
  stred: [-11.77, -13.56, -15.22, -16.89, -18.31],
  draha: [-7.27, -7.82, -8.42, -8.73, -8.67, -8.28, -7.44],
};
/** TUTOVKA targets (× bet) and windows per floor. */
export const TUTOVKA_T: Record<JobFloor, readonly number[]> = { lacna: [2, 3], stred: [4, 5, 6, 8], draha: [10, 12, 15, 20] };
export const TUTOVKA_N: Record<JobFloor, Span> = { lacna: [40, 80], stred: [50, 90], draha: [60, 120] };

export interface BetPlan {
  mode: BetMode;
  /** Spin window. */
  n: number;
  /** Goal in × bet: TUTOVKA +target, POISTKA loss limit (positive), ÚROK final net (signed). */
  goalX: number;
  /** Chance to clear. */
  p: number;
  /** Payout factor vs the floor's usual band (1 = same; TUTOVKA > 1). */
  payScale: number;
  /** 0 easiest … 1 hardest inside the floor. */
  hard: number;
}

function pick<T>(bag: readonly T[], rng: () => number): T {
  return bag[Math.max(0, Math.min(bag.length - 1, Math.floor(rng() * bag.length)))] as T;
}

function drawN(rng: () => number, s: Span): { n: number; i: number; steps: number } {
  const steps = Math.round((s[1] - s[0]) / 5) + 1;
  const i = Math.min(steps - 1, Math.floor(rng() * steps));
  return { n: s[0] + i * 5, i, steps };
}

export function touchOdds(t: number, n: number): number {
  const row = TOUCH[t];
  if (!row) return 0;
  const i = Math.max(0, Math.min(row.length - 1, Math.round((n - TOUCH_N0) / 5)));
  return row[i] ?? 0;
}

/** Round to half a bet, toward the easier side so the odds never drop below the table. */
function halfEasy(x: number, up: boolean): number {
  return up ? Math.ceil(x * 2) / 2 : Math.floor(x * 2) / 2;
}

export function planBet(mode: BetMode, floor: JobFloor, rng: () => number): BetPlan {
  const rate = FLOOR_RATE[floor];
  if (mode === "tutovka") {
    const t = pick(TUTOVKA_T[floor], rng);
    const w = drawN(rng, TUTOVKA_N[floor]);
    const p = touchOdds(t, w.n);
    const ti = TUTOVKA_T[floor].indexOf(t);
    const hard = (ti / Math.max(1, TUTOVKA_T[floor].length - 1) + (1 - w.i / Math.max(1, w.steps - 1))) / 2;
    return { mode, n: w.n, goalX: t, p, payScale: rate / Math.max(0.05, p), hard };
  }
  const span = mode === "poistka" ? POISTKA_N[floor] : UROK_N[floor];
  const rows = mode === "poistka" ? POISTKA_L[floor] : UROK_G[floor];
  const w = drawN(rng, span);
  const raw = rows[Math.min(rows.length - 1, w.i)] ?? 0;
  // POISTKA: a wider limit is easier (round up). ÚROK: a lower floor is easier (round down).
  const goalX = mode === "poistka" ? halfEasy(raw, true) : halfEasy(raw, false);
  return { mode, n: w.n, goalX, p: rate, payScale: 1, hard: 0.5 };
}

/** Return-to-player style rate shown on ÚROKOVÁ SADZBA: wins ≥ rate × what the window costs. */
export function urokRate(goalX: number, n: number): number {
  return Math.round(((n + goalX) / Math.max(1, n)) * 100);
}

export type BetVerdict = "run" | "ok" | "fail";

/** Where a running BURZA ticket stands after net € with spun of n spins. */
export function betVerdict(mode: BetMode, net: number, goal: number, spun: number, n: number, low = net): BetVerdict {
  const eps = 1e-9;
  if (mode === "tutovka") {
    if (net + eps >= goal) return "ok";
    return spun >= n ? "fail" : "run";
  }
  if (mode === "poistka") {
    if (low < -goal - eps) return "fail";
    return spun >= n ? "ok" : "run";
  }
  if (spun < n) return "run";
  return net + eps >= goal ? "ok" : "fail";
}

/** One simulated ticket in × bet (tests and tuning). */
export function simBet(plan: Pick<BetPlan, "mode" | "n" | "goalX">, rng: () => number): boolean {
  let net = 0;
  let low = 0;
  for (let i = 1; i <= plan.n; i++) {
    net += drawSpinX(rng) - 1;
    if (net < low) low = net;
    const v = betVerdict(plan.mode, net, plan.goalX, i, plan.n, low);
    if (v !== "run") return v === "ok";
  }
  return betVerdict(plan.mode, net, plan.goalX, plan.n, plan.n, low) === "ok";
}

/**
 * Needle of the center-zero meter. Right = toward the goal, left = away from it.
 * TUTOVKA / ÚROK: the net itself (more net = closer). POISTKA: the net too (more net = farther from the limit).
 * pos and mark are −1 … 1 of the half-scale; mark = the goal line (TUTOVKA, ÚROK) or the limit (POISTKA).
 */
export function betMeter(mode: BetMode, net: number, goal: number, prevNet?: number): { pos: number; mark: number; trend: -1 | 0 | 1 } {
  const g = mode === "poistka" ? -Math.abs(goal) : goal;
  // Fixed scale anchored strictly to the goal so the target flag never moves when net runs off to one side.
  const span = Math.max(Math.abs(g) * 1.25, 1e-6);
  const clamp = (v: number) => Math.max(-1, Math.min(1, v / span));
  const d = prevNet == null ? 0 : net - prevNet;
  return { pos: clamp(net), mark: clamp(g), trend: d > 1e-9 ? 1 : d < -1e-9 ? -1 : 0 };
}

/**
 * Center-zero bar geometry in % of the track (shelf bar under the reels, same meaning as the ticket window):
 * start = 50 %, right (green) = toward the goal / away from the limit, left (red) = toward failure.
 */
export function centerBar(pos: number, mark = 0): { left: number; width: number; needle: number; mark: number; side: "good" | "bad" | "zero" } {
  const p = Number.isFinite(pos) ? Math.max(-1, Math.min(1, pos)) : 0;
  const m = Number.isFinite(mark) ? Math.max(-1, Math.min(1, mark)) : 0;
  const r = (v: number) => Math.round(v * 100) / 100;
  return {
    left: r(p >= 0 ? 50 : 50 + p * 50),
    width: r(Math.abs(p) * 50),
    needle: r(50 + p * 50),
    mark: r(50 + m * 50),
    side: p > 1e-6 ? "good" : p < -1e-6 ? "bad" : "zero",
  };
}

export const BET_TITLES: Record<BetMode, string> = { tutovka: "TUTOVKA", poistka: "POISTKA", urok: "ÚROKOVÁ SADZBA" };
