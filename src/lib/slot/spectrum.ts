/**
 * PARKVOLT SPEKTRUM — CHÉMIA PLECHOVIEK (remake 2026-12-11).
 *
 * A modifier over the existing multiplier cans. No new symbol. Active only from rank
 * NEKONEČNO, and only on a base spin (off in ZÁSAH, 4KA TV, bonus buy and VERSUS).
 * With the layer off the classic slot is untouched: nothing here runs.
 *
 * Every can gets its own colour the moment it lands (paintCan: deterministic from
 * player + Bratislava day + spin counter + can uid, so the board shows the colour on the
 * drop and the settle step reads the very same colour). On a winning spin the colours
 * resolve:
 *  - one colour per can, each with a strong good face and a strong bad face (7 mechanics
 *    that touch the cans, the orb sum, the spin win, extra cascade steps, ZÁSAH heat,
 *    the KONTROLA bar, a carried boost onto the next win or the 1-FTTB pot),
 *  - board chemistry when 2+ coloured cans land together: FÚZIA (same colour),
 *    REAKCIA / SPÄTNÝ ÚDER (two colours), SKRAT (opposites: SKRATOVÝ VÝBUCH),
 *  - cross-spin chemistry from the 12-spin ring lamps (short cooldown).
 * No colour or combo touches RP. Acceptance: scripts/feature-sim/spektrum-chemia-sim.ts.
 *
 * 13. 12. 2026 (Martin): every can rolls its face 50 / 50 (good = bad), with no fairness caps. A lingering
 * negative can (its ring lamp still lit) never makes the next can negative: the new can rolls its own face
 * normally and the old can's REAL bad effect is carried over onto it at ECHO_FRAC (45 %) strength (ECHO).
 *
 * 1-FTTB stays client-side. Orange EXEKÚCIA parks a share of the spin win on the save
 * (`pending`) until a real 1-FTTB claim.
 * Only colours and their colour combos exist (12. 12. 2026: ČIERNA DIERA and ŽIVÁ VODA were removed).
 */

import { cfgFlag } from "./game-config.ts";
import { cloneGrid, createRng, countScatters, evaluate, tumble, withoutScatterPay, withZeroPay } from "./engine.ts";
import { FS_TRIGGER_SCATTERS, MAX_WIN_X, ORB_TABLE, PAY_SYMBOLS, payForCount, scatterPay, type Cell } from "./symbols.ts";
import { CASHBACK_CAP, CASHBACK_STEP, addCashback, cutCashback, sanitizeCashback } from "./cashback.ts";

/** Kill switch. Default on. Off with ?spektrum=0 or localStorage park-flag-spektrum=0. */
export const SPECTRUM_FLAG_DEFAULT = true;
const FLAG_KEY = "park-flag-spektrum";

export function spectrumEnabled(): boolean {
  try {
    if (typeof window !== "undefined") {
      const q = new URLSearchParams(window.location.search).get("spektrum");
      if (q === "0") return false;
      if (q === "1") return true;
      const v = window.localStorage.getItem(FLAG_KEY);
      if (v === "0") return false;
      if (v === "1") return true;
    }
  } catch {
    /* storage blocked: default */
  }
  return cfgFlag("spektrum", SPECTRUM_FLAG_DEFAULT);
}

export function spectrumActive(opts: {
  enabled?: boolean;
  /** Legacy (RP liga). Od remaku Tier systému (2026-12-13) Spektrum beží od KREDIT tieru, rank ho už nehradí. */
  rankId?: string;
  free: boolean;
  chase: boolean;
  buy: boolean;
  duel: boolean;
}): boolean {
  if (opts.enabled === false) return false;
  return !opts.free && !opts.chase && !opts.buy && !opts.duel;
}


export interface SpectrumTune {
  /** P(good face) for the seven colours. Index matches COLORS. */
  p: readonly number[];
  /** Extra gate for a cross-spin (ring) combination once the cooldown is over. */
  comboP: number;
  calmW: number;
  normalW: number;
  stormW: number;
  /** Global strength of every effect (1 = full size). Weather scales it. */
  amp: number;
  /** P(a landed can stays plain). */
  neutralP?: number;
  /** Mood / support / opponent weights for a coloured can. */
  roleW?: readonly [number, number, number];
  /** P(a coloured can is one of the four colours outside today's three). */
  wildP?: number;
  /** Spins between two cross-spin combinations. */
  comboGap?: number;
  /** P(two colours on one board REAGUJÚ well) — else SPÄTNÝ ÚDER. 0,5 = equal chance. */
  reactP?: number;
  /** P(opposite colours collide into SKRATOVÝ VÝBUCH). */
  clashP?: number;
}

/** Ring lamp length, in spins. */
export const LIT_SPINS = 12;
/** Cross-spin combination cooldown (was 20). */
export const COMBO_GAP = 4;
export const NEUTRAL_P = 0.3;
export const ROLE_W: readonly [number, number, number] = [0.42, 0.33, 0.25];
export const WILD_P = 0.1;
export const REACT_P = 0.5;
/** P(good face) of every colour: exactly 50 / 50 (Martin, 13. 12. 2026). */
export const GOOD_P = 0.5;
/** Strength of a lingering negative can's effect when it is carried over onto the next activated can (40–50 %). */
export const ECHO_FRAC = 0.45;
/** P(opposite colours really collide into SKRATOVÝ VÝBUCH). Same as the old non-hole share of SKRAT (1 − 0,78). Otherwise each can keeps its own face. */
export const CLASH_P = 0.22;
/** Carried boost (SIGNÁL sticky + VERNOSŤ mirror), cap in orb-sum units. */
export const CARRY_CAP = 50;
/** SIGNÁL ZÁMOK: longest lock, in spins. */
export const LOCK_MAX = 15;
/**
 * SIGNÁL ZÁMOK (ULT-63, 18. 12. 2026, Martin): the lock length is rolled by RNG, no longer taken from the
 * losing streak before. Weights 1 … 15 spins follow the distribution the old losing-streak rule produced
 * (2 000 000 base spins, average 2,82), so the average lock stays about the same; short locks stay common.
 */
export const LOCK_RNG_WEIGHTS: readonly number[] = [7064, 2153, 1479, 1118, 798, 605, 445, 302, 188, 135, 107, 75, 55, 42, 97];

/** Roll the SIGNÁL lock length (1 … LOCK_MAX) from the side RNG stream. */
export function rollLockSpins(rng: () => number): number {
  let total = 0;
  for (const w of LOCK_RNG_WEIGHTS) total += w;
  let r = rng() * total;
  for (let i = 0; i < LOCK_RNG_WEIGHTS.length; i++) {
    r -= LOCK_RNG_WEIGHTS[i];
    if (r < 0) return Math.min(LOCK_MAX, i + 1);
  }
  return LOCK_RNG_WEIGHTS.length;
}

export interface SpectrumLock {
  /** Can value added to every win while the lock holds. */
  val: number;
  spins: number;
  r: number;
  c: number;
  color: number;
}

/**
 * Tuned with scripts/feature-sim/spektrum-chemia-sim.ts (CRN, NEKONEČNO) so the layer swings
 * hard both ways but the base-game return stays close to the classic slot.
 */
export const SPECTRUM_TUNE: SpectrumTune = {
  // Good and bad faces are equally likely: 50 / 50 for every colour.
  p: [GOOD_P, GOOD_P, GOOD_P, GOOD_P, GOOD_P, GOOD_P, GOOD_P],
  comboP: 1,
  calmW: 0.4,
  normalW: 0.45,
  stormW: 0.15,
  amp: 1,
  neutralP: NEUTRAL_P,
  roleW: ROLE_W,
  wildP: WILD_P,
  comboGap: COMBO_GAP,
  reactP: REACT_P,
  clashP: CLASH_P,
};

export interface SpectrumColor {
  id: number;
  name: string;
  emotion: string;
  hex: string;
  /** CSS hue-rotate companion for the temporary tint. */
  hue: number;
  /** Index of the opposite colour, or -1 for the centre (blue). */
  opposite: number;
}

export const COLORS: readonly SpectrumColor[] = [
  { id: 0, name: "REKLAMÁCIA", emotion: "zlosť", hex: "#e23b3b", hue: -16, opposite: 5 },
  { id: 1, name: "PRÍPLATOK", emotion: "chamtivosť", hex: "#ff8a1e", hue: 18, opposite: 6 },
  { id: 2, name: "UPOMIENKA", emotion: "strach", hex: "#ffe14a", hue: 48, opposite: 3 },
  { id: 3, name: "SIGNÁL", emotion: "vôľa", hex: "#3dde6a", hue: 100, opposite: 2 },
  { id: 4, name: "ČAKAČKA", emotion: "nádej", hex: "#3aa0ff", hue: 195, opposite: -1 },
  { id: 5, name: "SOLIDARITA", emotion: "súcit", hex: "#6a4dff", hue: 235, opposite: 0 },
  { id: 6, name: "VERNOSŤ", emotion: "láska", hex: "#d24dff", hue: 285, opposite: 1 },
];

export const ROLE_MOOD = "NÁLADA";
export const ROLE_SUPPORT = "PODPORA";
export const ROLE_OPPONENT = "PROTIVNÍK";

const WEATHER_NAME = ["Pokojný deň", "Bežný", "Búrka"] as const;

/** Good / bad face names, short enough for the can tag. */
export const FACE_NAME: Readonly<Record<number, { good: string; bad: string }>> = {
  0: { good: "OVERCHARGE", bad: "POKRČENÁ" },
  1: { good: "UPGRADE VLNA", bad: "EXEKÚCIA" },
  2: { good: "4KA TV PLECHOVKY", bad: "HLÁSENIE" },
  3: { good: "ZÁMOK", bad: "TUMBLE −30 %" },
  4: { good: "ČISTIČ", bad: "CASHBACK BAR" },
  5: { good: "REŤAZOVKA", bad: "BLOK BONUSU" },
  6: { good: "ZRKADLO", bad: "ROZCHOD" },
};

