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
 *    REAKCIA / SPÄTNÝ ÚDER (two colours), SKRAT (opposites: SKRATOVÝ VÝBUCH or ČIERNA DIERA),
 *    ŽIVÁ VODA (3+ colours),
 *  - cross-spin chemistry from the 12-spin ring lamps (short cooldown).
 * No colour or combo touches RP. Acceptance: scripts/feature-sim/spektrum-chemia-sim.ts.
 *
 * 1-FTTB stays client-side. Orange EXEKÚCIA parks a share of the spin win on the save
 * (`pending`) until a real 1-FTTB claim or the local ČIERNA DIERA echo.
 */

import { createRng } from "./engine.ts";
import { MAX_WIN_X, ORB_TABLE } from "./symbols.ts";
import { TICKET_ODDS } from "./jackpot.ts";
import { addCashback, cutCashback, sanitizeCashback } from "./cashback.ts";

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
  return SPECTRUM_FLAG_DEFAULT;
}

export function spectrumActive(opts: {
  enabled?: boolean;
  rankId: string;
  free: boolean;
  chase: boolean;
  buy: boolean;
  duel: boolean;
}): boolean {
  if (opts.enabled === false) return false;
  return opts.rankId === "nekonecno" && !opts.free && !opts.chase && !opts.buy && !opts.duel;
}


/** Personal echo paid when the doubled 1-FTTB chance hits before the server pool can. Seed of 1-FTTB. */
export const ULICA_ECHO = 500;

export interface SpectrumTune {
  /** P(good face) for the seven colours. Index matches COLORS. */
  p: readonly number[];
  /** Extra gate for a cross-spin (ring) combination once the cooldown is over. */
  comboP: number;
  calmW: number;
  normalW: number;
  stormW: number;
  /** P(ŽIVÁ VODA | day's three colours lit inside the window), once per day. */
  whiteP: number;
  /** Rolling window, in spins, for the day's three colours (ring ŽIVÁ VODA). */
  triadSpan?: number;
  /** Kept for old tune objects. ČIERNA DIERA now comes from SKRAT (see holeP). */
  holeN?: number;
  /** P(ČIERNA DIERA | SKRAT) on a normal day. Calm −0,1, storm +0,1. */
  holeP?: number;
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
  /** P(two colours REAGUJÚ well) — else SPÄTNÝ ÚDER. */
  reactP?: number;
}

/** Day's three colours each landed inside this many spins: ring ŽIVÁ VODA may open (once a day). */
export const TRIAD_WINDOW = 28;
/** Ring lamp length, in spins. */
export const LIT_SPINS = 12;
/** Cross-spin combination cooldown (was 20). */
export const COMBO_GAP = 4;
export const NEUTRAL_P = 0.3;
export const ROLE_W: readonly [number, number, number] = [0.42, 0.33, 0.25];
export const WILD_P = 0.1;
export const REACT_P = 0.4;
export const HOLE_N = 2;
export const HOLE_P = 0.55;
/** Carried boost (SIGNÁL sticky + VERNOSŤ mirror), cap in orb-sum units. */
export const CARRY_CAP = 50;

/**
 * Tuned with scripts/feature-sim/spektrum-chemia-sim.ts (CRN, NEKONEČNO) so the layer swings
 * hard both ways but the base-game return stays close to the classic slot.
 */
