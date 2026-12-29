import { BETS, PAY_SYMBOLS, START_BALANCE, type PayId } from "./symbols.ts";
import type { ChaseModKind, FsSymId } from "./zasah.ts";
import { readChaseFields } from "./zasah.ts";
import type { PityMap } from "./pick-bonus";
import { sanitizePendingBonus, type PendingBonus } from "./bonus-mode.ts";
import { sanitizeZlaty, type ZlatyState } from "./zlaty.ts";
import type { TierId } from "./jackpot";
import { type JobCard, type JobFloor } from "./spend.ts";
import { sanitizeDeposit, type DuelDeposit } from "./duel-deposit.ts";
import { sanitizeTicketPause, type TicketPause } from "./ticket-pause.ts";
import { antiStreak } from "./anticipation.ts";
import { sanitizeSuchoMul } from "./sucho-rtp.ts";
import { emptySpectrum, sanitizeSpectrum, type SpectrumState } from "./spectrum.ts";
import { sanitizeRibbonLog, type RibbonLog } from "./ribbons.ts";
import { sanitizeNocna, type NocnaRecord } from "../revier/entry.ts";

export const SAVE_KEY = "parkizmus-v1";
const LEGACY_KEYS = ["olympus4k-v1"];

export interface PlayerSave {
  balance: number;
  betIndex: number;
  muted: boolean;
  turbo: boolean;
  quick: boolean;
  ante: boolean;
  autoHalt: boolean;
  bestWin: number;
  pityByBet: PityMap;
  /** Bar filled: the drawn mode (KONTROLA / Ž-BOX / KOLESO) waiting to be played. A reload keeps it. */
  bonusPending?: PendingBonus | null;
  /** The player turned the Ž-BOX explanation off (zbox-help.ts). */
  zboxHelpOff?: boolean;
  /** The player turned the KOLESO NEŠŤASTIA explanation off (koleso-help.ts). */
  kolesoHelpOff?: boolean;
  winStreak: number;
  poolLocal: number;
  reloadStreak: number;
  spinsSinceReload: number;
  updatedAt: number;
  inFs: boolean;
  fsLeft: number;
  fsTotal: number;
  fsCash: number;
  fsPlayed: number;
  fsExtra: number;
  fsPeak: number;
  fsBought: boolean;
  fsTriggerCash: number;
  globalMult: number;
  playerId: string;
  job: JobCard | null;
  /** Second ticket running in parallel (Vedúcko). Only next to a primary job. */
  job2: JobCard | null;
  pendingLiveTicket: TierId | null;
  dailyDay: string;
  dailyCards: JobCard[];
  dailyMarks: ("ok" | "fail" | null)[];
  deskDay: string;
  deskWagered: number;
  deskPaid: number;
  deskBest: number;
  deskTicketWon: number;
  deskTicketLost: number;
  heat: number;
  klienti: number;
  chaseSpin: number;
  chaseTarget: PayId | null;
  chaseFsSym: FsSymId | null;
  chaseHits: number;
  chaseStrikes: number;
  chaseMod: ChaseModKind | null;
  chaseModLeft: number;
  /** DAŇOVÝ BONUS: nazbieraný Top-Up (€) a výhry (celkom / v spinoch 11–15). */
  chaseModPot: number;
  chaseModWins: number;
  chaseModFinal: number;
  /** DAŇOVÁ KOBRA: symbol, ktorý celé obdobie vypláca 0 €. */
  chaseModSym: FsSymId | null;
  fsModMul: number;
  /** Display only: summed BEZ DANE / DAŇOVÝ ÚNIK deltas of the running 4KA TV (already inside fsCash). */
  fsTaxDelta: number;
  /** The running 4KA TV was triggered by a ZÁSAH spin: its free-spin wins pay ×2. */
  fsZasah: boolean;
  /** Anticipations in a row without a 4KA TV trigger (anticipation 2 from ANTI2_AFTER on). */
  antiStreak: number;
  /** Duel entry deposit paid and not settled yet (kaucia). Settled on boot if the page went away. */
  duelDeposit?: DuelDeposit | null;
  /** Ticket paused for a duel: locked bet + ante to put back when the duel is over (also after a reload). */
  ticketPause?: TicketPause | null;
  /** SUCHO payout multiplier the running 4KA TV was locked to (lib/slot/sucho-rtp; 1 = none). */
  fsSucho?: number;
  /** Display only: summed SUCHO deltas of the running 4KA TV (already inside fsCash). */
  fsSuchoDelta?: number;
  /** ZLATÝ BONUS: day used, stats, recent stakes (lib/slot/zlaty). Older saves: gold waiting today. */
  zlaty?: ZlatyState;
  /**
   * PARKVOLT SPEKTRUM (Nálada dňa). Older saves omit it: the day rolls on the next
   * eligible spin and nothing is taken retroactively.
   */
  spectrum?: SpectrumState;
  /** Today's ribbons. Older saves omit it; a missing field is not a reset. */
  ribbons?: RibbonLog | null;
  /**
   * NOČNÁ SMENA record (best floor, runs). Older saves omit it.
   * Never credit, RP, or ribbons — the run does not pay the automat back.
   */
  nocna?: NocnaRecord | null;
}