/** One sentence, the first time that colour (or combo) lands. No outside names, no RP. A bad face that stays lit is carried on to the next can at 45 % (ECHO_NAME). */
/** What each BAD face does when a lingering negative can is carried over onto the next can (ECHO_FRAC strength). */
export const ECHO_NAME: Readonly<Record<number, string>> = {
  0: "POKRČENÁ: najsilnejšia plechovka −45 % hodnoty",
  1: "EXEKÚCIA: 45 % výhry do 1-FTTB",
  2: "HLÁSENIE: výhra ×0,84 a +16 ZÁSAH",
  3: "TUMBLE: každý tumble −13,5 % násobiča",
  4: "CASHBACK BAR: −45 % hodnoty plechovky v %",
  5: "BLOK BONUSU: 45 % šanca, že sa 4KA TV nespustí",
  6: "ROZCHOD: zásoba −45 %, výhra ×0,91, 45 % šanca na −0,5× Cashback",
};

export const COLOR_TIP: Readonly<Record<number, string>> = {
  0: "REKLAMÁCIA: plechovka ×2 a všetko okolo nej +25 %, alebo sa pokrčí na 0× (len ona).",
  1: "PRÍPLATOK: UPGRADE VLNA +35 % ostatným plechovkám, alebo EXEKÚCIA: celá výhra spinu ide do 1-FTTB.",
  2: "UPOMIENKA je hlásenie (+35 ZÁSAH). Dobrá: keď ZÁSAH naskočí, padá v ňom toľko plechoviek ako v 4KA TV. Zlá: výhra ×0,65.",
  3: "SIGNÁL: ZÁMOK podrží plechovku náhodný počet spinov (1 až 15, najčastejšie krátko). Kým drží, pri mŕtvom spine nerobí nič, pri výhre sa pripočíta k násobiču ako bežná plechovka. Zlá: každý tumble −30 % násobiča.",
  4: "ČAKAČKA (ČISTIČ): odpáli 2 najpočetnejšie symboly na ploche, tie sa hneď vyplatia a potom príde skutočný tumble (ostatné symboly spadnú, nové padnú, nové zhluky platia) a +12 baru, alebo vyprázdni Cashback bar o toľko %, koľko má plechovka (50× = −50 %).",
  5: "SOLIDARITA: REŤAZOVKA a symboly okolo sa zmenia na jeden rovnaký, alebo BLOK BONUSU: 4KA TV sa nespustí.",
  6: "VERNOSŤ: ZRKADLO odloží 35 % hodnoty plechovky (najviac +50×) a pripočíta ich k násobiču najbližšej výhry, plus +0,5× Cashback; alebo ROZCHOD: zmaže zásobu a výhra ×0,8.",
};

export interface SpectrumState {
  day: string;
  mood: number;
  support: number;
  opponent: number;
  /** 0 calm, 1 normal, 2 storm. */
  weather: number;
  prevMoods: number[];
  prevStorms: number[];
  seen: number[];
  /** Spins left on each of the 7 ring slots. */
  lit: number[];
  sinceCombo: number;
  badId: number;
  badN: number;
  debt: number;
  sinceStorm: number;
  /** Eligible spins, so the side seed never repeats after a reload. */
  n: number;
  /** Credits parked for 1-FTTB (orange EXEKÚCIA). Not in the shared pool. */
  pending: number;
  /** VERNOSŤ: multiplier bonus stored for the next Cashback bonus (lib/slot/cashback), 0 … 2. Not reset by day. */
  cashback: number;
  /** SIGNÁL DRŽÁK: orb-sum carried onto the next winning Spektrum spin. Older saves: 0. */
  carry: number;
  /** VERNOSŤ ZRKADLO: orb-sum mirrored onto the next winning Spektrum spin. Older saves: 0. */
  mirror: number;
  /** Consecutive Spektrum spins without a win (SIGNÁL lock length). Older saves: 0. */
  losing: number;
  /** SIGNÁL ZÁMOK: the pinned can and its spins left. null = none. */
  lock: SpectrumLock | null;
  /** UPOMIENKA good: the next ZÁSAH drops cans at the 4KA TV rate. 0/1. */
  yellowArm: number;
  /** The running ZÁSAH drops cans at the 4KA TV rate (set when it starts while armed). 0/1. */
  yellowChase: number;
  /** SOLIDARITA bad without a bonus on that spin: the next Spektrum spin cannot trigger 4KA TV. 0/1. */
  bonusBlock: number;
  /** Per colour 0/1: the last can of that colour resolved BAD and its lamp still glows. The next activated can carries its effect (ECHO). Older saves: all 0. */
  echo: number[];
  /**
   * ULT-45: per colour, which side the lit lamp shines on: 1 = last resolved GOOD (green ▲),
   * −1 = last resolved BAD (red ▼, the ODRAZ lamp), 0 = lit without a resolved face (dead spin) or dark.
   * Visual only (arrow on the carton can). Older saves: missing → bad where echo is set, else 0.
   */
  side: number[];
}

export function emptySpectrum(): SpectrumState {
  return {
    day: "",
    mood: 0,
    support: 1,
    opponent: 5,
    weather: 1,
    prevMoods: [],
    prevStorms: [],
    seen: [],
    lit: [0, 0, 0, 0, 0, 0, 0],
    sinceCombo: COMBO_GAP,
    badId: -1,
    badN: 0,
    debt: 0,
    sinceStorm: 30,
    n: 0,
    pending: 0,
    cashback: 0,
    carry: 0,
    mirror: 0,
    losing: 0,
    lock: null,
    yellowArm: 0,
    yellowChase: 0,
    bonusBlock: 0,
    echo: [0, 0, 0, 0, 0, 0, 0],
    side: [0, 0, 0, 0, 0, 0, 0],
  };
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

function clampNum(v: unknown, min: number, max: number): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
}

function idList(raw: unknown, max: number, hi: number): number[] {
  if (!Array.isArray(raw)) return [];
  const out: number[] = [];
  for (const v of raw) {
    const n = clampInt(v, 0, hi, -1);
    if (n >= 0 && out.length < max) out.push(n);
  }
  return out;
}

/**
 * Old saves have no `spectrum` (or no carry / mirror). Anything broken falls back to a fresh day.
 * Only the fields of SpectrumState are copied, so the retired ČIERNA DIERA / ŽIVÁ VODA fields of older saves
 * (white, black, fttb / fttb1 echo counter, triad, ringAge, neutrals, neutralsDay) are dropped. A "seen" tip of
 * the retired white / black cans (ids 7, 8) is dropped too.
 */
export function sanitizeSpectrum(raw: unknown): SpectrumState {
  const e = emptySpectrum();
  if (!raw || typeof raw !== "object") return e;
  const r = raw as Record<string, unknown>;
  e.day = typeof r.day === "string" ? r.day.slice(0, 16) : "";
  e.mood = clampInt(r.mood, 0, 6, 0);
  e.support = clampInt(r.support, 0, 6, 1);
  e.opponent = clampInt(r.opponent, 0, 6, 5);
  e.weather = clampInt(r.weather, 0, 2, 1);
  e.prevMoods = idList(r.prevMoods, 3, 6);
  e.prevStorms = idList(r.prevStorms, 3, 1);
  e.seen = Array.isArray(r.seen) ? idList(r.seen.filter((v) => typeof v === "number" && v >= 0 && v <= 6), 12, 6) : [];
  const lit = idList(r.lit, 7, LIT_SPINS);
  for (let i = 0; i < 7; i++) e.lit[i] = lit[i] ?? 0;
  // Old saves carry the 20-spin gate: the shorter cooldown simply applies from the next spin.
  e.sinceCombo = clampInt(r.sinceCombo, 0, 10_000, COMBO_GAP);
  e.badId = clampInt(r.badId, -1, 6, -1);
  e.badN = clampInt(r.badN, 0, 8, 0);
  e.debt = clampInt(r.debt, 0, 100, 0);
  e.sinceStorm = clampInt(r.sinceStorm, 0, 10_000, 30);
  e.n = clampInt(r.n, 0, 2_000_000_000, 0);
  const pending = typeof r.pending === "number" ? r.pending : Number(r.pending);
  e.pending = Number.isFinite(pending) ? Math.min(1_000_000, Math.max(0, Math.round(pending * 100) / 100)) : 0;
  e.cashback = sanitizeCashback(r.cashback);
  e.carry = clampNum(r.carry, 0, CARRY_CAP);
  e.mirror = clampNum(r.mirror, 0, CARRY_CAP);
  e.losing = clampInt(r.losing, 0, 999, 0);
  e.lock = sanitizeLock(r.lock);
  e.yellowArm = clampInt(r.yellowArm, 0, 1, 0);
  e.yellowChase = clampInt(r.yellowChase, 0, 1, 0);
  e.bonusBlock = clampInt(r.bonusBlock, 0, 1, 0);
  const echo = Array.isArray(r.echo) ? r.echo : [];
  for (let i = 0; i < 7; i++) e.echo[i] = clampInt(echo[i], 0, 1, 0) === 1 && e.lit[i] > 0 ? 1 : 0;
  const side = Array.isArray(r.side) ? r.side : null;
  for (let i = 0; i < 7; i++) {
    if (e.lit[i] <= 0) e.side[i] = 0;
    else if (e.echo[i] === 1) e.side[i] = -1;
    else if (side) e.side[i] = clampInt(side[i], -1, 1, 0) === 1 ? 1 : 0;
    else e.side[i] = 0;
  }
  return e;
}

function sanitizeLock(raw: unknown): SpectrumLock | null {
  if (!raw || typeof raw !== "object") return null;
  const l = raw as Record<string, unknown>;
  const spins = clampInt(l.spins, 0, LOCK_MAX, 0);
  const val = clampNum(l.val, 0, 1000);
  if (spins <= 0 || val <= 0) return null;
  return { val, spins, r: clampInt(l.r, 0, 4, 0), c: clampInt(l.c, 0, 5, 0), color: clampInt(l.color, 0, 6, 3) };
}