export const SPECTRUM_TUNE: SpectrumTune = {
  // Good faces are rarer than bad ones but hit harder (×2, carried boosts, extra falls).
  p: [0.35, 0.35, 0.35, 0.35, 0.35, 0.35, 0.35],
  comboP: 1,
  calmW: 0.4,
  normalW: 0.45,
  stormW: 0.15,
  whiteP: 1,
  triadSpan: TRIAD_WINDOW,
  holeP: HOLE_P,
  amp: 1,
  neutralP: NEUTRAL_P,
  roleW: ROLE_W,
  wildP: WILD_P,
  comboGap: COMBO_GAP,
  reactP: REACT_P,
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

export const WHITE_ID = 7;
export const BLACK_ID = 8;

export const ROLE_MOOD = "NÁLADA";
export const ROLE_SUPPORT = "PODPORA";
export const ROLE_OPPONENT = "PROTIVNÍK";

const WEATHER_NAME = ["Pokojný deň", "Bežný", "Búrka"] as const;

/** Good / bad face names, short enough for the can tag. */
export const FACE_NAME: Readonly<Record<number, { good: string; bad: string }>> = {
  0: { good: "OVERCHARGE", bad: "ZAMIETNUTÉ" },
  1: { good: "UPGRADE VLNA", bad: "EXEKÚCIA" },
  2: { good: "VÝBOJ", bad: "POKUTA" },
  3: { good: "DRŽÁK", bad: "STRATA SIGNÁLU" },
  4: { good: "ČISTIČ", bad: "ZÁSEK" },
  5: { good: "REŤAZOVKA", bad: "STIAHNUTIE" },
  6: { good: "ZRKADLO", bad: "ROZCHOD" },
};

/** One sentence, the first time that colour (or combo) lands. No outside names, no RP. */
export const COLOR_TIP: Readonly<Record<number, string>> = {
  0: "REKLAMÁCIA: OVERCHARGE ×2 a iskra +25 % do ostatných plechoviek, alebo ZAMIETNUTÉ: plechovka 0× a súčet −25 %.",
  1: "PRÍPLATOK: UPGRADE VLNA +50 % všetkým ostatným plechovkám, alebo EXEKÚCIA: 25 % výhry ide do 1-FTTB.",
  2: "UPOMIENKA: VÝBOJ ZÁSAHU +35 hlásenia a výhra ×1,35, alebo POKUTA: výhra ×0,65.",
  3: "SIGNÁL: DRŽÁK prenesie plechovku na ďalšiu výhru, alebo STRATA SIGNÁLU: plechovka praskne a súčet −40 %.",
  4: "ČAKAČKA: ČISTIČ pridá extra pád (krok výhry) a +12 baru, alebo ZÁSEK: plechovka ×0,5 a súčet −30 %.",
  5: "SOLIDARITA: REŤAZOVKA rozdá 50 % najvyššej plechovky ostatným, alebo STIAHNUTIE: súčet −35 %.",
  6: "VERNOSŤ: ZRKADLO odloží polovicu plechovky na ďalšiu výhru a +0,5× Cashback, alebo ROZCHOD: zmaže zásobu a výhra ×0,8.",
  7: "ŽIVÁ VODA: 3 farby naraz zdvojnásobia všetky plechovky a pridajú extra pád.",
  8: "ČIERNA DIERA: skrat opačných farieb zhltne násobiče, dobije bar a na 10 spinov zdvojnásobí šancu na 1-FTTB.",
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
  /** Spins since each colour last landed. 999 = not in this day. */
  ringAge: number[];
  sinceCombo: number;
  badId: number;
  badN: number;
  debt: number;
  white: number;
  black: number;
  /** Ages of recent SKRAT clashes, in spins. */
  neutrals: number[];
  /** SKRAT clashes so far today. Older saves omit it: 0. */
  neutralsDay: number;
  /** Spins left of the doubled 1-FTTB chance. */
  fttb: number;
  sinceStorm: number;
  triad: number[];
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
    ringAge: [999, 999, 999, 999, 999, 999, 999],
    sinceCombo: COMBO_GAP,
    badId: -1,
    badN: 0,
    debt: 0,
    white: 0,
    black: 0,
    neutrals: [],
    neutralsDay: 0,
    fttb: 0,
    sinceStorm: 30,
    triad: [],
    n: 0,
    pending: 0,
    cashback: 0,
    carry: 0,
    mirror: 0,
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

/** Old saves have no `spectrum` (or no carry / mirror). Anything broken falls back to a fresh day. */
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
  e.seen = idList(r.seen, 12, 8);
  const lit = idList(r.lit, 7, LIT_SPINS);
  for (let i = 0; i < 7; i++) e.lit[i] = lit[i] ?? 0;
  const ages = Array.isArray(r.ringAge) ? r.ringAge : [];
  for (let i = 0; i < 7; i++) {
    const n = ages[i];
    e.ringAge[i] = typeof n === "number" && n >= 0 && n <= 999 ? Math.floor(n) : 999;
  }
  // Old saves carry the 20-spin gate: the shorter cooldown simply applies from the next spin.
  e.sinceCombo = clampInt(r.sinceCombo, 0, 10_000, COMBO_GAP);
  e.badId = clampInt(r.badId, -1, 6, -1);
  e.badN = clampInt(r.badN, 0, 8, 0);
  e.debt = clampInt(r.debt, 0, 100, 0);
  e.white = clampInt(r.white, 0, 1, 0);
  e.black = clampInt(r.black, 0, 1, 0);
  e.neutrals = idList(r.neutrals, 8, 50);
  e.neutralsDay = clampInt(r.neutralsDay, 0, 99, 0);
  e.fttb = clampInt(r.fttb, 0, 10, 0);
  e.sinceStorm = clampInt(r.sinceStorm, 0, 10_000, 30);
  e.triad = idList(r.triad, 3, 6);
  e.n = clampInt(r.n, 0, 2_000_000_000, 0);
  const pending = typeof r.pending === "number" ? r.pending : Number(r.pending);
  e.pending = Number.isFinite(pending) ? Math.min(1_000_000, Math.max(0, Math.round(pending * 100) / 100)) : 0;
  e.cashback = sanitizeCashback(r.cashback);
  e.carry = clampNum(r.carry, 0, CARRY_CAP);
  e.mirror = clampNum(r.mirror, 0, CARRY_CAP);
  return e;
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
  sequenceX: number;
  orbSum: number;
  tumbles: number;
  orbs: readonly { uid: number; mult: number }[];
  hitMax: boolean;
  basePaidX: number;
  /** Colours the board showed, aligned with `orbs` (null = plain). Omit to paint from the state. */
  colors?: readonly (number | null)[];
}

export interface SpectrumHooks {
  /** Every can on the board takes this colour (tests, debug). */
  forceColor?: number;
  forceFace?: "good" | "bad";
  /** Kept for old callers: with forceColor every can is coloured anyway. */
  forceColored?: boolean;
  forceWhite?: boolean;
  /** SKRAT outcome. */
  forceHole?: boolean;
}

export type ComboKind = "fusion" | "reaction" | "backfire" | "clash" | "hole" | "triad";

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
}