export function emptyPlayerSave(): PlayerSave {
  return {
    balance: START_BALANCE,
    betIndex: 4,
    muted: false,
    turbo: false,
    quick: false,
    ante: false,
    autoHalt: true,
    bestWin: 0,
    pityByBet: {},
    bonusPending: null,
    winStreak: 0,
    poolLocal: 500,
    reloadStreak: 0,
    spinsSinceReload: 0,
    updatedAt: 0,
    inFs: false,
    fsLeft: 0,
    fsTotal: 0,
    fsCash: 0,
    fsPlayed: 0,
    fsExtra: 0,
    fsPeak: 0,
    fsBought: false,
    fsTriggerCash: 0,
    globalMult: 0,
    playerId: "",
    job: null,
    job2: null,
    pendingLiveTicket: null,
    dailyDay: "",
    dailyCards: [],
    dailyMarks: [null, null, null],
    deskDay: "",
    deskWagered: 0,
    deskPaid: 0,
    deskBest: 0,
    deskTicketWon: 0,
    deskTicketLost: 0,
    heat: 0,
    klienti: 0,
    chaseSpin: -1,
    chaseTarget: null,
    chaseFsSym: null,
    chaseHits: 0,
    chaseStrikes: 0,
    chaseMod: null,
    chaseModLeft: 0,
    chaseModPot: 0,
    chaseModWins: 0,
    chaseModFinal: 0,
    chaseModSym: null,
    fsModMul: 1,
    fsTaxDelta: 0,
    fsZasah: false,
    antiStreak: 0,
    duelDeposit: null,
    ticketPause: null,
    spectrum: emptySpectrum(),
    nocna: null,
  };
}

function num(v: unknown, fallback: number, min = 0, max = Number.POSITIVE_INFINITY): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function bool(v: unknown, fallback: boolean): boolean {
  if (typeof v === "boolean") return v;
  if (v === 1 || v === "t" || v === "true") return true;
  if (v === 0 || v === "f" || v === "false") return false;
  return fallback;
}

function pityMap(raw: unknown): PityMap {
  let obj: unknown = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!obj || typeof obj !== "object") return {};
  const out: PityMap = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (typeof v === "number" && Number.isFinite(v)) out[k] = Math.max(0, Math.floor(v));
  }
  return out;
}