/** FNV-1a, 32-bit. Stable across reloads. */
export function hash32(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pickOrb(rng: () => number): number {
  let total = 0;
  for (const it of ORB_TABLE) total += it.w;
  let r = rng() * total;
  for (const it of ORB_TABLE) {
    r -= it.w;
    if (r <= 0) return it.value;
  }
  return ORB_TABLE[ORB_TABLE.length - 1].value;
}

function neighbors(id: number): number[] {
  const opp = COLORS[id].opposite;
  const raw = [(id + 6) % 7, (id + 1) % 7];
  return raw.filter((n) => n !== opp);
}

export function isOpposite(a: number, b: number): boolean {
  return a >= 0 && a <= 6 && COLORS[a].opposite === b;
}

export interface DayPlan {
  mood: number;
  support: number;
  opponent: number;
  weather: number;
}

/** Weather roll. A storm in any of the previous 3 days bans today's storm (max 1 day in 4). */
export function rollWeather(rng: () => number, prevStorms: readonly number[], tune: SpectrumTune = SPECTRUM_TUNE): number {
  const banned = prevStorms.some((s) => s === 1);
  const calm = Math.max(0, tune.calmW);
  const normal = Math.max(0, tune.normalW);
  const storm = banned ? 0 : Math.max(0, tune.stormW);
  const total = calm + normal + storm || 1;
  const r = rng() * total;
  if (r < calm) return 0;
  if (r < calm + normal) return 1;
  return storm > 0 ? 2 : 1;
}

/** Grammar of one day. Deterministic for (playerId, date, history). */
export function rollDay(
  playerId: string,
  day: string,
  prevMoods: readonly number[],
  prevStorms: readonly number[],
  tune: SpectrumTune = SPECTRUM_TUNE,
): DayPlan {
  const rng = createRng(hash32(`${playerId}|${day}|den`));
  const weights = COLORS.map((c) => (prevMoods.includes(c.id) ? 0.5 : 1));
  const total = weights.reduce((s, w) => s + w, 0);
  let r = rng() * total;
  let mood = 0;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r <= 0) {
      mood = i;
      break;
    }
  }
  const neigh = neighbors(mood);
  const support = neigh[Math.floor(rng() * neigh.length)] ?? (mood + 1) % 7;
  const opp = COLORS[mood].opposite;
  const rest: number[] = [];
  for (let i = 0; i < 7; i++) if (i !== mood && i !== support) rest.push(i);
  let opponent = rest[Math.floor(rng() * rest.length)] ?? support;
  if (opp >= 0 && opp !== support && rng() < 0.6) opponent = opp;
  const weather = rollWeather(rng, prevStorms, tune);
  return { mood, support, opponent, weather };
}

/* ------------------------------------------------------------------ painting */

/** Seed of one spin's paint. Fixed for the whole spin (state.n ticks only after it settles). */
export function paintSeed(playerId: string, day: string, n: number): string {
  return `${playerId || "hrac"}|${day || "1970-01-01"}|${n}`;
}

export interface PaintPlan {
  seed: string;
  mood: number;
  support: number;
  opponent: number;
}

/** Snapshot the hook keeps for the whole spin, so every drop paints the same as the settle step. */
export function paintPlan(state: SpectrumState, playerId: string, day: string): PaintPlan {
  return { seed: paintSeed(playerId, day, state.n), mood: state.mood, support: state.support, opponent: state.opponent };
}

/** Colour of one landed can (0–6), or null for a plain can. Pure and deterministic. */
export function paintCan(plan: PaintPlan, uid: number, tune: SpectrumTune = SPECTRUM_TUNE): number | null {
  const r = createRng(hash32(`${plan.seed}|can|${uid}`));
  const neutral = tune.neutralP ?? NEUTRAL_P;
  if (r() < neutral) return null;
  const trio = [plan.mood, plan.support, plan.opponent];
  const wild = tune.wildP ?? WILD_P;
  if (r() < wild) {
    const others = [0, 1, 2, 3, 4, 5, 6].filter((id) => !trio.includes(id));
    if (others.length) return others[Math.floor(r() * others.length)] ?? others[0];
  }
  const w = tune.roleW ?? ROLE_W;
  const total = w[0] + w[1] + w[2] || 1;
  const x = r() * total;
  if (x < w[0]) return plan.mood;
  if (x < w[0] + w[1]) return plan.support;
  return plan.opponent;
}

/* ------------------------------------------------------------------ settle */

export interface SpectrumInput {
  /** DAŇOVÁ KOBRA: this symbol pays 0 € also in REŤAZOVKA and ČISTIČ. */
  zeroSym?: Cell["payId"] | "scatter" | null;
  sequenceX: number;
  orbSum: number;
  tumbles: number;
  orbs: readonly { uid: number; mult: number }[];
  hitMax: boolean;
  basePaidX: number;
  /** Colours the board showed, aligned with `orbs` (null = plain). Omit to paint from the state. */
  colors?: readonly (number | null)[];
  /** Final board (positions for REKLAMÁCIA's ring and SOLIDARITA's morph). Omit: those parts do nothing. */
  grid?: readonly (readonly SpecCell[])[];
  /** This spin reached the 4KA TV trigger (SOLIDARITA bad blocks it). */
  fsTrigger?: boolean;
  /** Ante bet on this spin: the REŤAZOVKA refill uses the same strip as the normal tumble. */
  ante?: boolean;
}

export interface SpectrumHooks {
  /** Every can on the board takes this colour (tests, debug). */
  forceColor?: number;
  forceFace?: "good" | "bad";
  /** Opposite colours: true = SKRATOVÝ VÝBUCH, false = no collision (tests, debug). */
  forceClash?: boolean;
  /** Kept for old callers: with forceColor every can is coloured anyway. */
  forceColored?: boolean;
  /**
   * Manažérka Magda od vedľa: called once for every BAD face roll (one roll per FÚZIA / SPÄTNÝ ÚDER group).
   * true = the face turns into the GOOD face of the same colour. Must use its own RNG stream.
   */
  rescue?: () => boolean;
}

export type ComboKind = "fusion" | "reaction" | "backfire" | "clash";

export interface SpectrumCombo {
  kind: ComboKind;
  /** Banner text, e.g. "FÚZIA · REKLAMÁCIA ×1,5". */
  name: string;
  good: boolean;
  /** Cans linked on the board (beam overlay), in board order. */
  uids: number[];
  colors: number[];
  /** True when the combo came from the ring lamps (an earlier spin), not only this board. */
  ring: boolean;
}

export interface SpectrumCan {
  uid: number;
  color: number;
  /** null = landed on a dead spin (colour only, no effect). */
  good: boolean | null;
  label: string;
  /** Printed value before / after the chemistry. */
  mult: number;
  val: number;
  /** Rolled BAD and was turned GOOD by hooks.rescue. Absent otherwise. */
  rescued?: boolean;
}

export interface SpectrumFx {
  paidX: number;
  /** Sum the HUD may show as the multiplier. */
  appliedSum: number;
  touched: boolean;
  label: string;
  tip: string | null;
  /** 0–6 colour, null = no tint. Main colour of the spin. */
  color: number | null;
  /** Main can, or null when the effect covers the board. */
  uid: number | null;
  pity: number;
  heat: number;
  /** Always 0 since the remake. */
  ticket: number;
  streak: -1 | 0 | 1;
  /** VERNOSŤ: change of the stored Cashback multiplier this spin (+0,5 / −0,5 / 0). */
  cashbackDelta: number;
  /** Stored Cashback multiplier after this spin. */
  cashback: number;
  /** Share of the win parked for 1-FTTB, in bet-multiples. */
  ulicaX: number;
  event: "none" | "tint" | "pair" | "cancel" | "fusion" | "reaction" | "clash" | "carry";
  /** Every coloured can on the board with its own face. */
  cans: SpectrumCan[];
  combo: SpectrumCombo | null;
  /** Orb-sum used this spin from the carried boosts (DRŽÁK + ZRKADLO). */
  carryUsed: number;
  /** Carried boosts waiting for the next win, after this spin. */
  carry: number;
  mirror: number;
  /** Real extra tumbles run (ČISTIČ): each blows up the 2 most common pay symbols, pays them and refills. */
  extraSteps: number;
  /** The real extra tumble on the board (pop frames for the animation, final board, win it paid). */
  clean: SpectrumClean | null;
  /** Plain-Slovak one-liner of what the combo did (exact mechanics), "" without a combo. */
  explain: string;
  /** Positive, negative or mixed overall impact versus the classic pay of this spin. */
  tone: "good" | "bad" | "wild" | "none";
  /** SOLIDARITA bad (or its shield): 4KA TV must not trigger on this spin. */
  blockBonus: boolean;
  /** UPOMIENKA good armed 4KA TV cans for the next ZÁSAH. */
  yellowArm: boolean;
  /** Cells REKLAMÁCIA boosted +25 %. */
  boost: { r: number; c: number }[];
  /** Cells SOLIDARITA turned into one symbol. */
  morph: { cells: { r: number; c: number }[]; payId: string } | null;
  /** REŤAZOVKA: the tumble chain after the swap (wins, pops, refills). null = no morph. */
  morphRun: MorphChain | null;
  /** SIGNÁL lock after this spin. */
  lock: SpectrumLock | null;
  /** Lock value used on this win. */
  lockUsed: number;
  /** ČAKAČKA bad: cashback bar points drained (requested). */
  drain: number;
  /** SIGNÁL bad TUMBLE −30 %: factor left on the multiplier sum (1 = no cut). Visual only. */
  tumbleCut: number;
  /** ECHO: the real bad effect of a lingering negative can, carried onto this spin's can at ECHO_FRAC strength. null = none. */
  echo: SpectrumEcho | null;
  /** ZRKADLO + DRŽÁK: orb-sum units of the carried store that this spin used (before the day's weather). */
  mirrorUsed: number;
  /** ZRKADLO: extra win it added to this spin's payout, in bet multiples (paid with the mirror − paid without). */
  mirrorX: number;
  /** 1-FTTB: share of the win ripped out and parked in the 1-FTTB pot, as a fraction of the full win (0–1). */
  takeShare: number;
}

export interface SpectrumEcho {
  /** Colour of the old negative can whose effect travels on. */
  color: number;
  /** Face name that was carried, e.g. "HLÁSENIE". */
  face: string;
  /** Strength of the carry-over versus a direct hit (0,45). */
  frac: number;
  /** Plain Slovak: what was carried and how strong. */
  text: string;
}