export interface SpectrumFx {
  paidX: number;
  /** Sum the HUD may show as the multiplier. */
  appliedSum: number;
  touched: boolean;
  label: string;
  tip: string | null;
  /** 0–6 colour, 7 white, 8 black, null = no tint. Main colour of the spin. */
  color: number | null;
  /** Main can, or null when the effect covers the board. */
  uid: number | null;
  pity: number;
  heat: number;
  /** Always 0: no colour or combo touches RP (Martin, 11. 12. 2026). Kept for the hook shape. */
  rp: number;
  /** Always 0 since the remake. */
  ticket: number;
  streak: -1 | 0 | 1;
  /** VERNOSŤ: change of the stored Cashback multiplier this spin (+0,5 / −0,5 / 0). */
  cashbackDelta: number;
  /** Stored Cashback multiplier after this spin. */
  cashback: number;
  /** Share of the win parked for 1-FTTB, in bet-multiples. */
  ulicaX: number;
  event: "none" | "tint" | "pair" | "cancel" | "white" | "black" | "triad" | "fusion" | "reaction" | "clash" | "carry";
  fttb: number;
  /** Every coloured can on the board with its own face. */
  cans: SpectrumCan[];
  combo: SpectrumCombo | null;
  /** Orb-sum used this spin from the carried boosts (DRŽÁK + ZRKADLO). */
  carryUsed: number;
  /** Carried boosts waiting for the next win, after this spin. */
  carry: number;
  mirror: number;
  /** Extra cascade steps paid (ČISTIČ / ŽIVÁ VODA). */
  extraSteps: number;
  /** Positive, negative or mixed overall impact versus the classic pay of this spin. */
  tone: "good" | "bad" | "wild" | "none";
}

export interface SpectrumHud {
  on: boolean;
  weather: number;
  weatherLabel: string;
  roles: { id: number; name: string; role: string; hex: string }[];
  lit: number[];
  fttb: number;
  pending: number;
  /** Stored Cashback multiplier (VERNOSŤ), 0 … 2. */
  cashback: number;
  /** SIGNÁL DRŽÁK waiting for the next win (orb-sum). */
  carry: number;
  /** VERNOSŤ ZRKADLO waiting for the next win (orb-sum). */
  mirror: number;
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
    rp: 0,
    ticket: 0,
    streak: 0,
    cashbackDelta: 0,
    cashback: state.cashback,
    ulicaX: 0,
    event: "none",
    fttb: state.fttb,
    cans: [],
    combo: null,
    carryUsed: 0,
    carry: state.carry,
    mirror: state.mirror,
    extraSteps: 0,
    tone: "none",
  };
}