function stampMs(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v)) return Math.max(0, Math.floor(v));
  if (v instanceof Date) {
    const n = v.getTime();
    return Number.isFinite(n) ? n : 0;
  }
  if (typeof v === "string") {
    const n = Date.parse(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

const TIERS: TierId[] = ["ulica", "okres", "kraj", "stat"];
const FLOORS: JobFloor[] = ["lacna", "stred", "draha"];
const KINDS: JobCard["kind"][] = [
  "wins",
  "deads",
  "tumbles",
  "live",
  "ticket",
  "pdf",
  "signal",
  "symbol",
  "buy",
  "hydra",
  "chain",
  "collect",
  "cash",
  "zasah",
  "zasahBest",
  "bar",
  "bonus",
  "bonusBest",
  "drmax",
  "bet",
];
/** Feature tickets: the goal is not one-per-spin, so the window is not stretched to the goal. */
const LOOSE_KINDS: JobCard["kind"][] = ["collect", "bar", "zasahBest", "bonus", "bonusBest", "zasah", "drmax"];
const SCOPES: JobCard["scope"][] = ["base", "live", "any"];

function jobSave(raw: unknown): JobCard | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const floor = FLOORS.includes(r.floor as JobFloor) ? (r.floor as JobFloor) : null;
  const kind = KINDS.includes(r.kind as JobCard["kind"]) ? (r.kind as JobCard["kind"]) : null;
  if (!floor || !kind) return null;
  const cash = kind === "cash";
  const need = cash
    ? Math.min(1e13, Math.max(0.1, Math.round(num(r.need, 1) * 100) / 100))
    : Math.min(500, Math.max(1, Math.floor(num(r.need, 1))));
  const kindB = KINDS.includes(r.kindB as JobCard["kind"]) ? (r.kindB as JobCard["kind"]) : undefined;
  const needB =
    r.needB == null
      ? undefined
      : kindB === "cash"
        ? Math.min(1e13, Math.max(0.1, Math.round(num(r.needB, 1) * 100) / 100))
        : Math.min(500, Math.max(1, Math.floor(num(r.needB, 1))));
  return {
    id: typeof r.id === "string" ? r.id.slice(0, 64) : "job",
    floor,
    template: typeof r.template === "string" ? r.template.slice(0, 24) : kind,
    title: typeof r.title === "string" ? r.title.slice(0, 32) : "TIKET",
    detail: typeof r.detail === "string" ? r.detail.slice(0, 240) : "",
    goal: typeof r.goal === "string" ? r.goal.slice(0, 220) : undefined,
    // Stropy s rezervou pre 24 tierov (predtým 200 000 / 400 000 a stávka 1 000 orezávali vysoké tiery).
    stake: num(r.stake, 1000, 1, 1e12),
    payout: num(r.payout, 1800, 1, 1e13),
    need,
    have: cash
      ? Math.min(need, Math.max(0, Math.round(num(r.have, 0) * 100) / 100))
      : Math.min(need, Math.max(0, Math.floor(num(r.have, 0)))),
    limit: (() => {
      const spunNow = Math.min(400, Math.max(0, Math.floor(num(r.spun, 0))));
      let spins = Math.min(800, Math.max(5, Math.floor(num(r.limit, 40))));
      if (kind === "drmax") spins = Math.min(100, spins);
      if (!cash && !LOOSE_KINDS.includes(kind)) spins = Math.max(spins, Math.min(need, 200));
      if (kindB && (cash || kindB === "cash") && spins > 160) spins = Math.max(110, spunNow);
      return Math.max(spins, spunNow);
    })(),
    spun: Math.min(400, Math.max(0, Math.floor(num(r.spun, 0)))),
    kind,
    kindB,
    scope: SCOPES.includes(r.scope as JobCard["scope"]) ? (r.scope as JobCard["scope"]) : kind === "buy" ? "live" : "base",
    scopeB: SCOPES.includes(r.scopeB as JobCard["scope"]) ? (r.scopeB as JobCard["scope"]) : undefined,
    templateB: typeof r.templateB === "string" ? r.templateB.slice(0, 24) : undefined,
    lockBet: num(r.lockBet, 0, 0, 1e10),
    mystery: Boolean(r.mystery),
    payId: (["rj45", "router", "hap", "roof", "arris", "case", "meter", "pdf", "dacia"] as PayId[]).includes(
      r.payId as PayId,
    )
      ? (r.payId as PayId)
      : undefined,
    payIdB: (["rj45", "router", "hap", "roof", "arris", "case", "meter", "pdf", "dacia"] as PayId[]).includes(
      r.payIdB as PayId,
    )
      ? (r.payIdB as PayId)
      : undefined,
    needB,
    haveB:
      needB == null
        ? undefined
        : kindB === "cash"
          ? Math.min(needB, Math.max(0, Math.round(num(r.haveB, 0) * 100) / 100))
          : Math.min(needB, Math.max(0, Math.floor(num(r.haveB, 0)))),
    seal: r.seal === true ? true : undefined,
    // Tikety podľa tieru a úlohy DR. MAX BET (29. 12. 2026).
    ...(r.tier != null ? { tier: Math.min(71, Math.max(0, Math.floor(num(r.tier, 0)))) } : {}),
    ...(r.tierK != null ? { tierK: num(r.tierK, 1, 1, 100) } : {}),
    ...((["cip", "gastrace", "paas", "pokuta", "zlaty_rj45", "pervitin"] as const).includes(r.partId as never) ? { partId: r.partId as JobCard["partId"] } : {}),
    ...((["cip", "gastrace", "paas", "pokuta", "zlaty_rj45", "pervitin"] as const).includes(r.partB as never) && r.partB !== r.partId && (r.combo === "or" || r.combo === "and") ? { partB: r.partB as JobCard["partB"], combo: r.combo as JobCard["combo"] } : {}),
    ...(() => {
      const g = r.got as Record<string, unknown> | null | undefined;
      if (!g || typeof g !== "object") return {};
      const got: NonNullable<JobCard["got"]> = {};
      for (const id of ["cip", "gastrace"] as const) { const n = Math.floor(num(g[id], 0, 0, 10)); if (n > 0) got[id] = n; }
      return Object.keys(got).length ? { got } : {};
    })(),
    ...(r.odds != null ? { odds: num(r.odds, 0.5, 0, 1) } : {}),
    // Split dual budget (newer saves). Missing on older saves: the ticket keeps its shared spin clock.
    ...(() => {
      if (!kindB || r.tries == null) return {};
      const tries = Math.min(20, Math.max(1, Math.floor(num(r.tries, 1))));
      return { tries, triesUsed: Math.min(tries, Math.max(0, Math.floor(num(r.triesUsed, 0)))) };
    })(),
    ...(r.diff == null ? {} : { diff: Math.min(5, Math.max(1, Math.round(num(r.diff, 3)))) }),
    ...(r.veducko === "swap" || r.veducko === "gift" ? { veducko: r.veducko } : {}),
    ...(typeof r.packId === "string" ? { packId: r.packId.slice(0, 40) } : {}),
    ...(typeof r.packName === "string" ? { packName: r.packName.slice(0, 64) } : {}),
    ...(() => {
      if (kind !== "bet") return {};
      const b = r.bet as Record<string, unknown> | null | undefined;
      if (!b || typeof b !== "object") return {};
      const mode = b.mode === "tutovka" || b.mode === "poistka" || b.mode === "urok" ? b.mode : null;
      if (!mode) return {};
      const net = num(b.net, 0, -1e13, 1e13);
      return {
        bet: {
          mode,
          goal: num(b.goal, 1, -1e13, 1e13),
          goalX: num(b.goalX, 1, -100000, 100000),
          net,
          low: Math.min(net, num(b.low, 0, -1e13, 0)),
          prev: num(b.prev, net, -1e13, 1e13),
          p: num(b.p, 0.5, 0, 1),
        },
      };
    })(),
  };
}

function dailyCards(raw: unknown): JobCard[] {
  if (!Array.isArray(raw)) return [];
  const out: JobCard[] = [];
  for (const item of raw) {
    const job = jobSave(item);
    if (!job || job.mystery) continue;
    out.push(job);
    if (out.length === 3) break;
  }
  return out.length === 3 ? out : [];
}

function dailyMarks(raw: unknown): ("ok" | "fail" | null)[] {
  const list = Array.isArray(raw) ? raw : [];
  return [0, 1, 2].map((i) => (list[i] === "ok" || list[i] === "fail" ? list[i] : null));
}

function ticketSave(raw: unknown): TierId | null {
  const id = typeof raw === "string" ? raw : "";
  return TIERS.includes(id as TierId) ? (id as TierId) : null;
}


/**
 * Free-spin cash still sitting on a save whose bonus is no longer running
 * (inFs false / fsLeft 0). That is the leave-mid-celebration case: closeFs
 * cleared the live flag before the overlays, then the page went away before
 * setBalance. Fold it into balance so the next boot recovers the win.
 * Trigger cash was already paid on the trigger spin; only fsCash × modMul is due.
 */
export function claimEndedFsCash(s: PlayerSave): { save: PlayerSave; claimed: number } {
  if (s.inFs && s.fsLeft > 0) return { save: s, claimed: 0 };
  const mul = s.fsBought ? 1 : s.fsModMul === 1.23 || s.fsModMul === 0.77 ? s.fsModMul : 1;
  const claimed = +(s.fsCash * mul).toFixed(2);
  if (claimed <= 0 && s.fsCash <= 0 && s.fsTriggerCash <= 0 && s.fsTotal <= 0 && s.fsPlayed <= 0) {
    return { save: s, claimed: 0 };
  }
  const next: PlayerSave = {
    ...s,
    balance: +(s.balance + Math.max(0, claimed)).toFixed(2),
    bestWin: Math.max(s.bestWin, claimed > 0 ? claimed : s.bestWin),
    inFs: false,
    fsLeft: 0,
    fsTotal: 0,
    fsCash: 0,
    fsPlayed: 0,
    fsExtra: 0,
    fsPeak: 0,
    fsBought: false,
    fsTriggerCash: 0,
    fsModMul: 1,
    fsTaxDelta: 0,
    fsZasah: false,
    fsSucho: 1,
    fsSuchoDelta: 0,
    globalMult: 0,
  };
  return { save: next, claimed: Math.max(0, claimed) };
}

export function sanitizePlayerSave(raw: unknown): PlayerSave {
  const s = emptyPlayerSave();
  if (!raw || typeof raw !== "object") return s;
  const r = raw as Record<string, unknown>;
  s.balance = num(r.balance, START_BALANCE, 0, 1_000_000_000);
  s.betIndex = Math.min(BETS.length - 1, Math.max(0, Math.floor(num(r.betIndex, 4, 0, BETS.length - 1))));
  s.muted = bool(r.muted, false);
  s.turbo = bool(r.turbo, false);
  s.quick = bool(r.quick, false);
  s.ante = bool(r.ante, false);
  s.autoHalt = bool(r.autoHalt, true);
  s.bestWin = num(r.bestWin, 0, 0, 1_000_000_000);
  s.pityByBet = pityMap(r.pityByBet);
  s.bonusPending = sanitizePendingBonus(r.bonusPending);
  s.zlaty = sanitizeZlaty(r.zlaty);
  s.spectrum = sanitizeSpectrum(r.spectrum);
  s.zboxHelpOff = bool(r.zboxHelpOff, false);
  s.kolesoHelpOff = bool(r.kolesoHelpOff, false);
  // ULT-40: RP mechaniky sú preč. Staré polia rp / rankPeak / rankShield / lastDecayAt / rpIdle / rpDay sa pri čítaní ignorujú.
  s.winStreak = Math.min(99, Math.max(0, Math.floor(num(r.winStreak, 0))));
  s.poolLocal = num(r.poolLocal, 500, 0, 1_000_000_000);
  s.reloadStreak = Math.min(20, Math.max(0, Math.floor(num(r.reloadStreak, 0))));
  s.spinsSinceReload = Math.min(10_000, Math.max(0, Math.floor(num(r.spinsSinceReload, 0))));
  s.fsSucho = sanitizeSuchoMul(r.fsSucho);
  s.fsSuchoDelta = num(r.fsSuchoDelta, 0, -1_000_000_000, 0);
  s.updatedAt = stampMs(r.updatedAt ?? r.updated_at);
  s.inFs = bool(r.inFs, false);
  s.fsLeft = Math.min(500, Math.max(0, Math.floor(num(r.fsLeft, 0))));
  s.fsTotal = Math.min(500, Math.max(0, Math.floor(num(r.fsTotal, 0))));
  s.fsCash = num(r.fsCash, 0, 0, 1_000_000_000);
  s.fsPlayed = Math.min(500, Math.max(0, Math.floor(num(r.fsPlayed, 0))));
  s.fsExtra = Math.min(500, Math.max(0, Math.floor(num(r.fsExtra, 0))));
  s.fsPeak = num(r.fsPeak, 0, 0, 1_000_000);
  s.fsBought = bool(r.fsBought, false);
  s.fsTriggerCash = num(r.fsTriggerCash, 0, 0, 1_000_000_000);
  s.globalMult = num(r.globalMult, 0, 0, 1_000_000);
  s.playerId = typeof r.playerId === "string" && r.playerId.length >= 8 ? r.playerId.slice(0, 64) : "";
  s.job = jobSave(r.job);
  s.job2 = s.job ? jobSave(r.job2) : null;
  if (s.job2 && s.job && s.job2.id === s.job.id) s.job2 = null;
  s.pendingLiveTicket = ticketSave(r.pendingLiveTicket);
  s.dailyDay = typeof r.dailyDay === "string" ? r.dailyDay.slice(0, 16) : "";
  s.dailyCards = dailyCards(r.dailyCards);
  s.dailyMarks = s.dailyCards.length === 3 ? dailyMarks(r.dailyMarks) : [null, null, null];
  s.deskDay = typeof r.deskDay === "string" ? r.deskDay.slice(0, 16) : "";
  s.deskWagered = num(r.deskWagered, 0, 0, 1_000_000_000);
  s.deskPaid = num(r.deskPaid, 0, 0, 1_000_000_000);
  s.deskBest = num(r.deskBest, 0, 0, 1_000_000_000);
  s.deskTicketWon = num(r.deskTicketWon, 0, 0, 1_000_000_000);
  s.deskTicketLost = num(r.deskTicketLost, 0, 0, 1_000_000_000);
  s.heat = Math.min(100, Math.max(0, Math.floor(num(r.heat, 0))));
  s.klienti = Math.min(1_000_000_000, Math.max(0, Math.floor(num(r.klienti, 0))));
  const chase = readChaseFields(r);
  s.chaseSpin = chase.chaseSpin;
  s.chaseTarget = chase.chaseTarget;
  s.chaseFsSym = chase.chaseFsSym;
  s.chaseHits = chase.chaseHits;
  s.chaseStrikes = chase.chaseStrikes;
  const mod = r.chaseMod === "bezDane" || r.chaseMod === "danUrad" ? r.chaseMod : null;
  const modLeft = Math.min(15, Math.max(0, Math.floor(num(r.chaseModLeft, 0))));
  s.chaseMod = mod && modLeft > 0 ? mod : null;
  s.chaseModLeft = s.chaseMod ? modLeft : 0;
  const bonusOn = s.chaseMod === "bezDane";
  s.chaseModPot = bonusOn ? num(r.chaseModPot, 0, 0, 1_000_000_000) : 0;
  s.chaseModWins = bonusOn ? Math.floor(num(r.chaseModWins, 0, 0, 15)) : 0;
  s.chaseModFinal = bonusOn ? Math.floor(num(r.chaseModFinal, 0, 0, 5)) : 0;
  const zs = r.chaseModSym;
  s.chaseModSym =
    s.chaseMod === "danUrad" && (zs === "scatter" || (typeof zs === "string" && PAY_SYMBOLS.some((p) => p.id === zs))) ? (zs as FsSymId) : null;
  const mul = num(r.fsModMul, 1);
  s.fsModMul = mul === 1.23 || mul === 0.77 ? mul : 1;
  s.fsTaxDelta = num(r.fsTaxDelta, 0, -1_000_000_000, 1_000_000_000);
  s.fsZasah = bool(r.fsZasah, false);
  s.antiStreak = antiStreak(r.antiStreak);
  s.duelDeposit = sanitizeDeposit(r.duelDeposit);
  s.ticketPause = sanitizeTicketPause(r.ticketPause);
  s.ribbons = sanitizeRibbonLog(r.ribbons);
  s.nocna = sanitizeNocna(r.nocna);
  // A pause only makes sense next to its ticket.
  if (s.ticketPause && (!s.job || s.job.id !== s.ticketPause.jobId)) s.ticketPause = null;
  if (!s.inFs || s.fsLeft <= 0) {
    // Ended (or never started) bonus: recover any unpaid free-spin cash, then clear the session.
    // Keep pendingLiveTicket — a stashed ticket from the bonus must still be claimable after reload.
    const folded = claimEndedFsCash(s);
    Object.assign(s, folded.save);
    s.inFs = false;
    s.fsLeft = 0;
    s.fsZasah = false;
  }
  return s;
}

function parseSlot(raw: string | null): PlayerSave | null {
  if (!raw) return null;
  try {
    return sanitizePlayerSave(JSON.parse(raw));
  } catch {
    return null;
  }
}

function newer(a: PlayerSave | null, b: PlayerSave | null): PlayerSave | null {
  if (!a) return b;
  if (!b) return a;
  return a.updatedAt >= b.updatedAt ? a : b;
}

export function readLocalSave(): PlayerSave | null {
  try {
    let best = parseSlot(localStorage.getItem(SAVE_KEY));
    for (const key of LEGACY_KEYS) {
      best = newer(best, parseSlot(localStorage.getItem(key)));
    }
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key?.startsWith("parkizmus-save:")) continue;
      best = newer(best, parseSlot(localStorage.getItem(key)));
    }
    return best;
  } catch {
    return null;
  }
}

/** Set on the old link once the save moved to the new link (save-move.ts). The old copy is then read-only. */
export const MOVED_KEY = "parkizmus-moved";

let held = false;

/** Freeze local writes for the rest of this page (an import is about to reload it). */
export function holdSaveWrites(): void {
  held = true;
}

/** The save on this origin was moved to the new link and is kept only as a read-only copy. */
export function saveMovedAway(): boolean {
  try {
    return typeof localStorage !== "undefined" && Boolean(localStorage.getItem(MOVED_KEY));
  } catch {
    return false;
  }
}

/** True when this page must not write the save: an import is reloading it, or the save moved away. */
export function saveWritesBlocked(): boolean {
  return held || saveMovedAway();
}

export function writeLocalSave(s: PlayerSave): void {
  if (saveWritesBlocked()) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ ...s, updatedAt: s.updatedAt || Date.now() }));
  } catch {
    /* ignore quota */
  }
}