export interface SpectrumHud {
  on: boolean;
  weather: number;
  weatherLabel: string;
  roles: { id: number; name: string; role: string; hex: string }[];
  lit: number[];
  pending: number;
  /** Stored Cashback multiplier (VERNOSŤ), 0 … 2. */
  cashback: number;
  /** SIGNÁL DRŽÁK waiting for the next win (orb-sum). */
  carry: number;
  /** VERNOSŤ ZRKADLO waiting for the next win (orb-sum). */
  mirror: number;
  lock: SpectrumLock | null;
  yellowArm: boolean;
  yellowChase: boolean;
  bonusBlock: boolean;
  /** Spins left of the pause between two cross-spin combos (0 = ready). */
  comboWait: number;
  /** Colours of lingering NEGATIVE cans (lamp lit): the next activated can carries their real bad effect at ECHO_FRAC strength. */
  echo: number[];
  /** ULT-45: per colour side of the lit lamp: 1 good (green ▲), −1 bad (red ▼), 0 unknown / dark. */
  side: number[];
}

function blankFx(paidX: number, state: SpectrumState): SpectrumFx {
  return {
    paidX,
    appliedSum: 0,
    touched: false,
    label: "",
    tip: null,
    color: null,
    uid: null,
    pity: 0,
    heat: 0,
    ticket: 0,
    streak: 0,
    cashbackDelta: 0,
    cashback: state.cashback,
    ulicaX: 0,
    event: "none",
    cans: [],
    combo: null,
    carryUsed: 0,
    carry: state.carry,
    mirror: state.mirror,
    extraSteps: 0,
    clean: null,
    explain: "",
    tone: "none",
    blockBonus: false,
    yellowArm: false,
    boost: [],
    morph: null,
    morphRun: null,
    lock: state.lock,
    lockUsed: 0,
    drain: 0,
    tumbleCut: 1,
    echo: null,
    takeShare: 0,
    mirrorUsed: 0,
    mirrorX: 0,
  };
}

function tipFor(state: SpectrumState, id: number): string | null {
  if (state.seen.includes(id)) return null;
  state.seen = [...state.seen, id].slice(-12);
  return COLOR_TIP[id] ?? null;
}

function markRing(state: SpectrumState, color: number): void {
  if (color >= 0 && color <= 6) state.lit[color] = LIT_SPINS;
}

/** Strength of the day: calm 0,8, normal 1, storm 1,25 (× tune.amp). */
export function weatherAmp(weather: number, tune: SpectrumTune = SPECTRUM_TUNE): number {
  const amp = tune.amp > 0 ? tune.amp : 1;
  return (weather === 0 ? 0.8 : weather === 2 ? 1.25 : 1) * amp;
}

/** Board cell as the settle step needs it (structural: the engine Cell fits). */
export interface SpecCell {
  kind: string;
  payId?: string | null;
  uid: number;
  gone?: boolean;
}

interface Bag {
  cans: SpectrumCan[];
  /** Plain (uncoloured) cans: chemistry still moves them. */
  plain: { uid: number; val: number }[];
  sumMul: number;
  /** Product of SIGNÁL bad tumble cuts. Does not change the payout rule. */
  tumbleCut: number;
  winMul: number;
  take: number;
  pity: number;
  heat: number;
  mirrorOut: number;
  clearStore: boolean;
  steps: number;
  /** Extra tumble-win (bet multiples) from REKLAMÁCIA's neighbours and SOLIDARITA's morph. */
  seqAdd: number;
  cash: -1 | 0 | 1;
  cashDelta: number;
  /** ČAKAČKA bad: cashback bar points to drain (0–100 % of the full bar). */
  drain: number;
  yellowArm: boolean;
  blockBonus: boolean;
  lock: SpectrumLock | null;
  boost: { r: number; c: number }[];
  morph: { cells: { r: number; c: number }[]; payId: string } | null;
  /** Share of the carried store (DRŽÁK + ZRKADLO) that survives this spin. 1 = all, 0 = wiped (ROZCHOD), 0,55 = ECHO of ROZCHOD. */
  storeKeep: number;
  ctx: FaceCtx;
}

interface FaceCtx {
  seq: number;
  tumbles: number;
  losing: number;
  grid: readonly (readonly SpecCell[])[] | null;
  pos: Map<number, { r: number; c: number }>;
  rng: () => number;
}

/** Scale an effect factor around 1 by the day's strength: k(2, 1.25) = 2.25. */
function k(f: number, a: number): number {
  return Math.max(0, 1 + (f - 1) * a);
}

function others(bag: Bag, uid: number): { val: number }[] {
  return [...bag.cans.filter((c) => c.uid !== uid), ...bag.plain];
}

function topVal(bag: Bag): number {
  let m = 0;
  for (const c of bag.cans) m = Math.max(m, c.val);
  for (const c of bag.plain) m = Math.max(m, c.val);
  return m;
}

/** The 8 cells around (r, c) that exist on the 6×5 board. */
export function ring8(r: number, c: number, rows = 5, cols = 6): { r: number; c: number }[] {
  const out: { r: number; c: number }[] = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const y = r + dr;
      const x = c + dc;
      if (y >= 0 && y < rows && x >= 0 && x < cols) out.push({ r: y, c: x });
    }
  }
  return out;
}

const isPay = (cell: SpecCell | undefined): cell is SpecCell => Boolean(cell && !cell.gone && cell.kind === "pay" && cell.payId);

/** REKLAMÁCIA good: +25 % to every symbol around the can (cans in the ring ×1,25, pay symbols add 1/8 of 25 % of the tumble win each). */
function boostRing(can: SpectrumCan, bag: Bag, a: number): number {
  const at = bag.ctx.pos.get(can.uid);
  const grid = bag.ctx.grid;
  if (!at || !grid) return 0;
  let pays = 0;
  for (const p of ring8(at.r, at.c, grid.length, grid[0]?.length ?? 6)) {
    const cell = grid[p.r]?.[p.c];
    if (!cell || cell.gone) continue;
    if (cell.kind === "mult") {
      const hit = bag.cans.find((x) => x.uid === cell.uid) ?? bag.plain.find((x) => x.uid === cell.uid);
      if (hit) hit.val *= k(1.25, a);
    } else if (isPay(cell)) pays += 1;
    else continue;
    if (!bag.boost.some((b) => b.r === p.r && b.c === p.c)) bag.boost.push(p);
  }
  bag.seqAdd += bag.ctx.seq * 0.25 * a * (pays / 8);
  return pays;
}

/** SOLIDARITA good: every pay symbol around the can turns into one random symbol; a new 8+ cluster pays and tumbles (morphChain). */
function morphRing(can: SpectrumCan, bag: Bag): void {
  const at = bag.ctx.pos.get(can.uid);
  const grid = bag.ctx.grid;
  if (!at || !grid || bag.morph) return;
  const cells = ring8(at.r, at.c, grid.length, grid[0]?.length ?? 6).filter((p) => isPay(grid[p.r]?.[p.c]));
  if (!cells.length) return;
  const ids = PAY_SYMBOLS.map((p) => p.id);
  const payId = ids[Math.floor(bag.ctx.rng() * ids.length)] ?? ids[0];
  bag.morph = { cells, payId };
}

export interface MorphFrame {
  /** "win" = the morphed (or refilled) board shows an 8+ cluster: winners light up, then pop and tumble. "scatter" = only a scatter pay, nothing pops. */
  kind: "win" | "scatter";
  mask: boolean[][];
  before: Cell[][];
  after: Cell[][];
  /** Win of this step in bet multiples (cluster pays + any new scatter pay), before the cans multiply it. */
  winX: number;
  wins: { payId: string; count: number; payX: number }[];
}

export interface MorphChain {
  /** Board right after the REŤAZOVKA swap, before any pop. */
  morphed: Cell[][];
  frames: MorphFrame[];
  /** Cluster + scatter wins of the chain (bet multiples, before the cans multiply it). */
  winX: number;
  board: Cell[][];
  /** Highest scatter count seen during the chain. */
  scatterPeak: number;
  /** Scatters that dropped in during the chain reached the 4KA TV trigger. */
  fsTrigger: boolean;
  tumbles: number;
}

/**
 * REŤAZOVKA (SOLIDARITA good): after the swap the board is evaluated again with the normal win rules. Every 8+
 * cluster pays (paytable + equipped-card boost, exactly like evaluate), pops and tumbles; new symbols fall in and the
 * chain goes on until the board has no win. Scatter pays only the increase over what the spin already paid.
 * No new cans drop in (the can sum of this spin is already settled), same as ČISTIČ.
 */
export function morphChain(
  grid: readonly (readonly SpecCell[])[],
  morph: { cells: { r: number; c: number }[]; payId: string },
  rng: () => number,
  opts: { ante?: boolean; blockScatter?: boolean; fsTrigger?: number; zeroSym?: Cell["payId"] | "scatter" | null } = {},
): MorphChain {
  const morphed = cloneGrid(grid as unknown as Cell[][]).map((row, r) =>
    row.map((cell, c) => {
      const x = { ...cell, fall: 0, gone: false };
      return morph.cells.some((m) => m.r === r && m.c === c) && x.kind === "pay" ? { ...x, payId: morph.payId as Cell["payId"] } : x;
    }),
  );
  let b: Cell[][] = morphed;
  const frames: MorphFrame[] = [];
  let winX = 0;
  let tumbles = 0;
  let scatterLocked = scatterPay(countScatters(grid as unknown as Cell[][]));
  let scatterPeak = countScatters(b);
  for (let k = 0; k < 48; k++) {
    const ev = withZeroPay(opts.blockScatter ? withoutScatterPay(evaluate(b)) : evaluate(b), opts.zeroSym);
    scatterPeak = Math.max(scatterPeak, ev.scatterCount);
    const sPay = opts.blockScatter || opts.zeroSym === "scatter" ? 0 : scatterPay(ev.scatterCount);
    const clusterX = ev.winX - sPay;
    const scatterDelta = Math.max(0, sPay - scatterLocked);
    scatterLocked = Math.max(scatterLocked, sPay);
    const stepX = clusterX + scatterDelta;
    if (stepX <= 0) break;
    const mask = ev.winMask.map((row, r) => row.map((v, c) => v && b[r][c].kind !== "scatter" && b[r][c].kind !== "park"));
    const pops = mask.some((row) => row.some(Boolean));
    winX += stepX;
    const wins = ev.wins.filter((w) => w.payId !== "scatter" || scatterDelta > 0).map((w) => ({ payId: w.payId as string, count: w.count, payX: w.payId === "scatter" ? scatterDelta : w.payX }));
    if (!pops) {
      frames.push({ kind: "scatter", mask: ev.winMask.map((row) => [...row]), before: b, after: b, winX: stepX, wins });
      break;
    }
    const after = tumble(b, mask, rng, Boolean(opts.ante));
    frames.push({ kind: "win", mask, before: b, after, winX: stepX, wins });
    b = after;
    tumbles += 1;
  }
  const trigger = opts.fsTrigger ?? 4;
  return {
    morphed,
    frames,
    winX,
    board: b.map((row) => row.map((c) => ({ ...c, fall: 0, gone: false }))),
    scatterPeak,
    fsTrigger: !opts.blockScatter && scatterPeak >= trigger,
    tumbles,
  };
}