function tipFor(state: SpectrumState, id: number): string | null {
  if (state.seen.includes(id)) return null;
  state.seen = [...state.seen, id].slice(-12);
  return COLOR_TIP[id] ?? null;
}

function spanOf(tune: SpectrumTune): number {
  const n = tune.triadSpan ?? TRIAD_WINDOW;
  if (!Number.isFinite(n)) return TRIAD_WINDOW;
  return Math.max(0, Math.min(999, Math.floor(n)));
}

function markRing(state: SpectrumState, color: number): void {
  if (!state.ringAge) state.ringAge = [999, 999, 999, 999, 999, 999, 999];
  if (color >= 0 && color <= 6) {
    state.ringAge[color] = 0;
    state.lit[color] = LIT_SPINS;
  }
}

/** Day's three colours have each landed inside the window. */
function dayWindowOpen(state: SpectrumState, span: number): boolean {
  const ages = state.ringAge;
  if (!ages) return false;
  for (const id of [state.mood, state.support, state.opponent]) {
    if (!(ages[id] <= span)) return false;
  }
  return true;
}

/** Strength of the day: calm 0,8, normal 1, storm 1,25 (× tune.amp). */
export function weatherAmp(weather: number, tune: SpectrumTune = SPECTRUM_TUNE): number {
  const amp = tune.amp > 0 ? tune.amp : 1;
  return (weather === 0 ? 0.8 : weather === 2 ? 1.25 : 1) * amp;
}

function holeChance(weather: number, tune: SpectrumTune): number {
  const p = tune.holeP ?? HOLE_P;
  return Math.min(1, Math.max(0, p + (weather === 0 ? -0.1 : weather === 2 ? 0.1 : 0)));
}