export interface CleanFrame {
  /** "clean" = ČISTIČ blew up the 2 most common pay symbols; "cluster" = a new 8+ cluster from the refill popped. */
  kind: "clean" | "cluster";
  ids: string[];
  mask: boolean[][];
  before: Cell[][];
  after: Cell[][];
  /** Win of this frame in bet multiples: the blast payout for the clean pop, the cluster pay for a cascade. */
  winX: number;
}

export interface SpectrumClean {
  frames: CleanFrame[];
  /** Blast payout + cascade wins of the clean (bet multiples, before the cans multiply it). */
  winX: number;
  board: Cell[][];
}

const poppable = (cell: Cell): boolean => !cell.pin && !cell.evidence && cell.kind !== "scatter" && cell.kind !== "park";

/** The 2 pay symbols with the most cells on the board right now (ties: paytable order). Pinned / evidence cells do not count. */
export function topPaySymbols(grid: readonly (readonly SpecCell[])[], n = 2): string[] {
  const counts = new Map<string, number>();
  for (const row of grid) {
    for (const cell of row) {
      const c = cell as unknown as Cell;
      if (c.kind !== "pay" || !c.payId || c.gone || !poppable(c)) continue;
      counts.set(c.payId, (counts.get(c.payId) ?? 0) + 1);
    }
  }
  const order = PAY_SYMBOLS.map((p) => p.id as string);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || order.indexOf(a[0]) - order.indexOf(b[0]))
    .slice(0, n)
    .map(([id]) => id);
}

/**
 * What the ČISTIČ pop pays for the pay symbols it pops (bet multiples). Per symbol kind with `n` cells:
 * 8+ pays the paytable tier exactly like a cluster (8–9 / 10–11 / 12+), 1–7 pays n/8 of the 8-cell pay.
 */
export function blastPayX(grid: readonly (readonly SpecCell[])[], mask: readonly (readonly boolean[])[]): number {
  const counts = new Map<string, number>();
  grid.forEach((row, r) =>
    row.forEach((cell, c) => {
      const x = cell as unknown as Cell;
      if (mask[r]?.[c] && x.kind === "pay" && x.payId) counts.set(x.payId, (counts.get(x.payId) ?? 0) + 1);
    }),
  );
  let total = 0;
  for (const [id, n] of counts) {
    const sym = PAY_SYMBOLS.find((p) => p.id === id);
    if (!sym) continue;
    total += n >= 8 ? payForCount(sym.pays, n) : (n / 8) * sym.pays[0];
  }
  return Math.round(total * 1e6) / 1e6;
}

/**
 * ČISTIČ: a REAL extra tumble. Every cell of the 2 most common pay symbols pops (cans, scatters, 1-FTTB tickets,
 * ZÁSAH sticky / evidence cells stay; the other symbols stay and fall) and PAYS OUT right there (blastPayX), gravity
 * drops what is left, a fresh refill falls into every cleared cell, and any new 8+ cluster pays and cascades like a normal tumble. No new cans drop in. `steps` cleans run back to back.
 */
export function cleanTumble(grid: readonly (readonly SpecCell[])[], rng: () => number, steps = 1, zeroSym?: Cell["payId"] | "scatter" | null): SpectrumClean | null {
  let b: Cell[][] = cloneGrid(grid as unknown as Cell[][]).map((row) => row.map((c) => ({ ...c, fall: 0, gone: false })));
  const frames: CleanFrame[] = [];
  let winX = 0;
  for (let s = 0; s < steps; s++) {
    const ids = topPaySymbols(b, 2);
    if (!ids.length) break;
    const mask = b.map((row) => row.map((cell) => poppable(cell) && cell.kind === "pay" && !!cell.payId && ids.includes(cell.payId)));
    if (!mask.some((row) => row.some(Boolean))) break;
    const blast = blastPayX(b, zeroSym ? mask.map((row, r) => row.map((v, c) => v && b[r][c].payId !== zeroSym)) : mask);
    winX += blast;
    let after = tumble(b, mask, rng, false);
    frames.push({ kind: "clean", ids: zeroSym ? ids.filter((id) => id !== zeroSym) : ids, mask, before: b, after, winX: blast });
    b = after;
    for (let k = 0; k < 48; k++) {
      const ev = withZeroPay(withoutScatterPay(evaluate(b)), zeroSym);
      if (ev.winX <= 0) break;
      const m = ev.winMask.map((row, r) => row.map((v, c) => v && poppable(b[r][c])));
      if (!m.some((row) => row.some(Boolean))) break;
      winX += ev.winX;
      after = tumble(b, m, rng, false);
      frames.push({ kind: "cluster", ids: ev.wins.map((w) => w.payId as string), mask: m, before: b, after, winX: ev.winX });
      b = after;
    }
  }
  return frames.length ? { frames, winX, board: b } : null;
}

/** One colour face on one can. `a` = strength (weather × combo boost). */
function applyFace(color: number, good: boolean, can: SpectrumCan, bag: Bag, a: number): string {
  const rest = others(bag, can.uid);
  if (good) {
    if (color === 0) {
      can.val *= k(2, a);
      for (const o of rest) o.val *= k(1.15, a);
      boostRing(can, bag, a);
      return `×${trim(k(2, a))} · OKOLIE +25 %`;
    }
    if (color === 1) {
      if (rest.length === 0) can.val *= k(1.35, a);
      else for (const o of rest) o.val *= k(1.35, a);
      return "UPGRADE VLNA";
    }
    if (color === 2) {
      // Hlásenie is a negative event; the good side arms 4KA TV cans for the ZÁSAH it may trigger.
      bag.heat += Math.round(35 * a);
      bag.yellowArm = true;
      return "ZÁSAH = 4KA TV PLECHOVKY";
    }
    if (color === 3) {
      // ULT-63: dĺžka zámku podľa RNG, nie podľa predošlej série prehier.
      const spins = rollLockSpins(bag.ctx.rng);
      const at = bag.ctx.pos.get(can.uid) ?? { r: 2, c: 2 };
      if (!bag.lock || can.val * spins > bag.lock.val * bag.lock.spins) bag.lock = { val: can.val, spins, r: at.r, c: at.c, color };
      return `ZÁMOK ${spins} SP`;
    }
    if (color === 4) {
      bag.steps += 1;
      bag.pity += Math.round(12 * a);
      return "ČISTIČ · EXTRA TUMBLE";
    }
    if (color === 5) {
      const top = topVal(bag);
      if (rest.length === 0) can.val *= k(1.35, a);
      else for (const o of rest) o.val += top * 0.35 * a;
      morphRing(can, bag);
      return "REŤAZOVKA · PREMENA";
    }
    const put = Math.min(CARRY_CAP, can.val * 0.35 * a);
    bag.mirrorOut += put;
    bag.cash = 1;
    return `ZRKADLO +${trim(put)}×`;
  }
  if (color === 0) {
    // Crushed: only this can drops to 0×, nothing else is touched.
    can.val = 0;
    return "POKRČENÁ 0×";
  }
  if (color === 1) {
    bag.take = 1;
    return "CELÁ VÝHRA → 1-FTTB";
  }
  if (color === 2) {
    bag.heat += Math.round(35 * a);
    bag.winMul *= k(0.65, a);
    return `HLÁSENIE · ×${trim(k(0.65, a))}`;
  }
  if (color === 3) {
    const n = Math.max(1, bag.ctx.tumbles);
    const cut = Math.pow(k(0.7, a), n);
    bag.sumMul *= cut;
    bag.tumbleCut *= cut;
    return n > 1 ? `TUMBLE −30 % ×${n}` : "TUMBLE −30 %";
  }
  if (color === 4) {
    bag.drain = Math.max(bag.drain, Math.round(can.val));
    return `CASHBACK BAR −${Math.round(can.val)} %`;
  }
  if (color === 5) {
    bag.blockBonus = true;
    return "BLOK BONUSU";
  }
  bag.clearStore = true;
  bag.cash = -1;
  bag.winMul *= k(0.8, a);
  return "ROZCHOD";
}

/** Single-face roll: exactly 50 / 50 (tune.p), independent of every earlier face. No fairness caps, no debt, no lamp bias. */
function rollFace(color: number, rng: () => number, tune: SpectrumTune, hooks?: SpectrumHooks): boolean {
  if (hooks?.forceFace === "good") return true;
  if (hooks?.forceFace === "bad") return false;
  return rng() < (tune.p[color] ?? GOOD_P);
}

/** Strongest can on the board (coloured or plain), the target of a carried POKRČENÁ / CASHBACK BAR. */
function leadVal(bag: Bag): { val: number } | null {
  let best: { val: number } | null = null;
  for (const c of [...bag.cans, ...bag.plain]) if (!best || c.val > best.val) best = c;
  return best;
}

/**
 * ECHO: the REAL bad face of a lingering negative can, carried onto the newly activated can at `frac` (45 %) of the
 * direct strength. Every bad face has its own explicit weakened form (see ECHO_NAME):
 *  0 POKRČENÁ   strongest can × (1 − frac)            (direct: 0×)
 *  1 EXEKÚCIA   frac of the win → 1-FTTB              (direct: all)
 *  2 HLÁSENIE   win ×k(0,65; a·frac), ZÁSAH +35·a·frac (direct: ×k(0,65; a), +35·a)
 *  3 TUMBLE     every tumble ×k(0,7; a·frac)          (direct: ×k(0,7; a))
 *  4 CASHBACK   bar −round(strongest can · frac) %    (direct: −round(can) %)
 *  5 BLOK       frac chance the 4KA TV is blocked     (direct: always)
 *  6 ROZCHOD    store × (1 − frac), win ×k(0,8; a·frac), frac chance of −0,5× Cashback (direct: store wiped, ×k(0,8; a), −0,5×)
 * It never changes the face of the new can: that one is rolled normally, 50 / 50.
 */
function applyEcho(color: number, bag: Bag, a: number, rng: () => number, frac: number = ECHO_FRAC): void {
  const af = a * frac;
  if (color === 0) {
    const lead = leadVal(bag);
    if (lead) lead.val *= 1 - frac;
  } else if (color === 1) {
    bag.take = Math.max(bag.take, frac);
  } else if (color === 2) {
    bag.heat += Math.round(35 * af);
    bag.winMul *= k(0.65, af);
  } else if (color === 3) {
    const cut = Math.pow(k(0.7, af), Math.max(1, bag.ctx.tumbles));
    bag.sumMul *= cut;
    bag.tumbleCut *= cut;
  } else if (color === 4) {
    const lead = leadVal(bag);
    bag.drain = Math.max(bag.drain, Math.round((lead?.val ?? 0) * frac));
  } else if (color === 5) {
    if (rng() < frac) bag.blockBonus = true;
  } else {
    bag.storeKeep *= 1 - frac;
    bag.winMul *= k(0.8, af);
    if (bag.cash === 0 && rng() < frac) bag.cash = -1;
  }
}

/** Exact cents of a win that a 1-FTTB take splits: `parked` goes into the pot, `cash` is paid, `gross` = parked + cash (to the cent). */
export function splitUlica(paidX: number, ulicaX: number, bet: number): { parked: number; cash: number; gross: number } {
  const c2 = (n: number) => +n.toFixed(2);
  const parked = c2(Math.max(0, ulicaX) * bet);
  const gross = c2((Math.max(0, paidX) + Math.max(0, ulicaX)) * bet);
  return { parked, gross, cash: c2(Math.max(0, gross - parked)) };
}

const PAIR_NAME: Readonly<Record<string, string>> = {
  "0-1": "PREŤAŽENIE",
  "0-4": "ČISTÝ ÚDER",
  "2-4": "ELEKTRICKÝ ZÁSAH",
  "5-6": "REŤAZOVÉ ZRKADLO",
  "3-4": "ZELENÁ VLNA",
  "1-2": "ZLATÁ HORÚČKA",
};

export function pairName(a: number, b: number): string {
  const key = a < b ? `${a}-${b}` : `${b}-${a}`;
  return PAIR_NAME[key] ?? "SYNERGIA";
}

/** ČAKAČKA bad: drain `points` percentage points of the FULL cashback bar (cap = 100 %). 30 % − 50 = 0 %. */
export function drainCashback(stored: number, points: number): { next: number; delta: number } {
  const cur = sanitizeCashback(stored);
  const pct = (cur / CASHBACK_CAP) * 100;
  const left = Math.max(0, pct - Math.max(0, points));
  const next = Math.max(0, Math.floor(((left / 100) * CASHBACK_CAP) / CASHBACK_STEP + 1e-9) * CASHBACK_STEP);
  return { next, delta: next - cur };
}

function settleCashback(state: SpectrumState, bag: Bag): void {
  if (bag.drain > 0) {
    const r = drainCashback(state.cashback, bag.drain);
    state.cashback = r.next;
    bag.cashDelta = r.delta;
  }
  if (bag.cash > 0) {
    const r = addCashback(state.cashback);
    state.cashback = r.next;
    bag.cashDelta += r.delta;
  } else if (bag.cash < 0) {
    const r = cutCashback(state.cashback);
    state.cashback = r.next;
    bag.cashDelta += r.delta;
  }
}

function tick(state: SpectrumState, amplified: boolean): void {
  state.n += 1;
  for (let i = 0; i < 7; i++) {
    if (state.lit[i] > 0) state.lit[i] -= 1;
    if (state.lit[i] <= 0 && state.echo?.[i]) state.echo[i] = 0;
    if (state.lit[i] <= 0 && state.side?.[i]) state.side[i] = 0;
  }
  if (state.lock) {
    state.lock = state.lock.spins > 1 ? { ...state.lock, spins: state.lock.spins - 1 } : null;
  }
  if (amplified) state.sinceStorm = 0;
  else state.sinceStorm += 1;
  state.sinceCombo += 1;
}

/** Roll today's grammar if the Bratislava date changed. Does not tick the ring. */
export function syncSpectrumDay(state: SpectrumState, playerId: string, day: string): void {
  ensureDay(state, playerId || "hrac", day || "1970-01-01", SPECTRUM_TUNE);
}

function ensureDay(state: SpectrumState, playerId: string, day: string, tune: SpectrumTune): void {
  if (state.day === day && day) return;
  if (state.day) {
    state.prevMoods = [...state.prevMoods, state.mood].slice(-3);
    state.prevStorms = [...state.prevStorms, state.weather === 2 ? 1 : 0].slice(-3);
  }
  const plan = rollDay(playerId || "hrac", day || "1970-01-01", state.prevMoods, state.prevStorms, tune);
  state.day = day;
  state.mood = plan.mood;
  state.support = plan.support;
  state.opponent = plan.opponent;
  state.weather = plan.weather;
}

function positions(grid: SpectrumInput["grid"], orbs: readonly { uid: number }[]): Map<number, { r: number; c: number }> {
  const out = new Map<number, { r: number; c: number }>();
  if (!grid) return out;
  const want = new Set(orbs.map((o) => o.uid));
  grid.forEach((row, r) => row.forEach((cell, c) => {
    if (want.has(cell.uid)) out.set(cell.uid, { r, c });
  }));
  return out;
}

function finishFx(fx: SpectrumFx, state: SpectrumState): SpectrumFx {
  fx.lock = state.lock;
  fx.carry = state.carry;
  fx.mirror = state.mirror;
  fx.cashback = state.cashback;
  return fx;
}

/**
 * One eligible base spin. Mutates `state`. Dead spins and capped spins still tick the ring
 * (and their coloured cans still light the lamps). `rng` is the side stream — never the engine stream.
 */