interface Bag {
  cans: SpectrumCan[];
  /** Plain (uncoloured) cans: chemistry still moves them. */
  plain: { uid: number; val: number }[];
  sumMul: number;
  winMul: number;
  take: number;
  pity: number;
  heat: number;
  carryOut: number;
  mirrorOut: number;
  clearStore: boolean;
  steps: number;
  cash: -1 | 0 | 1;
  cashDelta: number;
  hole: boolean;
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

/** One colour face on one can. `a` = strength (weather × combo boost). */
function applyFace(color: number, good: boolean, can: SpectrumCan, bag: Bag, a: number): string {
  const rest = others(bag, can.uid);
  if (good) {
    if (color === 0) {
      can.val *= k(2, a);
      for (const o of rest) o.val *= k(1.15, a);
      return `×${trim(k(2, a))} OVERCHARGE`;
    }
    if (color === 1) {
      if (rest.length === 0) can.val *= k(1.35, a);
      else for (const o of rest) o.val *= k(1.35, a);
      return "UPGRADE VLNA";
    }
    if (color === 2) {
      bag.heat += Math.round(35 * a);
      bag.winMul *= k(1.35, a);
      return `VÝBOJ ×${trim(k(1.35, a))}`;
    }
    if (color === 3) {
      bag.carryOut += can.val * 0.6 * Math.min(1, a);
      return "DRŽÁK";
    }
    if (color === 4) {
      bag.steps += 1;
      bag.pity += Math.round(12 * a);
      return "ČISTIČ +PÁD";
    }
    if (color === 5) {
      const top = topVal(bag);
      if (rest.length === 0) can.val *= k(1.35, a);
      else for (const o of rest) o.val += top * 0.35 * a;
      return "REŤAZOVKA";
    }
    bag.mirrorOut += Math.min(CARRY_CAP, can.val * 0.35 * a);
    bag.cash = 1;
    return "ZRKADLO";
  }
  if (color === 0) {
    can.val = 0;
    bag.sumMul *= k(0.75, a);
    return "ZAMIETNUTÉ 0×";
  }
  if (color === 1) {
    bag.take = Math.min(0.5, bag.take + 0.25 * a);
    return "EXEKÚCIA";
  }
  if (color === 2) {
    bag.winMul *= k(0.65, a);
    return `POKUTA ×${trim(k(0.65, a))}`;
  }
  if (color === 3) {
    can.val = 0;
    bag.sumMul *= k(0.6, a);
    return "PRASKLA";
  }
  if (color === 4) {
    can.val *= 0.5;
    bag.sumMul *= k(0.7, a);
    return "ZÁSEK";
  }
  if (color === 5) {
    bag.sumMul *= k(0.65, a);
    return "STIAHNUTIE";
  }
  bag.clearStore = true;
  bag.cash = -1;
  bag.winMul *= k(0.8, a);
  return "ROZCHOD";
}

/** Single-face roll with the old fairness caps (no 3rd identical bad face in a row). */
function rollFace(state: SpectrumState, color: number, rng: () => number, tune: SpectrumTune, hooks?: SpectrumHooks): boolean {
  let good = rng() < (tune.p[color] ?? 0.5);
  if (hooks?.forceFace === "good") return true;
  if (hooks?.forceFace === "bad") good = false;
  const capped = !good && state.badId === color && state.badN >= 2;
  if (capped) {
    good = true;
    state.debt += 1;
  } else if (good && state.debt > 0) {
    good = false;
    state.debt -= 1;
  }
  if (good) {
    state.badId = -1;
    state.badN = 0;
  } else {
    state.badId = color;
    state.badN += 1;
  }
  return good;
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

function settleCashback(state: SpectrumState, bag: Bag): void {
  if (bag.cash > 0) {
    const r = addCashback(state.cashback);
    state.cashback = r.next;
    bag.cashDelta = r.delta;
  } else if (bag.cash < 0) {
    const r = cutCashback(state.cashback);
    state.cashback = r.next;
    bag.cashDelta = r.delta;
  }
}

function tick(state: SpectrumState, amplified: boolean): void {
  state.n += 1;
  for (let i = 0; i < 7; i++) {
    if (state.lit[i] > 0) state.lit[i] -= 1;
    if (state.ringAge && state.ringAge[i] < 999) state.ringAge[i] += 1;
  }
  if (state.fttb > 0) state.fttb -= 1;
  state.neutrals = state.neutrals.map((a) => a + 1).filter((a) => a < 50);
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
    state.white = 0;
    state.black = 0;
    state.neutralsDay = 0;
    state.triad = [];
    state.ringAge = [999, 999, 999, 999, 999, 999, 999];
  }
  const plan = rollDay(playerId || "hrac", day || "1970-01-01", state.prevMoods, state.prevStorms, tune);
  state.day = day;
  state.mood = plan.mood;
  state.support = plan.support;
  state.opponent = plan.opponent;
  state.weather = plan.weather;
}

function finishFx(fx: SpectrumFx, state: SpectrumState): SpectrumFx {
  fx.fttb = state.fttb;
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
  const fx = blankFx(input.basePaidX, state);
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
  const painted: SpectrumCan[] = [];
  orbs.forEach((o, i) => {
    const color = colors[i];
    if (color == null) return;
    painted.push({ uid: o.uid, color, good: null, label: COLORS[color].name, mult: o.mult, val: o.mult });
  });
  const distinct = [...new Set(painted.map((c) => c.color))];
  for (const id of distinct) markRing(state, id);

  const store = state.carry + state.mirror;
  if (!win || (painted.length === 0 && store <= 0)) {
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
    sumMul: 1,
    winMul: 1,
    take: 0,
    pity: 0,
    heat: 0,
    carryOut: 0,
    mirrorOut: 0,
    clearStore: false,
    steps: 0,
    cash: 0,
    cashDelta: 0,
    hole: false,
  };

  const gap = tune.comboGap ?? COMBO_GAP;
  const ringReady = state.sinceCombo >= gap && rng() < Math.min(1, Math.max(0, tune.comboP));
  const counts = new Map<number, number>();
  for (const c of painted) counts.set(c.color, (counts.get(c.color) ?? 0) + 1);

  let combo: SpectrumCombo | null = null;
  let holeFttb = false;
  const allUids = painted.map((c) => c.uid);
  const boardClash = distinct.find((id) => distinct.includes(COLORS[id].opposite));
  const ringClash = ringReady ? distinct.find((id) => COLORS[id].opposite >= 0 && prevLit[COLORS[id].opposite] > 0 && !distinct.includes(COLORS[id].opposite)) : undefined;
  const litNow = state.lit.filter((n) => n > 0).length;
  const ringTriad = ringReady && state.white === 0 && (litNow >= 3 || dayWindowOpen(state, spanOf(tune))) && (hooks?.forceWhite || rng() < tune.whiteP);
  const ringAdj = ringReady
    ? distinct.length === 1
      ? neighbors(distinct[0]).find((n) => prevLit[n] > 0)
      : undefined
    : undefined;

  if (painted.length && (boardClash != null || ringClash != null)) {
    // SKRAT: opposite colours collide. Huge either way.
    const a = boardClash ?? (ringClash as number);
    const b = COLORS[a].opposite;
    const hole = hooks?.forceHole ?? rng() < holeChance(state.weather, tune);
    state.lit[a] = 0;
    state.lit[b] = 0;
    state.neutrals = [...state.neutrals, 0].slice(-8);
    state.neutralsDay = (state.neutralsDay ?? 0) + 1;
    const linked = painted.filter((c) => c.color === a || c.color === b).map((c) => c.uid);
    if (hole) {
      bag.hole = true;
      for (const c of painted) {
        c.val = 0;
        c.good = false;
        c.label = "ZHLTNUTÁ";
      }
      for (const p of bag.plain) p.val = 0;
      bag.clearStore = true;
      bag.pity += 15;
      if (state.black === 0) {
        state.black = 1;
        holeFttb = true;
      }
      combo = { kind: "hole", name: "SKRAT! ČIERNA DIERA", good: false, uids: linked, colors: [a, b], ring: boardClash == null };
    } else {
      for (const c of painted) {
        c.good = true;
        c.label = "VÝBUCH";
      }
      bag.sumMul *= k(2, amp);
      combo = { kind: "clash", name: `SKRATOVÝ VÝBUCH ×${trim(k(2, amp))}`, good: true, uids: linked, colors: [a, b], ring: boardClash == null };
    }
    state.sinceCombo = -1;
  } else if (painted.length && (distinct.length >= 3 || ringTriad)) {
    // ŽIVÁ VODA: three colours. Every can doubles, plus an extra fall, no bad faces.
    for (const c of painted) {
      c.val *= 2;
      c.good = true;
      c.label = "×2 ŽIVÁ";
    }
    for (const p of bag.plain) p.val *= 2;
    bag.steps += 1;
    if (distinct.length < 3) state.white = 1;
    state.sinceCombo = -1;
    combo = { kind: "triad", name: "ŽIVÁ VODA ×2", good: true, uids: allUids, colors: distinct.slice(), ring: distinct.length < 3 };
  } else if (distinct.length === 2) {
    // REAKCIA: two non-opposite colours on one board.
    const [x, y] = distinct;
    const good = hooks?.forceFace ? hooks.forceFace === "good" : rng() < (tune.reactP ?? REACT_P);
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
    const good = rollFace(state, id, rng, tune, hooks);
    const group = painted.filter((c) => c.color === id);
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
    // Ring REAKCIA: this can reacts with a lit neighbour colour from an earlier spin.
    const can = painted[0];
    const good = hooks?.forceFace ? hooks.forceFace === "good" : rng() < (tune.reactP ?? REACT_P);
    can.good = good;
    can.label = applyFace(can.color, good, can, bag, good ? amp * 1.2 : amp);
    const name = pairName(can.color, ringAdj);
    if (good) bag.winMul *= name === "SYNERGIA" ? 1.15 : 1.3;
    state.sinceCombo = -1;
    combo = good
      ? { kind: "reaction", name: `REAKCIA · ${name}`, good: true, uids: [can.uid], colors: [can.color, ringAdj], ring: true }
      : { kind: "backfire", name: `SPÄTNÝ ÚDER · ${name}`, good: false, uids: [can.uid], colors: [can.color, ringAdj], ring: true };
  } else {
    for (const can of painted) {
      const good = rollFace(state, can.color, rng, tune, hooks);
      can.good = good;
      can.label = applyFace(can.color, good, can, bag, amp);
    }
  }

  // Carried boosts from earlier spins land now (ROZCHOD / ČIERNA DIERA wipe them first).
  const carryUsed = bag.clearStore ? 0 : store;
  let sum = carryUsed;
  for (const c of bag.cans) sum += c.val;
  for (const p of bag.plain) sum += p.val;
  sum *= bag.sumMul;
  const seq = input.sequenceX;
  const stepX = seq / (Math.max(0, input.tumbles) + 1);
  const seqEff = seq + stepX * bag.steps;
  let paid: number;
  let applied: number;
  if (bag.hole) {
    // Multipliers devoured: the tumbles pay raw.
    applied = 1;
    paid = seqEff;
  } else if (orbs.length === 0 && sum <= 0) {
    applied = 1;
    paid = seqEff;
  } else {
    applied = Math.max(0, sum);
    paid = seqEff * applied;
  }
  paid *= bag.winMul;
  const ulicaX = paid * bag.take;
  paid -= ulicaX;
  if (!(input.basePaidX >= MAX_WIN_X) && paid >= MAX_WIN_X) paid = MAX_WIN_X - 1e-4;
  if (paid < 0) paid = 0;

  // Store: the win consumed the old boosts; new ones wait for the next win.
  state.carry = Math.min(CARRY_CAP, Math.round(bag.carryOut * 100) / 100);
  state.mirror = Math.min(CARRY_CAP, Math.round(bag.mirrorOut * 100) / 100);
  settleCashback(state, bag);
  tick(state, amplified);
  if (holeFttb) state.fttb = 10;

  const main = combo
    ? combo.kind === "hole"
      ? BLACK_ID
      : combo.kind === "triad"
        ? WHITE_ID
        : combo.colors[0]
    : painted[0]?.color ?? null;
  fx.paidX = paid;
  fx.appliedSum = applied;
  fx.touched = true;
  fx.cans = painted;
  fx.combo = combo;
  fx.carryUsed = Math.round(carryUsed * 100) / 100;
  fx.extraSteps = bag.steps;
  fx.pity = bag.pity;
  fx.heat = bag.heat;
  fx.cashbackDelta = bag.cashDelta;
  fx.ulicaX = ulicaX;
  fx.color = main;
  fx.uid = combo && combo.uids.length !== 1 ? null : (painted[0]?.uid ?? null);
  if (combo) {
    fx.event =
      combo.kind === "hole" ? "black" : combo.kind === "triad" ? "white" : combo.kind === "clash" ? "clash" : combo.kind === "fusion" ? "fusion" : "reaction";
    fx.label = combo.name;
  } else if (painted.length) {
    fx.event = "tint";
    fx.label = painted.length === 1 ? `${COLORS[painted[0].color].name} · ${painted[0].label}` : painted.map((c) => c.label).join(" · ");
  } else {
    fx.event = "carry";
    fx.label = `PRENOS +${trim(carryUsed)}`;
  }
  if (carryUsed > 0 && combo == null && painted.length) fx.label = `${fx.label} · PRENOS +${trim(carryUsed)}`;
  fx.tip = main != null ? tipFor(state, main) : null;
  const base = input.basePaidX;
  fx.tone = paid > base * 1.02 ? "good" : paid < base * 0.98 ? "bad" : "wild";
  return finishFx(fx, state);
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
  cans: Record<number, { color: number; good: boolean | null; label: string }>;
  combo: SpectrumCombo | null;
  tone: SpectrumFx["tone"];
  /** ČISTIČ / ŽIVÁ VODA extra fall happened: the board shows a sweep. */
  sweep: boolean;
}

/** What the board draws after the settle step. White and black cover every can. */
export function spectrumMark(fx: SpectrumFx): SpectrumMark | null {
  if (fx.color == null || !fx.label) return null;
  const cans: SpectrumMark["cans"] = {};
  for (const c of fx.cans) cans[c.uid] = { color: c.color, good: c.good, label: c.good == null ? "" : c.label };
  const base = { cans, combo: fx.combo, tone: fx.tone, sweep: fx.extraSteps > 0 };
  if (fx.color <= 6) {
    const c = COLORS[fx.color];
    return { uid: fx.uid, color: c.id, label: fx.label, hex: c.hex, hue: c.hue, ...base };
  }
  if (fx.color === WHITE_ID) return { uid: null, color: WHITE_ID, label: fx.label, hex: "#f4f8ff", hue: 0, ...base };
  return { uid: null, color: BLACK_ID, label: fx.label, hex: "#140810", hue: 0, ...base };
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
    fttb: state.fttb,
    pending: state.pending,
    cashback: state.cashback,
    carry: state.carry ?? 0,
    mirror: state.mirror ?? 0,
  };
}

/** Second independent 1-FTTB roll. The server still rolls once; this is the other half of „2×“. */
export function rollUlicaEcho(rng: () => number): boolean {
  return rng() < TICKET_ODDS.ulica;
}

/** Move parked orange credits out of the save. Caller adds them to the payout. */
export function takeUlicaPending(state: SpectrumState): number {
  const n = state.pending;
  state.pending = 0;
  return n > 0 ? n : 0;
}