export function applySpectrum(
  state: SpectrumState,
  input: SpectrumInput,
  rng: () => number,
  ctx: { day: string; playerId: string },
  hooks?: SpectrumHooks,
  tune: SpectrumTune = SPECTRUM_TUNE,
): SpectrumFx {
  ensureDay(state, ctx.playerId, ctx.day, tune);
  if (typeof state.carry !== "number" || !Number.isFinite(state.carry)) state.carry = 0;
  if (typeof state.mirror !== "number" || !Number.isFinite(state.mirror)) state.mirror = 0;
  if (typeof state.losing !== "number") state.losing = 0;
  if (state.lock === undefined) state.lock = null;
  if (!Array.isArray(state.echo) || state.echo.length !== 7) state.echo = [0, 0, 0, 0, 0, 0, 0];
  if (!Array.isArray(state.side) || state.side.length !== 7) state.side = [0, 0, 0, 0, 0, 0, 0].map((_, i) => (state.echo[i] === 1 ? -1 : 0));
  const fx = blankFx(input.basePaidX, state);
  // SOLIDARITA shield from the last spin: this spin cannot open 4KA TV.
  const shield = state.bonusBlock === 1;
  state.bonusBlock = 0;
  fx.blockBonus = shield;
  const plan = paintPlan(state, ctx.playerId, ctx.day);

  let orbs = input.orbs;
  let colors: (number | null)[] = orbs.map((o, i) => {
    if (hooks?.forceColor != null) return hooks.forceColor;
    const given = input.colors?.[i];
    if (given !== undefined) return given != null && given >= 0 && given <= 6 ? given : null;
    return paintCan(plan, o.uid, tune);
  });
  // Forced colour on a win without cans (tests / old callers): one virtual can.
  const win = input.sequenceX > 0 && !input.hitMax;
  if (win && orbs.length === 0 && hooks?.forceColor != null) {
    const mult = pickOrb(rng);
    orbs = [{ uid: -1, mult }];
    colors = [hooks.forceColor];
  }

  const prevLit = state.lit.slice();
  const prevEcho = state.echo.slice();
  const painted: SpectrumCan[] = [];
  orbs.forEach((o, i) => {
    const color = colors[i];
    if (color == null) return;
    painted.push({ uid: o.uid, color, good: null, label: COLORS[color].name, mult: o.mult, val: o.mult });
  });
  const distinct = [...new Set(painted.map((c) => c.color))];
  for (const id of distinct) markRing(state, id);

  const store = state.carry + state.mirror;
  const lockIn = state.lock && state.lock.spins > 0 ? state.lock.val : 0;
  if (!win || (painted.length === 0 && store <= 0 && lockIn <= 0)) {
    state.losing = win ? 0 : Math.min(999, (state.losing ?? 0) + 1);
    tick(state, false);
    fx.cans = painted;
    fx.paidX = input.basePaidX;
    if (painted.length) {
      fx.color = painted[0].color;
      fx.uid = painted[0].uid;
      fx.event = "tint";
    }
    return finishFx(fx, state);
  }

  const amp = weatherAmp(state.weather, tune);
  const amplified = state.weather === 2;
  const bag: Bag = {
    cans: painted,
    plain: orbs.filter((_, i) => colors[i] == null).map((o) => ({ uid: o.uid, val: o.mult })),
    storeKeep: 1,
    sumMul: 1,
    tumbleCut: 1,
    winMul: 1,
    take: 0,
    pity: 0,
    heat: 0,
    mirrorOut: 0,
    clearStore: false,
    steps: 0,
    cash: 0,
    cashDelta: 0,
    drain: 0,
    yellowArm: false,
    blockBonus: false,
    lock: null,
    boost: [],
    morph: null,
    seqAdd: 0,
    ctx: {
      seq: input.sequenceX,
      tumbles: input.tumbles,
      losing: state.losing ?? 0,
      grid: input.grid ?? null,
      pos: positions(input.grid, orbs),
      rng,
    },
  };

  const gap = tune.comboGap ?? COMBO_GAP;
  const ringReady = state.sinceCombo >= gap && rng() < Math.min(1, Math.max(0, tune.comboP));
  const counts = new Map<number, number>();
  for (const c of painted) counts.set(c.color, (counts.get(c.color) ?? 0) + 1);

  let combo: SpectrumCombo | null = null;
  /** hooks.rescue: a bad roll may still turn good. */
  let rescuedNow = false;
  const save = (good: boolean): boolean => {
    rescuedNow = !good && hooks?.rescue != null && hooks.rescue();
    return good || rescuedNow;
  };
  const allUids = painted.map((c) => c.uid);
  const boardClash = distinct.find((id) => distinct.includes(COLORS[id].opposite));
  const ringClash = ringReady ? distinct.find((id) => COLORS[id].opposite >= 0 && prevLit[COLORS[id].opposite] > 0 && !distinct.includes(COLORS[id].opposite)) : undefined;
  const ringAdj = ringReady
    ? distinct.length === 1
      ? neighbors(distinct[0]).find((n) => prevLit[n] > 0)
      : undefined
    : undefined;

  const opposed = painted.length ? (boardClash ?? ringClash) : undefined;
  const clash = opposed != null && (hooks?.forceClash ?? rng() < Math.min(1, Math.max(0, tune.clashP ?? CLASH_P)));
  if (clash) {
    // SKRAT: opposite colours collide into SKRATOVÝ VÝBUCH. Without the collision every can keeps its own face.
    const a = opposed as number;
    const b = COLORS[a].opposite;
    state.lit[a] = 0;
    state.lit[b] = 0;
    const linked = painted.filter((c) => c.color === a || c.color === b).map((c) => c.uid);
    for (const c of painted) {
      c.good = true;
      c.label = "VÝBUCH";
    }
    // The explosion also fires the good side of both clashing colours (once each, on the strongest can).
    for (const id of [a, b]) {
      const lead = painted.filter((c) => c.color === id).sort((p, q) => q.val - p.val)[0];
      if (lead) lead.label = applyFace(id, true, lead, bag, amp);
    }
    bag.sumMul *= k(2, amp);
    combo = { kind: "clash", name: `SKRATOVÝ VÝBUCH ×${trim(k(2, amp))}`, good: true, uids: linked, colors: [a, b], ring: boardClash == null };
    state.sinceCombo = -1;
  } else if (distinct.length === 2 && boardClash == null) {
    // REAKCIA: two non-opposite colours on one board.
    const [x, y] = distinct;
    const good = save(hooks?.forceFace ? hooks.forceFace === "good" : rng() < (tune.reactP ?? REACT_P));
    if (rescuedNow) for (const c of painted) c.rescued = true;
    const name = pairName(x, y);
    for (const id of [x, y]) {
      const lead = painted.filter((c) => c.color === id).sort((p, q) => q.val - p.val)[0];
      lead.good = good;
      lead.label = applyFace(id, good, lead, bag, good ? amp * 1.2 : amp);
      for (const c of painted) if (c.color === id && c !== lead) {
        c.good = good;
        c.label = lead.label;
      }
    }
    if (good) bag.winMul *= name === "SYNERGIA" ? 1.15 : 1.3;
    state.sinceCombo = -1;
    combo = good
      ? { kind: "reaction", name: `REAKCIA · ${name}`, good: true, uids: allUids, colors: [x, y], ring: false }
      : { kind: "backfire", name: `SPÄTNÝ ÚDER · ${name}`, good: false, uids: allUids, colors: [x, y], ring: false };
  } else if (distinct.length === 1 && (counts.get(distinct[0]) ?? 0) >= 2) {
    // FÚZIA: same colour twice or more. One face for the whole group, ×1,5 on the fused cans.
    const id = distinct[0];
    const good = save(rollFace(id, rng, tune, hooks));
    const group = painted.filter((c) => c.color === id);
    if (rescuedNow) for (const c of group) c.rescued = true;
    const lead = group.slice().sort((p, q) => q.val - p.val)[0];
    if (good) for (const c of group) c.val *= 1.35;
    const label = applyFace(id, good, lead, bag, amp * 1.2);
    for (const c of group) {
      c.good = good;
      c.label = label;
    }
    state.sinceCombo = -1;
    combo = {
      kind: "fusion",
      name: good ? `FÚZIA · ${COLORS[id].name} ×1,35` : `FÚZIA · ${FACE_NAME[id].bad}`,
      good,
      uids: group.map((c) => c.uid),
      colors: [id],
      ring: false,
    };
  } else if (painted.length === 1 && ringAdj != null) {
    // Ring: a lit neighbour colour from an earlier spin. The can rolls its OWN face normally (50 / 50); the lamp never
    // pushes it negative. Only a good face reacts with the lamp (REAKCIA); a bad one is just a bad face.
    const can = painted[0];
    const good = save(rollFace(can.color, rng, tune, hooks));
    if (rescuedNow) can.rescued = true;
    can.good = good;
    can.label = applyFace(can.color, good, can, bag, good ? amp * 1.2 : amp);
    if (good) {
      const name = pairName(can.color, ringAdj);
      bag.winMul *= name === "SYNERGIA" ? 1.15 : 1.3;
      state.sinceCombo = -1;
      combo = { kind: "reaction", name: `REAKCIA · ${name}`, good: true, uids: [can.uid], colors: [can.color, ringAdj], ring: true };
    }
  } else {
    for (const can of painted) {
      const good = save(rollFace(can.color, rng, tune, hooks));
      if (rescuedNow) can.rescued = true;
      can.good = good;
      can.label = applyFace(can.color, good, can, bag, amp);
    }
  }

  // ECHO: the most recently lit NEGATIVE can (lamp still glowing) carries its real bad effect onto this spin's can at
  // ECHO_FRAC strength. The faces above were already rolled 50 / 50, so the lamp never decided the polarity.
  let echo: SpectrumEcho | null = null;
  let echoSrc = -1;
  if (painted.length > 0) {
    for (let i = 0; i < 7; i++) {
      if (prevEcho[i] === 1 && prevLit[i] > 0 && (echoSrc < 0 || prevLit[i] > prevLit[echoSrc])) echoSrc = i;
    }
  }
  if (echoSrc >= 0) {
    applyEcho(echoSrc, bag, amp, rng, ECHO_FRAC);
    const pct = Math.round(ECHO_FRAC * 100);
    echo = { color: echoSrc, face: FACE_NAME[echoSrc].bad, frac: ECHO_FRAC, text: `ECHO ${FACE_NAME[echoSrc].bad} ${pct} %` };
    state.echo[echoSrc] = 0;
  }
  // Remember which colours just resolved bad: their lamps now carry the next echo.
  for (const id of distinct) state.echo[id] = painted.some((c) => c.color === id && c.good === false) ? 1 : 0;
  // ULT-45: remember which side each colour just resolved on (only for the carton arrow).
  for (const id of distinct) {
    const mine = painted.filter((c) => c.color === id && c.good != null);
    state.side[id] = mine.length === 0 ? state.side[id] : mine.some((c) => c.good === false) ? -1 : 1;
  }
  // Carried boosts from earlier spins land now (ROZCHOD wipes the store first, its ECHO keeps 55 %).
  const storeLeft = bag.clearStore ? 0 : bag.storeKeep;
  const carryUsed = store * storeLeft;
  const mirrorUsed = state.mirror * storeLeft;
  const lockUsed = lockIn;
  let sum = carryUsed + lockUsed;
  for (const c of bag.cans) sum += c.val;
  for (const p of bag.plain) sum += p.val;
  sum *= bag.sumMul;
  const seq = input.sequenceX;
  // REŤAZOVKA: the swapped board is evaluated again with the normal rules; new 8+ clusters pay and tumble on.
  let chain: MorphChain | null = null;
  if (bag.morph && input.grid?.length) {
    chain = morphChain(input.grid, bag.morph, bag.ctx.rng, { ante: input.ante, fsTrigger: FS_TRIGGER_SCATTERS, zeroSym: input.zeroSym });
  }
  // ČISTIČ: real extra tumbles on the final board (after the REŤAZOVKA chain), paid by what actually falls.
  let clean: SpectrumClean | null = null;
  if (bag.steps > 0 && input.grid?.length) {
    const m = bag.morph;
    const g = chain
      ? chain.board
      : m
        ? input.grid.map((row, r) => row.map((cell, c) => (m.cells.some((x) => x.r === r && x.c === c) ? { ...cell, payId: m.payId } : cell)))
        : input.grid;
    clean = cleanTumble(g, bag.ctx.rng, bag.steps, input.zeroSym);
  }
  const seqEff = seq + (chain?.winX ?? 0) + (clean?.winX ?? 0) + bag.seqAdd;
  // Cans never pay below the raw tumble win: a crushed can is 0, the spin still pays ×1.
  const applied = Math.max(1, sum);
  let paid = seqEff * applied * bag.winMul;
  const ulicaX = paid * bag.take;
  const takeShare = bag.take;
  paid -= ulicaX;
  if (!(input.basePaidX >= MAX_WIN_X) && paid >= MAX_WIN_X) paid = MAX_WIN_X - 1e-4;
  if (paid < 0) paid = 0;
  // ZRKADLO: what the stored mirror added to this very payout (same maths with the mirror taken out of the sum).
  let mirrorX = 0;
  if (mirrorUsed > 0) {
    let without = seqEff * Math.max(1, sum - mirrorUsed * bag.sumMul) * bag.winMul * (1 - bag.take);
    if (!(input.basePaidX >= MAX_WIN_X) && without >= MAX_WIN_X) without = MAX_WIN_X - 1e-4;
    mirrorX = Math.max(0, paid - Math.max(0, without));
  }

  // Store: the win consumed the old boosts; new ones wait for the next win.
  state.carry = 0;
  if (bag.lock) state.lock = { ...bag.lock, val: Math.min(1000, Math.round(bag.lock.val * 100) / 100), spins: bag.lock.spins + 1 };
  if (bag.yellowArm) state.yellowArm = 1;
  if (bag.blockBonus && !input.fsTrigger) state.bonusBlock = 1;
  state.losing = 0;
  state.mirror = Math.min(CARRY_CAP, Math.round(bag.mirrorOut * 100) / 100);
  settleCashback(state, bag);
  tick(state, amplified);

  const carryOnly = Math.max(0, carryUsed - mirrorUsed);
  // A win paid only by a carried store (no coloured can on the board) still needs a colour, or nothing shows what happened.
  const main = combo ? combo.colors[0] : painted[0]?.color ?? (mirrorUsed > 0 ? 6 : carryOnly > 0 || lockUsed > 0 ? 3 : null);
  fx.paidX = paid;
  fx.appliedSum = applied;
  fx.touched = true;
  fx.cans = painted;
  fx.combo = combo;
  fx.carryUsed = Math.round(carryUsed * 100) / 100;
  fx.mirrorUsed = Math.round(mirrorUsed * 100) / 100;
  fx.mirrorX = Math.round(mirrorX * 1e6) / 1e6;
  fx.lockUsed = lockUsed;
  fx.blockBonus = shield || bag.blockBonus;
  fx.yellowArm = bag.yellowArm;
  fx.boost = bag.boost;
  fx.morph = bag.morph;
  fx.morphRun = chain;
  fx.drain = bag.drain;
  fx.tumbleCut = bag.tumbleCut;
  fx.echo = echo;
  fx.takeShare = takeShare;
  fx.extraSteps = clean ? bag.steps : 0;
  fx.clean = clean;
  fx.explain = combo ? explainCombo(combo, { amp, synergia: combo.name.endsWith("SYNERGIA"), steps: bag.steps }) : "";
  if (echo) fx.explain = [fx.explain, explainEcho(echo)].filter(Boolean).join(" · ");
  if (mirrorUsed > 0) fx.explain = [fx.explain, explainMirror(mirrorUsed)].filter(Boolean).join(" · ");
  fx.pity = bag.pity;
  fx.heat = bag.heat;
  fx.cashbackDelta = bag.cashDelta;
  fx.ulicaX = ulicaX;
  fx.color = main;
  fx.uid = combo && combo.uids.length !== 1 ? null : (painted[0]?.uid ?? null);
  if (combo) {
    fx.event = combo.kind === "clash" ? "clash" : combo.kind === "fusion" ? "fusion" : "reaction";
    fx.label = combo.name;
  } else if (painted.length) {
    fx.event = "tint";
    fx.label = painted.length === 1 ? `${COLORS[painted[0].color].name} · ${painted[0].label}` : painted.map((c) => c.label).join(" · ");
  } else {
    fx.event = "carry";
    fx.label = lockUsed > 0 ? `ZÁMOK +${trim(lockUsed)}` : carryOnly > 0 ? `PRENOS +${trim(carryOnly)}` : `ZRKADLO +${trim(mirrorUsed)}×`;
  }
  const extra = carryOnly + lockUsed;
  if (extra > 0 && combo == null && painted.length) fx.label = `${fx.label} · PRENOS +${trim(extra)}`;
  if (mirrorUsed > 0 && (combo != null || painted.length || carryOnly > 0 || lockUsed > 0)) fx.label = `${fx.label} · ZRKADLO +${trim(mirrorUsed)}×`;
  if (echo) fx.label = `${fx.label} · ${echo.text}`;
  fx.tip = main != null ? tipFor(state, main) : null;
  const base = input.basePaidX;
  fx.tone = paid > base * 1.02 ? "good" : paid < base * 0.98 ? "bad" : "wild";
  return finishFx(fx, state);
}

/** Plain Slovak, one line, exactly what the combo changed in the maths (mirrors applySpectrum; shown on the banner and in "Dnes v automate"). */
export function explainCombo(
  combo: SpectrumCombo,
  o: { amp?: number; synergia?: boolean; steps?: number } = {},
): string {
  const from = combo.ring ? "Farba z minulých spinov: " : "";
  switch (combo.kind) {
    case "clash":
      return `${from}Protiklady sa zrazili: všetky násobiče ×${trim(k(2, o.amp ?? 1))} · plus dobrá strana oboch farieb`;
    case "reaction":
      return combo.ring
        ? `Plechovka hodila dobrú stranu a zareagovala so svietiacou farbou z minulého spinu · výhra ×${o.synergia ? "1,15" : "1,3"}`
        : `Dve farby reagujú: dobrá strana oboch · výhra ×${o.synergia ? "1,15" : "1,3"}`;
    case "backfire":
      return "Dve farby sa pohádali: zlá strana oboch farieb, bez bonusu";
    case "fusion":
      return combo.good
        ? "Rovnaká farba viackrát: jedna dobrá strana pre celú skupinu · skupina ×1,35"
        : "Rovnaká farba viackrát: jedna zlá strana pre celú skupinu";
    default:
      return "";
  }
}

/** Plain Slovak: what the stored ZRKADLO did on this win (matches mirrorUsed in applySpectrum). */
export function explainMirror(used: number): string {
  return `ZRKADLO z minulej výhry: k súčtu plechoviek sa pripočítalo +${trim(used)}×, výhra spinu je o toľko násobiteľov vyššia`;
}

/** Plain Slovak: which lingering negative can travelled on and how strong (matches applyEcho / ECHO_NAME). */
export function explainEcho(echo: SpectrumEcho): string {
  const pct = Math.round(echo.frac * 100);
  return `Odraz zo svietiacej ${COLORS[echo.color]?.name ?? ""} (zlá strana minule): ${ECHO_NAME[echo.color] ?? ""}, len ${pct} % sily oproti priamemu zásahu. Nová plechovka si hádže vlastnú stranu 50 / 50.`;
}

function trim(n: number): string {
  const t = Math.round(n * 100) / 100;
  if (Number.isInteger(t)) return String(t);
  const one = Math.round(n * 10) / 10;
  const s = Math.abs(t - one) < 1e-9 ? one.toFixed(1) : t.toFixed(2);
  return s.replace(".", ",");
}

export interface SpectrumMark {
  uid: number | null;
  color: number;
  label: string;
  hex: string;
  hue: number;
  /** Per-can colour, face and tag (uid → can). */
  cans: Record<number, { color: number; good: boolean | null; label: string; flip?: "bad" | "good" }>;
  /** Manažérka Magda od vedľa: the conversion shown on the board. */
  flip?: { phase: "bad" | "good"; from: string; to: string; quip: string; by?: string };
  combo: SpectrumCombo | null;
  tone: SpectrumFx["tone"];
  /** ČISTIČ extra fall happened: the board shows a sweep. */
  sweep: boolean;
  boost: { r: number; c: number }[];
  morph: { cells: { r: number; c: number }[]; payId: string } | null;
  blockBonus: boolean;
  /** SIGNÁL bad TUMBLE −30 % factor (1 = none). Banner shows the TUMBLE −30 % text from it. */
  tumbleCut: number;
  /** Combo one-liner for the banner ("" when there is no combo). */
  explain: string;
}

/** What the board draws after the settle step. */
export function spectrumMark(fx: SpectrumFx): SpectrumMark | null {
  if (fx.color == null || !fx.label) return null;
  const cans: SpectrumMark["cans"] = {};
  for (const c of fx.cans) cans[c.uid] = { color: c.color, good: c.good, label: c.good == null ? "" : c.label, ...(c.rescued ? { flip: "good" as const } : {}) };
  const base = { cans, combo: fx.combo, tone: fx.tone, sweep: fx.extraSteps > 0, boost: fx.boost, morph: fx.morph, blockBonus: fx.blockBonus, tumbleCut: fx.tumbleCut, explain: fx.explain };
  const c = COLORS[fx.color];
  if (!c) return null;
  return { uid: fx.uid, color: c.id, label: fx.label, hex: c.hex, hue: c.hue, ...base };
}

export function spectrumHud(state: SpectrumState, on: boolean): SpectrumHud {
  const roles = [
    { id: state.mood, role: ROLE_MOOD },
    { id: state.support, role: ROLE_SUPPORT },
    { id: state.opponent, role: ROLE_OPPONENT },
  ].map((r) => ({
    id: r.id,
    role: r.role,
    name: COLORS[r.id]?.name ?? "",
    hex: COLORS[r.id]?.hex ?? "#fff",
  }));
  return {
    on,
    weather: state.weather,
    weatherLabel: WEATHER_NAME[state.weather] ?? WEATHER_NAME[1],
    roles,
    lit: state.lit.slice(),
    pending: state.pending,
    cashback: state.cashback,
    carry: state.carry ?? 0,
    mirror: state.mirror ?? 0,
    lock: state.lock ?? null,
    yellowArm: state.yellowArm === 1,
    yellowChase: state.yellowChase === 1,
    bonusBlock: state.bonusBlock === 1,
    comboWait: Math.max(0, Math.min(COMBO_GAP, COMBO_GAP - (state.sinceCombo ?? COMBO_GAP))),
    echo: [0, 1, 2, 3, 4, 5, 6].filter((i) => state.echo?.[i] === 1 && (state.lit[i] ?? 0) > 0),
    side: [0, 1, 2, 3, 4, 5, 6].map((i) => {
      if ((state.lit[i] ?? 0) <= 0) return 0;
      if (state.echo?.[i] === 1) return -1;
      return state.side?.[i] === 1 ? 1 : state.side?.[i] === -1 ? -1 : 0;
    }),
  };
}

/** Move parked orange credits out of the save. Caller adds them to the payout. */
export function takeUlicaPending(state: SpectrumState): number {
  const n = state.pending;
  state.pending = 0;
  return n > 0 ? n : 0;
}

/**
 * SIGNÁL ZÁMOK vo free spinoch 4KA TV: hodnota zámku, ktorá sa pripočíta k násobiču výhry (0 = žiadny zámok).
 * Spektrum sa vo free spinoch nepočíta, preto to rieši hook zvlášť.
 */
export function fsLockValue(lock: SpectrumLock | null | undefined): number {
  return lock && lock.spins > 0 && lock.val > 0 ? lock.val : 0;
}

/** Násobič free spinu so zámkom: súčet 4KA TV násobiča (len keď je na ploche plechovka) + zámok, najmenej 1. */
export function fsAppliedWithLock(globalSum: number, orbSum: number, lockVal: number): number {
  if (orbSum > 0) return Math.max(1, globalSum + lockVal);
  return lockVal > 0 ? Math.max(1, lockVal) : 1;
}

/** Jeden free spin odpočíta zámku 1 spin. */
export function tickLock(lock: SpectrumLock | null | undefined): SpectrumLock | null {
  if (!lock) return null;
  return lock.spins > 1 ? { ...lock, spins: lock.spins - 1 } : null;
}
