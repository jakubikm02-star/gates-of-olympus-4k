import { flashManager, liveContrabandBonus, liveRoleCharacter, liveMoneyMultiplier, liveBonusWinMultiplier, liveProDoubleChance, liveTicketExtra, liveSeparCancelChance, liveVersusHpMultiplier, liveVersusDamageMultiplier } from "@/lib/slot/manager-live";
import { grantManagerFromPack, withManagerReveal } from "@/lib/slot/managers";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { bootPreloader, type BootSnapshot } from "@/lib/slot/preloader";
import { tiketBuyEstimate, tiketNeedsBuy, tiketSpinDecide, tiketSpinReason } from "@/lib/slot/tiket-spin";
import { freshVeducko, sanitizeVeducko, veduckoEffect, veduckoLead, veduckoLine, veduckoSpin, veduckoTicket, type VeduckoClock, type VeduckoNote } from "@/lib/slot/veducko";
import {
  BETS,
  FS_RETRIGGER,
  FS_RETRIGGER_SCATTERS,
  FS_TRIGGER_SCATTERS,
  fsTriggerSpins,
  MAX_WIN_X,
  WIN_POP_X,
  PAY_SYMBOLS,
  SCATTER,
  FS_SYMBOL,
  START_BALANCE,
  TICKETS,
  payName,
  scatterPay,
  type Cell,
  type PayId,
} from "@/lib/slot/symbols";
import { tierPotAmount, tierPotLabel } from "@/lib/slot/tier-pots";
import { ticketLabel } from "@/lib/slot/ticket-names";
import { onGameConfig } from "@/lib/slot/game-config";
import {
  cloneGrid,
  countScatters,
  createRng,
  emptyGrid,
  evaluate,
  withoutScatterPay,
  withZeroPay,
  generateBuyGrid,
  generateGrid,
  findTicket,
  listOrbs,
  makeSpinStrip,
  nextUid,
  plantTicket,
  punchHoles,
  tumble,
  wait,
  zeusDrop,
  zeusDropCount,
} from "@/lib/slot/engine";
import { bumpPity, collectPickedBonusKontra, dealPickBoard, pityGain, PITY_GOAL, readPity, spendPity, type PickTile, type PityMap } from "@/lib/slot/pick-bonus";
import { drawBonusMode, type BonusModeId, type PendingBonus } from "@/lib/slot/bonus-mode";
import { P_CAN, playZbox, zboxVipOf, type ZPlay } from "@/lib/slot/zbox";
import {
  ZLATY_CAP_X,
  ZLATE_VYSEKY_G,
  abortGold,
  claimGold,
  emptyZlaty,
  goldBoard,
  goldCash,
  goldOnLoad,
  goldWaiting,
  kontrolaRegularX,
  noteStake,
  settleGold,
  stampRefund3,
  usualStake,
  zlataPokutaOf,
  zlatyEnabled,
  zlatyKurierOf,
  type GoldRun,
  type ZlatyState,
} from "@/lib/slot/zlaty";
import { braDay, msToReset, serverNow, syncServerClock } from "@/lib/slot/server-day";
import { liveMagdaFlipChance } from "@/lib/slot/manager-live";
import { MAGDA_BAD_MS, MAGDA_GOOD_MS, MAGDA_NAME, magdaFlip, magdaHooks } from "@/lib/slot/magda";
import { bindCustomDuel, clearCustomHit, customBoostFired, customRoll, customSpectrum, customSpectrumFired, customZasah, customZasahFired, rollCustomRescue, startCustomPick, withCustomPickDrop } from "@/lib/slot/custom-managers-live";
import {
  applySpectrum,
  emptySpectrum,
  paintCan,
  paintPlan,
  type PaintPlan,
  hash32,
  spectrumEnabled,
  spectrumHud,
  fsLockValue,
  fsAppliedWithLock,
  tickLock,
  spectrumMark,
  syncSpectrumDay,
  splitUlica,
  takeUlicaPending,
  type SpectrumFx,
  type SpectrumHud,
  type SpectrumMark,
} from "@/lib/slot/spectrum";
import { applyCashback, cashbackLabel, cashbackMulFor } from "@/lib/slot/cashback";
import type { ZlatyResultInfo } from "@/components/slot/Zlaty";
import { setZboxHelpOff, zboxHelpOff } from "@/lib/slot/zbox-help";
import { pauseTicket, resumePlan, ticketCounts, tickUnlessPaused, ticketReserve, type TicketPause } from "@/lib/slot/ticket-pause";
import { playKoleso, kolesoVipOf, type KPlay } from "@/lib/slot/koleso";
import { dealZvrateneShow, replayBags, resolveZvrateneShow, ZVRATENE_ROUNDS, zvrateneSessionBags, type ZvrateneShowDeal } from "@/lib/slot/zvratene-bonus";
import { postLiveHit } from "@/lib/slot/live-hit";
import { kolesoHelpOff, setKolesoHelpOff } from "@/lib/slot/koleso-help";
import { suchoLeague } from "@/lib/slot/sucho";
import { hydrateRibbons, pushRibbon, pushStat, ribbonLog } from "@/lib/slot/ribbon-store";
import { ticketShield, type TicketShield } from "@/lib/slot/sucho-guard";
import { suchoCash, suchoPayMul, type SuchoPayKind } from "@/lib/slot/sucho-rtp";
import { buyXOf, fsSpinsOf, nextRebate, perkOf, RANKS, RELOAD_STABILIZE, type Standing } from "@/lib/slot/ranks";
import * as sfx from "@/lib/slot/audio";
import { formatDec, formatMoney } from "@/lib/slot/format";
import { equippedPaySrc, setDeckPayBoost, setDeckPayNames, setDeckReelArt } from "@/lib/slot/symbols";
import {
  DECK_PACKS,
  DECK_TIERS,
  applyDrop,
  deckPayBoost,
  deckPayNames,
  deckReelArt,
  deckTier,
  recordSymbolWins,
  executeBankruptcy,
  formatKontraDrop,
  grantFreePack,
  grantJackpotPack,
  hasKontraDrop,
  mergeKontraDrops,
  maxBetIndexFor,
  packRevealItems,
  perkRankOfTier,
  rollDrop,
  type BankruptcyResult,
  type DropSource,
  type KontraDropSummary,
  type PackDef,
  type PartBag,
  type RevealItem,
  type TierDef,
} from "@/lib/slot/deck";
import { collectKontra, markKontraCans } from "@/lib/slot/kontra-can";
import { RAIL_STORAGE_KEY, bagTotal, parseRail, serializeRail, type RailDrop } from "@/lib/slot/kontra-rail";
import { getDeck, getServerDeck, setDeck, subscribeDeck, updateDeck } from "@/lib/slot/deck-store";
import type { TierUpEvent } from "@/components/slot/TierUpOverlay";
import { snapshotDeck, writeBestDeck } from "@/lib/slot/board-deck";
import type { LastCombo } from "@/lib/slot/spektrum-summary";
import { MIRROR_MS, RIP_MS, ripTimes, type FttbRipFx, type MirrorFx } from "@/lib/slot/fttb-rip";
import { emptyPlayerSave, readLocalSave, writeLocalSave, type PlayerSave } from "@/lib/slot/player-save";
import { foldNocna, type NocnaRecord } from "@/lib/revier/entry";
import type { Stats } from "@/lib/revier/types";
import { carryStamp } from "@/lib/slot/mirror-bridge";
import { flushMirrorPush, pullMirrorSave, scheduleMirrorPush } from "@/lib/slot/mirror-cloud";
import { readCache, writeCache } from "@/lib/slot/local-cache";
import {
  applyStat,
  isStatsBackupEnabled,
  readStats,
  writeStats,
  type PlayerStats,
  type StatEvent,
} from "@/lib/slot/stats";
import { pullAndMergeStats, statsPut } from "@/lib/slot/stats-api";
import { emptyBoard, isEligibleBet, ticketResolve, TIER_BY_ID, type BoardSnap, type JackpotHit, type TierId } from "@/lib/slot/jackpot";
import { fetchParkPool, postParkClaim, postParkSpin, withRetry, type PoolSpinResult } from "@/lib/slot/jackpot-api";
import { bumpDesk, bumpLocalDesk, bumpTicketDesk, deskToday, emptyDesk, fetchDesk, sameDesk, ticketProfit, type DeskDay } from "@/lib/slot/desk-api";
import { ensureLedger, noteBoardDelta, noteCreditDelta } from "@/lib/slot/credit-ledger";
import { putBoard, readBestMark, readBestRecipe, readNick, saveNick, skipNick, winHow, writeBestHow, writeBestRecipe } from "@/lib/slot/board-api";
import { pickHow } from "@/lib/slot/win-label";
import { emptyTally, mergeTally, notePays, recipeTumbles, topCans, topPays, type SeqTally, type WinRecipe } from "@/lib/slot/win-recipe";
import { HEAT_MAX, heatFromWin } from "@/lib/slot/heat";
import { planForDeck } from "@/lib/slot/ticket-tier";
import { isOrder, orderQuote } from "@/lib/slot/drmax-tasks";
import { canEventCue, type CanEvent } from "@/lib/slot/cue-ready";
import { canBoltKey, canLandDelay } from "@/lib/slot/can-sfx";
import { armTaxCueBudget, noteTaxCuePlayed, shouldPlayTaxCue, taxCueFor, type TaxCueBudget } from "@/lib/slot/tax-cue";

/** DAŇOVÝ ÚRAD / BEZ DANE voice cue: guaranteed 1–2× per 15-spin period (never 0×, never >2×). */
const taxCueBudgetRef = { current: null as TaxCueBudget | null };
function armTaxCue(left: number): void {
  taxCueBudgetRef.current = armTaxCueBudget(left);
}
function playTaxCue(delta: number, left: number | null | undefined, isWin = true): void {
  const cue = taxCueFor(delta);
  if (!cue || left == null) return;
  if (taxCueBudgetRef.current == null) armTaxCue(Math.max(1, left));
  const budget = taxCueBudgetRef.current;
  if (!budget || !shouldPlayTaxCue(budget, left, isWin)) return;
  taxCueBudgetRef.current = noteTaxCuePlayed(budget, left);
  sfx.playTaxMod(cue);
}

function reducedMotion(): boolean {
  try {
    return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}
import { ReelScatterTracker, SETTLE_TIMEOUT_MS, cascadeCue, thirdScatterCue, type LandCue } from "@/lib/slot/scatter-sfx";
import { antiAfterSpin, antiCue, antiLevel, antiStreak, type AntiCue } from "@/lib/slot/anticipation";
import { ZASAH, zasahPredpisy, zeroPaySym, newTaxBonus, newTaxCobra, noteTaxBonusWin, settleTaxBonus, taxBonusTopUp, isTaxFinalPhase, advanceChase, applyMod, applySticky, markEvidence, fsSpinX, fsZasahArmed, roundModScope, fsSymName, modMul, rollFsSymbol, rollTarget, rollWindows, stepMod, windowCount, type ChaseMod, type ModScope, type ChaseModKind, type ChaseOutcome, type ChaseState, type FsSymId, type HackWindow } from "@/lib/slot/zasah";
import { BUILD_ID, dropStaleCaches, hardReload, releaseMatches } from "@/lib/slot/release";
import {
  DUEL_DEPOSIT_MULT,
  bootDepositReason,
  newEntryFee,
  depositTotal,
  forfeitReason,
  settleOnce,
  takeAppReloadMarker,
  writeAppReloadMarker,
  type DepositReason,
  type DepositSettlement,
  type DuelDeposit,
} from "@/lib/slot/duel-deposit";
import { grantVersusRewards, type VersusRewards } from "@/lib/slot/versus-rewards";
import { bindWallet, chargeVersusEntry, dropVersusTokenForPredpis, emitVersusFx, quoteNow, refundVersusEntry } from "@/lib/slot/versus-wallet";
import { healDropCount, healHp, markHealCans, newSpinBudget } from "@/lib/slot/versus-combat";
import { clampPlayers, versusMode, abortDuel, startDuel, tickDuel, confirmSwap, duelLeft, applyPeerTick, makeRoomCode, canDuelSpin, duelWinner, forfeitDuel, reconcileDuel, duelSettleKey, duelOutcome, blankStep, duelBannerMs, duelHoldsReload, applyHpBoardStep, finishHpSpin, isHpDuel, commitHpSpin, hpSpinResolvesNow, hpSpinBaseMeters, hpSpinBaseFx, hpQueuedCount, hpQueueFull, MAX_VS_QUEUE, type HpQueuedStep, type Duel, type DuelMode, type DuelLink } from "@/lib/slot/duel";
import { classifyQueueKind, effectToCode, markToluenCans, queueKindSoundEvent, rollVersusEffect, toluenDropCount, VERSUS_FX_META, type VersusEffectId } from "@/lib/slot/versus-effects";
import { calcMachineHp, combatStep, deckSlotPower, hitSeverity, type HitSeverity, type SlotHitEvent, type SlotMeters } from "@/lib/slot/duel-hp";
import { deckPower } from "@/lib/slot/deck";
import { liveVersusManagerPassives } from "@/lib/slot/versus-managers";

export interface VsEffectCue {
  key: number;
  effect: VersusEffectId;
  seat: number;
}

export interface HpHitCue {
  key: number;
  durationMs?: number;
  attacker: number;
  target: number;
  damage: number;
  severity: HitSeverity;
  hits: SlotHitEvent[];
  targetHpAfter: number;
  targetMaxHp: number;
  crit?: boolean;
  lastBreath?: boolean;
  towed?: boolean;
  managerFlash?: string;
}
import { adoptResult, beginTurn, cancelSettle, closeVersus, commitTurn, isLiveHp, liveNet, openVersus, settleVersus, sharePacks, watchTurns, noteRoomLobby } from "@/lib/slot/versus-session";
import { makeHpResult, type HpResult } from "@/lib/slot/versus-live";
import { VersusHitQueue } from "@/lib/slot/versus-hit-queue";
import { bindVersusTiming, effectiveSpinSpeed, speedDuration, SPIN_STOPS, VERSUS_T, versusAutoDelay, versusHitMs } from "@/lib/slot/versus-timing";
import { resetVersusUi } from "@/lib/slot/versus-store";
import { duelForfeitIf, duelLeave, duelPoll, duelRematch, duelTick, duelVote, voteOutcome, type DuelSnap, type SeatVote } from "@/lib/slot/duel-api";
import { clearVersusPairing } from "@/lib/slot/versus-queue-api";
import {
  canSpend,
  dealVeducko,
  roundStake,
  dealJobs,
  dropUnplayablePot,
  jobNeedsPot,
  potOffered,
  freshDaily,
  jobParknetBroke,
  jobShownGoal,
  jobSplit,
  jobStatus,
  missTally,
  stampDaily,
  freeSpinsLabel,
  JOB_BANK,
  type DailyBoard,
  type JobCard,
  type DrMaxAction,
  type DealContext,
  refreshDaily,
  taskDropOnTick,
  type JobEvent,
} from "@/lib/slot/spend";
import { nextFrame } from "@/lib/slot/frame-loop";

type Phase =
  | "boot"
  | "idle"
  | "spinning"
  | "landing"
  | "eval"
  | "win"
  | "pop"
  | "tumble"
  | "mult"
  | "fs"
  | "pick"
  | "big"
  | "max";

/** Modifier step shown on the win meter: gross → net with a chip. */
export interface TaxFly {
  /** bezDane / danUrad = ZÁSAH tax period, sucho = SUCHO payout cut (lib/slot/sucho-rtp). */
  kind: ChaseModKind | "sucho";
  gross: number;
  net: number;
  delta: number;
}

export type WinBanner = "win" | "big" | "mega" | "epic" | "massive" | "max" | "fs" | "fsTotal" | "pool" | null;

export interface BannerMeta {
  spins: number;
  extra: number;
  peakMult: number;
  terminated: boolean;
  /** 4KA TV triggered in ZÁSAH: wins were paid ×2. */
  zasah?: boolean;
}

function readLocal(): PlayerSave | null {
  return readLocalSave();
}

function writeLocal(s: PlayerSave): void {
  writeLocalSave(s);
  scheduleMirrorPush(s);
}



/** A promise settled from outside (the boot preloader waits on the first jackpot / desk fetch). */
function settleLater(): { promise: Promise<void>; done: () => void } {
  let done = () => {};
  const promise = new Promise<void>((resolve) => {
    done = resolve;
  });
  return { promise, done };
}

/** Shortest wait for the jackpot RPC, so turbo / tapped-stop spins still pick up a ticket on a quick network. */
const POOL_WAIT_MIN_MS = 250;

/** Resolves with the promise's value, or with null once `ms` passes. The promise keeps running either way. */
function settleWithin<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(null), ms);
    p.then(
      (v) => {
        window.clearTimeout(timer);
        resolve(v);
      },
      () => {
        window.clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

/** Two frames so the spin strip is on screen before the stop clock starts. */
/** Can drop / throw sound (lib/slot/cue-ready canEventCue): every drop is the Rampa slot, the throw is Hrom. */
function playCanCue(event: CanEvent): void {
  if (canEventCue(event) === "zap") sfx.playZap();
  else sfx.playThunder();
}

/** Spin counter for the can sound keys (lib/slot/can-sfx): one lightning strike plays once. */
let canSpinSeq = 0;

function afterPaint(): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    nextFrame(() => nextFrame(finish));
    window.setTimeout(finish, 48);
  });
}

/**
 * A ref's initial value is evaluated on every render even though only the first one is used. Some of
 * these initialisers are not free (readStats parses the localStorage stats JSON, emptyDesk builds an
 * Intl.DateTimeFormat), and this hook renders ~20× per spin, so build them once.
 */
/** Pot polls (every 2.5 s) mostly return the same numbers. */
function samePots(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

function useOnce<T>(init: () => T): T {
  return useState(init)[0];
}

/** Dev only. `?spinSeed=` deals the spin strips and the landing grid from one stream. */
function scriptedSpinRng(): (() => number) | null {
  if (!import.meta.env.DEV || typeof window === "undefined") return null;
  const q = new URLSearchParams(window.location.search).get("spinSeed");
  if (!q || !/^\d+$/.test(q)) return null;
  return createRng(Number(q));
}

const VEDUCKO_KEY = "parkizmus.veducko.v1";

/** Kontext rozdávania tiketov: stupeň tieru (+ / ++) a sila zostavy. Zásobu kontrabandu tikety nevidia. */
function dealCtxNow(): DealContext {
  const plan = planForDeck(getDeck());
  return { tierIndex: plan.tierIndex, plan };
}

/** Vedúcko's WhatsApp bubble: what he said and what he did with the tickets. */
export interface VeduckoMsg {
  key: number;
  text: string;
  /** Small talk shown above the order, or null. */
  lead: string | null;
  effect: VeduckoNote;
  card: JobCard;
  /** Ticket that left (swap). */
  gone: JobCard | null;
  at: string;
}

function readVeducko(): VeduckoClock {
  try {
    if (typeof window === "undefined") return freshVeducko(Math.random);
    return sanitizeVeducko(JSON.parse(window.localStorage.getItem(VEDUCKO_KEY) ?? "null"), Math.random);
  } catch {
    return freshVeducko(Math.random);
  }
}

function writeVeducko(c: VeduckoClock): void {
  try {
    if (typeof window !== "undefined") window.localStorage.setItem(VEDUCKO_KEY, JSON.stringify(c));
  } catch {
    /* storage full or blocked: the clock just restarts next load */
  }
}

export function useSlotGame() {
  const [started, setStarted] = useState(false);
  const [bootReady, setBootReady] = useState(false);
  const [bootPct, setBootPct] = useState(0);
  const [bootSnap, setBootSnap] = useState<BootSnapshot | null>(null);
  const bootPoolRef = useRef(settleLater());
  const bootDeskRef = useRef(settleLater());
  const [booting, setBooting] = useState(false);
  const bootingRef = useRef(false);
  const [balance, setBalance] = useState(START_BALANCE);
  const [betIndex, setBetIndex] = useState(4);
  const [muted, setMuted] = useState(false);
  const [turbo, setTurbo] = useState(false);
  const [quick, setQuick] = useState(false);
  const [ante, setAnte] = useState(false);
  const [bestWin, setBestWin] = useState(0);
  const [grid, setGrid] = useState<Cell[][]>(() => emptyGrid());
  const [holdGrid, setHoldGrid] = useState<Cell[][] | null>(null);
  const gridRef = useRef<Cell[][]>(useOnce(emptyGrid));
  const [reelFast, setReelFast] = useState(false);
  const [spinPace, setSpinPace] = useState<"up" | "full" | null>(null);
  const [cam, setCam] = useState<"stop" | "scatter" | "tumble" | null>(null);
  const [spinStrips, setSpinStrips] = useState<Cell[][] | null>(null);
  const [phase, setPhase] = useState<Phase>("boot");
  const [busy, setBusy] = useState(false);
  const [winMask, setWinMask] = useState<boolean[][] | null>(null);
  const [spinWin, setSpinWin] = useState(0);
  const [displayWin, setDisplayWin] = useState(0);
  const [baseWin, setBaseWin] = useState(0);
  const [fsLeft, setFsLeft] = useState(0);
  const [fsTotal, setFsTotal] = useState(0);
  const [inFs, setInFs] = useState(false);
  const [globalMult, setGlobalMult] = useState(0);
  const [seqMult, setSeqMult] = useState(0);
  const [banner, setBanner] = useState<WinBanner>(null);
  const [bannerAmount, setBannerAmount] = useState(0);
  /** BEZ DANE / DAŇOVÝ ÚRAD step behind the banner amount (display only: the amount is already net). */
  const [bannerTax, setBannerTax] = useState<TaxFly | null>(null);
  /** Win in bet multiples for the banner on screen (MASÍVNA VÝHRA shows it). */
  const [bannerX, setBannerX] = useState(0);
  const [bannerMeta, setBannerMeta] = useState<BannerMeta | null>(null);
  const [pickOpen, setPickOpen] = useState(false);
  const [pickTiles, setPickTiles] = useState<PickTile[]>([]);
  const [pickRevealed, setPickRevealed] = useState<boolean[]>([]);
  const [pickEnded, setPickEnded] = useState(false);
  const [pickTotalX, setPickTotalX] = useState(0);
  const [pickKillId, setPickKillId] = useState<number | null>(null);
  const [pickPicks, setPickPicks] = useState(0);
  const [pickClear, setPickClear] = useState(false);
  const [pickKontra, setPickKontra] = useState<KontraDropSummary | null>(null);
  const [pickBonusKontra, setPickBonusKontra] = useState<KontraDropSummary | null>(null);
  const [pickPickedIds, setPickPickedIds] = useState<number[]>([]);
  const pickPickedIdsRef = useRef<Set<number>>(new Set());
  const [pickPackName, setPickPackName] = useState<string | null>(null);
  const [freePackFx, setFreePackFx] = useState<{ key: number; pack: PackDef; tier: TierDef; items: RevealItem[] } | null>(null);
  /** Jackpotové balíčky čakajúce na otvorenie (po VIDENÉ sa otvárajú jeden po druhom). */
  const freePackQueueRef = useRef<{ key: number; pack: PackDef; tier: TierDef; items: RevealItem[] }[]>([]);
  const [jpPacks, setJpPacks] = useState<PackDef[]>([]);
  const jpPackWait = useRef<(() => void) | null>(null);
  const jpPackPending = useRef(false);
  /** DAŇOVÁ KOBRA: 0 € aktivované, Finančná správa blikne shine overlayom na týchto bunkách. */
  const [taxZeroFx, setTaxZeroFx] = useState<{ key: number; cells: { r: number; c: number }[]; sym: FsSymId | null } | null>(null);
  const taxZeroTimer = useRef<number | null>(null);
  /** DAŇOVÝ BONUS: koniec obdobia (Preplatok na dani s konfetami, alebo Top-Up prepadol). */
  const [preplatok, setPreplatok] = useState<{ key: number; ok: boolean; paid: number; pot: number; finalWins: number } | null>(null);
  const preplatokTimer = useRef<number | null>(null);
  const [tiketBuyAsk, setTiketBuyAsk] = useState<{ minCredit: number; buyCost: number; buysNeeded: number; canAfford: boolean; title: string } | null>(null);
  const [pityByBet, setPityByBet] = useState<PityMap>({});
  /** Mode strip of the filled bar (shows the mode drawn at the fill). */
  const [modeStrip, setModeStrip] = useState<{ mode: BonusModeId; key: number; gold?: boolean; cashback?: string } | null>(null);
  /** Running Ž-BOX: the whole run is decided up front (playZbox), the overlay animates it. */
  const [zbox, setZbox] = useState<{ play: ZPlay; bet: number; gross: number; net: number; tax: ChaseModKind | null; key: number } | null>(null);
  /** Running KOLESO NEŠŤASTIA: decided up front (playKoleso), the overlay animates it. */
  const [koleso, setKoleso] = useState<{
    play: KPlay;
    replay: (picks: readonly (string | null)[]) => KPlay;
    settle: (picks: readonly (string | null)[]) => { gross: number; net: number; tax: ChaseModKind | null };
    picks0: readonly (string | null)[];
    onPicks: (picks: (string | null)[]) => void;
    bet: number;
    key: number;
  } | null>(null);
  /** Running ZVRÁTENÉ KARTY: TALENT SHOW (4th Cashback minigame). */
  const [zvratene, setZvratene] = useState<{
    show: ZvrateneShowDeal;
    settle: (picks: readonly number[]) => { gross: number; net: number; tax: ChaseModKind | null };
    picks0: number[];
    onPicks: (picks: number[]) => void;
    spendHint: (cost: number) => boolean;
    bet: number;
    gold: boolean;
    key: number;
  } | null>(null);
  const [pityDelta, setPityDelta] = useState(0);
  /** ČAKAČKA bad: red MK damage trail on the Cashback bar, from the old fill % to the new one. */
  const [cbDamage, setCbDamage] = useState<{ from: number; to: number; key: number } | null>(null);
  const cbDamageKey = useRef(0);
  /** ZLATÝ BONUS (lib/slot/zlaty): saved state, the golden run on screen, its reveal and result. */
  const [zlaty, setZlaty] = useState<ZlatyState>(emptyZlaty);
  const [goldOn, setGoldOn] = useState(() => zlatyEnabled());
  useEffect(() => onGameConfig(() => setGoldOn(zlatyEnabled())), []);
  const [goldDay, setGoldDay] = useState(() => braDay(serverNow()));
  const [goldRun, setGoldRun] = useState<{ mode: BonusModeId; bet: number; stake: number } | null>(null);
  const [goldReveal, setGoldReveal] = useState<{ mode: BonusModeId; key: number } | null>(null);
  const [goldResult, setGoldResult] = useState<ZlatyResultInfo | null>(null);
  const [goldTeaser, setGoldTeaser] = useState(false);
  const [goldSheet, setGoldSheet] = useState(false);
  /* TIER REMAKE (2026-12-13): progres hráča drží 9-slotová ZOSTAVA (deck.ts). ULT-40: RP mechaniky sú úplne preč (staré polia v uložení sa ignorujú). */
  const deckNow = useSyncExternalStore(subscribeDeck, getDeck, getServerDeck);
  const tierInfo = useMemo(() => deckTier(deckNow), [deckNow]);
  const machineHp = useMemo(() => calcMachineHp(deckNow), [deckNow]);
  const [hpHit, setHpHit] = useState<HpHitCue | null>(null);
  const [hpMetersAdded, setHpMetersAdded] = useState<SlotMeters | null>(null);
  const [vsEffectCue, setVsEffectCue] = useState<VsEffectCue | null>(null);
  const vsEffectSeq = useRef(0);
  const vsEffectTimer = useRef<number | null>(null);
  const showVsEffectCue = useCallback((effect: VersusEffectId, seat: number) => {
    vsEffectSeq.current += 1;
    setVsEffectCue({ key: vsEffectSeq.current, effect, seat });
    if (vsEffectTimer.current != null) window.clearTimeout(vsEffectTimer.current);
    vsEffectTimer.current = window.setTimeout(() => setVsEffectCue(null), 2200);
  }, []);
  const [vsQueueWait, setVsQueueWait] = useState<number>(0);
  const vsQueueWaitTimer = useRef<number | null>(null);
  const triggerVsQueueWait = useCallback(() => {
    setVsQueueWait((k) => k + 1);
    sfx.playEvent("ev_versus_q_full", () => sfx.playClick());
    if (vsQueueWaitTimer.current != null) window.clearTimeout(vsQueueWaitTimer.current);
    vsQueueWaitTimer.current = window.setTimeout(() => setVsQueueWait(0), 500);
  }, []);
  const [autoPace, setAutoPace] = useState(0);
  const hpHitSeq = useRef(0);
  const [hpHitQueue] = useState(() => new VersusHitQueue<HpHitCue>((hit) => setHpHit(hit)));
  function showLiveHpHit(hit: HpHitCue) {
    hpHitQueue.live(hit);
  }
  const hpAddedTimer = useRef<number | null>(null);
  const tierRankId = perkRankOfTier(tierInfo.tier.id);
  const tierRankRef = useRef(tierRankId);
  tierRankRef.current = tierRankId;
  const tierIndexRef = useRef(tierInfo.tier.index);
  tierIndexRef.current = tierInfo.tier.index;
  /** Kontraband z hrania: pripíše sa do zostavy a ráta sa úlohám DR. MAX BET „získaj z hrania“. */
  const gainRef = useRef<((parts: PartBag) => void) | null>(null);
  const playDrop = useCallback((d: { parts: PartBag; tokens: number }) => {
    const before = getDeck().tokens;
    const after = updateDeck((st) => applyDrop(st, d));
    dropVersusTokenForPredpis(after.tokens - before);
    if (Object.values(d.parts).some((n) => n > 0)) gainRef.current?.(d.parts);
  }, []);
  const maxBetIndex = maxBetIndexFor(BETS, tierInfo.tier.bet);
  const maxBetIndexRef = useRef(maxBetIndex);
  maxBetIndexRef.current = maxBetIndex;
  const prevTierRef = useRef<number | null>(null);
  const [tierUpEvent, setTierUpEvent] = useState<TierUpEvent | null>(null);
  const dismissTierUp = useCallback(() => setTierUpEvent(null), []);
  /** Fronta dropov na animáciu „padá do kufra“ (DeckDropFly ich odoberie cez consumeDeckDrops). */
  const [deckDrops, setDeckDrops] = useState<{ id: number; parts: PartBag; tokens: number; source: DropSource }[]>([]);
  const dropSeq = useRef(0);
  const pushDeckDrop = useCallback((d: { parts: PartBag; tokens: number; source: DropSource }) => {
    dropSeq.current += 1;
    const item = { id: dropSeq.current, parts: d.parts, tokens: d.tokens, source: d.source };
    setDeckDrops((q) => [...q, item].slice(-12));
  }, []);
  /**
   * ULT-36 KONTRABAND NA RÁME: počas 4KA TV sa vizuálne dropy (let „ZÍSKANÉ → KUFOR“) odložia na spodný rám.
   * Do Zostavy sú kusy už pripísané (volajúci urobil updateDeck ako doteraz), tu sa mení len prezentácia.
   */
  const [kontraRail, setKontraRail] = useState<RailDrop[]>([]);
  const kontraRailRef = useRef<RailDrop[]>([]);
  /** Drop na konci bonusu, ktorý práve letí z rámu do kufra (súhrn). */
  const [kontraSweep, setKontraSweep] = useState<{ key: number; drops: RailDrop[] } | null>(null);
  const railSeq = useRef(0);
  const saveRail = (drops: RailDrop[]) => {
    try {
      if (drops.length) localStorage.setItem(RAIL_STORAGE_KEY, serializeRail(drops));
      else localStorage.removeItem(RAIL_STORAGE_KEY);
    } catch {
      /* ignore */
    }
  };
  const parkOnRail = useCallback((d: { parts: PartBag; tokens: number; source: string }) => {
    if (bagTotal(d.parts, d.tokens) <= 0) return;
    railSeq.current += 1;
    const item: RailDrop = { key: railSeq.current, parts: { ...d.parts }, tokens: d.tokens, source: d.source };
    const next = [...kontraRailRef.current, item].slice(-40);
    kontraRailRef.current = next;
    setKontraRail(next);
    saveRail(next);
  }, []);
  /** Koniec bonusu: všetko z rámu naraz do kufra (len animácia + súhrn). */
  const sweepRail = useCallback(() => {
    const drops = kontraRailRef.current;
    saveRail([]);
    if (!drops.length) return;
    kontraRailRef.current = [];
    setKontraRail([]);
    railSeq.current += 1;
    setKontraSweep({ key: railSeq.current, drops });
  }, []);
  const endSweep = useCallback(() => setKontraSweep(null), []);
  /**
   * Obnovenie stránky uprostred bonusu: polica sa obnoví zo zrkadla (kusy sú v Zostave už od zberu).
   * Uložený bonus (inFs) sa obnoví neskôr, preto sa čaká, kým sa 4KA TV znova rozbehne; ak sa nerozbehne, zrkadlo sa zahodí.
   */
  const railRestorePending = useRef(false);
  useEffect(() => {
    let saved: RailDrop[] = [];
    try {
      saved = parseRail(localStorage.getItem(RAIL_STORAGE_KEY));
    } catch {
      saved = [];
    }
    if (!saved.length) return;
    railRestorePending.current = true;
    const t = window.setTimeout(() => {
      if (!railRestorePending.current) return;
      railRestorePending.current = false;
      if (!inFsRef.current) saveRail([]);
    }, 20_000);
    if (inFsRef.current) {
      railRestorePending.current = false;
      railSeq.current = Math.max(railSeq.current, ...saved.map((d) => d.key));
      kontraRailRef.current = saved;
      setKontraRail(saved);
    } else {
      railRestoreRef.current = saved;
    }
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const railRestoreRef = useRef<RailDrop[]>([]);
  useEffect(() => {
    if (!inFs || !railRestorePending.current) return;
    railRestorePending.current = false;
    const saved = railRestoreRef.current;
    if (!saved.length || kontraRailRef.current.length) return;
    railSeq.current = Math.max(railSeq.current, ...saved.map((d) => d.key));
    kontraRailRef.current = saved;
    setKontraRail(saved);
  }, [inFs]);
  /** Len vývoj: „parkizmus:kontra-rail“ {parts, tokens} položí drop na rám bez zásahu do Zostavy; „parkizmus:kontra-sweep“ ho vysype. */
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const on = (e: Event) => {
      const det = (e as CustomEvent<{ parts?: Partial<PartBag>; tokens?: number }>).detail ?? {};
      parkOnRail({ parts: { cip: 0, gastrace: 0, paas: 0, pokuta: 0, zlaty_rj45: 0, pervitin: 0, ...(det.parts ?? {}) }, tokens: det.tokens ?? 0, source: "katv" });
    };
    const sweep = () => sweepRail();
    window.addEventListener("parkizmus:kontra-rail", on);
    window.addEventListener("parkizmus:kontra-sweep", sweep);
    return () => {
      window.removeEventListener("parkizmus:kontra-rail", on);
      window.removeEventListener("parkizmus:kontra-sweep", sweep);
    };
  }, [parkOnRail, sweepRail]);
  /** Reálny drop dielikov / Jebalgin 400 z hrania (tiket, Kontrola, Koleso, Z-BOX, Zásah) + veľká animácia do kufra. */
  const grantDrop = useCallback((source: DropSource, tokenOverride?: number) => {
    const bonus = liveContrabandBonus();
    const d = rollDrop(source, Math.random, bonus, tokenOverride);
    // Odmena za splnený tiket sa do zberu neráta (a beží uprostred vyhodnotenia tiketu).
    if (source === "ticket") {
      const before = getDeck().tokens;
      const after = updateDeck((st) => applyDrop(st, d));
      dropVersusTokenForPredpis(after.tokens - before);
    } else playDrop(d);
    // ULT-36: tiket splnený počas 4KA TV tiež odloží svoj Kontraband na rám (pripísaný je hneď, ako doteraz).
    if (inFsRef.current) parkOnRail(d);
    else pushDeckDrop(d);
  }, [pushDeckDrop, parkOnRail]);
  const consumeDeckDrops = useCallback((ids: number[]) => {
    setDeckDrops((q) => q.filter((d) => !ids.includes(d.id)));
  }, []);
  /** Len vývoj: CustomEvent "parkizmus:deck-drop" {parts, tokens} spustí animáciu bez zásahu do stavu zostavy (overenie v prehliadači). */
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const on = (e: Event) => {
      const det = (e as CustomEvent<{ parts?: Partial<PartBag>; tokens?: number }>).detail ?? {};
      pushDeckDrop({ parts: { cip: 0, gastrace: 0, paas: 0, pokuta: 0, zlaty_rj45: 0, pervitin: 0, ...(det.parts ?? {}) }, tokens: det.tokens ?? 0, source: "ticket" });
    };
    window.addEventListener("parkizmus:deck-drop", on);
    return () => window.removeEventListener("parkizmus:deck-drop", on);
  }, [pushDeckDrop]);
  /** Len vývoj: CustomEvent "parkizmus:versus-heal" ukáže liečivé symboly a oznámenia. */
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const on = (e: Event) => {
      const kind = (e as CustomEvent<string>).detail;
      if (kind === "token") return emitVersusFx({ kind: "token", got: 1, total: 6, source: "predpis" });
      const at: Record<string, number> = { "1-1": 10, "2-3": 25, "3-4": 50 };
      const demoHp = calcMachineHp(getDeck()).maxHp;
      setGrid((g) => g.map((row, r) => row.map((c, ci) => (at[r + "-" + ci] ? { uid: c.uid, kind: "mult" as const, heal: at[r + "-" + ci], healHp: healHp(demoHp, at[r + "-" + ci]!) } : c))));
      if (kind === "heal") emitVersusFx({ kind: "heal", hp: healHp(demoHp, 25), pct: 25, best: 25, queued: false, full: false });
    };
    const onFx = (e: Event) => {
      const det = (e as CustomEvent).detail as {
        action?: "start_mock_duel" | "effect" | "toluen" | "queue_demo" | "queue_full" | "clock" | "resolve_one";
        effect?: VersusEffectId;
        seat?: number;
        cans?: number;
      } | null;
      if (!det) return;
      if (det.action === "start_mock_duel") {
        const mock = startDuel({ mode: "hp", a: "MARTIN", b: "SÚPER", bet: BETS[betIndexRef.current] ?? 1, kind: "hotseat", seatHp: [2400, 2400] });
        duelRef.current = mock;
        setDuel(mock);
        setDuelOpen(false);
        return;
      }
      const cur = duelRef.current;
      if (!cur || !isHpDuel(cur)) return;
      const seat = det.seat ?? (cur.kind === "online" ? cur.you : 0);
      if (det.action === "clock") {
        triggerVsQueueWait();
        return;
      }
      if (det.action === "effect" && det.effect) {
        const next = applyHpBoardStep(cur, cur.seats[seat]?.meters ?? [0,0,0,0,0,0,0,0,0], 0, seat, {
          fxId: effectToCode(det.effect),
          ...(det.cans ? { toluen: det.cans } : {}),
        });
        duelRef.current = next;
        setDuel(next);
        showVsEffectCue(det.effect, seat);
        return;
      }
      if (det.action === "toluen") {
        setGrid((prev) => {
          const g = prev.map((row) => row.slice());
          g[1]![2] = { uid: nextUid(), kind: "mult", toluen: true };
          g[2]![4] = { uid: nextUid(), kind: "mult", toluen: true };
          return g;
        });
        return;
      }
      if (det.action === "queue_demo") {
        // Put opponent on turn so local spins stay visibly queued with all 4 window types!
        let next: Duel = { ...cur, hpNext: 1 - seat };
        const m = next.seats[seat]?.meters ?? [0,0,0,0,0,0,0,0,0];
        const oppMax = next.seats[1 - seat]?.maxHp ?? 2400;
        next = commitTurn(next, seat, { steps: [{ meters: m, damage: 180 }] }, false); // damage
        next = commitTurn(next, seat, { steps: [{ meters: m, damage: Math.round(oppMax * 0.36) }] }, false); // brutal
        next = commitTurn(next, seat, { steps: [{ meters: m, damage: 0, healPct: 20 }] }, false); // healing
        next = commitTurn(next, seat, { steps: [{ meters: m, damage: 0 }] }, false); // nothing
        duelRef.current = next;
        setDuel(next);
        return;
      }
      if (det.action === "queue_full") {
        let next: Duel = { ...cur, hpNext: 1 - seat };
        const m = next.seats[seat]?.meters ?? [0,0,0,0,0,0,0,0,0];
        const oppMax = next.seats[1 - seat]?.maxHp ?? 2400;
        for (let i = 0; i < MAX_VS_QUEUE; i++) {
          const step = i % 4 === 0 ? { meters: m, damage: 160 }
            : i % 4 === 1 ? { meters: m, damage: Math.round(oppMax * 0.34) }
            : i % 4 === 2 ? { meters: m, damage: 0, healPct: 15 }
            : { meters: m, damage: 0 };
          next = commitTurn(next, seat, { steps: [step] }, false);
        }
        duelRef.current = next;
        setDuel(next);
        return;
      }
    };
    window.addEventListener("parkizmus:versus-heal", on);
    window.addEventListener("parkizmus:versus-fx", onFx);
    return () => {
      window.removeEventListener("parkizmus:versus-heal", on);
      window.removeEventListener("parkizmus:versus-fx", onFx);
    };
  }, []);
  /** Len vývoj: CustomEvent "parkizmus:kontra-can" položí na plochu 2 Kontraband nosiče (overenie vzhľadu v prehliadači, stav hry sa nemení). */
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const on = () => {
      setGrid((g) =>
        g.map((row, r) =>
          row.map((c, ci) =>
            (r === 1 && ci === 1) || (r === 3 && ci === 4)
              ? { uid: c.uid, kind: "mult" as const, mult: r === 1 ? 25 : 5, kontra: r === 1 ? ("gastrace" as const) : ("zlaty_rj45" as const) }
              : c,
          ),
        ),
      );
    };
    window.addEventListener("parkizmus:kontra-can", on);
    return () => window.removeEventListener("parkizmus:kontra-can", on);
  }, []);
  /** Len vývoj: CustomEvent "parkizmus:fttb-rip" {amount} a "parkizmus:mirror-fx" {amount, base, used} spustia animáciu bez zásahu do uložených stavov (overenie v prehliadači). */
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const onRip = (e: Event) => {
      const det = (e as CustomEvent<{ amount?: number; gross?: number; scale?: number }>).detail ?? {};
      const amount = +(det.amount ?? 12.34).toFixed(2);
      const gross = +(det.gross ?? amount * 2).toFixed(2);
      const id = (ripIdRef.current += 1);
      const before = spectrumRef.current.pending;
      spectrumRef.current.pending = +(before + amount).toFixed(2);
      setSpecHud(spectrumHud(spectrumRef.current, true));
      setSpinWin(gross);
      setDisplayWin(gross);
      setFttbRip({ id, amount, gross, net: +(gross - amount).toFixed(2), total: spectrumRef.current.pending, scale: det.scale ?? 1 });
      window.setTimeout(() => {
        setSpinWin(+(gross - amount).toFixed(2));
        setDisplayWin(+(gross - amount).toFixed(2));
      }, 500);
      window.setTimeout(() => setFttbRip((cur) => (cur?.id === id ? null : cur)), RIP_MS * (det.scale ?? 1) + 400);
    };
    const onMirror = (e: Event) => {
      const det = (e as CustomEvent<{ amount?: number; base?: number; used?: number; arm?: number }>).detail ?? {};
      if (det.arm != null) {
        // Only arms the waiting chip (no callout): spectrumRef.mirror = what the next win would add.
        spectrumRef.current.mirror = det.arm;
        setSpecHud(spectrumHud(spectrumRef.current, true));
        return;
      }
      const amount = det.amount ?? 7.5;
      const base = det.base ?? 10;
      const id = (ripIdRef.current += 1);
      setSpinWin(+(base + amount).toFixed(2));
      setDisplayWin(+(base + amount).toFixed(2));
      setMirrorFx({ id, amount, base, total: +(base + amount).toFixed(2), used: det.used ?? 3.5 });
      window.setTimeout(() => setMirrorFx((cur) => (cur?.id === id ? null : cur)), MIRROR_MS);
    };
    window.addEventListener("parkizmus:fttb-rip", onRip);
    window.addEventListener("parkizmus:mirror-fx", onMirror);
    return () => {
      window.removeEventListener("parkizmus:fttb-rip", onRip);
      window.removeEventListener("parkizmus:mirror-fx", onMirror);
    };
  }, []);
  const [bustAsk, setBustAsk] = useState(false);
  const [exekucia, setExekucia] = useState<{ ex: BankruptcyResult } | null>(null);
  const [winTier, setWinTier] = useState(0);
  const [winStreak, setWinStreak] = useState(0);
  const [pots, setPots] = useState(emptyBoard().pots);
  const potsRef = useRef(pots);
  potsRef.current = pots;
  const jpShowRef = useRef(false);
  const [jpHit, setJpHit] = useState<JackpotHit | null>(null);
  const [ticketLock, setTicketLock] = useState(false);
  const ticketLockRef = useRef(false);
  const pendingLiveTicketRef = useRef<TierId | null>(null);
  const [job, setJob] = useState<JobCard | null>(null);
  const [ticketSeal, setTicketSealState] = useState<{ job: JobCard; verdict: "ok" | "fail" } | null>(null);
  const setTicketSeal = useCallback((v: { job: JobCard; verdict: "ok" | "fail" } | null) => {
    ticketSealRef.current = v;
    setTicketSealState(v);
  }, []);
  /** Display only: one-shot ticket animation (stake paid on accept / payout on success). */
  const [ticketFx, setTicketFx] = useState<{ id: number; kind: "pay" | "payout"; job: JobCard } | null>(null);
  const clearTicketFx = useCallback(() => setTicketFx(null), []);
  const jobRef = useRef<JobCard | null>(null);
  /** Second ticket next to the first one (Vedúcko). Never set without jobRef. */
  const [job2, setJob2] = useState<JobCard | null>(null);
  const job2Ref = useRef<JobCard | null>(null);
  /** Last resolved tickets (newest first), so Tiket spin knows how each tracked ticket ended. */
  const sealLogRef = useRef<{ id: string; verdict: "ok" | "fail" }[]>([]);
  const rememberSeal = useCallback((id: string, verdict: "ok" | "fail") => {
    sealLogRef.current = [{ id, verdict }, ...sealLogRef.current.filter((x) => x.id !== id)].slice(0, 4);
  }, []);
  const tiketSpinId2Ref = useRef<string | null>(null);
  const veduckoRef = useRef<VeduckoClock>(readVeducko());
  const [veduckoMsg, setVeduckoMsg] = useState<VeduckoMsg | null>(null);
  /** Ticket paused for a duel (persisted): locked bet + ante to restore when the duel is over. */
  const [ticketPause, setTicketPauseState] = useState<TicketPause | null>(null);
  const ticketPauseRef = useRef<TicketPause | null>(null);
  const setTicketPause = useCallback((p: TicketPause | null) => {
    ticketPauseRef.current = p;
    setTicketPauseState(p);
  }, []);
  const rebateRef = useRef({ paid: 0, spins: 0 });
  const [jobOffer, setJobOffer] = useState<JobCard[] | null>(null);
  const [daily, setDaily] = useState<DailyBoard | null>(null);
  const dailyRef = useRef<DailyBoard | null>(null);
  const [spendOpen, setSpendOpen] = useState(false);
  const [jobToast, setJobToast] = useState<string | null>(null);
  const [lcdFlash, setLcdFlash] = useState<{ job: JobCard; verdict: "ok" | "fail" } | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [autoLeft, setAutoLeft] = useState(0);
  const [autoOn, setAutoOn] = useState(false);
  const [autoHalt, setAutoHalt] = useState(true);
  const [autoReason, setAutoReason] = useState<string | null>(null);
  const [throwBolt, setThrowBolt] = useState(false);
  const [shake, setShake] = useState(false);
  const [paytableOpen, setPaytableOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [statsSnap, setStatsSnap] = useState<PlayerStats>(() => readStats());
  const [buyAsk, setBuyAsk] = useState(false);
  const [message, setMessage] = useState("8+ rovnakých symbolov kdekoľvek vyhráva");
  const [stoppedCols, setStoppedCols] = useState(6);
  const [anticipate, setAnticipate] = useState(false);
  const [activatingMult, setActivatingMult] = useState(false);
  const [struckUids, setStruckUids] = useState<number[]>([]);
  const [strike, setStrike] = useState<{ r: number; c: number } | null>(null);
  const [flies, setFlies] = useState<{ key: number; r: number; c: number; mult: number }[]>([]);
  /** ZÁMOK vizuál: zamknutá zelená plechovka práve posiela svoje ×N do výhry (pulz + letiaci štítok). */
  const [lockFire, setLockFire] = useState<{ key: number; r: number; c: number; val: number } | null>(null);
  /** Koľko zo zobrazeného násobiča dal ZÁMOK (rozpis „🔒 ×5“ pri výhre). */
  const [lockPart, setLockPart] = useState(0);
  const [expiredUids, setExpiredUids] = useState<number[]>([]);
  const [spinTape, setSpinTape] = useState<{ label: string; amount: string }[]>([]);
  const [clusterPay, setClusterPay] = useState<{ x: number; y: number; amount: string } | null>(null);
  const [payHint, setPayHint] = useState<{ count: number; src: string; amount: string; name: string } | null>(null);
  const [winLog, setWinLog] = useState<{ count: number; src: string; amount: string }[]>([]);
  const [topLine, setTopLine] = useState("SYMBOLY PLATIA KDEKOĽVEK NA OBRAZOVKE");

  const abort = useRef({ aborted: false, skip: false });
  const statsRef = useRef<PlayerStats>(useOnce(readStats));
  const statsDirtyRef = useRef(false);
  const statsOpenRef = useRef(false);
  const statsLastWriteRef = useRef(0);
  const statsSyncTimer = useRef<number | null>(null);
  const chaseArmedAtRef = useRef(0);
  const fsStartedAtRef = useRef(0);
  const turboRef = useRef(turbo);
  const quickRef = useRef(quick);
  const anteRef = useRef(ante);
  const inFsRef = useRef(false);
  const globalMultRef = useRef(0);
  const balanceRef = useRef(balance);
  const betIndexRef = useRef(betIndex);
  const autoRef = useRef(false);
  /** Spins still queued. The ceremony must not zero this. */
  const autoLeftRef = useRef(0);
  const tiketSpinRef = useRef(false);
  const tiketSpinIdRef = useRef<string | null>(null);
  const [tiketSpin, setTiketSpin] = useState(false);
  const ticketSealRef = useRef<{ job: JobCard; verdict: "ok" | "fail" } | null>(null);
  /** Big win / jackpot is on screen during auto: keep the queue and resume after VIDENÉ. */
  const autoHoldRef = useRef(false);
  /** Spins still queued when the ceremony opened. VIDENÉ restores this if the counter was wiped. */
  const autoHoldLeftRef = useRef(0);
  const playRoundRef = useRef<() => Promise<void>>(async () => {});
  const playBuyRoundRef = useRef<() => Promise<void>>(async () => {});
  const autoHaltRef = useRef(true);
  const busyRef = useRef(false);
  const extraFsRef = useRef(0);
  const triggerScatterRef = useRef(FS_TRIGGER_SCATTERS);
  const flyKey = useRef(1);
  const lastPaidXRef = useRef(0);
  const roundCashRef = useRef(0);
  const [duel, setDuel] = useState<Duel | null>(null);
  const [duelAlone, setDuelAlone] = useState(false);
  const [duelVotes, setDuelVotes] = useState<SeatVote[]>([]);
  const duelRef = useRef<Duel | null>(null);
  const [duelOpen, setDuelOpen] = useState(false);
  const [duelLink, setDuelLink] = useState<DuelLink | null>(null);
  const duelLinkRef = useRef<DuelLink | null>(null);
  const [duelPeer, setDuelPeer] = useState("");
  /** Peer progress that arrived before the local duel object existed (keyed by seat). */
  const pendingPeerTick = useRef<Map<number, { have: number; score: number }> | null>(null);
  const duelSettled = useRef(false);
  /** Kaucia: the deposit paid on duel entry and not settled yet (mirrored in the local save). */
  const depositRef = useRef<DuelDeposit | null>(null);
  const [duelDeposit, setDuelDepositState] = useState<DuelDeposit | null>(null);
  const [depositNote, setDepositNote] = useState<DepositSettlement | null>(null);
  /** VERSUS rewards of the finished duel (winner: 3 free pharmacist packs, loser: ticket contraband). */
  const [duelRewards, setDuelRewards] = useState<VersusRewards | null>(null);
  /** How my own seat went out, as far as this client knows (the room may say "timeout" instead). */
  const forfeitCauseRef = useRef<"fold" | "idle" | null>(null);
  /** Why the game aborted the running duel (room vanished, both seats dropped). */
  const abortReasonRef = useRef<DepositReason>("roomFailure");
  const duelBlanks = useRef(0);
  const settleGen = useRef(0);
  const duelFastRef = useRef(false);
  const skipDuelTick = useRef(false);
  /** HP versus: boards of the spin in progress, applied now or queued until they become a turn. */
  const hpSpinStepsRef = useRef<HpQueuedStep[]>([]);
  const hpSpinLiveRef = useRef(false);
  const hpLiveShownRef = useRef(false);
  const hpSpinSeatRef = useRef(0);
  const hpWorkMetersRef = useRef<SlotMeters | null>(null);
  /** The running round started inside a live duel: its wins are held back (decided once, at round start). */
  const roundEscrowRef = useRef(false);
  bindCustomDuel(() => Boolean(duelRef.current) || roundEscrowRef.current);
  // VERSUS: vždy QUICK. Voľba hráča ostáva uložená a po odchode z Versus sa znova použije.
  // Roztočený ťah súboja dobehne v QUICK, aj keď súboj medzitým skončil.
  bindVersusTiming(() => Boolean(duelRef.current) || roundEscrowRef.current);
  function speedNow() {
    return effectiveSpinSpeed({ turbo: turboRef.current, quick: quickRef.current }, Boolean(duelRef.current) || roundEscrowRef.current);
  }
  /** The running round started inside a live HP duel (free spins: no credit win display or payout). */
  const roundHpRef = useRef(false);
  /** Start time of the current duel (part of the settle key). */
  const duelStartedAtRef = useRef(0);
  /** Duels already credited on this device (duel + seat + start), so a duel never pays twice. */
  const settledKeysRef = useRef<Set<string>>(new Set());
  const foldingRef = useRef(false);
  /** The current duel was credited on this device (gate for the deferred new-build reload). */
  const duelPaidRef = useRef(false);
  /** A new build was found while a duel held the reload: re-check right after the duel is paid / closed. */
  const reloadDeferredRef = useRef(false);
  const checkReleaseRef = useRef<() => void>(() => {});
  /** An online duel result is being confirmed with the room row (credit not yet applied). */
  const settlingRef = useRef(false);
  /** Odveta: the player asked, or the room already moved to the next match. */
  const wantRematchRef = useRef(false);
  const pendingRematchRef = useRef<{ names: string[]; round?: number; ante?: boolean } | null>(null);
  const rematchLockRef = useRef(false);
  const rematchFlushRef = useRef<() => void>(() => {});
  const rematchVoteFired = useRef(false);
  const dissolveFired = useRef(false);
  const endDuelRef = useRef<() => void>(() => {});
  const resolveVotesRef = useRef<(votes: SeatVote[]) => void>(() => {});
  const duelBlankTotal = useRef(0);
  const autoFloorRef = useRef(0);
  const bannerWait = useRef<(() => void) | null>(null);
  const bannerOpen = useRef(false);
  const jpWait = useRef<(() => void) | null>(null);
  /** Ignore STOP for a moment after VIDENÉ, so the same tap cannot clear the remaining spins. */
  const ceremonyUntil = useRef(0);
  const pickWait = useRef<(() => void) | null>(null);
  const pickOpenRef = useRef(false);
  const pickEndedRef = useRef(false);
  const pickTotalXRef = useRef(0);
  const pickClearRef = useRef(false);
  const pickTilesRef = useRef<PickTile[]>([]);
  const pickRevealedRef = useRef<boolean[]>([]);
  /** ZLATÁ POKUTA tile was actually picked (revealed is all-true after an ODŤAH). */
  const goldPickedRef = useRef(false);
  const pityByBetRef = useRef<PityMap>({});
  /** Win of the running ZÁSAH (× bet, ZÁSAH spins only) for feature tickets. Not saved: a reload restarts the sum. */
  const chaseXRef = useRef(0);
  const kontrolaArmedRef = useRef(false);
  /** Bar filled → drawn mode, saved with the player until the bonus starts (Ž-BOX: until it pays). */
  const bonusPendingRef = useRef<PendingBonus | null>(null);
  const stripWait = useRef<(() => void) | null>(null);
  const zboxWait = useRef<(() => void) | null>(null);
  const kolesoWait = useRef<((picks: (string | null)[]) => void) | null>(null);
  const zvrateneWait = useRef<((picks: number[]) => void) | null>(null);
  const zlatyRef = useRef<ZlatyState>(emptyZlaty());
  const goldRevealWait = useRef<(() => void) | null>(null);
  const goldResultWait = useRef<(() => void) | null>(null);
  const bonusResumeOnce = useRef(false);
  /** Tax period of the spin that armed KONTROLA (null = none / ZÁSAH / duel). */
  const pickModRef = useRef<ChaseMod | null>(null);
  /** BEZ DANE / DAŇOVÝ ÚNIK delta of the last free spin (summed into the 4KA TV session). */
  const lastTaxDeltaRef = useRef(0);
  /** SUCHO delta of the last free spin (summed into the 4KA TV session, display only). */
  const lastSuchoDeltaRef = useRef(0);
  const featureXRef = useRef(0);
  const streakRef = useRef(0);
  const holdUsedRef = useRef(false);
  const boardRef = useRef<BoardSnap>(useOnce(emptyBoard));
  const playerIdRef = useRef("");
  const reserveLocalRef = useRef(0);
  const reloadStreakRef = useRef(0);
  const spinsSinceReloadRef = useRef(0);
  /** SUCHO payout multiplier of the last paid spin (1 = none); a 4KA TV it triggers takes it over. */
  const lastSuchoMulRef = useRef(1);
  const [reloadStreak, setReloadStreak] = useState(0);
  const [desk, setDeskState] = useState<DeskDay>(emptyDesk);
  /** Polled every 4 s: keep the old object when nothing changed, so React bails out of the render. */
  const setDesk = useCallback((d: DeskDay) => setDeskState((prev) => (sameDesk(prev, d) ? prev : d)), []);
  const [mine, setMine] = useState<DeskDay>(emptyDesk);
  const mineRef = useRef<DeskDay>(useOnce(() => emptyDesk()));
  const pendingDeskRef = useRef<{ wager: number; win: number }>({ wager: 0, win: 0 });
  const deskFlushTimerRef = useRef<number | null>(null);
  const boardDirtyRef = useRef<boolean>(false);
  const flushDeskAndBoardRef = useRef<() => void>(() => {});
  const bestHowRef = useRef("");
  const bestStakeRef = useRef(0);
  const bestRecipeRef = useRef<WinRecipe | null>(null);
  /** What the last runSequence paid with (symbols, cans, scatters). */
  const lastTallyRef = useRef<SeqTally>(useOnce(emptyTally));
  /** Free-spin feature total, folded spin by spin. */
  const fsTallyRef = useRef<SeqTally>(useOnce(emptyTally));
  const fsAnteRef = useRef(false);
  const heatRef = useRef(0);
  const [heat, setHeat] = useState(0);
  const spectrumOnRef = useRef(true);
  /** CASHBACK BONUS: multiplier the running bar bonus pays with (1 = none). Set by runBonus, read by the modes. */
  const barCashbackRef = useRef(1);
  const [spectrumOn, setSpectrumOn] = useState(() => spectrumEnabled());
  spectrumOnRef.current = spectrumOn;
  const spectrumRef = useRef(emptySpectrum());
  const [specHud, setSpecHud] = useState<SpectrumHud>(() => spectrumHud(emptySpectrum(), false));
  useEffect(() => onGameConfig(() => {
    const on = spectrumEnabled();
    if (on === spectrumOnRef.current) return;
    spectrumOnRef.current = on;
    setSpectrumOn(on);
    if (on) syncSpectrumDay(spectrumRef.current, playerIdRef.current || "hrac", braDay(serverNow()));
    setSpecHud(spectrumHud(spectrumRef.current, on));
  }), []);
  const [specMark, setSpecMark] = useState<SpectrumMark | null>(null);
  // CHÉMIA PLECHOVIEK: paint plan of the running Spektrum spin (cans take their colour on the drop).
  const [specPaint, setSpecPaint] = useState<PaintPlan | null>(null);
  const [specTip, setSpecTip] = useState<string | null>(null);
  /** Last combo in plain Slovak: stays in the "Dnes v automate" popover after the banner is gone. */
  const [specLast, setSpecLast] = useState<LastCombo | null>(null);
  const [specRev, setSpecRev] = useState(0);
  /** 1-FTTB rip-and-stuff animation of the running spin (display only: the pot itself is spectrumRef.pending). */
  const [fttbRip, setFttbRip] = useState<FttbRipFx | null>(null);
  /** ZRKADLO callout: what the stored mirror just added to the win. */
  const [mirrorFx, setMirrorFx] = useState<MirrorFx | null>(null);
  const ripIdRef = useRef(0);
  const klientiRef = useRef(0);
  const [klienti, setKlienti] = useState(0);
  const chaseRef = useRef<ChaseState | null>(null);
  const [chase, setChase] = useState<ChaseState | null>(null);
  const modRef = useRef<ChaseMod | null>(null);
  const [chaseMod, setChaseMod] = useState<ChaseMod | null>(null);
  const [hackWindows, setHackWindows] = useState<HackWindow[]>([]);
  const [activeWindow, setActiveWindow] = useState(-1);
  const [windowPhase, setWindowPhase] = useState<"travel" | "hover" | "land" | "reveal">("reveal");
  const [chaseCard, setChaseCard] = useState<null | { outcome: ChaseOutcome; line: string }>(null);
  const chaseCardRef = useRef(chaseCard);
  /** Chase-start notice: which symbol Finančná správa took over. */
  const [fsReveal, setFsReveal] = useState<null | { sym: FsSymId; key: number }>(null);
  const fsRevealWait = useRef<(() => void) | null>(null);
  const [taxFly, setTaxFly] = useState<TaxFly | null>(null);
  const [taxKey, setTaxKey] = useState(0);
  const staleRef = useRef(false);
  const startedRef = useRef(false);
  /** While Nočná smena is on top, the automat must not resume a bonus or take the keyboard. */
  const nocnaLockRef = useRef(false);
  const nocnaRef = useRef<NocnaRecord | null>(null);
  const [nocna, setNocna] = useState<NocnaRecord | null>(null);
  const [stale, setStale] = useState(false);
  const [nick, setNick] = useState("");
  const [deviceId, setDeviceId] = useState("");
  const [nickAsk, setNickAsk] = useState(false);

  turboRef.current = turbo;
  quickRef.current = quick;
  anteRef.current = ante;
  inFsRef.current = inFs;
  balanceRef.current = balance;
  // ULT-144: denník všetkých pohybov kreditu (len toto zariadenie). Pred načítaním účtu sa nič nezapisuje.
  const ledgerSeenRef = useRef<number | null>(null);
  useEffect(() => {
    if (!hydrated) return;
    const prev = ledgerSeenRef.current;
    ledgerSeenRef.current = balance;
    // Kým hráč nie je v hre, účet sa ešte môže načítať (predvolených 5 000 → uložený kredit).
    // To nie je pohyb kreditu: len sa posunie základ.
    if (prev === null || !startedRef.current) return;
    noteCreditDelta(+(balance - prev).toFixed(2));
  }, [balance, hydrated, started]);
  betIndexRef.current = betIndex;
  startedRef.current = started;
  autoRef.current = autoHoldRef.current || autoOn;
  if (!autoHoldRef.current) autoLeftRef.current = autoLeft;
  statsOpenRef.current = statsOpen;
  autoHaltRef.current = autoHalt;
  busyRef.current = busy;
  gridRef.current = grid;
  // duelRef.current is updated synchronously at every setDuel site; never overwrite it on render with stale state.
  duelLinkRef.current = duelLink;
  chaseCardRef.current = chaseCard;

  const bet = BETS[betIndex];
  const rankId = tierRankId;
  const perk = perkOf(rankId);
  const stake = ante ? +(bet * perk.anteMul).toFixed(2) : bet;
  const buyX = buyXOf(rankId);
  const pity = readPity(pityByBet, bet);

  const saveSnapRef = useRef<PlayerSave>(useOnce(emptyPlayerSave));
  const readySave = useRef(false);
  const fsSessionRef = useRef({
    left: 0,
    total: 0,
    cash: 0,
    played: 0,
    extra: 0,
    peak: 0,
    bought: false,
    triggerCash: 0,
    /** Legacy saves only (≠ 1): the whole bonus is multiplied at the end. New bonuses pay the modifier per free spin. */
    modMul: 1,
    /** Sum of the per-free-spin BEZ DANE / DAŇOVÝ ÚNIK deltas (display at the end of the bonus). */
    taxDelta: 0,
    /** Triggered by a ZÁSAH spin: free-spin wins pay ×2 (fsSpinX). */
    zasah: false,
    /** SUCHO payout multiplier locked at the trigger / buy (lib/slot/sucho-rtp; 1 = no SUCHO). */
    sucho: 1,
    /** Display only: summed SUCHO deltas of the free spins (≤ 0, already inside cash). */
    suchoDelta: 0,
  });
  /** The last runSequence was a ZÁSAH spin (decides a 4KA TV it triggers). */
  const lastChasingRef = useRef(false);
  /** Anticipations in a row without a 4KA TV (lib/slot/anticipation). Saved with the player. */
  const antiStreakRef = useRef(0);
  /** Scatter land sounds of the running spin (reels report via onReelSettled). */
  const reelSfxRef = useRef<{ id: number; tracker: ReelScatterTracker; settled: Promise<void>; done: () => void } | null>(null);
  const reelSfxSeq = useRef(0);
  const playLandCue = useCallback((cue: LandCue | null) => {
    if (!cue) return;
    cue.steps.forEach((st, i) => sfx.playScatterLand(st.n, st.delayMs, cue.thunder && i === cue.steps.length - 1));
  }, []);
  /** Grid: reel `c` visually stopped. Plays its scatters' land sounds (once per reel, in stop order). */
  const onReelSettled = useCallback(
    (c: number) => {
      const live = reelSfxRef.current;
      if (!live) return;
      playLandCue(live.tracker.reel(c));
      if (live.tracker.settled) live.done();
    },
    [playLandCue],
  );
  const [fsZasah, setFsZasah] = useState(false);
  const resumeOnce = useRef(false);

  const applySave = useCallback((s: PlayerSave) => {
    hydrateRibbons(s.ribbons);
    nocnaRef.current = s.nocna ?? null;
    setNocna(nocnaRef.current);
    setBalance(s.balance);
    setBetIndex(s.betIndex);
    setMuted(s.muted);
    setTurbo(s.turbo);
    setQuick(s.quick);
    setAnte(s.ante);
    setAutoHalt(s.autoHalt !== false);
    setBestWin(s.bestWin);
    pityByBetRef.current = s.pityByBet;
    setPityByBet(s.pityByBet);
    bonusPendingRef.current = s.bonusPending ?? null;
    // Pending Ž-BOX / KOLESO gold is replayed. Anything else open (KONTROLA cleared its row, crash, duel) is armed again.
    zlatyRef.current = goldOnLoad(s.zlaty, Boolean(s.bonusPending?.gold), braDay(serverNow()));
    setZlaty(zlatyRef.current);
    spectrumRef.current = s.spectrum ?? emptySpectrum();
    if (spectrumOnRef.current) {
      syncSpectrumDay(spectrumRef.current, s.playerId || "hrac", braDay(serverNow()));
    }
    setSpecHud(spectrumHud(spectrumRef.current, spectrumOnRef.current));
    if (s.zboxHelpOff && !zboxHelpOff()) setZboxHelpOff(true);
    if (s.kolesoHelpOff && !kolesoHelpOff()) setKolesoHelpOff(true);
    streakRef.current = s.winStreak;
    setWinStreak(s.winStreak);
    playerIdRef.current = s.playerId || playerIdRef.current || crypto.randomUUID();
    setDeviceId(playerIdRef.current);
    heatRef.current = s.heat ?? 0;
    setHeat(heatRef.current);
    klientiRef.current = s.klienti ?? 0;
    setKlienti(klientiRef.current);
    if (s.chaseSpin >= 0) {
      const restored: ChaseState = {
        spin: s.chaseSpin,
        target: s.chaseTarget,
        hits: s.chaseHits,
        strikes: s.chaseStrikes,
        fsSym: s.chaseFsSym,
      };
      chaseRef.current = restored;
      setChase(restored);
      if (restored.strikes >= 2) sfx.startHeartbeat();
    } else {
      chaseRef.current = null;
      setChase(null);
    }
    if (s.chaseMod && s.chaseModLeft > 0) {
      const restoredMod: ChaseMod =
        s.chaseMod === "bezDane"
          ? { kind: "bezDane", left: s.chaseModLeft, pot: s.chaseModPot, wins: s.chaseModWins, finalWins: s.chaseModFinal }
          : { kind: "danUrad", left: s.chaseModLeft, zeroSym: s.chaseModSym };
      modRef.current = restoredMod;
      setChaseMod(restoredMod);
    } else {
      modRef.current = null;
      setChaseMod(null);
    }
    setPots(emptyBoard().pots);
    reloadStreakRef.current = s.reloadStreak ?? 0;
    spinsSinceReloadRef.current = s.spinsSinceReload ?? 0;
    setReloadStreak(reloadStreakRef.current);
    setInFs(Boolean(s.inFs && s.fsLeft > 0));
    inFsRef.current = Boolean(s.inFs && s.fsLeft > 0);
    setFsLeft(s.fsLeft ?? 0);
    setFsTotal(s.fsTotal ?? 0);
    setGlobalMult(s.globalMult ?? 0);
    globalMultRef.current = s.globalMult ?? 0;
    fsSessionRef.current = {
      left: s.fsLeft ?? 0,
      total: s.fsTotal ?? 0,
      cash: s.fsCash ?? 0,
      played: s.fsPlayed ?? 0,
      extra: s.fsExtra ?? 0,
      peak: s.fsPeak ?? 0,
      bought: Boolean(s.fsBought),
      triggerCash: s.fsTriggerCash ?? 0,
      modMul: s.fsModMul || 1,
      taxDelta: s.fsTaxDelta ?? 0,
      zasah: Boolean(s.fsZasah && s.inFs),
      sucho: s.inFs ? (s.fsSucho ?? 1) : 1,
      suchoDelta: s.inFs ? (s.fsSuchoDelta ?? 0) : 0,
    };
    setFsZasah(Boolean(s.fsZasah && s.inFs));
    antiStreakRef.current = antiStreak(s.antiStreak);
    const loadedRaw = s.job ? { ...s.job, lockBet: s.job.lockBet || BETS[s.betIndex] } : null;
    const loaded =
      loadedRaw?.seal && !(s.inFs && s.fsLeft > 0)
        ? { ...loadedRaw, seal: false, spun: loadedRaw.limit }
        : loadedRaw;
    const dead = Boolean(
      loaded &&
        (jobSplit(loaded) ? jobStatus(loaded) === "fail" : loaded.spun >= loaded.limit && loaded.have < loaded.need),
    );
    if (loaded && !dead && !(s.inFs && s.fsLeft > 0)) {
      // A ticket locks its bet. An old or edited save can carry another betIndex; spin at the locked bet.
      const lockIdx = BETS.findIndex((b) => Math.abs(b - loaded.lockBet) < 0.001);
      if (lockIdx >= 0 && lockIdx !== s.betIndex) {
        setBetIndex(lockIdx);
        betIndexRef.current = lockIdx;
      }
    }
    setJob(dead ? null : loaded);
    jobRef.current = dead ? null : loaded;
    {
      const l2 = !dead && loaded && s.job2 && !(s.inFs && s.fsLeft > 0) ? { ...s.job2, lockBet: loaded.lockBet } : null;
      const ok2 = l2 && !l2.seal && jobStatus(l2) === "run" ? l2 : null;
      job2Ref.current = ok2;
      setJob2(ok2);
    }
    // A reload during a duel: the duel itself is gone (its kaucia is settled below), the paused ticket
    // stays paused until the resume effect puts the locked bet + ante back.
    ticketPauseRef.current = s.ticketPause ?? null;
    setTicketPauseState(s.ticketPause ?? null);
    pendingLiveTicketRef.current = s.pendingLiveTicket;
    if (s.dailyCards.length === 3 && s.dailyDay === deskToday()) {
      const board = { day: s.dailyDay, cards: s.dailyCards, marks: s.dailyMarks };
      dailyRef.current = board;
      setDaily(board);
    } else {
      dailyRef.current = null;
      setDaily(null);
    }
    const day = deskToday();
    const sameDay = s.deskDay === day;
    let ticketLost = sameDay ? s.deskTicketLost : 0;
    if (dead && loaded) {
      ticketLost = +(ticketLost + Math.max(0, loaded.stake)).toFixed(2);
      setTicketSeal({ job: loaded, verdict: "fail" });
    }
    const mineDay: DeskDay = {
      day,
      wagered: sameDay ? s.deskWagered : 0,
      paid: sameDay ? s.deskPaid : 0,
      best: sameDay ? s.deskBest : 0,
      wins: 0,
      ticketWon: sameDay ? s.deskTicketWon : 0,
      ticketLost,
    };
    mineRef.current = mineDay;
    const mark = readBestMark(mineDay.day);
    bestHowRef.current = mark.how;
    bestStakeRef.current = mark.stake;
    bestRecipeRef.current = readBestRecipe(mineDay.day);
    setNick(readNick());
    setMine(mineDay);
    if (playerIdRef.current && (mineDay.wagered > 0 || mineDay.paid > 0 || mineDay.best > 0)) {
      const fp = `${mineDay.day}|${mineDay.wagered}|${mineDay.paid}|${mineDay.best}|${bestHowRef.current}|${bestStakeRef.current}`;
      let prevFp = "";
      try { prevFp = localStorage.getItem("parkizmus-board-sent-v1") || ""; } catch { /* ignore */ }
      if (fp !== prevFp) {
        void putBoard(
          playerIdRef.current,
          mineDay.wagered,
          mineDay.paid,
          mineDay.best,
          bestHowRef.current,
          bestStakeRef.current,
          bestRecipeRef.current,
        )
          .then(() => {
            try { localStorage.setItem("parkizmus-board-sent-v1", fp); } catch { /* ignore */ }
          })
          .catch(() => {});
      }
    }
    saveSnapRef.current = {
      ...s,
      job: dead ? null : s.job,
      deskDay: day,
      deskWagered: mineDay.wagered,
      deskPaid: mineDay.paid,
      deskBest: mineDay.best,
      deskTicketWon: mineDay.ticketWon,
      deskTicketLost: mineDay.ticketLost,
      heat: heatRef.current,
      klienti: klientiRef.current,
      chaseSpin: chaseRef.current ? chaseRef.current.spin : -1,
      chaseTarget: chaseRef.current?.target ?? null,
      chaseFsSym: chaseRef.current?.fsSym ?? null,
      chaseHits: chaseRef.current?.hits ?? 0,
      chaseStrikes: chaseRef.current?.strikes ?? 0,
      chaseMod: modRef.current?.kind ?? null,
      chaseModLeft: modRef.current?.left ?? 0,
      chaseModPot: modRef.current?.pot ?? 0,
      chaseModWins: modRef.current?.wins ?? 0,
      chaseModFinal: modRef.current?.finalWins ?? 0,
      chaseModSym: modRef.current?.zeroSym ?? null,
      fsModMul: fsSessionRef.current.modMul,
      fsTaxDelta: fsSessionRef.current.taxDelta,
      fsZasah: fsSessionRef.current.zasah,
      fsSucho: fsSessionRef.current.sucho,
      fsSuchoDelta: fsSessionRef.current.suchoDelta,
      antiStreak: antiStreakRef.current,
      bonusPending: bonusPendingRef.current,
      zboxHelpOff: zboxHelpOff(),
      kolesoHelpOff: kolesoHelpOff(),
      zlaty: zlatyRef.current,
      spectrum: spectrumRef.current,
      ribbons: ribbonLog(),
    };
    if (dead) writeLocal(saveSnapRef.current);
  }, []);

  const flushSave = useCallback((payload?: PlayerSave) => {
    if (!readySave.current) return;
    const next = payload ?? { ...saveSnapRef.current, updatedAt: Date.now() };
    saveSnapRef.current = next;
    writeLocal(next);
  }, []);

  const bumpToday = useCallback((wager: number, win: number, how = "", maxStake = 0, recipe: WinRecipe | null = null) => {
    const day = deskToday();
    const prevBest = mineRef.current.day === day ? mineRef.current.best : 0;
    if (mineRef.current.day !== day) {
      bestHowRef.current = "";
      bestStakeRef.current = 0;
      bestRecipeRef.current = null;
    }
    if (win > prevBest && how) {
      bestHowRef.current = how;
      bestStakeRef.current = maxStake;
      writeBestHow(day, how, maxStake);
    }
    if (win > prevBest && win > 0) {
      bestRecipeRef.current = recipe;
      writeBestRecipe(day, recipe);
      // ULT-35: zapamätaj si Zostavu v čase nového denného maxima (vlastný riadok Tabule).
      writeBestDeck(day, snapshotDeck(getDeck()));
    }
    const nextMine = bumpLocalDesk(mineRef.current, wager, win);
    mineRef.current = nextMine;
    setMine(nextMine);
    setDeskState((prev) => bumpLocalDesk(prev, wager, win));

    const flushDeskAndBoard = () => {
      if (deskFlushTimerRef.current !== null) {
        window.clearTimeout(deskFlushTimerRef.current);
        deskFlushTimerRef.current = null;
      }
      const pd = pendingDeskRef.current;
      if (pd.wager > 0 || pd.win > 0) {
        const sendW = +(pd.wager).toFixed(2);
        const sendWin = +(pd.win).toFixed(2);
        pendingDeskRef.current = { wager: 0, win: 0 };
        void bumpDesk(sendW, sendWin)
          .then((d) => {
            setDesk(d);
            writeCache("parkizmus-cache-desk-v1", d);
          })
          .catch(() => {
            pendingDeskRef.current.wager += sendW;
            pendingDeskRef.current.win += sendWin;
          });
      }
      if (boardDirtyRef.current && playerIdRef.current) {
        boardDirtyRef.current = false;
        const m = mineRef.current;
        const fp = `${m.day}|${m.wagered}|${m.paid}|${m.best}|${bestHowRef.current}|${bestStakeRef.current}`;
        void putBoard(
          playerIdRef.current,
          m.wagered,
          m.paid,
          m.best,
          bestHowRef.current,
          bestStakeRef.current,
          bestRecipeRef.current,
        )
          .then(() => {
            try { localStorage.setItem("parkizmus-board-sent-v1", fp); } catch { /* ignore */ }
          })
          .catch(() => {
            boardDirtyRef.current = true;
          });
      }
    };
    flushDeskAndBoardRef.current = flushDeskAndBoard;

    // ULT-144: čo z pohybu kreditu už je na tabuli (výhra − stávka), pre bilanciu DO VÝPLATY ĎALEKO.
    noteBoardDelta(wager, win, day);
    pendingDeskRef.current.wager += Math.max(0, wager);
    pendingDeskRef.current.win += Math.max(0, win);
    if (playerIdRef.current) boardDirtyRef.current = true;

    const isRecordOrHuge = (win > prevBest && win > 0) || (wager > 0 && win >= wager * 100);
    if (isRecordOrHuge) {
      flushDeskAndBoard();
    } else if (deskFlushTimerRef.current === null) {
      deskFlushTimerRef.current = window.setTimeout(flushDeskAndBoard, 15_000);
    }
  }, []);

  const noteTicket = useCallback((won: number, lost: number) => {
    const nextMine = bumpTicketDesk(mineRef.current, won, lost);
    mineRef.current = nextMine;
    setMine(nextMine);
  }, []);

  const persistNow = useCallback(() => {
    if (!readySave.current) return;
    const sess = fsSessionRef.current;
    const next: PlayerSave = {
      ...saveSnapRef.current,
      balance: balanceRef.current,
      inFs: inFsRef.current,
      fsLeft: sess.left,
      fsTotal: sess.total,
      fsCash: sess.cash,
      fsPlayed: sess.played,
      fsExtra: sess.extra,
      fsPeak: sess.peak,
      fsBought: sess.bought,
      fsTriggerCash: sess.triggerCash,
      globalMult: globalMultRef.current,
      playerId: playerIdRef.current,
      job: jobRef.current,
      job2: job2Ref.current,
      ticketPause: ticketPauseRef.current,
      pendingLiveTicket: pendingLiveTicketRef.current,
      dailyDay: dailyRef.current?.day ?? "",
      dailyCards: dailyRef.current?.cards ?? [],
      dailyMarks: dailyRef.current?.marks ?? [null, null, null],
      autoHalt: autoHaltRef.current,
      deskDay: mineRef.current.day,
      deskWagered: mineRef.current.wagered,
      deskPaid: mineRef.current.paid,
      deskBest: mineRef.current.best,
      deskTicketWon: mineRef.current.ticketWon,
      deskTicketLost: mineRef.current.ticketLost,
      heat: heatRef.current,
      klienti: klientiRef.current,
      chaseSpin: chaseRef.current ? chaseRef.current.spin : -1,
      chaseTarget: chaseRef.current?.target ?? null,
      chaseFsSym: chaseRef.current?.fsSym ?? null,
      chaseHits: chaseRef.current?.hits ?? 0,
      chaseStrikes: chaseRef.current?.strikes ?? 0,
      chaseMod: modRef.current?.kind ?? null,
      chaseModLeft: modRef.current?.left ?? 0,
      chaseModPot: modRef.current?.pot ?? 0,
      chaseModWins: modRef.current?.wins ?? 0,
      chaseModFinal: modRef.current?.finalWins ?? 0,
      chaseModSym: modRef.current?.zeroSym ?? null,
      fsModMul: fsSessionRef.current.modMul,
      fsTaxDelta: fsSessionRef.current.taxDelta,
      fsZasah: fsSessionRef.current.zasah,
      fsSucho: fsSessionRef.current.sucho,
      fsSuchoDelta: fsSessionRef.current.suchoDelta,
      antiStreak: antiStreakRef.current,
      bonusPending: bonusPendingRef.current,
      zboxHelpOff: zboxHelpOff(),
      kolesoHelpOff: kolesoHelpOff(),
      zlaty: zlatyRef.current,
      spectrum: spectrumRef.current,
      duelDeposit: depositRef.current,
      ribbons: ribbonLog(),
      nocna: nocnaRef.current,
      updatedAt: Date.now(),
    };
    saveSnapRef.current = next;
    writeLocal(next);
  }, []);

  const flushStats = useCallback((keepalive = false) => {
    writeStats(statsRef.current);
    statsLastWriteRef.current = Date.now();
    setStatsSnap(statsRef.current);
    if (!statsDirtyRef.current) return;
    if (!isStatsBackupEnabled()) return;
    const id = playerIdRef.current;
    if (!id || id.length < 8) return;
    statsDirtyRef.current = false;
    void statsPut(id, statsRef.current, keepalive).catch(() => {
      statsDirtyRef.current = true;
    });
  }, []);

  const noteStat = useCallback((ev: StatEvent) => {
    try {
      pushStat(ev);
    } catch {
      /* a ribbon must never stop the spin */
    }
    const next = applyStat(statsRef.current, ev);
    statsRef.current = next;
    statsDirtyRef.current = true;
    const now = Date.now();
    if (now - statsLastWriteRef.current >= 1000) {
      writeStats(next);
      statsLastWriteRef.current = now;
      setStatsSnap(next);
    }
    if (statsSyncTimer.current == null && isStatsBackupEnabled()) {
      statsSyncTimer.current = window.setTimeout(() => {
        statsSyncTimer.current = null;
        flushStats(false);
      }, 30_000);
    }
  }, [flushStats]);

  const openStats = useCallback(() => {
    if (busyRef.current || inFsRef.current || chaseRef.current) return;
    setStatsSnap(statsRef.current);
    setStatsOpen(true);
    sfx.playClick();
  }, []);

  const setDeposit = useCallback((d: DuelDeposit | null) => {
    depositRef.current = d;
    setDuelDepositState(d);
  }, []);

  const reportDeposit = useCallback(
    (st: DepositSettlement, toast: boolean) => {
      if (st.refund > 0) noteStat({ t: "duelDeposit", phase: "returned", amount: st.refund, reason: st.reason });
      if (st.burned > 0) noteStat({ t: "duelDeposit", phase: "burned", amount: st.burned, reason: st.reason });
      setDepositNote(st);
      if (!toast) return;
      if (st.fee) { if (st.refund > 0) setJobToast(`VSTUP SPÄŤ +1 TOKEN · +${formatMoney(st.refund)}`); return; }
      if (st.burned > 0 && st.refund > 0) setJobToast(`VSTUP −${formatMoney(st.burned)} · SPÄŤ +${formatMoney(st.refund)}`);
      else if (st.burned > 0) setJobToast(`VSTUP PREPADOL −${formatMoney(st.burned)}`);
      else if (st.refund > 0) setJobToast(`VSTUP SPÄŤ +${formatMoney(st.refund)}`);
    },
    [noteStat],
  );

  /** Pay the duel entry deposit: balance and the pending deposit hit the local save in one write. */
  const payDeposit = useCallback(
    (dep: DuelDeposit) => {
      const total = depositTotal(dep);
      balanceRef.current = +Math.max(0, balanceRef.current - total).toFixed(2);
      setBalance((b) => +Math.max(0, b - total).toFixed(2));
      setDeposit(dep);
      setDepositNote(null);
      persistNow();
      noteStat({ t: "duelDeposit", phase: "paid", amount: total });
    },
    [persistNow, noteStat, setDeposit],
  );

  /** VERSUS vstup: 1 token + n × 10 × max bet tieru. Vracia dôvod odmietnutia alebo "". */
  const entryBlock = (reserve: number): string => {
    const q = quoteNow(deckTier(getDeck()).tier.bet);
    if (q.tokens < 1) return "Nemáš VERSUS token.";
    if (+(balanceRef.current - reserve).toFixed(2) < q.price)
      return reserve > 0 ? `Málo kreditu na VERSUS (${formatMoney(q.price)}) + rezervu tiketu ${formatMoney(reserve)}.` : `Málo kreditu na vstup do VERSUS (${formatMoney(q.price)}).`;
    return "";
  };
  const payEntry = (kind: "online" | "hotseat", room: string, started?: boolean) => {
    const tier = deckTier(getDeck()).tier;
    const dep = newEntryFee({ kind, room, price: quoteNow(tier.bet).price, day: braDay(serverNow()), now: Date.now(), started });
    chargeVersusEntry(dep.id, tier.index, kind === "online");
    payDeposit(dep);
  };

  /** Settle the pending deposit exactly once (refund or burn by reason). */
  const settleDeposit = useCallback(
    (reason: DepositReason, opts?: { burnSeat?: number; burnSeats?: number[]; toast?: boolean }) => {
      const feeDay = depositRef.current?.feeDay ?? "";
      const res = settleOnce(depositRef.current, reason, { burnSeat: opts?.burnSeat, burnSeats: opts?.burnSeats });
      const st = res.settlement;
      if (!st) return null;
      setDeposit(null);
      if (st.fee && st.refund > 0) refundVersusEntry(st.id, feeDay);
      if (st.refund > 0) {
        balanceRef.current = +(balanceRef.current + st.refund).toFixed(2);
        setBalance((b) => +(b + st.refund).toFixed(2));
      }
      persistNow();
      reportDeposit(st, opts?.toast !== false);
      return st;
    },
    [persistNow, reportDeposit, setDeposit],
  );

  const patchDeposit = useCallback(
    (patch: Partial<DuelDeposit>) => {
      const cur = depositRef.current;
      if (!cur) return;
      setDeposit({ ...cur, ...patch });
      persistNow();
    },
    [persistNow, setDeposit],
  );

  const closeStats = useCallback(() => {
    setStatsOpen(false);
    flushStats(false);
  }, [flushStats]);

  useEffect(() => {
    let cancel = false;
    let cached = readLocal();
    // Kaucia left pending by the previous page: settle it once, before anything else is saved.
    const marker = takeAppReloadMarker();
    // Stamp from before the refund. A newer mirror copy must still win, then the refund bumps past it.
    const bootAt = cached?.updatedAt ?? 0;
    let bootDeposit: DepositSettlement | null = null;
    const foldDeposit = (save: PlayerSave | null) => {
      if (!save?.duelDeposit) return save;
      const reason = bootDepositReason(save.duelDeposit, marker, Date.now());
      const dep = reason ? settleOnce(save.duelDeposit, reason).settlement : null;
      bootDeposit = dep;
      if (dep?.fee && dep.refund > 0) {
        bindWallet(save.playerId || "");
        refundVersusEntry(dep.id, save.duelDeposit.feeDay ?? "");
      }
      return {
        ...save,
        balance: +(save.balance + (dep?.refund ?? 0)).toFixed(2),
        duelDeposit: null,
      };
    };
    const armRefund = (save: PlayerSave | null) => (save ? stampRefund3(save, braDay(serverNow())) : save);
    cached = foldDeposit(cached);
    depositRef.current = null;
    if (cached) applySave(cached);

    const finish = () => {
      if (cancel || readySave.current) return;
      readySave.current = true;
      if (bootDeposit) {
        flushSave();
        reportDeposit(bootDeposit, true);
        // ULT-144: kaucia vrátená pri načítaní stránky je pohyb kreditu mimo tabule.
        if (bootDeposit.refund > 0) noteCreditDelta(bootDeposit.refund);
      }
      ensureLedger();
      setHydrated(true);
      flushMirrorPush();
    };

    const keep = (save: PlayerSave | null, force: boolean) => {
      const stamped = armRefund(save);
      if (!stamped) return;
      if (force || stamped !== save) {
        applySave(stamped);
        writeLocal(stamped);
      }
    };

    // The other link may hold a newer save. Wait briefly so opening this page cannot stamp
    // over it. The hop in the document head has usually copied it into this origin already.
    const timer = window.setTimeout(finish, 1600);
    void pullMirrorSave(cached).then((remote) => {
      if (cancel) return;
      window.clearTimeout(timer);
      const remoteNewer = Boolean(remote && remote.updatedAt > bootAt);
      const takeRemote = Boolean(remoteNewer && remote && !startedRef.current && !busyRef.current);
      if (takeRemote && remote) {
        bootDeposit = null;
        cached = foldDeposit(remote);
        depositRef.current = null;
      }
      // Refund the copy we keep and bump updatedAt. A newer cloud save the player already started over stays put.
      if (!remoteNewer || takeRemote) keep(cached, takeRemote);
      finish();
    }).catch(() => {
      if (cancel) return;
      window.clearTimeout(timer);
      keep(cached, false);
      finish();
    });
    return () => {
      cancel = true;
      window.clearTimeout(timer);
    };
  }, [applySave, flushSave, reportDeposit]);

  useEffect(() => {
    if (!hydrated || !readySave.current) return;
    const specOn = spectrumOnRef.current;
    if (specOn) syncSpectrumDay(spectrumRef.current, playerIdRef.current || "hrac", braDay(serverNow()));
    setSpecHud(spectrumHud(spectrumRef.current, specOn));
    const payload: PlayerSave = {
      balance,
      betIndex,
      muted,
      turbo,
      quick,
      ante,
      autoHalt,
      bestWin,
      pityByBet: { ...pityByBetRef.current },
      winStreak,
      poolLocal: boardRef.current.pots.stat.pool,
      playerId: playerIdRef.current,
      reloadStreak: reloadStreakRef.current,
      spinsSinceReload: spinsSinceReloadRef.current,
      updatedAt: Date.now(),
      inFs: inFsRef.current,
      fsLeft: fsSessionRef.current.left,
      fsTotal: fsSessionRef.current.total,
      fsCash: fsSessionRef.current.cash,
      fsPlayed: fsSessionRef.current.played,
      fsExtra: fsSessionRef.current.extra,
      fsPeak: fsSessionRef.current.peak,
      fsBought: fsSessionRef.current.bought,
      fsTriggerCash: fsSessionRef.current.triggerCash,
      globalMult: globalMultRef.current,
      job: jobRef.current,
      job2: job2Ref.current,
      ticketPause: ticketPauseRef.current,
      pendingLiveTicket: pendingLiveTicketRef.current,
      dailyDay: dailyRef.current?.day ?? "",
      dailyCards: dailyRef.current?.cards ?? [],
      dailyMarks: dailyRef.current?.marks ?? [null, null, null],
      deskDay: mineRef.current.day,
      deskWagered: mineRef.current.wagered,
      deskPaid: mineRef.current.paid,
      deskBest: mineRef.current.best,
      deskTicketWon: mineRef.current.ticketWon,
      deskTicketLost: mineRef.current.ticketLost,
      heat: heatRef.current,
      klienti: klientiRef.current,
      chaseSpin: chaseRef.current ? chaseRef.current.spin : -1,
      chaseTarget: chaseRef.current?.target ?? null,
      chaseFsSym: chaseRef.current?.fsSym ?? null,
      chaseHits: chaseRef.current?.hits ?? 0,
      chaseStrikes: chaseRef.current?.strikes ?? 0,
      chaseMod: modRef.current?.kind ?? null,
      chaseModLeft: modRef.current?.left ?? 0,
      chaseModPot: modRef.current?.pot ?? 0,
      chaseModWins: modRef.current?.wins ?? 0,
      chaseModFinal: modRef.current?.finalWins ?? 0,
      chaseModSym: modRef.current?.zeroSym ?? null,
      fsModMul: fsSessionRef.current.modMul,
      fsTaxDelta: fsSessionRef.current.taxDelta,
      fsZasah: fsSessionRef.current.zasah,
      fsSucho: fsSessionRef.current.sucho,
      fsSuchoDelta: fsSessionRef.current.suchoDelta,
      antiStreak: antiStreakRef.current,
      bonusPending: bonusPendingRef.current,
      zboxHelpOff: zboxHelpOff(),
      kolesoHelpOff: kolesoHelpOff(),
      zlaty: zlatyRef.current,
      spectrum: spectrumRef.current,
      duelDeposit: depositRef.current,
      ribbons: ribbonLog(),
      nocna: nocnaRef.current,
    };
    const stamped = carryStamp(saveSnapRef.current, payload);
    saveSnapRef.current = stamped;
    writeLocal(stamped);
  }, [hydrated, balance, betIndex, muted, turbo, quick, ante, autoHalt, bestWin, pityByBet, winStreak, pots, reloadStreak, fsLeft, inFs, globalMult, job, ticketPause, daily, heat, klienti, chase, chaseMod, specRev]);

  useEffect(() => {
    let stop = false;
    const check = async () => {
      if (stop || staleRef.current || BUILD_ID === "local") return;
      try {
        const ok = await releaseMatches();
        if (ok || stop || staleRef.current) return;
        if (busyRef.current || chaseRef.current || chaseCardRef.current) return;
        if (
          duelHoldsReload({
            duel: duelRef.current,
            lobby: Boolean(duelLinkRef.current && !duelRef.current),
            paid: duelPaidRef.current,
            roundRunning: busyRef.current || inFsRef.current || fsSessionRef.current.left > 0 || settlingRef.current,
          })
        ) {
          // Reload after the duel: it is not saved, a reload now would forfeit it.
          reloadDeferredRef.current = true;
          return;
        }
        reloadDeferredRef.current = false;
        staleRef.current = true;
        setStale(true);
        noteStat({ t: "ui", what: "build" });
        await dropStaleCaches();
        // App-initiated: a deposit still pending at the next boot is refunded, not burned.
        writeAppReloadMarker("version");
        hardReload();
      } catch {
        /* a dropped network does not kill the current build */
      }
    };
    checkReleaseRef.current = () => void check();
    void check();
    const id = window.setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void check();
    }, 60_000);
    const onShow = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      stop = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, []);

  useEffect(() => {
    const onHide = () => {
      persistNow();
      flushStats(true);
      if (typeof document === "undefined" || document.visibilityState === "hidden") {
        flushDeskAndBoardRef.current();
      }
      noteStat({
        t: "session",
        phase: typeof document !== "undefined" && document.visibilityState === "hidden" ? "hide" : "show",
        pwa: typeof window !== "undefined" && !!window.matchMedia?.("(display-mode: standalone)").matches,
      });
    };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [persistNow, flushStats, noteStat]);

  const applyBoard = useCallback((s: BoardSnap) => {
    boardRef.current = s;
    if (!busyRef.current && !jpShowRef.current) setPots((prev) => (samePots(prev, s.pots) ? prev : s.pots));
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const POOL_TTL = 60_000;
    const DESK_TTL = 60_000;
    const cachedPool = readCache<BoardSnap>("parkizmus-cache-pool-v2", POOL_TTL);
    if (cachedPool?.value) {
      applyBoard(cachedPool.value);
    }
    if (cachedPool?.fresh) {
      bootPoolRef.current.done();
    } else {
      void withRetry(fetchParkPool)
        .then((s) => {
          applyBoard(s);
          writeCache("parkizmus-cache-pool-v2", s);
        })
        .catch(() => {})
        .finally(bootPoolRef.current.done);
    }

    const today = deskToday();
    const cachedDesk = readCache<DeskDay>("parkizmus-cache-desk-v1", DESK_TTL);
    if (cachedDesk?.value && cachedDesk.value.day === today) {
      setDesk(cachedDesk.value);
    }
    if (cachedDesk?.fresh && cachedDesk.value.day === today) {
      bootDeskRef.current.done();
    } else {
      void fetchDesk()
        .then((d) => {
          setDesk(d);
          writeCache("parkizmus-cache-desk-v1", d);
        })
        .catch(() => {})
        .finally(bootDeskRef.current.done);
    }
  }, [hydrated, applyBoard]);

  useEffect(() => {
    if (!hydrated || !started) return;
    const tick = () => {
      if (busyRef.current) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void withRetry(fetchParkPool)
        .then((s) => {
          applyBoard(s);
          writeCache("parkizmus-cache-pool-v2", s);
        })
        .catch(() => {});
    };
    const id = window.setInterval(tick, 30_000);
    const deskId = window.setInterval(() => {
      // Not while the reels run or tab is hidden: a counter change would re-render the board mid-spin.
      if (busyRef.current) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void fetchDesk()
        .then((d) => {
          setDesk(d);
          writeCache("parkizmus-cache-desk-v1", d);
        })
        .catch(() => {});
    }, 60_000);
    return () => {
      window.clearInterval(id);
      window.clearInterval(deskId);
    };
  }, [hydrated, started, applyBoard]);

  useEffect(() => {
    const onHide = () => flushSave();
    const onVis = () => {
      if (document.visibilityState === "hidden") flushSave();
    };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [flushSave]);

  useEffect(() => {
    if (!jobToast) return;
    const t = window.setTimeout(() => setJobToast(null), 1800);
    return () => window.clearTimeout(t);
  }, [jobToast]);

  useEffect(() => {
    if (!lcdFlash) return;
    const t = window.setTimeout(() => setLcdFlash(null), 4000);
    return () => window.clearTimeout(t);
  }, [lcdFlash]);

  const dur = useCallback((base: number) => {
    if (duelFastRef.current || abort.current.skip) return 0;
    return speedDuration(base, speedNow());
  }, []);

  const start = useCallback(async () => {
    if (bootingRef.current) return;
    bootingRef.current = true;
    setBooting(true);
    try {
      sfx.unlockAudio();
      sfx.setMuted(muted);
      await Promise.race([
        Promise.resolve()
          .then(() => sfx.whenSpinReady())
          .catch(() => {}),
        new Promise<void>((resolve) => window.setTimeout(resolve, 2200)),
      ]);
      try {
        sfx.startAmbience();
      } catch {
        /* audio is optional */
      }
    } finally {
      setStarted(true);
      setPhase(inFsRef.current && fsSessionRef.current.left > 0 ? "fs" : "idle");
      setBooting(false);
      bootingRef.current = false;
      const pwa =
        typeof window !== "undefined" &&
        (window.matchMedia("(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)").matches ||
          Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone));
      noteStat({ t: "session", phase: "start", pwa });
      if (isStatsBackupEnabled() && playerIdRef.current) {
        void pullAndMergeStats(playerIdRef.current, statsRef.current).then((m) => {
          statsRef.current = m;
          writeStats(m);
          setStatsSnap(m);
        });
      }
    }
  }, [muted, noteStat]);

  // Boot: HRAŤ only once every image, font, sound (downloaded + decoded) and the start data are here.
  useEffect(() => {
    const pre = bootPreloader([
      { id: "jackpot", run: () => bootPoolRef.current.promise },
      { id: "desk", run: () => bootDeskRef.current.promise },
    ]);
    const off = pre.subscribe((snap) => {
      setBootSnap(snap);
      setBootPct(snap.progress.pct);
      if (snap.phase === "ready") setBootReady(true);
    });
    pre.start();
    return off;
  }, []);

  const bootRetry = useCallback(() => bootPreloader().retry(), []);
  const bootSkip = useCallback(() => bootPreloader().skipFailed(), []);

  const toggleMute = useCallback(() => {
    sfx.unlockAudio();
    noteStat({ t: "ui", what: "mute" });
    setMuted((m) => {
      const n = !m;
      sfx.setMuted(n);
      if (!n && (chaseRef.current?.strikes ?? 0) >= 2) sfx.startHeartbeat();
      return n;
    });
  }, []);

  const changeBet = useCallback((dir: -1 | 1) => {
    if (busyRef.current || inFsRef.current || fsSessionRef.current.left > 0) return;
    // Lowering the bet is always a way out. A ticket and a duel keep their locked bet (they end on their own when unaffordable).
    if (jobRef.current || duelRef.current || duelLinkRef.current || (chaseRef.current && dir > 0)) {
      if (chaseRef.current && dir > 0) setJobToast("Počas ZÁSAHU zamknuté");
      return;
    }
    setBetIndex((i) => Math.min(maxBetIndexRef.current, Math.max(0, i + dir)));
    sfx.playClick();
  }, []);

  useEffect(() => () => sfx.stopHeartbeat(), []);

  /** Bankruptcy only when nothing can still pay out: no spin running, no free spins pending, no duel escrow, no ticket claim. */
  const bustOpen = useCallback(() => {
    if (busyRef.current || inFsRef.current || fsSessionRef.current.left > 0) return false;
    if (duelRef.current || duelLinkRef.current || jpShowRef.current || ticketLockRef.current) return false;
    return balanceRef.current < BETS[0];
  }, []);

  const askBust = useCallback(() => {
    if (chaseCardRef.current) {
      chaseCardRef.current = null;
      setChaseCard(null);
    }
    if (!bustOpen()) return;
    setBustAsk(true);
    sfx.playClick();
  }, [bustOpen]);

  const cancelBust = useCallback(() => {
    setBustAsk(false);
    sfx.playClick();
  }, []);

  const confirmBust = useCallback(() => {
    if (!bustOpen()) {
      setBustAsk(false);
      return;
    }
    setBustAsk(false);
    autoHoldRef.current = false;
    autoHoldLeftRef.current = 0;
    autoRef.current = false;
    autoLeftRef.current = 0;
    tiketSpinRef.current = false;
    tiketSpinIdRef.current = null;
    tiketSpinId2Ref.current = null;
    setTiketSpin(false);
    setAutoOn(false);
    setAutoLeft(0);
    if (chaseRef.current) {
      // A chase holds no money. It is voided with the rank, no klienti for it.
      chaseRef.current = null;
      setChase(null);
      setHackWindows([]);
      setActiveWindow(-1);
      sfx.stopHeartbeat();
      sfx.stopChaseBed();
    }
    chaseCardRef.current = null;
    setChaseCard(null);
    // TIER REMAKE: exekútor siaha na ZOSTAVU (náhodný trest), kredit podľa Punish Points, min. 200 otočov v tieri po exekúcii.
    const ex = executeBankruptcy(getDeck(), Math.random);
    setDeck(ex.state);
    prevTierRef.current = ex.postTier.index;
    const postIdx = maxBetIndexFor(BETS, ex.postTier.bet);
    betIndexRef.current = postIdx;
    setBetIndex(postIdx);
    streakRef.current = 0;
    holdUsedRef.current = false;
    setWinStreak(0);
    heatRef.current = 0;
    setHeat(0);
    modRef.current = null;
    setChaseMod(null);
    fsSessionRef.current = { ...fsSessionRef.current, modMul: 1, taxDelta: 0 };
    reloadStreakRef.current = 0;
    spinsSinceReloadRef.current = 0;
    setReloadStreak(0);
    balanceRef.current = ex.bailoutCredit;
    setBalance(ex.bailoutCredit);
    setExekucia({ ex });
    setSpinTape((t) => [{ label: "EXEKÚCIA", amount: "+" + formatMoney(ex.bailoutCredit) }, ...t].slice(0, 8));
    setTopLine("EXEKÚCIA · " + ex.postTier.name);
    setMessage("Kredit " + formatMoney(ex.bailoutCredit) + " · " + ex.spins + " otočov");
    noteStat({ t: "bust" });
    sfx.playEvent("ev_exekucia", () => sfx.playThunder());
  }, [bustOpen, noteStat]);

  useEffect(() => {
    if (!exekucia) return;
    const t = window.setTimeout(() => setExekucia(null), 20000);
    return () => window.clearTimeout(t);
  }, [exekucia]);

  /** SUCHO payout multiplier. TIER REMAKE: SUCHO je vypnuté, výplata je vždy plná. */
  const suchoMulNow = useCallback((_kind: SuchoPayKind): number => 1, []);
  const suchoMulNowRef = useRef(suchoMulNow);
  /** SUCHO multiplier of the bar bonus being played (1 = none): the board gets the credited amount. */
  const barSuchoRef = useRef(1);
  suchoMulNowRef.current = suchoMulNow;

  const noteResult = useCallback((paid: boolean) => {
    const perk = perkOf(tierRankRef.current);
    if (paid) {
      streakRef.current += 1;
      holdUsedRef.current = false;
    } else if (perk.streakHold && streakRef.current >= 2 && !holdUsedRef.current) {
      holdUsedRef.current = true;
      // hold counted on dead spin via spin.holdKeep when wired; streak hold itself is a save perk use
      statsRef.current = applyStat(statsRef.current, {
        t: "spin",
        cost: 0,
        bet: BETS[betIndexRef.current] || 0,
        ante: false,
        chase: false,
        buy: false,
        free: false,
        cash: 0,
        cash0: 0,
        x: 0,
        tumbles: 0,
        clusters: 0,
        orbs: [],
        orbSum: 0,
        applied: 0,
        pays: [],
        scatters: 0,
        nearMiss: false,
        taxDelta: 0,
        hitMax: false,
        turbo: false,
        quick: false,
        auto: false,
        holdKeep: true,
      });
      statsDirtyRef.current = true;
    } else {
      streakRef.current = 0;
      holdUsedRef.current = false;
    }
    setWinStreak(streakRef.current);
    return streakRef.current;
  }, []);

  const feedPool = useCallback(async (opts: {
    stake: number;
    eligible: boolean;
    skip?: boolean;
  }): Promise<PoolSpinResult> => {
    try {
      const res = await withRetry(() =>
        postParkSpin({
          stake: opts.stake,
          eligible: opts.eligible,
          skip: !!opts.skip,
          player: playerIdRef.current,
        }),
      );
      applyBoard(res);
      // PODIEL (share of someone else's 4-FTTB hit) was removed as a win mode: the server credit is ignored and never paid.
      if (res.credit > 0) boardRef.current = { ...boardRef.current, credit: 0 };
      return { ...res, credit: 0 };
    } catch {
      return { ...boardRef.current, ticket: null, force: false };
    }
  }, [applyBoard, bumpToday]);

  const killAuto = useCallback((reason: string | null) => {
    // A failed ticket stops AUTO silently; Tiket spin says why.
    if (tiketSpinRef.current && reason == null) {
      const ids = [tiketSpinIdRef.current, tiketSpinId2Ref.current].filter(Boolean);
      const hit = sealLogRef.current.find((x) => ids.includes(x.id));
      reason = hit?.verdict === "ok" ? tiketSpinReason("ticket_won") : tiketSpinReason("ticket_lost");
    }
    autoHoldRef.current = false;
    autoHoldLeftRef.current = 0;
    autoRef.current = false;
    autoLeftRef.current = 0;
    tiketSpinRef.current = false;
    tiketSpinIdRef.current = null;
    tiketSpinId2Ref.current = null;
    setTiketSpin(false);
    setAutoOn(false);
    setAutoLeft(0);
    setAutoReason(reason);
  }, []);

  /** Win / jackpot screen. Does not clear the queue. ZÁSAH and a duel are not paused, they stay manual. */
  const pauseAutoForCeremony = useCallback(() => {
    if (chaseRef.current || duelRef.current) return;
    if (!autoRef.current) return;
    autoHoldRef.current = true;
    autoHoldLeftRef.current = Math.max(0, autoLeftRef.current);
  }, []);

  /** VIDENÉ. Puts the remaining spins back and lets the queue continue. */
  const resumeAutoAfterCeremony = useCallback(() => {
    if (!autoHoldRef.current) return;
    const left = Math.max(autoLeftRef.current, autoHoldLeftRef.current);
    autoHoldRef.current = false;
    autoHoldLeftRef.current = 0;
    if (chaseRef.current || left <= 0) return;
    autoLeftRef.current = left;
    autoRef.current = true;
    setAutoLeft(left);
    setAutoOn(true);
    setAutoReason(null);
  }, []);

  const closeBanner = useCallback(() => {
    if (!bannerOpen.current && !bannerWait.current) return;
    bannerOpen.current = false;
    ceremonyUntil.current = Date.now() + 1200;
    setBanner(null);
    const done = bannerWait.current;
    bannerWait.current = null;
    noteStat({ t: "ui", what: "skipBanner" });
    sfx.playClick();
    resumeAutoAfterCeremony();
    done?.();
  }, [noteStat, resumeAutoAfterCeremony]);

  /** Jackpot ceremony: the player taps VIDENÉ. Auto is only paused, the remaining spins stay. */
  const dismissJp = useCallback(() => {
    const done = jpWait.current;
    if (!done) return;
    jpWait.current = null;
    ceremonyUntil.current = Date.now() + 1200;
    sfx.playClick();
    // Jackpotový balíček: AUTO počká, kým ho hráč otvorí a zavrie.
    if (!jpPackPending.current) resumeAutoAfterCeremony();
    done();
  }, [resumeAutoAfterCeremony]);
  const closeFreePackFx = useCallback(() => {
    const nextPack = freePackQueueRef.current.shift() ?? null;
    setFreePackFx(nextPack);
    if (nextPack) return;
    const done = jpPackWait.current;
    if (!done) return;
    jpPackWait.current = null;
    ceremonyUntil.current = Date.now() + 1200;
    resumeAutoAfterCeremony();
    done();
  }, [resumeAutoAfterCeremony]);

  const armChase = useCallback((stake: number): boolean => {
    if (chaseRef.current || heatRef.current < HEAT_MAX) return false;
    if (duelRef.current || duelLinkRef.current || inFsRef.current) return false;
    if (balanceRef.current < stake * ZASAH.COST_X) {
      setMessage("ZÁSAH ČAKÁ · málo kreditu");
      return false;
    }
    heatRef.current = 0;
    setHeat(0);
    const next: ChaseState = { spin: 0, target: null, hits: 0, strikes: 0, fsSym: rollFsSymbol(Math.random) };
    // UPOMIENKA good (Spektrum): this ZÁSAH drops cans at the 4KA TV rate. Kept in the Spektrum save.
    const sp = spectrumRef.current;
    sp.yellowChase = sp.yellowArm === 1 ? 1 : 0;
    sp.yellowArm = 0;
    setSpecHud(spectrumHud(sp, spectrumOnRef.current));
    chaseRef.current = next;
    setChase(next);
    setHackWindows([]);
    killAuto("AUTO STOP · ZÁSAH");
    setTopLine("ZÁSAH · 10 SPINOV");
    setMessage("ZÁSAH");
    chaseArmedAtRef.current = Date.now();
    noteStat({ t: "chaseStart", fsSym: next.fsSym ?? "rj45" });
    noteStat({ t: "ui", what: "autoStop", why: "zasah" });
    sfx.playSiren();
    return true;
  }, [noteStat, killAuto]);

  const closeFsReveal = useCallback(() => {
    const done = fsRevealWait.current;
    fsRevealWait.current = null;
    setFsReveal(null);
    done?.();
  }, []);

  /** Holds the first chase spin while the notice plays. Tap / Space closes it early. */
  const showFsReveal = useCallback((sym: FsSymId, hold: number) => {
    return new Promise<void>((resolve) => {
      fsRevealWait.current?.();
      fsRevealWait.current = resolve;
      setFsReveal({ sym, key: Date.now() });
      window.setTimeout(() => {
        if (fsRevealWait.current !== resolve) return;
        fsRevealWait.current = null;
        setFsReveal(null);
        resolve();
      }, hold);
    });
  }, []);

  const noteHeat = useCallback((amount: number, bet: number, _hold = false) => {
    if (chaseRef.current) return;
    if (!(amount > 0) || !(bet > 0)) return;
    const add = heatFromWin(amount / bet);
    if (add <= 0) return;
    heatRef.current = Math.min(HEAT_MAX, heatRef.current + add);
    setHeat(heatRef.current);
  }, []);

  /** DAŇOVÝ BONUS: výhra z bonusu z lišty (KONTROLA, Ž-BOX, Zvrátené, Koleso) dopíše +23 % Top-Up do tabule. */
  const pickTopUp = useCallback((gross: number) => {
    const m = modRef.current;
    if (!m || m.kind !== "bezDane" || roundEscrowRef.current) return;
    const next = noteTaxBonusWin(m, gross, "pick");
    if (next == null || next === m) return;
    modRef.current = next;
    setChaseMod(next);
    setTaxKey((k) => k + 1);
    setTaxFly({ kind: "bezDane", gross, net: gross, delta: +((next.pot ?? 0) - (m.pot ?? 0)).toFixed(2) });
  }, []);

  const flashTaxZero = useCallback((cells: { r: number; c: number }[], sym: FsSymId | null) => {
    if (taxZeroTimer.current != null) window.clearTimeout(taxZeroTimer.current);
    setTaxZeroFx({ key: Date.now(), cells, sym });
    sfx.playStrike();
    taxZeroTimer.current = window.setTimeout(() => setTaxZeroFx(null), 1900);
  }, []);

  /** DAŇOVÝ BONUS skončil (15. spin odohraný): 3+ výhry v spinoch 11–15 = Preplatok na dani, celý Top-Up naraz. */
  const settleTaxBonusPeriod = useCallback(
    (m: ChaseMod) => {
      const st = settleTaxBonus(m);
      if (st.preplatok) {
        balanceRef.current = +(balanceRef.current + st.paid).toFixed(2);
        setBalance(balanceRef.current);
        setBestWin((w) => Math.max(w, st.paid));
        bumpToday(0, st.paid, winHow({ mode: "ZÁSAH", pays: ["PREPLATOK NA DANI"] }), BETS[betIndexRef.current] ?? 0, null);
        sfx.playPreplatok();
        setTopLine(`PREPLATOK NA DANI · ${formatMoney(st.paid)}`);
        setMessage(`Preplatok na dani ${formatMoney(st.paid)}`);
      } else if (st.pot > 0) {
        setTopLine(`PREPLATOK PREPADOL · ${st.finalWins}/${ZASAH.PREPLATOK_WINS} výhry pred uzávierkou`);
        setMessage(`Top-Up ${formatMoney(st.pot)} prepadol (${st.finalWins}/${ZASAH.PREPLATOK_WINS})`);
      }
      if (preplatokTimer.current != null) window.clearTimeout(preplatokTimer.current);
      setPreplatok({ key: Date.now(), ok: st.preplatok, paid: st.paid, pot: st.pot, finalWins: st.finalWins });
      preplatokTimer.current = window.setTimeout(() => setPreplatok(null), st.preplatok ? 6200 : 3200);
      persistNow();
    },
    [bumpToday, persistNow],
  );

  const endChase = useCallback((outcome: ChaseOutcome, betNow: number) => {
    const lived = chaseRef.current;
    const spinsDone = lived ? lived.spin + 1 : 10;
    const strikesDone = lived?.strikes ?? 0;
    chaseRef.current = null;
    setChase(null);
    setActiveWindow(-1);
    sfx.stopHeartbeat();
    sfx.stopChaseBed();
    grantDrop("zasah", zasahPredpisy(outcome));
    // Nové obdobie prepíše bežiaci Daňový Bonus: už splnený Preplatok sa vyplatí.
    if (outcome !== "neutral" && modRef.current?.kind === "bezDane" && settleTaxBonus(modRef.current).preplatok) settleTaxBonusPeriod(modRef.current);
    let line = "Unikol si len tak-tak";
    if (outcome === "escape") {
      const next = newTaxBonus();
      void sfx.preloadBirds();
      armTaxCue(ZASAH.MOD_SPINS);
      modRef.current = next;
      setChaseMod(next);
      klientiRef.current += Math.max(1, Math.round(betNow * 4));
      line = "DAŇOVÝ BONUS · 15 spinov, každá výhra +23 % Top-Up";
      sfx.playEscape();
    } else if (outcome === "unik") {
      const zeroSym = lived?.fsSym ?? null;
      const next = newTaxCobra(zeroSym);
      armTaxCue(ZASAH.MOD_SPINS);
      modRef.current = next;
      setChaseMod(next);
      line = zeroSym ? `DAŇOVÁ KOBRA · 15 spinov −23 % · ${fsSymName(zeroSym)} vypláca 0 €` : "DAŇOVÁ KOBRA · 15 spinov −23 %";
      sfx.playTaxLoss();
    } else {
      klientiRef.current += Math.max(1, Math.round(betNow));
      sfx.playChaseNeutral();
      // A running BEZ DANE / DAŇOVÝ ÚRAD modifier keeps counting. Neutral does not cancel it.
    }
    setKlienti(klientiRef.current);
    const card = { outcome, line };
    chaseCardRef.current = card;
    setChaseCard(card);
    setTopLine(line);
    setMessage(line);
    noteStat({
      t: "chaseEnd",
      outcome,
      spins: spinsDone,
      strikes: strikesDone,
      ms: Math.max(0, Date.now() - (chaseArmedAtRef.current || Date.now())),
    });
    if (outcome === "escape" || outcome === "neutral") {
      noteStat({ t: "klienti", n: Math.max(1, Math.round(betNow * (outcome === "escape" ? 4 : 1))) });
    }
    persistNow();
  }, [persistNow, noteStat, grantDrop, settleTaxBonusPeriod]);

  const waitForBanner = useCallback((hold: number | "click" = 2800) => {
    return new Promise<void>((resolve) => {
      bannerWait.current = resolve;
      if (hold === "click") return;
      window.setTimeout(() => {
        if (bannerWait.current !== resolve) return;
        bannerOpen.current = false;
        setBanner(null);
        bannerWait.current = null;
        resolve();
      }, hold);
    });
  }, []);

  const payPoolHit = useCallback(
    async (board: BoardSnap, how = "", recipe: WinRecipe | null = null) => {
      const credit = board.credit > 0 ? board.credit : 0;
      const jackpots = board.hits;
      const main = jackpots[0] ?? {
        id: "ulica" as TierId,
        name: "1-FTTB",
        payout: credit,
        table: 0,
        poolBefore: 0,
        share: 1,
      };
      const payout = jackpots.reduce((s, h) => s + h.payout, 0) + credit;
      if (payout <= 0) return;
      const live = potsRef.current[main.id]?.pool ?? 0;
      const poolBefore = main.poolBefore > 0 ? main.poolBefore : tierPotAmount(live, tierIndexRef.current);
      const share = main.share > 0 ? main.share : TIER_BY_ID[main.id].winnerShare;
      const shown: JackpotHit = { ...main, payout: main.payout, poolBefore, share };
      // 29. 12. 2026: každý trafený jackpot dá aj svoj liekový balíček (stat Morfium, kraj Lexaurin, okres Novocaine, ulica Novalgin).
      // Pripíše sa hneď (reload ho nestratí), otvorenie sa ukáže po VIDENÉ.
      const jpGranted: { key: number; pack: PackDef; tier: TierDef; items: RevealItem[] }[] = [];
      for (const h of jackpots) {
        updateDeck((st) => {
          const res = grantJackpotPack(st, h.id, Math.random);
          jpGranted.push({
            key: Date.now() + jpGranted.length,
            pack: res.pack,
            tier: DECK_TIERS[res.pack.tierIndex] ?? DECK_TIERS[0]!,
            items: packRevealItems(res.loot, st.owned, st.blueprints),
          });
          return res.state;
        });
      }
      setJpPacks(jpGranted.map((x) => x.pack));
      jpPackPending.current = jpGranted.length > 0;
      jpShowRef.current = true;
      pauseAutoForCeremony();
      setJpHit(shown);
      setDisplayWin((w) => +(w + payout).toFixed(2));
      setSpinWin((w) => +(w + payout).toFixed(2));
      setBalance((b) => +(b + payout).toFixed(2));
      setBestWin((w) => Math.max(w, payout));
      bumpToday(0, payout, how, BETS[betIndexRef.current] ?? 0, recipe);
      noteHeat(payout, BETS[betIndexRef.current] ?? 0);
      for (const h of jackpots) {
        noteStat({ t: "jackpot", tier: h.id, payout: h.payout, poolBefore: h.poolBefore || poolBefore, credit: 0 });
      }
      if (credit > 0) noteStat({ t: "jackpot", tier: main.id, payout: credit, poolBefore, credit });
      // ULT-112: história výhier volá pot podľa tieru Zostavy, ako panel potov (uložený text best_how ostáva).
      const potName = tierPotLabel(tierIndexRef.current, shown.id, ticketLabel(shown.id));
      setSpinTape((t) => [{ label: potName, amount: formatMoney(payout) }, ...t].slice(0, 8));
      setPhase("max");
      setTopLine(
        `${potName} · celý pot ${formatMoney(shown.payout)}`,
      );
      sfx.playMaxWin();
      const duelJp = Boolean(duelRef.current);
      try {
        await new Promise<void>((resolve) => {
          jpWait.current = resolve;
          // A duel must not wait on a tap. Outside a duel the player dismisses VIDENÉ and auto continues.
          if (duelJp) {
            window.setTimeout(() => {
              if (jpWait.current !== resolve) return;
              jpWait.current = null;
              resolve();
            }, 2400);
          }
        });
      } finally {
        jpWait.current = null;
        setJpHit(null);
        setJpPacks([]);
        jpShowRef.current = false;
        setPots(board.pots);
        jpPackPending.current = false;
        // V duele sa obsah pripíše hneď bez otvárania (súboj nesmie čakať).
        if (jpGranted.length && !duelRef.current) {
          const [first, ...rest] = jpGranted;
          freePackQueueRef.current.push(...rest);
          await new Promise<void>((resolve) => {
            jpPackWait.current = resolve;
            setFreePackFx(first!);
          });
        }
      }
    },
    [bumpToday, noteHeat, noteStat, pauseAutoForCeremony],
  );

  const runTicket = useCallback(
    async (tier: TierId) => {
      ticketLockRef.current = true;
      setTicketLock(true);
      try {
        setPhase("max");
        sfx.playCollect();
        await wait(400);
        const claimed = await withRetry(() => postParkClaim(tier, playerIdRef.current, tierIndexRef.current));
        applyBoard(claimed);
        if (tier === "ulica") {
          const parked = takeUlicaPending(spectrumRef.current);
          if (parked > 0) {
            balanceRef.current = +(balanceRef.current + parked).toFixed(2);
            setBalance(balanceRef.current);
            setSpecRev((n) => n + 1);
          }
        }
        await payPoolHit(claimed, `LÍSTOK ${TICKETS[tier].name}`, { v: 1, mode: "ticket", pays: [], ticket: tier });
      } catch {
        /* keep lock off */
      } finally {
        ticketLockRef.current = false;
        setTicketLock(false);
      }
    },
    [applyBoard, payPoolHit],
  );

  /** Len vývoj: "parkizmus:tax-dev" {mod} | {jp} | {end, fsSym} nastaví daňové obdobie, jackpot alebo koniec ZÁSAHU. */
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ mod?: ChaseMod | null; jp?: TierId; end?: ChaseOutcome; fsSym?: FsSymId }>).detail ?? {};
      if (d.mod !== undefined) {
        modRef.current = d.mod;
        setChaseMod(d.mod);
      }
      if (d.end) {
        chaseRef.current = { spin: 5, target: null, hits: 0, strikes: 0, fsSym: d.fsSym ?? null };
        endChase(d.end, 1);
      }
      if (d.jp) void runTicket(d.jp);
    };
    window.addEventListener("parkizmus:tax-dev", on);
    return () => window.removeEventListener("parkizmus:tax-dev", on);
  }, [endChase, runTicket]);

  const stampDailyJob = useCallback((card: JobCard, mark: "ok" | "fail") => {
    const cur = dailyRef.current;
    if (!cur) return;
    const next = stampDaily(cur, card, mark);
    if (next === cur) return;
    dailyRef.current = next;
    setDaily(next);
  }, []);

  /** One resolved ticket (either slot): payout or loss, seal, stats. The caller clears the slot. */
  const finishJob = useCallback((next: JobCard, st: "ok" | "fail") => {
    const gift = next.veducko === "gift";
    rememberSeal(next.id, st);
    if (next.veducko) {
      // Text only: Vedúcko comments on how his ticket ended.
      const now = new Date();
      setVeduckoMsg({
        key: Date.now(),
        text: veduckoLine(st === "ok" ? "done" : "fail", Math.random),
        lead: null,
        effect: st === "ok" ? "done" : "fail",
        card: next,
        gone: null,
        at: String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0"),
      });
    }
    if (st === "ok") {
      setBalance((b) => +(b + next.payout).toFixed(2));
      noteHeat(next.payout, next.stake || BETS[betIndexRef.current] || 0);
      const profit = ticketProfit(next.payout, gift ? 0 : next.stake);
      noteTicket(profit.won, profit.lost);
      grantDrop("ticket");
      setSpinTape((t) => [{ label: "TIKET", amount: `+${formatMoney(next.payout)}` }, ...t].slice(0, 8));
      setLcdFlash({ job: next, verdict: "ok" });
      setTicketSeal({ job: next, verdict: "ok" });
      setTicketFx({ id: Date.now(), kind: "payout", job: next });
      stampDailyJob(next, "ok");
      noteStat({
        t: "job",
        phase: "ok",
        card: {
          floor: next.floor,
          kind: next.kind,
          stake: next.stake,
          payout: next.payout,
          spun: next.spun,
          limit: next.limit,
          mystery: next.mystery,
          kindB: next.kindB,
          tries: next.tries,
          triesUsed: next.triesUsed,
        },
      });
      sfx.playTicketOk();
    } else {
      noteTicket(0, gift ? 0 : next.stake);
      setSpinTape((t) => [{ label: "TIKET", amount: gift ? "VEDÚCKO · 0 €" : `−${formatMoney(next.stake)}` }, ...t].slice(0, 8));
      setTicketSeal({ job: next, verdict: "fail" });
      killAuto(null);
      setLcdFlash({ job: next, verdict: "fail" });
      stampDailyJob(next, "fail");
      noteStat({
        t: "job",
        phase: "fail",
        card: {
          floor: next.floor,
          kind: next.kind,
          stake: next.stake,
          payout: next.payout,
          spun: next.spun,
          limit: next.limit,
          mystery: next.mystery,
          kindB: next.kindB,
          tries: next.tries,
          triesUsed: next.triesUsed,
        },
        reason: "clock",
      });
      sfx.playEvent("ev_ticket_fail", () => sfx.playThunder());
    }
  }, [stampDailyJob, noteTicket, noteHeat, noteStat, killAuto, grantDrop]);

  const settleJob = useCallback((ev: JobEvent) => {
    const cur = jobRef.current;
    const cur2 = job2Ref.current;
    if (!cur && !cur2) return;
    // Paused ticket: nothing from a duel (its lobby, its rounds, a round that started in it) counts,
    // so no progress, no spin off the clock, no payout and no fail.
    const gate = {
      duel: Boolean(duelRef.current),
      lobby: Boolean(duelLinkRef.current),
      roundInDuel: roundEscrowRef.current,
      paused: Boolean(ticketPauseRef.current),
    };
    if (!ticketCounts(gate)) return;
    // Both tickets (Vedúcko can run two) see the same event.
    const boost = (before: JobCard | null, after: JobCard | null): JobCard | null => {
      if (!before || !after) return after;
      if (after.have <= before.have) return after;
      if (!liveTicketExtra()) return after;
      flashManager("tikety", liveRoleCharacter("tikety"));
      return { ...after, have: Math.min(after.need, after.have + 1) };
    };
    // DR. MAX BET: dodávka požadovaného Čipu / Gastráčov počas bežiaceho tiketu.
    const supply = (before: JobCard | null, after: JobCard | null): JobCard | null => {
      const d = before && after && !ev.buyOver ? taskDropOnTick(before, after, Math.random) : null;
      if (!d) return after;
      updateDeck((st) => applyDrop(st, { parts: d.parts, tokens: 0 }));
      pushDeckDrop({ parts: d.parts, tokens: 0, source: "ticket" });
      return d.job;
    };
    const nextA = supply(cur, boost(cur, cur ? tickUnlessPaused(cur, ev, gate) : null));
    const nextB = supply(cur2, boost(cur2, cur2 ? tickUnlessPaused(cur2, ev, gate) : null));
    const stA = nextA ? jobStatus(nextA) : null;
    const stB = nextB ? jobStatus(nextB) : null;
    let keepA = stA === "run" ? nextA : null;
    let keepB = stB === "run" ? nextB : null;
    // The second ticket moves up when the first one is done.
    if (!keepA && keepB) {
      keepA = keepB;
      keepB = null;
    }
    jobRef.current = keepA;
    setJob(keepA);
    job2Ref.current = keepB;
    setJob2(keepB);
    if (nextB && stB && stB !== "run") finishJob(nextB, stB);
    if (nextA && stA && stA !== "run") finishJob(nextA, stA);
  }, [finishJob, pushDeckDrop]);

  /** Akcia v lekárni DR. MAX BET (výkup kontrabandu, výdaj na 1 Predpis, kúpa lieku) -> progres DR. MAX BET tiketov. */
  const noteDrMaxAction = useCallback((action: DrMaxAction) => {
    settleJob({
      win: false,
      dead: false,
      tumbles: 0,
      live: false,
      ticket: null,
      pdf: false,
      signal: 0,
      clusters: 0,
      orbs: false,
      spun: false,
      drmax: action,
    });
  }, [settleJob]);
  gainRef.current = (parts: PartBag) => noteDrMaxAction({ type: "gain", parts });

  /** Predaj do objednávky tiketu DR. MAX BET. Tovar sa odpíše len vtedy, keď sa tiketu naozaj pripíše. */
  const sellToOrder = useCallback((id: string): boolean => {
    const find = () => [jobRef.current, job2Ref.current].find((j) => j?.id === id) ?? null;
    const cur = find();
    if (!cur || !isOrder(cur.template) || cur.tier == null) return false;
    const gate = { duel: Boolean(duelRef.current), lobby: Boolean(duelLinkRef.current), roundInDuel: roundEscrowRef.current, paused: Boolean(ticketPauseRef.current) };
    if (!ticketCounts(gate)) return false;
    const before = getDeck();
    const q = orderQuote(cur.template, cur.partId, cur.need - cur.have, before.parts, cur.partB, cur.combo);
    if (q.credit <= 0) return false;
    noteDrMaxAction({ type: "sell", sold: q.take, mixed: cur.template === "drmaxMix", order: true, credit: q.credit });
    const after = find();
    if (after && after.have <= cur.have) return false;
    updateDeck((st) => {
      const left = { ...st.parts };
      for (const k of Object.keys(q.take) as (keyof PartBag)[]) left[k] = Math.max(0, (left[k] ?? 0) - q.take[k]);
      return { ...st, parts: left };
    });
    return true;
  }, [noteDrMaxAction]);

  const failParknetJob = useCallback((cur: JobCard, line = "NEÚSPEŠNÝ TIKET · MÁLO KREDITU NA 4KA TV") => {
    const burned = { ...cur, seal: false, spun: cur.limit };
    const up = job2Ref.current && job2Ref.current.id !== cur.id ? job2Ref.current : null;
    jobRef.current = up;
    setJob(up);
    job2Ref.current = null;
    setJob2(null);
    rememberSeal(burned.id, "fail");
    noteTicket(0, burned.stake);
    setSpinTape((t) => [{ label: "TIKET", amount: `−${formatMoney(burned.stake)}` }, ...t].slice(0, 8));
    setTicketSeal({ job: burned, verdict: "fail" });
    killAuto(null);
    setLcdFlash({ job: burned, verdict: "fail" });
    stampDailyJob(burned, "fail");
    setTopLine(line);
    noteStat({
      t: "job",
      phase: "fail",
      card: {
        floor: burned.floor,
        kind: burned.kind,
        stake: burned.stake,
        payout: burned.payout,
        spun: burned.spun,
        limit: burned.limit,
        mystery: burned.mystery,
        kindB: burned.kindB,
        tries: burned.tries,
        triesUsed: burned.triesUsed,
      },
      reason: "parknet",
    });
    sfx.playEvent("ev_ticket_fail", () => sfx.playThunder());
  }, [stampDailyJob, noteTicket, noteStat, killAuto]);

  /**
   * VEDÚCKO: called at the start of every paid base spin, before its result exists. The clock only counts
   * taken tickets and paid spins (veducko.ts), so wins, payouts and ticket progress never trigger it.
   */
  const maybeVeducko = useCallback(() => {
    const cur = jobRef.current;
    const ready =
      Boolean(cur) &&
      !cur!.seal &&
      !(job2Ref.current?.seal) &&
      !duelRef.current &&
      !duelLinkRef.current &&
      !ticketPauseRef.current &&
      !inFsRef.current;
    const step = veduckoSpin(veduckoRef.current, Math.random, ready);
    veduckoRef.current = step.clock;
    writeVeducko(step.clock);
    if (!step.fire || !cur) return;
    const rng = createRng(Math.floor(Math.random() * 2 ** 31));
    const second = job2Ref.current;
    const effect = veduckoEffect(Math.random, Boolean(second));
    const credit = balanceRef.current;
    let card: JobCard;
    let gone: JobCard | null = null;
    if (effect === "swap") {
      const target = second && Math.random() < 0.5 ? second : cur;
      const other = target === cur ? second : cur;
      const fresh = dealVeducko(rng, credit, target.lockBet, target.floor, [target.template, other?.template ?? ""], dealCtxNow());
      const gift = target.veducko === "gift";
      // Same stake already paid; the new ticket keeps its own payout ratio.
      const ratio = fresh.stake > 0 ? fresh.payout / fresh.stake : 1.7;
      const payout = gift
        ? Math.max(roundStake(target.stake * 0.4), roundStake(target.stake * (ratio - 1)))
        : Math.max(roundStake(target.stake * 1.4), roundStake(target.stake * ratio));
      card = {
        ...fresh,
        id: `ved-${fresh.id}`.slice(0, 64),
        stake: target.stake,
        payout,
        lockBet: target.lockBet,
        veducko: gift ? "gift" : "swap",
      };
      gone = target;
      if (target === cur) {
        jobRef.current = card;
        setJob(card);
      } else {
        job2Ref.current = card;
        setJob2(card);
      }
    } else {
      const fresh = dealVeducko(rng, credit, cur.lockBet, cur.floor, [cur.template], dealCtxNow());
      card = {
        ...fresh,
        id: `ved-${fresh.id}`.slice(0, 64),
        lockBet: cur.lockBet,
        payout: Math.max(roundStake(fresh.stake * 0.4), roundStake(fresh.payout - fresh.stake)),
        veducko: "gift",
      };
      job2Ref.current = card;
      setJob2(card);
    }
    // A running Tiket spin follows the new pair instead of stopping on the change.
    if (tiketSpinRef.current) {
      tiketSpinIdRef.current = jobRef.current?.id ?? null;
      tiketSpinId2Ref.current = job2Ref.current?.id ?? null;
    }
    const now = new Date();
    setVeduckoMsg({
      key: Date.now(),
      text: veduckoLine(effect, Math.random),
      lead: veduckoLead(Math.random),
      effect,
      card,
      gone,
      at: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
    });
    sfx.playClick();
    persistNow();
  }, []);

  const dismissVeducko = useCallback(() => setVeduckoMsg(null), []);

  /** ZÁSAH that can no longer be paid ends quietly: no outcome, no klienti. */
  const voidChase = useCallback(() => {
    if (!chaseRef.current) return;
    chaseRef.current = null;
    setChase(null);
    setHackWindows([]);
    setActiveWindow(-1);
    sfx.stopHeartbeat();
    sfx.stopChaseBed();
    setTopLine("ZÁSAH UKONČENÝ · MÁLO KREDITU");
    setMessage("ZÁSAH ukončený bez trestu");
    setJobToast("ZÁSAH UKONČENÝ · MÁLO KREDITU");
    noteStat({ t: "chaseEnd", outcome: "void", spins: 0, strikes: 0, ms: Math.max(0, Date.now() - (chaseArmedAtRef.current || Date.now())) });
    persistNow();
  }, [persistNow, noteStat]);

  /**
   * Way out between spins. Never touches pays or odds: it only turns ante off, lowers the bet to what the
   * wallet covers, ends a ticket whose locked bet is unaffordable, and voids a ZÁSAH nobody can pay.
   * Free spins, a duel (VZDAŤ + blank timer) and a running spin are left alone.
   */
  useEffect(() => {
    if (!hydrated || !started || busy || inFs || fsSessionRef.current.left > 0) return;
    // A paused ticket is never failed by the money guard: it waits for the resume (locked bet back) first.
    if (duel || duelLink || ticketPause) return;
    const rankId = tierRankRef.current;
    const perkNow = perkOf(rankId);
    const anteOf = (b: number) => +(b * perkNow.anteMul).toFixed(2);
    const wallet = +balance.toFixed(2);
    const betNow = BETS[betIndex];
    const anteOff = (why: string) => {
      anteRef.current = false;
      setAnte(false);
      setJobToast(why);
    };
    const haltAuto = () => {
      if (!autoRef.current && !autoOn && autoLeftRef.current <= 0) return;
      killAuto("AUTO STOP · MÁLO KREDITU");
    };
    const cur = jobRef.current;
    if (cur && !cur.seal) {
      // The ticket keeps its locked bet. Ante can go, the bet cannot.
      if (ante && wallet < anteOf(betNow) && wallet >= betNow) {
        haltAuto();
        anteOff("ANTE VYPNUTÉ · MÁLO KREDITU");
        return;
      }
      const buyCost = +(betNow * buyXOf(rankId)).toFixed(2);
      if (jobParknetBroke(cur, wallet, betNow, buyCost)) {
        haltAuto();
        failParknetJob(cur);
      } else if (wallet < betNow) {
        haltAuto();
        failParknetJob(cur, "NEÚSPEŠNÝ TIKET · MÁLO KREDITU NA ZAMKNUTÚ STÁVKU");
      }
      return;
    }
    const stakeNow = ante ? anteOf(betNow) : betNow;
    if (wallet >= stakeNow) return;
    haltAuto();
    if (ante) {
      anteOff("ANTE VYPNUTÉ · MÁLO KREDITU");
      if (wallet >= betNow) return;
    }
    let idx = -1;
    for (let i = Math.min(betIndex, BETS.length - 1); i >= 0; i -= 1) {
      if (BETS[i] <= wallet) {
        idx = i;
        break;
      }
    }
    if (idx >= 0) {
      betIndexRef.current = idx;
      setBetIndex(idx);
      setJobToast(`STÁVKA ZNÍŽENÁ · ${formatMoney(BETS[idx])}`);
      return;
    }
    // Not even the smallest bet: a chase cannot go on, EXEKÚCIA opens.
    if (chaseRef.current) voidChase();
  }, [hydrated, started, busy, inFs, duel, duelLink, ticketPause, balance, betIndex, ante, job, chase, autoOn, failParknetJob, voidChase, killAuto]);

  /**
   * Duel over (any end: result closed, VZDAŤ, lobby left, room failure, or a reload during the duel):
   * the home slot goes back to the ticket's locked bet + ante and the ticket goes on where it stopped.
   */
  useEffect(() => {
    if (!hydrated || !started || busy || inFs || fsSessionRef.current.left > 0) return;
    if (duel || duelLink || !ticketPause) return;
    const plan = resumePlan(ticketPauseRef.current, jobRef.current);
    setTicketPause(null);
    if (!plan || "clear" in plan) return;
    betIndexRef.current = plan.betIndex;
    setBetIndex(plan.betIndex);
    anteRef.current = plan.ante;
    setAnte(plan.ante);
    setJobToast(plan.toast);
  }, [hydrated, started, busy, inFs, duel, duelLink, ticketPause, setTicketPause]);

  const waitForPick = useCallback(() => {
    return new Promise<void>((resolve) => {
      pickWait.current = resolve;
    });
  }, []);

  const revealPick = useCallback((id: number) => {
    if (!pickOpenRef.current || pickEndedRef.current) return;
    if (pickRevealedRef.current[id]) return;
    const tile = pickTilesRef.current[id];
    if (!tile) return;
    const nextRev = pickRevealedRef.current.slice();
    nextRev[id] = true;
    pickRevealedRef.current = nextRev;
    sfx.playClick();
    setPickPicks((n) => n + 1);
    const cmSave = tile.kind === "odtah" ? rollCustomRescue(tile) : null;
    if (cmSave) {
      pickTilesRef.current = pickTilesRef.current.map((t) => (t.id === id ? cmSave.tile : t));
      setPickTiles(pickTilesRef.current);
      setPickRevealed(nextRev);
      sfx.playEvent("ev_pick_clear", () => sfx.playTicketOk());
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => flashManager("bonusy", cmSave.who)));
      return;
    }
    if (tile.kind === "odtah") {
      pickEndedRef.current = true;
      const all = nextRev.map(() => true);
      pickRevealedRef.current = all;
      setPickRevealed(all);
      setPickKillId(id);
      sfx.playEvent("ev_pick_kill", () => sfx.playThunder());
      window.setTimeout(() => setPickEnded(true), 640);
    } else {
      if (tile.kind === "zlata") goldPickedRef.current = true;
      pickPickedIdsRef.current.add(id);
      setPickPickedIds([...pickPickedIdsRef.current]);
      if (tile.bonusKontra) {
        setPickBonusKontra(collectPickedBonusKontra(pickTilesRef.current, pickPickedIdsRef.current));
      }
      pickTotalXRef.current = +(pickTotalXRef.current + tile.payX).toFixed(4);
      setPickRevealed(nextRev);
      const cleared = pickTilesRef.current.every((t, i) => t.kind === "odtah" || nextRev[i]);
      if (cleared) {
        pickTotalXRef.current = +(pickTotalXRef.current * 2).toFixed(4);
        pickEndedRef.current = true;
        pickClearRef.current = true;
        setPickClear(true);
        sfx.playEvent("ev_pick_clear", () => sfx.playTicketOk());
        window.setTimeout(() => setPickEnded(true), 640);
      } else {
        sfx.playEvent("ev_pick_hit", () => sfx.playCollect());
      }
      setPickTotalX(pickTotalXRef.current);
    }
  }, []);

  const finishPick = useCallback(() => {
    pickEndedRef.current = true;
    const done = pickWait.current;
    pickWait.current = null;
    sfx.playClick();
    done?.();
  }, []);

  /** Golden result card: stats first (saved), then the card until tapped (auto, turbo and quick all wait here). */
  const showGoldResult = useCallback(
    async (r: { mode: BonusModeId; x: number; cash: number; regular: number; bet: number; stake: number; day: string; hit?: boolean }) => {
      // Spend the day only after a confirmed golden win (uplift > 0, and ZLATÁ POKUTA actually picked).
      // Turbo, quick, autospin and a ticket spin all come through here; the card wait is after the save.
      const settled = settleGold(zlatyRef.current, {
        mode: r.mode,
        x: r.x,
        cash: r.cash,
        extra: +(r.cash - r.regular).toFixed(2),
        day: r.day,
        hit: r.hit,
      });
      zlatyRef.current = settled.z;
      setZlaty(zlatyRef.current);
      try {
        pushRibbon({ t: "gold", paid: !settled.recharged });
      } catch {
        /* cosmetic */
      }
      persistNow();
      setGoldRun(null);
      setGoldResult({ mode: r.mode, x: r.x, cash: r.cash, regular: r.regular, bet: r.bet, stake: r.stake, streak: zlatyRef.current.streak, recharged: settled.recharged, key: Date.now() });
      await new Promise<void>((resolve) => {
        goldResultWait.current = resolve;
      });
      setGoldResult(null);
    },
    [persistNow],
  );

  const finishGoldResult = useCallback(() => {
    const done = goldResultWait.current;
    goldResultWait.current = null;
    sfx.playClick();
    done?.();
  }, []);

  const finishGoldReveal = useCallback(() => {
    const done = goldRevealWait.current;
    goldRevealWait.current = null;
    done?.();
  }, []);

  /**
   * CASHBACK BONUS: the stored VERNOSŤ multiplier is used once, by the first bar bonus that pays (lib/slot/cashback).
   * A bonus that pays 0 leaves it stored. Tickets keep the bonus x without it (settleJob gets the raw x).
   */
  const spendCashback = useCallback(
    (cb: { used: boolean; extra: number; mul: number }) => {
      if (!cb.used) return;
      barCashbackRef.current = 1;
      spectrumRef.current.cashback = 0;
      setSpecHud(spectrumHud(spectrumRef.current, spectrumOnRef.current));
      setJobToast(`CASHBACK ${cashbackLabel(cb.mul - 1)} · +${formatMoney(cb.extra)}`);
      persistNow();
    },
    [persistNow],
  );

  const runPick = useCallback(async (goldIn?: GoldRun | null) => {
    const gold = goldIn && !roundEscrowRef.current ? goldIn : null;
    const pickRank = tierRankRef.current;
    const pickPerk = perkOf(pickRank);
    const dealt = dealPickBoard(createRng());
    const curTierIdx = deckTier(getDeck()).tier.index;
    const tierPack = DECK_PACKS[curTierIdx] ?? DECK_PACKS[0]!;
    const tiles = gold ? goldBoard(dealt, pickPerk.peekCap, pickPerk.peekCount, zlataPokutaOf(pickRank), tierPack.name) : dealt;
    const kDrop = rollDrop("kontrola", createRng(), liveContrabandBonus());
    const kSummary: KontraDropSummary = { parts: kDrop.parts, tokens: kDrop.tokens, label: formatKontraDrop(kDrop) };
    setPickKontra(kSummary);
    pickPickedIdsRef.current = new Set();
    setPickPickedIds([]);
    setPickBonusKontra(null);
    setPickPackName(gold ? tierPack.name : null);
    goldPickedRef.current = false;
    if (gold) setGoldRun({ mode: "kontrola", bet: BETS[betIndexRef.current], stake: gold.stake });
    startCustomPick(!roundEscrowRef.current && !duelRef.current, tiles);
    pickTilesRef.current = tiles;
    pickRevealedRef.current = tiles.map(() => false);
    pickTotalXRef.current = 0;
    pickEndedRef.current = false;
    pickOpenRef.current = true;
    setPickTiles(tiles);
    setPickRevealed(tiles.map(() => false));
    setPickTotalX(0);
    setPickEnded(false);
    setPickKillId(null);
    setPickPicks(0);
    pickClearRef.current = false;
    setPickClear(false);
    setPickOpen(true);
    setPhase("pick");
    setTopLine("ZAPARKOVALI STE NESPRÁVNE");
    setMessage("Klikni na státie");
    sfx.playPickStart();
    kontrolaArmedRef.current = false;
    const betNow = BETS[betIndexRef.current];
    pityByBetRef.current = spendPity(pityByBetRef.current, betNow);
    setPityByBet(pityByBetRef.current);
    await waitForPick();
    const pickMod = pickModRef.current;
    pickModRef.current = null;
    const goldX = pickTotalXRef.current;
    const regX = gold
      ? kontrolaRegularX(
          pickTilesRef.current,
          pickTilesRef.current.map((t) => t.kind === "zlata" && goldPickedRef.current),
          pickClearRef.current,
          pickTotalXRef.current,
        )
      : pickTotalXRef.current;
    const cashRaw = gold ? goldCash(goldX, regX, betNow, gold.stake) : +(pickTotalXRef.current * betNow).toFixed(2);
    const cb = applyCashback(cashRaw, barCashbackRef.current);
    const cash0 = cb.gross;
    const escrow = roundEscrowRef.current;
    const pickPaid = applyMod(cash0, pickMod, escrow ? "duel" : "pick");
    let cash = pickPaid.net;
    const pickDelta = pickPaid.delta;
    if (cash > 0 && !escrow && liveBonusWinMultiplier() > 1) {
      cash = +(cash * liveBonusWinMultiplier()).toFixed(2);
      { customBoostFired("bonus"); flashManager("bonusy", "prednosta"); }
    }
    spendCashback(cb);
    if (cash > 0) {
      if (Math.abs(pickDelta) >= 0.01) {
        // Gross first, then the modifier chip, then the meter glides to what is credited.
        setDisplayWin(cash0);
        setSpinWin(cash0);
        await wait(520);
        setTaxKey((k) => k + 1);
        setTaxFly({ kind: pickDelta < 0 ? "danUrad" : "bezDane", gross: cash0, net: cash, delta: pickDelta });
        playTaxCue(pickDelta, pickMod?.left);
        sfx.playEvent("ev_tax_fly", () => sfx.playMult());
        await wait(260);
      }
      if (!escrow) setBalance((b) => +(b + cash).toFixed(2));
      if (!escrow) pickTopUp(cash);
      // Board / desk: KONTROLA is real credit, count it as paid (no stake of its own).
      if (!escrow) bumpToday(0, suchoCash(cash, barSuchoRef.current).net, pickHow("kontrola", Boolean(gold)), betNow, null);
      if (!escrow) noteHeat(cash, betNow);
      setDisplayWin(cash);
      setSpinWin(cash);
      setBestWin((w) => Math.max(w, cash));
      setSpinTape((t) => [{ label: "KONTROLA", amount: formatMoney(cash) }, ...t].slice(0, 8));
      roundCashRef.current = +(roundCashRef.current + cash).toFixed(2);
      sfx.playPayout();
      noteResult(true);
    } else {
      noteResult(false);
    }
    pickOpenRef.current = false;
    // Garantovaný kontraband Kontroly + prípadný negarantovaný bonusový kontraband z trafených políčok (raz, bez duplicity).
    const pickedBonus = collectPickedBonusKontra(pickTilesRef.current, pickPickedIdsRef.current);
    const totalPickDrop = withCustomPickDrop(pickedBonus ? mergeKontraDrops(kDrop, pickedBonus) : kDrop);
    playDrop(totalPickDrop);
    if (hasKontraDrop(totalPickDrop)) pushDeckDrop({ parts: totalPickDrop.parts, tokens: totalPickDrop.tokens, source: "kontrola" });
    if (gold && goldPickedRef.current) {
      let granted: { pack: PackDef; items: RevealItem[] } | null = null;
      updateDeck((st) => {
        const res = grantFreePack(st, deckTier(st).tier.index, Math.random);
        granted = { pack: res.pack, items: withManagerReveal(packRevealItems(res.loot, st.owned, st.blueprints), grantManagerFromPack(res.pack.tierIndex, deckTier(st).subTier)) };
        return res.state;
      });
      if (granted) {
        const gPack = granted as { pack: PackDef; items: RevealItem[] };
        const tier = DECK_TIERS[gPack.pack.tierIndex] ?? DECK_TIERS[0]!;
        setFreePackFx({ key: Date.now(), pack: gPack.pack, tier, items: gPack.items });
      }
    }
    setPickKontra(null);
    setPickBonusKontra(null);
    setPickPickedIds([]);
    setPickPackName(null);
    setPickOpen(false);
    setPhase("idle");
    setTopLine("SYMBOLY PLATIA KDEKOĽVEK NA OBRAZOVKE");
    setMessage(
      pickClearRef.current ? `Zaplatil si všetko parkovné · ${formatMoney(cash)}` : cash > 0 ? `KONTROLA ${formatMoney(cash)}` : "Odťah bez pokuty",
    );
    const safes = pickTilesRef.current.filter((tile, i) => pickRevealedRef.current[i] && tile.kind !== "odtah").length;
    const fines = pickTilesRef.current.filter((tile, i) => pickRevealedRef.current[i] && tile.kind === "pokuta").length;
    noteStat({
      t: "pick",
      cash,
      safes,
      clear: pickClearRef.current,
      fines,
      odtah: cash <= 0 && !pickClearRef.current,
    });
    // Feature tickets (KONTROLA / bonus bar): one event per finished bar bonus; it spends no spin.
    settleJob({
      win: cash > 0,
      dead: false,
      tumbles: 0,
      live: false,
      ticket: null,
      pdf: false,
      signal: 0,
      clusters: 0,
      orbs: false,
      spun: false,
      bonus: { mode: "kontrola", x: pickTotalXRef.current, safes, cleared: pickClearRef.current, canSum: 0, rounds: 0 },
    });
    if (gold) {
      const k = cash0 > 0 ? cash / cash0 : 1;
      await showGoldResult({
        mode: "kontrola",
        x: goldX,
        cash,
        regular: +(regX * betNow * k * cb.mul).toFixed(2),
        bet: betNow,
        stake: gold.stake,
        day: gold.day,
        hit: goldPickedRef.current,
      });
    }
  }, [waitForPick, noteResult, noteHeat, noteStat, settleJob, bumpToday, showGoldResult, spendCashback, pickTopUp]);

  /** Mode strip done (auto after ~2 s, or tapped). */
  const finishModeStrip = useCallback(() => {
    const done = stripWait.current;
    stripWait.current = null;
    done?.();
  }, []);

  /** Ž-BOX payout seen, tap to return. */
  const finishZbox = useCallback(() => {
    const done = zboxWait.current;
    zboxWait.current = null;
    sfx.playClick();
    done?.();
  }, []);

  /**
   * Ž-BOX: decided up front by playZbox(createRng(seed)) — the seed is the one saved with the pending bar, so
   * a reload mid-run replays the very same run (no reroll). Pays like KONTROLA: applyMod(…, "pick"), HLÁSENIE,
   * stats (zbox.*), spin tape.
   */
  const runZbox = useCallback(
    async (pend: PendingBonus, seed: number) => {
      const betNow = pend.bet > 0 ? pend.bet : BETS[betIndexRef.current];
      const rankId = tierRankRef.current;
      const gold = pend.gold && !roundEscrowRef.current ? pend.gold : null;
      const vip = zboxVipOf(rankId);
      const play = gold
        ? playZbox(createRng(seed), { vip, q: Math.min(1, P_CAN * zlatyKurierOf(rankId)), gold: true })
        : playZbox(createRng(seed), { vip });
      // The same seed without gold: what this bonus pays normally (the uplift above the usual stake is not paid).
      const regX = gold ? playZbox(createRng(seed), { vip }).totalX : play.totalX;
      const pickMod = pickModRef.current;
      pickModRef.current = null;
      const cb = applyCashback(gold ? goldCash(play.totalX, regX, betNow, gold.stake) : +(play.totalX * betNow).toFixed(2), barCashbackRef.current);
      const cash0 = cb.gross;
      if (gold) setGoldRun({ mode: "zbox", bet: betNow, stake: gold.stake });
      const zboxPaid = applyMod(cash0, pickMod, "pick");
      let cash = zboxPaid.net;
      if (cash > 0 && liveBonusWinMultiplier() > 1) {
        cash = +(cash * liveBonusWinMultiplier()).toFixed(2);
        { customBoostFired("bonus"); flashManager("bonusy", "prednosta"); }
      }
      const taxKind = Math.abs(cash - cash0) >= 0.01 && pickMod?.kind === "danUrad" ? ("danUrad" as const) : null;
      setPhase("pick");
      setTopLine("Ž-BOX · PAKEŤÁK");
      setMessage("Hľadáme vašu zásielku…");
      sfx.playZboxBeep();
      sfx.duckMusic(0.4);
      setZbox({ play, bet: betNow, gross: cash0, net: cash, tax: taxKind, key: Date.now() });
      noteStat({ t: "zboxStart" });
      await new Promise<void>((resolve) => {
        zboxWait.current = resolve;
      });
      bonusPendingRef.current = null;
      spendCashback(cb);
      if (cash > 0) {
        setBalance((b) => +(b + cash).toFixed(2));
        pickTopUp(cash);
        // Board / desk: Ž-BOX is real credit like KONTROLA; counted once here (the spin that filled the bar counted only its own win).
        bumpToday(0, suchoCash(cash, barSuchoRef.current).net, pickHow("zbox", Boolean(gold)), betNow, null);
        noteHeat(cash, betNow);
        setDisplayWin(cash);
        setSpinWin(cash);
        setBestWin((w) => Math.max(w, cash));
        setSpinTape((t) => [{ label: "Ž-BOX", amount: formatMoney(cash) }, ...t].slice(0, 8));
        roundCashRef.current = +(roundCashRef.current + cash).toFixed(2);
        sfx.playPayout();
        noteResult(true);
      }
      persistNow();
      if (hasKontraDrop(play.kontraDrops)) {
        playDrop(play.kontraDrops);
        pushDeckDrop({ parts: play.kontraDrops.parts, tokens: play.kontraDrops.tokens, source: "zbox" });
      }
      setZbox(null);
      sfx.duckMusic(1);
      setPhase("idle");
      setTopLine("SYMBOLY PLATIA KDEKOĽVEK NA OBRAZOVKE");
      setMessage(play.full ? `VŠETKO DORUČENÉ · ${formatMoney(cash)}` : `Ž-BOX ${formatMoney(cash)}`);
      const parcels = play.start.length + play.rounds.reduce((n, r) => n + r.parcels.length, 0);
      noteStat({
        t: "zbox",
        cash,
        parcels,
        found: play.rounds.reduce((n, r) => n + r.parcels.length, 0),
        full: play.full,
        cans: play.canSum,
        rounds: play.rounds.length,
        capped: play.capped,
      });
      // Feature tickets (Ž-BOX / bonus bar): one event per finished bar bonus; it spends no spin.
      settleJob({
        win: cash > 0,
        dead: false,
        tumbles: 0,
        live: false,
        ticket: null,
        pdf: false,
        signal: 0,
        clusters: 0,
        orbs: false,
        spun: false,
        bonus: { mode: "zbox", x: play.totalX, safes: parcels, cleared: play.full, canSum: play.canSum, rounds: play.rounds.length },
      });
      if (gold) {
        const k = cash0 > 0 ? cash / cash0 : 1;
        await showGoldResult({ mode: "zbox", x: play.totalX, cash, regular: +(regX * betNow * k * cb.mul).toFixed(2), bet: betNow, stake: gold.stake, day: gold.day });
      }
    },
    [noteResult, noteHeat, noteStat, persistNow, settleJob, bumpToday, showGoldResult, spendCashback, pickTopUp],
  );

  /** KOLESO payout seen, tap to return (with the player's letter choices). */
  const finishKoleso = useCallback((picks: (string | null)[]) => {
    const done = kolesoWait.current;
    kolesoWait.current = null;
    sfx.playClick();
    done?.(picks);
  }, []);

  const finishZvratene = useCallback((picks: number[]) => {
    const done = zvrateneWait.current;
    zvrateneWait.current = null;
    sfx.playClick();
    done?.(picks);
  }, []);

  /**
   * ZVRÁTENÉ KARTY: TALENT SHOW (4th Cashback minigame):
   * 3 snappy stand-up rounds against Vedúcko, Peter Marcipán & Lekárnik DR. MAX BET.
   * Deterministic from saved seed + player's 3 white-card picks (zpicks), zero win cap.
   */
  const runZvratene = useCallback(
    async (pend: PendingBonus, seed: number) => {
      const betNow = pend.bet > 0 ? pend.bet : BETS[betIndexRef.current];
      const gold = pend.gold && !roundEscrowRef.current ? pend.gold : null;
      const show = dealZvrateneShow(createRng(seed), { gold: Boolean(gold), bags: zvrateneSessionBags() });
      const regShow = gold ? dealZvrateneShow(createRng(seed), { gold: false, bags: replayBags(show) }) : show;
      const pickMod = pickModRef.current;
      pickModRef.current = null;
      const settle = (picks: readonly number[]) => {
        const outcome = resolveZvrateneShow(show, picks);
        const regX = gold ? resolveZvrateneShow(regShow, picks).totalX : outcome.totalX;
        const cb = applyCashback(
          gold ? goldCash(outcome.totalX, regX, betNow, gold.stake) : +(outcome.totalX * betNow).toFixed(2),
          barCashbackRef.current,
        );
        const cash0 = cb.gross;
        const paid = applyMod(cash0, pickMod, "pick");
        let cash = paid.net;
        if (cash > 0 && liveBonusWinMultiplier() > 1) cash = +(cash * liveBonusWinMultiplier()).toFixed(2);
        const taxKind = Math.abs(cash - cash0) >= 0.01 && pickMod?.kind === "danUrad" ? ("danUrad" as const) : null;
        return { outcome, regX, cash0, cash, taxKind, cb };
      };
      const picks0 = pend.zpicks ?? [];
      if (gold) setGoldRun({ mode: "zvratene", bet: betNow, stake: gold.stake });
      setPhase("pick");
      setTopLine("ZVRÁTENÉ KARTY · TALENT SHOW");
      setMessage("Postav sa k mikrofónu!");
      sfx.duckMusic(0.35);
      const onPicks = (picks: number[]) => {
        const cur = bonusPendingRef.current;
        if (!cur || cur.mode !== "zvratene") return;
        bonusPendingRef.current = { ...cur, zpicks: picks.slice(0, ZVRATENE_ROUNDS) };
        persistNow();
      };
      const spendHint = (cost: number): boolean => {
        if (!Number.isFinite(cost) || cost <= 0) return true;
        if (balanceRef.current + 1e-6 < cost) return false;
        balanceRef.current = +Math.max(0, balanceRef.current - cost).toFixed(2);
        setBalance(balanceRef.current);
        persistNow();
        return true;
      };
      setZvratene({
        show,
        settle: (picks) => {
          const r = settle(picks);
          return { gross: r.cash0, net: r.cash, tax: r.taxKind };
        },
        picks0,
        onPicks,
        spendHint,
        bet: betNow,
        gold: Boolean(gold),
        key: Date.now(),
      });
      noteStat({ t: "zvrateneStart" });
      const picks = await new Promise<number[]>((resolve) => {
        zvrateneWait.current = resolve;
      });
      const settledZ = settle(picks);
      const { outcome, regX, cash0, cb } = settledZ;
      let cash = settledZ.cash;
      if (cash > 0 && liveBonusWinMultiplier() > 1) { customBoostFired("bonus"); flashManager("bonusy", "prednosta"); }
      bonusPendingRef.current = null;
      spendCashback(cb);
      if (cash > 0) {
        setBalance((b) => +(b + cash).toFixed(2));
        pickTopUp(cash);
        bumpToday(0, suchoCash(cash, barSuchoRef.current).net, pickHow("zvratene", Boolean(gold)), betNow, null);
        noteHeat(cash, betNow);
        setDisplayWin(cash);
        setSpinWin(cash);
        setBestWin((w) => Math.max(w, cash));
        setSpinTape((t) => [{ label: "ZVRÁTENÉ", amount: formatMoney(cash) }, ...t].slice(0, 8));
        roundCashRef.current = +(roundCashRef.current + cash).toFixed(2);
        sfx.playPayout();
        noteResult(true);
      } else {
        noteResult(false);
      }
      persistNow();
      if (hasKontraDrop(outcome.kontraDrops)) {
        playDrop(outcome.kontraDrops);
        pushDeckDrop({ parts: outcome.kontraDrops.parts, tokens: outcome.kontraDrops.tokens, source: "zvratene" });
      }
      noteStat({
        t: "zvratene",
        cash,
        hits: outcome.hits,
        moodHits: outcome.moodHits,
        goldenBuzzer: outcome.goldenBuzzer,
      });
      if (cash > 0 && Math.abs(cash - cash0) >= 0.01 && pickMod) {
        setTaxKey((k) => k + 1);
        setTaxFly({ kind: pickMod.kind, gross: cash0, net: cash, delta: +(cash - cash0).toFixed(2) });
      }
      setZvratene(null);
      setGoldRun(null);
      sfx.duckMusic(1);
      setTopLine(outcome.goldenBuzzer ? "ZLATÝ BZUČIAK · ZVRÁTENÉ KARTY" : "ZVRÁTENÉ KARTY");
      setMessage(cash > 0 ? `Výhra ${formatMoney(cash)}` : "Koniec vystúpenia");
      settleJob({
        win: cash > 0,
        dead: false,
        tumbles: 0,
        live: false,
        ticket: null,
        pdf: false,
        signal: 0,
        clusters: 0,
        orbs: false,
        spun: false,
        bonus: {
          mode: "zvratene",
          x: outcome.totalX,
          safes: outcome.goldenBuzzer ? Math.max(outcome.moodHits, 3) : outcome.moodHits,
          cleared: outcome.goldenBuzzer,
          canSum: 0,
          rounds: outcome.hits,
        },
      });
      if (gold) {
        const k = Math.min(betNow, gold.stake) / betNow;
        await showGoldResult({
          mode: "zvratene",
          x: outcome.totalX,
          cash,
          regular: +(regX * betNow * k * cb.mul).toFixed(2),
          bet: betNow,
          stake: gold.stake,
          day: gold.day,
        });
      }
    },
    [noteResult, noteHeat, noteStat, persistNow, settleJob, bumpToday, showGoldResult, spendCashback, pickTopUp],
  );

  /**
   * KOLESO NEŠŤASTIA: the wheel path is fixed by playKoleso(createRng(seed)) with the seed saved with the pending
   * bar; the player chooses each letter out of 3 (VYBERÁM) and the choices are saved with it too (kpicks), so a
   * reload replays the same run with the same choices. The pay is settled from the final choices. Pays like
   * KONTROLA / Ž-BOX: applyMod(…, "pick"), board (bumpToday), HLÁSENIE, stats (koleso.*), spin
   * tape, feature tickets.
   */
  const runKoleso = useCallback(
    async (pend: PendingBonus, seed: number) => {
      const betNow = pend.bet > 0 ? pend.bet : BETS[betIndexRef.current];
      const rankId = tierRankRef.current;
      const gold = pend.gold && !roundEscrowRef.current ? pend.gold : null;
      const vip = kolesoVipOf(rankId);
      const replay = (picks: readonly (string | null)[]) =>
        gold ? playKoleso(createRng(seed), { vip, gain: ZLATE_VYSEKY_G, gold: true, picks }) : playKoleso(createRng(seed), { vip, picks });
      const pickMod = pickModRef.current;
      pickModRef.current = null;
      /** Pure: the same choices always settle the same cash (overlay preview and the real pay below). */
      const settle = (picks: readonly (string | null)[]) => {
        const play = replay(picks);
        // Same seed, same choices, same wheel path without gold: what this bonus pays normally.
        const regX = gold ? playKoleso(createRng(seed), { vip, picks }).totalX : play.totalX;
        const cb = applyCashback(gold ? goldCash(play.totalX, regX, betNow, gold.stake) : +(play.totalX * betNow).toFixed(2), barCashbackRef.current);
        const cash0 = cb.gross;
        const paid = applyMod(cash0, pickMod, "pick");
        let cash = paid.net;
        if (cash > 0 && liveBonusWinMultiplier() > 1) cash = +(cash * liveBonusWinMultiplier()).toFixed(2);
        const taxKind = Math.abs(cash - cash0) >= 0.01 && pickMod?.kind === "danUrad" ? ("danUrad" as const) : null;
        return { play, regX, cash0, cash, taxKind, cb };
      };
      const picks0 = pend.kpicks ?? [];
      if (gold) setGoldRun({ mode: "koleso", bet: betNow, stake: gold.stake });
      setPhase("pick");
      setTopLine("KOLESO NEŠŤASTIA");
      setMessage("Točíme!");
      sfx.duckMusic(0.35);
      const onPicks = (picks: (string | null)[]) => {
        const cur = bonusPendingRef.current;
        if (!cur || cur.mode !== "koleso") return;
        bonusPendingRef.current = { ...cur, kpicks: picks.slice(0, 16) };
        persistNow();
      };
      setKoleso({
        play: replay(picks0),
        replay,
        settle: (picks) => {
          const r = settle(picks);
          return { gross: r.cash0, net: r.cash, tax: r.taxKind };
        },
        picks0,
        onPicks,
        bet: betNow,
        key: Date.now(),
      });
      noteStat({ t: "kolesoStart" });
      const picks = await new Promise<(string | null)[]>((resolve) => {
        kolesoWait.current = resolve;
      });
      const settledK = settle(picks);
      const { play, regX, cash0, cb } = settledK;
      let cash = settledK.cash;
      if (cash > 0 && liveBonusWinMultiplier() > 1) { customBoostFired("bonus"); flashManager("bonusy", "prednosta"); }
      bonusPendingRef.current = null;
      spendCashback(cb);
      if (cash > 0) {
        setBalance((b) => +(b + cash).toFixed(2));
        pickTopUp(cash);
        // Board / desk: KOLESO is real credit like KONTROLA / Ž-BOX; counted once here.
        bumpToday(0, suchoCash(cash, barSuchoRef.current).net, pickHow("koleso", Boolean(gold)), betNow, null);
        noteHeat(cash, betNow);
        setDisplayWin(cash);
        setSpinWin(cash);
        setBestWin((w) => Math.max(w, cash));
        setSpinTape((t) => [{ label: "KOLESO", amount: formatMoney(cash) }, ...t].slice(0, 8));
        roundCashRef.current = +(roundCashRef.current + cash).toFixed(2);
        sfx.playPayout();
        noteResult(true);
      } else {
        noteResult(false);
      }
      persistNow();
      if (hasKontraDrop(play.kontraDrops)) {
        playDrop(play.kontraDrops);
        pushDeckDrop({ parts: play.kontraDrops.parts, tokens: play.kontraDrops.tokens, source: "koleso" });
      }
      setKoleso(null);
      sfx.duckMusic(1);
      setPhase("idle");
      setTopLine("SYMBOLY PLATIA KDEKOĽVEK NA OBRAZOVKE");
      setMessage(play.solved ? `TAJNIČKA VYLÚŠTENÁ · ${formatMoney(cash)}` : `KOLESO ${formatMoney(cash)}`);
      const letters = play.steps.reduce((n, st) => n + st.hits, 0);
      noteStat({
        t: "koleso",
        cash,
        solved: play.solved,
        spins: play.steps.length,
        letters,
        bankrot: play.steps.filter((st) => st.kind === "bankrot").length,
        capped: play.capped,
      });
      // Feature tickets (bonus bar): one event per finished bar bonus; it spends no spin.
      settleJob({
        win: cash > 0,
        dead: false,
        tumbles: 0,
        live: false,
        ticket: null,
        pdf: false,
        signal: 0,
        clusters: 0,
        orbs: false,
        spun: false,
        bonus: { mode: "koleso", x: play.totalX, safes: letters, cleared: play.solved, canSum: 0, rounds: play.steps.length },
      });
      if (gold) {
        const k = cash0 > 0 ? cash / cash0 : 1;
        await showGoldResult({ mode: "koleso", x: play.totalX, cash, regular: +(regX * betNow * k * cb.mul).toFixed(2), bet: betNow, stake: gold.stake, day: gold.day });
      }
    },
    [noteResult, noteHeat, noteStat, persistNow, settleJob, bumpToday, showGoldResult, spendCashback, pickTopUp],
  );

  /**
   * SUCHO cut of a bar bonus that was filled during SUCHO (lib/slot/sucho-rtp): the bonus showed its normal pay,
   * now the red SUCHO chip takes won × (1 − multiplier) back and the meter glides to the credited amount.
   */
  const cutSucho = useCallback(
    async (won: number, mul: number) => {
      const { net, delta } = suchoCash(won, mul);
      if (delta > -0.01) return;
      setBalance((b) => +Math.max(0, b + delta).toFixed(2));
      roundCashRef.current = +(roundCashRef.current + delta).toFixed(2);
      setDisplayWin(won);
      setSpinWin(won);
      await wait(380);
      setTaxKey((k) => k + 1);
      setTaxFly({ kind: "sucho", gross: won, net, delta });
      setDisplayWin(net);
      setSpinWin(net);
      setSpinTape((t) => [{ label: "SUCHO", amount: `−${formatMoney(Math.abs(delta))}` }, ...t].slice(0, 8));
      persistNow();
      await wait(900);
    },
    [persistNow],
  );
  // runBonus reads it through a ref, so its dependency list stays as it was.
  const cutSuchoRef = useRef(cutSucho);
  cutSuchoRef.current = cutSucho;

  /**
   * The filled bar: show the drawn mode on the strip, then play it. KONTROLA clears the pending mode when it
   * starts (as before: a reload mid-KONTROLA would deal a new map, so it is spent). Ž-BOX and KOLESO keep it
   * until they pay, together with the seed, so a reload replays the same run.
   */
  const runBonus = useCallback(async () => {
    const pend = bonusPendingRef.current ?? {
      mode: "kontrola" as BonusModeId,
      bet: BETS[betIndexRef.current],
      mod: null,
      modLeft: 0,
      at: Date.now(),
    };
    if (!pickModRef.current && pend.mod && pend.modLeft > 0) pickModRef.current = { kind: pend.mod, left: pend.modLeft };
    // KOLESO is played by hand (the letter choice): autospin stops here for good, like a feature trigger in most
    // slots, instead of handing the letters to Jožo (Martin, 11. 10.). KONTROLA waits for taps anyway and Ž-BOX has
    // nothing to choose, so they keep the queue and autospin continues after them as before.
    if ((pend.mode === "koleso" || pend.mode === "zvratene") && (autoRef.current || autoHoldRef.current || autoLeftRef.current > 0)) killAuto(pend.mode === "zvratene" ? "AUTO STOP · ZVRÁTENÉ" : "AUTO STOP · KOLESO");
    sfx.stopSpin();
    // CASHBACK BONUS: only a natural bar bonus (this path) outside a duel, while Spektrum runs (NEKONEČNO).
    barCashbackRef.current = cashbackMulFor({
      stored: spectrumRef.current.cashback,
      rankId: tierRankRef.current,
      enabled: spectrumOnRef.current,
      duel: roundEscrowRef.current || Boolean(duelRef.current),
      natural: true,
    });
    const cbShow = barCashbackRef.current > 1 ? cashbackLabel(barCashbackRef.current - 1) : undefined;
    setModeStrip({ mode: pend.mode, key: Date.now(), gold: !!pend.gold && !roundEscrowRef.current, ...(cbShow ? { cashback: cbShow } : {}) });
    await new Promise<void>((resolve) => {
      stripWait.current = resolve;
    });
    setModeStrip(null);
    noteStat({ t: "barMode", mode: pend.mode });
    if (pend.gold && roundEscrowRef.current) {
      // Gold cannot play in a duel round: it is not spent, the golden SIM stays charged.
      zlatyRef.current = abortGold(zlatyRef.current, pend.gold.day);
      setZlaty(zlatyRef.current);
    }
    if (pend.gold && !roundEscrowRef.current) {
      setGoldTeaser(false);
      setGoldReveal({ mode: pend.mode, key: Date.now() });
      await new Promise<void>((resolve) => {
        goldRevealWait.current = resolve;
      });
      setGoldReveal(null);
    }
    // SUCHO: the bonus plays and pays as usual (heat bar, tickets, gold), then SUCHO takes its cut of the credit.
    const suchoMul = !roundEscrowRef.current && pend.sucho && pend.sucho < 1 ? pend.sucho : 1;
    barSuchoRef.current = suchoMul;
    const paidBefore = roundCashRef.current;
    if (pend.mode === "zbox" || pend.mode === "koleso" || pend.mode === "zvratene") {
      const seed = pend.seed ?? Math.floor(Math.random() * 0x100000000);
      bonusPendingRef.current = { ...pend, seed };
      persistNow();
      if (pend.mode === "koleso") await runKoleso(bonusPendingRef.current, seed);
      else if (pend.mode === "zvratene") await runZvratene(bonusPendingRef.current, seed);
      else await runZbox(bonusPendingRef.current, seed);
    } else {
      bonusPendingRef.current = null;
      persistNow();
      await runPick(pend.gold ?? null);
    }
    barSuchoRef.current = 1;
    barCashbackRef.current = 1;
    if (suchoMul < 1) await cutSuchoRef.current(+(roundCashRef.current - paidBefore).toFixed(2), suchoMul);
  }, [runPick, runZbox, runKoleso, runZvratene, noteStat, persistNow, killAuto, grantDrop]);

  const runSequence = useCallback(
    async (opts?: { buy?: boolean; free?: boolean }): Promise<"fs" | "ok" | "max" | "pick" | "skip"> => {
      const currentBet = BETS[betIndexRef.current];
      const perk = perkOf(tierRankRef.current);
      const currentStake = anteRef.current ? +(currentBet * perk.anteMul).toFixed(2) : currentBet;
      const isFree = !!opts?.free;
      const chasing =
        !isFree && !opts?.buy && !duelRef.current && (chaseRef.current != null || armChase(currentStake));
      if (!isFree) lastChasingRef.current = Boolean(chasing);
      let cost = opts?.buy ? +(currentBet * buyXOf(perk.id)).toFixed(2) : isFree ? 0 : currentStake;
      if (chasing) cost = +(currentStake * ZASAH.COST_X).toFixed(2);
      // VERSUS: za točenia sa počas súboja neplatí. Platí sa len vstup 20× stávka.
      if (duelRef.current && duelRef.current.phase === "play") cost = 0;
      const specLive =
        spectrumOnRef.current &&
        !isFree &&
        !chasing &&
        !opts?.buy &&
        !duelRef.current &&
        !roundEscrowRef.current;

      if (!isFree && balanceRef.current < cost) {
        skipDuelTick.current = true;
        setMessage("Nedostatok kreditu — doplň demo zostatok");
        noteStat({ t: "ui", what: "skipCredit" });
        return "skip";
      }
      skipDuelTick.current = false;
      if (!isFree && !opts?.buy && !chasing && !duelRef.current && !roundEscrowRef.current) maybeVeducko();
      if (chasing) sfx.startChaseBed();
      if (chasing && chaseRef.current && (!chaseRef.current.fsSym || (chaseRef.current.spin === 0 && !chaseRef.current.target))) {
        // FS takes its symbol once per chase. A save from before this rule draws one on the next spin.
        const live = chaseRef.current;
        const fsSym = live.fsSym ?? rollFsSymbol(Math.random);
        const drawn: ChaseState = { ...live, fsSym, target: live.target === fsSym ? null : live.target };
        chaseRef.current = drawn;
        setChase(drawn);
        sfx.playStrike();
        setTopLine(fsSym === "scatter" ? "FINANČNÁ SPRÁVA · BONUS ZABLOKOVANÝ" : `FINANČNÁ SPRÁVA SLEDUJE · ${fsSymName(fsSym)}`);
        await showFsReveal(fsSym, 14000);
      }
      const scatterBlocked = chasing && chaseRef.current?.fsSym === "scatter";
      // DAŇOVÁ KOBRA: symbol Finančnej správy z chytenia vypláca celé obdobie 0 € (nie v ZÁSAHU ani v duele).
      const cobraSym = zeroPaySym(
        modRef.current,
        roundModScope({ chasing: Boolean(chasing), duel: Boolean(roundEscrowRef.current), free: isFree, buy: Boolean(opts?.buy) }),
      );
      let cobraShown = false;
      setHackWindows([]);
      setActiveWindow(-1);
      setWindowPhase("reveal");

      setWinMask(null);
      if (!isFree) {
        setSpinWin(0);
        setBaseWin(0);
      }
      setSeqMult(0);
      setLockPart(0);
      setLockFire(null);
      setClusterPay(null);
      setPayHint(null);
      setWinLog([]);
      setExpiredUids([]);
      setActivatingMult(false);
      setStruckUids([]);
      setSpecMark(null);
      setSpecTip(null);
      let spinPaint: PaintPlan | null = null;
      if (specLive) {
        const pday = braDay(serverNow());
        syncSpectrumDay(spectrumRef.current, playerIdRef.current || "hrac", pday);
        spinPaint = paintPlan(spectrumRef.current, playerIdRef.current || "hrac", pday);
      }
      setSpecPaint(spinPaint);
      // 4KA TV KONTRABAND NOSIČ: an uncoloured can that lands in the bonus may carry a Kontraband piece
      // (own Math.random stream, so the spin math and its rng are untouched). Never in VERSUS.
      const kontraMark = (g: Cell[][], drops: { r: number; c: number }[]): Cell[][] => {
        const active = Boolean((isFree || inFsRef.current) && !(duelRef.current && duelRef.current.phase !== "done"));
        if (roundHpRef.current && !(isFree || inFsRef.current)) return markHealCans(g, drops, Math.random, duelRef.current?.seats[hpSpinSeatRef.current]?.maxHp ?? 0);
        return markKontraCans(g, drops, Math.random, active, (cell) => (spinPaint ? paintCan(spinPaint, cell.uid) != null : false)).grid;
      };
      const paintedOf = (cells: { r: number; c: number }[], g: Cell[][]): number[] => {
        if (!spinPaint) return [];
        const out: number[] = [];
        for (const d of cells) {
          const cell = g[d.r]?.[d.c];
          if (!cell || cell.kind !== "mult") continue;
          const col = paintCan(spinPaint, cell.uid);
          if (col != null) out.push(col);
        }
        return out;
      };
      setStrike(null);
      setFlies([]);
      setWinTier(0);
      extraFsRef.current = 0;
      abort.current.skip = false;
      setReelFast(false);
      if (!isFree) featureXRef.current = 0;

      // SUCHO (lib/slot/sucho-rtp): decided before this spin moves the counter. Free spins keep the multiplier
      // their 4KA TV was locked to; a duel round never has one.
      const suchoMul = roundEscrowRef.current
        ? 1
        : isFree
          ? fsSessionRef.current.sucho || 1
          : suchoMulNowRef.current(opts?.buy ? "buy" : anteRef.current ? "ante" : "base");
      if (!isFree) lastSuchoMulRef.current = suchoMul;
      if (cost > 0) {
        setBalance((b) => +(b - cost).toFixed(2));
        spinsSinceReloadRef.current += 1;
        if (spinsSinceReloadRef.current >= RELOAD_STABILIZE && reloadStreakRef.current > 0) {
          reloadStreakRef.current = 0;
          setReloadStreak(0);
        }
      }

      const poolP: Promise<{ ticket?: TierId | null } | null> = isFree
        ? pendingLiveTicketRef.current
          ? Promise.resolve(null)
          : feedPool({ stake: 0, eligible: false, skip: true })
        : cost > 0
          ? feedPool({
              stake: cost,
              eligible: isEligibleBet(currentBet) || !!opts?.buy,
              skip: true,
            })
          : Promise.resolve(null);

      const spunAt = performance.now();
      reelSfxRef.current?.done();
      reelSfxRef.current = null;
      setStoppedCols(0);
      setAnticipate(false);
      setHoldGrid(cloneGrid(gridRef.current));
      // Dev layout tests pass ?spinSeed= so the strips and the grid share one stream.
      const scripted = scriptedSpinRng();
      const spinRng = scripted ?? createRng();
      setSpinStrips(Array.from({ length: 6 }, () => makeSpinStrip(spinRng, isFree)));
      setPhase("spinning");
      setSpinPace("full");
      setCam(null);
      setTopLine("");
      setMessage("TOČÍ SA...");
      sfx.unlockAudio();
      sfx.startSpin();
      sfx.duckMusic(0.42);

      await afterPaint();
      const STOPS: readonly number[] = SPIN_STOPS;
      // The shared jackpot RPC must not hold the reels: wait for it only until the first reel would stop anyway.
      // A ticket that arrives later is not lost; the server keeps it pending and returns it on the next spin.
      const pot = await settleWithin(poolP, Math.max(POOL_WAIT_MIN_MS, dur(STOPS[0]) - (performance.now() - spunAt)));
      const spunTicket = pot?.ticket ?? null;

      const rng = scripted ?? createRng();
      let next = opts?.buy
        ? generateBuyGrid(rng)
        : generateGrid(rng, opts?.free ? false : anteRef.current, !!opts?.free);
      if (import.meta.env.DEV) {
        // Len vývoj: window.__devCluster = payId položí 9 kusov toho symbolu na plochu.
        const dev = (window as unknown as { __devCluster?: PayId }).__devCluster;
        if (dev) next = next.map((row, r) => row.map((c, i) => ((r * 6 + i) % 3 === 0 && r * 6 + i < 27 ? { uid: c.uid, kind: "pay" as const, payId: dev } : c)));
      }
      // Len vývoj: window.__devMagda = { hit, color, hold } vynúti zlú plechovku a premenu alebo neúspech Magdy.
      const devMagda = import.meta.env.DEV && specLive ? (window as unknown as { __devMagda?: { hit: boolean; color: number; hold?: number } }).__devMagda : undefined;
      if (devMagda && spinPaint) {
        const ids = PAY_SYMBOLS.map((p) => p.id);
        let uid = nextUid();
        while (paintCan(spinPaint, uid) !== devMagda.color) uid = nextUid();
        next = next.map((row, r) => row.map((_, c) => (r === 4 && c === 2
          ? { uid, kind: "mult" as const, mult: 10 }
          : { uid: nextUid(), kind: "pay" as const, payId: r < 2 && c < 5 ? ids[0]! : ids[1 + ((r * 6 + c) % (ids.length - 1))]! })));
        spectrumRef.current.lit = spectrumRef.current.lit.map(() => 0);
        spectrumRef.current.echo = spectrumRef.current.echo.map(() => 0);
        spectrumRef.current.lock = null;
        spectrumRef.current.carry = 0;
        spectrumRef.current.mirror = 0;
      }
      // ZÁSAH sticky: EVIDENCE targets and FS cells held after an all-miss spin stay on their spots.
      if (chasing && chaseRef.current?.sticky?.length) next = applySticky(next, chaseRef.current.sticky, nextUid);
      if (spunTicket) next = plantTicket(next, spunTicket, rng);

      const already = performance.now() - spunAt;
      await wait(dur(Math.max(0, STOPS[0] - already)), abort.current);
      if (chasing && chaseRef.current && !chaseRef.current.target) {
        const aimed = { ...chaseRef.current, target: rollTarget(Math.random, chaseRef.current.fsSym) };
        chaseRef.current = aimed;
        setChase(aimed);
      }
      {
        // Scatter land sounds follow the reels as the grid shows them stopping (onReelSettled), not this loop.
        let done = () => {};
        const settled = new Promise<void>((resolve) => {
          done = resolve;
        });
        reelSfxRef.current = { id: ++reelSfxSeq.current, tracker: new ReelScatterTracker(next), settled, done };
      }
      setGrid(next);
      setPhase("landing");
      setStoppedCols(1);
      setMessage("");
      sfx.setSpinEnergy(5 / 6);
      sfx.playLand(0);

      let landedScatters = next.reduce((n, row) => n + (row[0].kind === "scatter" ? 1 : 0), 0);

      let pendingFs = false;
      let pendingPick = false;
      /** Sound slot of this spin's anticipation (one per spin, base only); null = no tease sound. */
      let antiPlayed: AntiCue | null = null;
      let pityAdd = 0;
      let tMark = STOPS[0];
      for (let c = 1; c < 6; c++) {
        const inBonus = isFree || inFsRef.current;
        if (landedScatters >= 2 && !scatterBlocked) {
          setAnticipate(true);
          setReelFast(true);
          if (!inBonus) {
            sfx.setSpinEnergy(0.08);
            if (!antiPlayed) {
              antiPlayed = antiCue(antiStreakRef.current);
              sfx.startAnticipate(antiPlayed);
            }
          }
        }
        const tease = scatterBlocked ? 0 : landedScatters >= 3 ? 900 : landedScatters >= 2 ? 720 : 0;
        await wait(dur(STOPS[c] - tMark) + tease, abort.current);
        tMark = STOPS[c];
        setStoppedCols(c + 1);
        sfx.setSpinEnergy(landedScatters >= 2 && !scatterBlocked && !(isFree || inFsRef.current) ? 0.08 : 1 - (c + 1) / 6);
        sfx.playLand(c);
        const colN = next.reduce((n, row) => n + (row[c].kind === "scatter" ? 1 : 0), 0);
        if (colN > 0) landedScatters += colN;
      }
      sfx.stopSpin();
      setSpinPace(null);
      setStoppedCols(6);
      await wait(dur(90));
      sfx.stopAnticipate();
      sfx.duckMusic(1);
      setAnticipate(false);
      setHoldGrid(null);
      setSpinStrips(null);
      setReelFast(false);
      abort.current.skip = false;

      let board = next;
      // NEVÝHERNÝ goal: non-winning pieces per symbol, a NEVÝHERNÝ goal can be either OTRS goal (payId or payIdB).
      // The reel stop counts its non-winning pieces; every tumble refill adds only the newly dropped pieces
      // that did not win in that step (tracked by cell uid, so pieces that stayed or fell never count twice).
      const missT = missTally();
      const canSpin = ++canSpinSeq;
      // UPOMIENKA 4KA TV PLECHOVKY: a ZÁSAH armed by a good yellow can drops cans at the free-spin rate.
      const yellowDrops = Boolean(chasing && spectrumOnRef.current && spectrumRef.current.yellowChase === 1);
      const healMode = roundHpRef.current && !(isFree || inFsRef.current);
      const hpBudget = newSpinBudget();
      const hpPower = healMode ? deckSlotPower(getDeck()) : undefined;
      const landDrop = healMode ? healDropCount(rng) : zeusDropCount(rng, isFree || inFsRef.current || yellowDrops, false);
      const inDuel = Boolean(duelRef.current && duelRef.current.phase !== "done");
      const bonusCan = !inDuel && perk.orbBonus > 0 && rng() < 0.2 ? perk.orbBonus : 0;
      const landN = landDrop > 0 && !devMagda ? landDrop + bonusCan : 0;
      if (landN > 0) {
        setPhase("mult");
        setThrowBolt(true);
        playCanCue("land");
        setTopLine(healMode ? "LIEČENIE" : "RAMPA PÚŠŤA NÁSOBIČE");
        const dropped = zeusDrop(board, rng, landN, isFree || inFsRef.current);
        board = kontraMark(dropped.grid, dropped.drops);
        setGrid(cloneGrid(board));
        const landCols = paintedOf(dropped.drops, board);
        if (landCols.length) window.setTimeout(() => sfx.playSpekLand(landCols.length), canLandDelay(reducedMotion()));
        await wait(dur(480), abort.current);
        setThrowBolt(false);
      }

      const fillAnte = opts?.buy || opts?.free ? false : anteRef.current;
      let sequenceX = 0;
      let scatterPeak = countScatters(next);
      let scatterPayLocked = 0;
      let retriggered = false;
      let fsAnnounced = false;
      let tumbleN = 0;
      let pdfHit = false;
      let clusterCount = 0;
      const payHits = new Set<PayId>();
      const tally = emptyTally();
      const fsNow = isFree || inFsRef.current;
      if (!fsNow && !scatterBlocked && scatterPeak >= FS_TRIGGER_SCATTERS) pendingFs = true;
      const DEAD = ["RAMPA STOJÍ", "VALCE SPALI", "NIČ. ZNOVA.", "POKUTA BEZ LÍSTKA", "ZÓNA TICHÁ"];

      for (;;) {
        setPhase("eval");
        const ev = withZeroPay(scatterBlocked ? withoutScatterPay(evaluate(board)) : evaluate(board), cobraSym);
        if (ev.zeroed.length && !cobraShown) {
          // 0 € aktivované: Finančná správa sa zablysne na miestach toho symbolu (shine overlay).
          cobraShown = true;
          flashTaxZero(ev.zeroed, cobraSym);
          await wait(dur(700), abort.current);
        }
        missT.note(board, ev.winMask);
        if (duelRef.current && isHpDuel(duelRef.current) && duelRef.current.phase === "play" && !duelRef.current.hpPending && !fsNow) {
          const curHpDuel = duelRef.current;
          const who = hpSpinSeatRef.current;
          const baseMeters = hpWorkMetersRef.current ?? hpSpinBaseMeters(curHpDuel, who);
          const dmgMul = liveVersusDamageMultiplier();
          const whoSeat = curHpDuel.seats[who];
          const oppIdx = who === 0 ? 1 : 0;
          const oppSeatInfo = curHpDuel.seats[oppIdx];
          const vsPassives = liveVersusManagerPassives();
          const myDeckPow = deckPower(getDeck());
          const hpStep = combatStep(hpBudget, baseMeters, board, ev.wins, currentBet, hpPower, dmgMul, {
            deckPower: myDeckPow,
            opponentDeckPower: oppSeatInfo?.deckPower ?? myDeckPow,
            attackerHp: whoSeat?.hp,
            attackerMaxHp: whoSeat?.maxHp,
            passives: vsPassives,
            isFirstHitInSpin: hpSpinStepsRef.current.length === 0,
          });
          if (hpStep.damage > 0 && (hpStep.managerFlash || dmgMul > 1)) {
            flashManager("versus", hpStep.managerFlash || liveRoleCharacter("versus"));
          }
          hpWorkMetersRef.current = hpStep.meters;
          hpSpinStepsRef.current = [...hpSpinStepsRef.current, hpStep.step];
          let updatedDuel = curHpDuel;
          if (hpSpinLiveRef.current) {
            updatedDuel = applyHpBoardStep(curHpDuel, hpStep.meters, hpStep.damage, who, hpStep.step);
            duelRef.current = updatedDuel;
            setDuel(updatedDuel);
          }
          if (hpStep.healPct > 0) {
            const me = curHpDuel.seats[who];
            const gain = healHp(me?.maxHp ?? 0, hpStep.healPct);
            const got = hpSpinLiveRef.current ? (updatedDuel.seats[who]?.hp ?? 0) - (me?.hp ?? 0) : gain;
            emitVersusFx({ kind: "heal", hp: got > 0 ? got : gain, pct: hpStep.healPct, best: Math.max(...hpStep.heals), queued: !hpSpinLiveRef.current, full: hpSpinLiveRef.current && (me?.hp ?? 0) >= (me?.maxHp ?? 0) });
            sfx.playWin("spark");
          }
          if (hpStep.added.some((n) => n > 0)) {
            setHpMetersAdded(hpStep.added);
            if (hpAddedTimer.current != null) window.clearTimeout(hpAddedTimer.current);
            hpAddedTimer.current = window.setTimeout(() => setHpMetersAdded(null), VERSUS_T.meters);
          }
          // Queued spins show their hit only when they become a turn.
          if (hpStep.toluen > 0) {
            sfx.playEvent("ev_versus_fx_poison", () => sfx.playCollect());
          }
          if (hpStep.damage > 0 && hpSpinLiveRef.current) {
            if ((curHpDuel.seats[who]?.fx?.doubleDmg ?? 0) > 0) {
              sfx.playEvent("ev_versus_fx_double", () => sfx.playThunder());
            }
            const oppSeat = curHpDuel.seats[who === 0 ? 1 : 0];
            if ((oppSeat?.fx?.reflectLeft ?? 0) > 0) {
              sfx.playEvent("ev_versus_fx_reflect", () => sfx.playZap());
            }
            const target = who === 0 ? 1 : 0;
            const targetSeat = updatedDuel.seats[target];
            const tHp = targetSeat?.hp ?? 0;
            const tMax = targetSeat?.maxHp ?? 1;
            const sev = hitSeverity(hpStep.damage, tMax, tHp);
            hpHitSeq.current += 1;
            showLiveHpHit({
              key: hpHitSeq.current,
              attacker: who,
              target,
              damage: hpStep.damage,
              severity: sev,
              hits: hpStep.hits.filter((h) => h.damage > 0),
              targetHpAfter: tHp,
              targetMaxHp: tMax,
              crit: hpStep.crit,
              lastBreath: hpStep.lastBreath,
              towed: Boolean(hpStep.towed),
              managerFlash: hpStep.managerFlash || undefined,
            });
            if (hpStep.crit) sfx.playEvent("ev_versus_crit", () => sfx.playThunder());
            else if (sev === "finish" || sev === "brutal" || sev === "heavy") sfx.playEvent("ev_versus_heavy", () => sfx.playThunder());
            else sfx.playEvent("ev_versus_hit", () => sfx.playWin("spark"));
            if (!reducedMotion()) {
              setShake(true);
              window.setTimeout(() => setShake(false), sev === "finish" || sev === "brutal" ? VERSUS_T.shakeBig : VERSUS_T.shake);
            }
          }
        }
        scatterPeak = Math.max(scatterPeak, ev.scatterCount);
        const cl = ev.wins.filter((w) => w.payId !== "scatter").length;
        clusterCount += cl;
        for (const w of ev.wins) {
          if (w.payId !== "scatter") payHits.add(w.payId);
        }
        notePays(tally, ev.wins);
        if (ev.wins.some((w) => w.payId === "pdf" && w.count >= 8)) pdfHit = true;

        if (ev.scatterCount > landedScatters) {
          // Sound already played when the drop landed (cascadeCue below); here only the shake.
          landedScatters = ev.scatterCount;
          if (ev.scatterCount >= 3) {
            setShake(true);
            window.setTimeout(() => setShake(false), 320);
          }
        }

        if (!fsNow && !scatterBlocked && scatterPeak >= FS_TRIGGER_SCATTERS) {
          pendingFs = true;
          setTopLine(`${scatterPeak}× 4KA TV`);
        } else if (fsNow && scatterPeak >= FS_RETRIGGER_SCATTERS && !retriggered) {
          retriggered = true;
          extraFsRef.current = FS_RETRIGGER;
          sfx.playEvent("ev_retrigger", () => sfx.playThunder());
          setShake(true);
          window.setTimeout(() => setShake(false), 520);
          setTopLine(`+${FS_RETRIGGER} 4KA TV`);
        }

        const sPay = scatterBlocked || cobraSym === "scatter" ? 0 : scatterPay(ev.scatterCount);
        const clusterX = ev.winX - sPay;
        const scatterDelta = Math.max(0, sPay - scatterPayLocked);
        scatterPayLocked = Math.max(scatterPayLocked, sPay);
        const winX = clusterX + scatterDelta;
        if (winX <= 0) break;

        const tumbleMask = ev.winMask.map((row, r) =>
          row.map((v, c) => {
            const k = board[r][c].kind;
            return k === "scatter" || k === "park" ? false : v;
          }),
        );
        const willPop = tumbleMask.some((row) => row.some(Boolean));

        setWinMask(ev.winMask);
        sequenceX += winX;
        const cashNow = +(sequenceX * currentBet).toFixed(2);
        setBaseWin(cashNow);
        const tier = sequenceX >= 50 ? 3 : sequenceX >= 20 ? 2 : sequenceX >= 5 ? 1 : 0;
        setWinTier(tier);

        const ranked = [...ev.wins].sort((a, b) => b.payX - a.payX);
        const main = ranked[0];
        if (main) {
          const rows = ranked.map((w) => {
            const src =
              chasing && w.payId === chaseRef.current?.fsSym
                ? FS_SYMBOL.src
                : w.payId === "scatter"
                  ? SCATTER.src
                  : equippedPaySrc(w.payId); // ikona vybavenej karty, rovnako ako jej názov
            const amt = formatMoney(+(w.payX * currentBet).toFixed(2));
            return { count: w.count, src, amount: amt, payX: w.payX, cells: w.cells };
          });
          const top = rows[0];
          if (!roundEscrowRef.current) {
            setPayHint({ count: top.count, src: top.src, amount: top.amount, name: payName(main.payId) });
            setWinLog((log) => [...log, ...rows.map(({ count, src, amount }) => ({ count, src, amount }))]);
            const avgR = main.cells.reduce((s, p) => s + p.r, 0) / main.cells.length;
            const avgC = main.cells.reduce((s, p) => s + p.c, 0) / main.cells.length;
            setClusterPay({
              x: ((avgC + 0.5) / 6) * 100,
              y: ((avgR + 0.5) / 5) * 100,
              amount: top.amount,
            });
          }
        }

        setPhase("win");
        await wait(dur(160), abort.current);

        const small = sequenceX * currentBet <= currentBet * 0.5;
        if (!roundEscrowRef.current) {
          setSpinWin(cashNow);
          if (!isFree) setDisplayWin(cashNow);
          setTopLine(`TUMBLE ${formatMoney(cashNow)}`);
        }
        await wait(dur(240), abort.current);
        if (pendingFs && !fsNow && !fsAnnounced) {
          fsAnnounced = true;
          sfx.playEvent("ev_fs_announce", () => sfx.playThunder());
        } else if (tier < 1) sfx.playCoin();
        else sfx.playWin(tier >= 2 ? "full" : "spark");
        await wait(dur(small ? 280 : 480), abort.current);
        await wait(dur(80), abort.current);

        if (!willPop) {
          setClusterPay(null);
          break;
        }

        setPhase("pop");
        setWinMask(tumbleMask);
        sfx.playPop();
        await wait(dur(240), abort.current);
        setGrid(punchHoles(board, tumbleMask));
        setWinMask(null);
        setClusterPay(null);
        setPayHint(null);
        await wait(dur(50), abort.current);
        const scattersBefore = countScatters(board);
        board = tumble(board, tumbleMask, rng, fillAnte, fsNow);
        const more = healMode ? healDropCount(rng) : zeusDropCount(rng, isFree || inFsRef.current || yellowDrops, true);
        const poisonOnTumble = Boolean(healMode && duelRef.current && hpSpinBaseFx(duelRef.current, hpSpinSeatRef.current).poisonLeft > 0);
        const toluenMore = poisonOnTumble ? toluenDropCount(rng) : 0;
        const inDuel = Boolean(duelRef.current && duelRef.current.phase !== "done");
        const bonusCan = !inDuel && perk.orbBonus > 0 && rng() < 0.2 ? perk.orbBonus : 0;
        const moreN = more > 0 && !devMagda ? more + bonusCan : 0;
        if (moreN > 0 || toluenMore > 0) {
          setThrowBolt(true);
          playCanCue("tumble");
          if (moreN > 0) {
            const dropped = zeusDrop(board, rng, moreN, isFree || inFsRef.current);
            board = kontraMark(dropped.grid, dropped.drops);
            const tumbleCols = paintedOf(dropped.drops, board);
            if (tumbleCols.length) window.setTimeout(() => sfx.playSpekLand(tumbleCols.length), canLandDelay(reducedMotion()));
          }
          if (toluenMore > 0) {
            const tDrop = zeusDrop(board, rng, toluenMore, false);
            board = markToluenCans(tDrop.grid, tDrop.drops);
            sfx.playEvent("ev_versus_fx_poison", () => sfx.playCollect());
          }
        }
        setPhase("tumble");
        sfx.playTumble(tumbleN);
        setGrid(cloneGrid(board));
        tumbleN += 1;
        await wait(280);
        // Refill drop (cell-drop, 280 ms) just landed: scatters that dropped in sound now.
        playLandCue(cascadeCue(scattersBefore, countScatters(board)));
        setThrowBolt(false);
        setGrid((g) =>
          g.map((row) => row.map((c) => (c.fall || c.gone ? { ...c, fall: 0, gone: false } : c))),
        );
        await wait(dur(80), abort.current);
      }

      if (!fsNow && !scatterBlocked && scatterPeak >= FS_TRIGGER_SCATTERS) pendingFs = true;
      if (pendingFs) triggerScatterRef.current = scatterPeak;
      // Third scatter: the board has settled (all reels stopped, no more tumbles) with exactly 3 scatters.
      // Waits for the last reel to stop on screen, so it never runs ahead of the 3rd scatter's land sound.
      if (thirdScatterCue(countScatters(board))) {
        const live = reelSfxRef.current;
        const id = live?.id;
        const timeout = new Promise<void>((resolve) => window.setTimeout(resolve, SETTLE_TIMEOUT_MS));
        void Promise.race([live?.settled ?? Promise.resolve(), timeout]).then(() => {
          if (reelSfxRef.current?.id === id) sfx.playThirdScatter();
        });
      }
      // Anticipation 2/3 streak: every base spin that teased and gave no 4KA TV counts, any trigger resets.
      if (!fsNow) antiStreakRef.current = antiAfterSpin(antiStreakRef.current, { anticipated: antiPlayed != null, bonus: pendingFs });
      if (fsNow && scatterPeak >= FS_RETRIGGER_SCATTERS && !retriggered) {
        retriggered = true;
        extraFsRef.current = FS_RETRIGGER;
      }

      const miss = evaluate(board);
      if (sequenceX <= 0 && miss.nearMiss) {
        setTopLine(`${miss.nearMiss.count}/8 ${payName(miss.nearMiss.payId)}`);
        setMessage("SKORO");
        await wait(dur(180), abort.current);
      }

      // Pozícia zámku pred výpočtom Spektra (po ňom môže byť zámok už odpočítaný alebo skončený).
      const lockBefore = spectrumRef.current.lock ? { ...spectrumRef.current.lock } : null;
      let specFx: SpectrumFx | null = null;
      let ripSplit: ReturnType<typeof splitUlica> | null = null;
      // Vo VERSUS HP súboji plechovky len liečia a nič nenásobia.
      const boardOrbs = healMode ? [] : listOrbs(board);
      const boardOrbSum = boardOrbs.reduce((s, o) => s + o.mult, 0);
      if (specLive) {
        const basePaidX = sequenceX > 0 && boardOrbSum > 0 ? sequenceX * boardOrbSum : sequenceX;
        const day = braDay(serverNow());
        const side = createRng(hash32(`${playerIdRef.current}|${spectrumRef.current.n}|${day}|sp`));
        // Magda od vedľa: vlastný prúd, bez nej sa Spektrum nemení.
        const magdaRng = createRng(hash32(`${playerIdRef.current}|${spectrumRef.current.n}|${day}|magda`));
        const magdaChance = liveMagdaFlipChance();
        const cmSpec = customSpectrum(magdaChance, magdaRng);
        const specHooks = cmSpec.any
          ? (devMagda ? { forceFace: "bad" as const, rescue: () => devMagda.hit && cmSpec.force() } : { rescue: cmSpec.rescue })
          : devMagda && magdaChance > 0 ? { forceFace: "bad" as const, rescue: () => devMagda.hit } : magdaHooks(magdaChance, magdaRng);
        specFx = applySpectrum(
          spectrumRef.current,
          {
            sequenceX,
            orbSum: boardOrbSum,
            tumbles: tumbleN,
            orbs: boardOrbs.map((o) => ({ uid: o.uid, mult: o.mult })),
            hitMax: basePaidX >= MAX_WIN_X,
            basePaidX,
            colors: spinPaint ? boardOrbs.map((o) => paintCan(spinPaint!, o.uid)) : undefined,
            grid: board,
            fsTrigger: pendingFs && !fsNow,
            ante: fillAnte,
            zeroSym: cobraSym,
          },
          side,
          { day, playerId: playerIdRef.current || "hrac" },
          specHooks,
        );
        const flip = magdaFlip(specFx);
        const cmBy = flip?.after.flip ? customSpectrumFired(flip.after.flip.from, flip.after.flip.to, devMagda?.hold ?? (speedNow().turbo ? 320 : dur(MAGDA_BAD_MS))) : null;
        if (flip && cmBy) flip.after = { ...flip.after, flip: { ...flip.after.flip!, by: cmBy, quip: "" } };
        if (flip) {
          // Najprv zlá strana, potom ju Magda premení na kladnú.
          setSpecMark(flip.before);
          sfx.playSpekCombo("bad");
          await wait(devMagda?.hold ?? (speedNow().turbo ? 320 : dur(MAGDA_BAD_MS)), abort.current);
        }
        if (specFx.ulicaX > 0) {
          // The ripped-out win goes into the 1-FTTB pot to the cent: parked + paid cash = the whole spin win.
          ripSplit = splitUlica(specFx.paidX, specFx.ulicaX, currentBet);
          spectrumRef.current.pending = +((spectrumRef.current.pending + ripSplit.parked).toFixed(2));
        }
        if (specFx.mirrorX > 0) {
          const amount = +(specFx.mirrorX * currentBet).toFixed(2);
          const total = +(specFx.paidX * currentBet).toFixed(2);
          const id = (ripIdRef.current += 1);
          setMirrorFx({ id, amount, base: +(total - amount).toFixed(2), total, used: specFx.mirrorUsed });
          window.setTimeout(() => setMirrorFx((cur) => (cur?.id === id ? null : cur)), MIRROR_MS);
        }
        setSpecMark(flip ? flip.after : spectrumMark(specFx));
        if (flip && cmBy) setSpecLast({ name: cmBy, text: [`${flip.after.flip!.from} → ${flip.after.flip!.to}`, specFx.explain].filter(Boolean).join(" · "), good: true });
        else if (flip) setSpecLast({ name: MAGDA_NAME, text: [flip.summary, specFx.explain].filter(Boolean).join(" · "), good: true });
        else if (specFx.combo && specFx.explain) setSpecLast({ name: specFx.combo.name, text: specFx.explain, good: specFx.combo.good });
        else if (specFx.echo && specFx.explain) setSpecLast({ name: specFx.echo.text, text: specFx.explain, good: false });
        else if (specFx.mirrorUsed > 0 && specFx.explain) setSpecLast({ name: `ZRKADLO +${specFx.mirrorUsed}×`, text: specFx.explain, good: true });
        // SOLIDARITA bad: 4KA TV cannot start from this spin.
        if (specFx.blockBonus && pendingFs && !fsNow) {
          pendingFs = false;
          setTopLine("BONUS ZABLOKOVANÝ");
          setMessage("BLOK BONUSU");
        }
        // SOLIDARITA good: the ring around the can snaps into one symbol (already paid in specFx.paidX).
        const morph = specFx.morph;
        if (morph) {
          const swap = (g: Cell[][]) =>
            g.map((row, r) => row.map((cell, c) => (morph.cells.some((m) => m.r === r && m.c === c) ? { ...cell, payId: morph.payId as Cell["payId"] } : cell)));
          board = swap(board);
          setGrid((g) => swap(g));
        }
        if (specFx.tip) {
          const tip = specFx.tip;
          setSpecTip(tip);
          window.setTimeout(() => setSpecTip((cur) => (cur === tip ? null : cur)), 6000);
        }
        setSpecHud(spectrumHud(spectrumRef.current, true));
        setSpecRev(spectrumRef.current.n);
        // Chemistry beat: tags, beams and the combo banner land before the multiplier count.
        if (specFx.touched && specFx.cans.length + specFx.carryUsed > 0) {
          const combo = specFx.combo;
          sfx.playSpekCombo(combo ? combo.kind : specFx.tone === "bad" && !flip ? "bad" : "good");
          // A combo / ECHO / ZRKADLO banner carries a one-line explanation: keep it up long enough to read.
          const long = combo != null || specFx.echo != null || specFx.mirrorUsed > 0;
          await wait(devMagda?.hold ?? (flip && !long ? (speedNow().turbo ? 800 : dur(MAGDA_GOOD_MS)) : long ? (speedNow().turbo ? 900 : dur(2300)) : speedNow().turbo ? 220 : dur(560)), abort.current);
        }
        // REŤAZOVKA: the swapped board is evaluated again. A new 8+ cluster lights up, pays, pops and tumbles,
        // and the chain goes on until the board has no win (its win is already inside specFx.paidX).
        const chain = specFx.morphRun;
        if (chain && chain.frames.length) {
          await wait(dur(420), abort.current);
          let chainX = 0;
          for (const fr of chain.frames) {
            setPhase("win");
            setWinMask(fr.mask);
            chainX += fr.winX;
            const main = [...fr.wins].sort((a, b) => b.payX - a.payX)[0];
            if (main && main.payId !== "scatter") {
              setWinLog((log) => [...log, ...fr.wins.map((w) => ({ count: w.count, src: w.payId === "scatter" ? SCATTER.src : equippedPaySrc(w.payId as PayId), amount: formatMoney(+(w.payX * currentBet).toFixed(2)) }))]);
            }
            setTopLine("REŤAZOVKA" + (main && main.payId !== "scatter" ? " " + main.count + "×" : "") + " +" + formatMoney(+(chainX * currentBet).toFixed(2)));
            setSpinWin(+((sequenceX + chainX) * currentBet).toFixed(2));
            sfx.playEvent("ev_chain", () => sfx.playCoin());
            await wait(dur(fr.kind === "scatter" ? 520 : 620), abort.current);
            if (fr.kind === "scatter") {
              setWinMask(null);
              break;
            }
            setPhase("pop");
            sfx.playPop();
            await wait(dur(240), abort.current);
            setGrid(punchHoles(fr.before, fr.mask));
            setWinMask(null);
            setSpecMark((cur) => (cur ? { ...cur, morph: null } : cur));
            await wait(dur(60), abort.current);
            setPhase("tumble");
            sfx.playTumble(tumbleN);
            setGrid(cloneGrid(fr.after));
            missT.note(fr.after, evaluate(fr.after).winMask);
            tumbleN += 1;
            await wait(280);
            setGrid((g) => g.map((row) => row.map((c) => (c.fall || c.gone ? { ...c, fall: 0, gone: false } : c))));
            await wait(dur(80), abort.current);
          }
          board = chain.board.map((row) => row.map((c) => ({ ...c, fall: 0, gone: false })));
          sequenceX += chain.winX;
          // Scatters that fell in during the REŤAZOVKA chain count for 4KA TV like in a normal tumble.
          if (chain.fsTrigger && !pendingFs && !specFx.blockBonus) {
            pendingFs = true;
            triggerScatterRef.current = Math.max(triggerScatterRef.current, chain.scatterPeak);
            sfx.playEvent("ev_fs_announce", () => sfx.playThunder());
            setTopLine(chain.scatterPeak + "× 4KA TV");
          }
        } else if (chain) {
          board = chain.board.map((row) => row.map((c) => ({ ...c, fall: 0, gone: false })));
        }
        // ČISTIČ: a real extra tumble. The 2 most common symbols light up and pop, the board drops,
        // new symbols fall in and every new 8+ cluster pops too (its win is already inside specFx.paidX).
        const clean = specFx.clean;
        if (clean) {
          setTopLine("ČISTIČ · EXTRA TUMBLE");
          setMessage("EXTRA TUMBLE");
          let cleanX = 0;
          for (const fr of clean.frames) {
            setPhase(fr.kind === "clean" ? "pop" : "win");
            setWinMask(fr.mask);
            if (fr.winX > 0) {
              cleanX += fr.winX;
              setTopLine(`${fr.kind === "clean" ? "ČISTIČ · EXTRA TUMBLE" : "ČISTIČ TUMBLE"} +${formatMoney(+(cleanX * currentBet).toFixed(2))}`);
              setSpinWin(+((sequenceX + cleanX) * currentBet).toFixed(2));
              sfx.playEvent("ev_cistic", () => sfx.playCoin());
            }
            sfx.playPop();
            await wait(dur(fr.kind === "clean" ? 420 : 320), abort.current);
            setGrid(punchHoles(fr.before, fr.mask));
            setWinMask(null);
            await wait(dur(60), abort.current);
            setPhase("tumble");
            sfx.playTumble(tumbleN);
            setGrid(cloneGrid(fr.after));
            missT.note(fr.after, evaluate(fr.after).winMask);
            tumbleN += 1;
            await wait(280);
            setGrid((g) => g.map((row) => row.map((c) => (c.fall || c.gone ? { ...c, fall: 0, gone: false } : c))));
            await wait(dur(80), abort.current);
          }
          board = clean.board.map((row) => row.map((c) => ({ ...c, fall: 0, gone: false })));
          // ČISTIČ pays the symbols it blows up, and the clusters that fall after it.
          // Those wins must count for symbol tickets the same way a normal cluster win does.
          for (const fr of clean.frames) {
            if (!(fr.winX > 0)) continue;
            for (const id of fr.ids) {
              if (id && id !== "scatter") payHits.add(id as PayId);
            }
          }
        }
      }

      // KONTROLA is off in a duel (both modes): no pity gain, no trigger; the saved meter stays as it was.
      if (!fsNow && !roundEscrowRef.current) {
        // ZLATÝ BONUS: remember paid stakes for the usual stake (golden part pays on at most that).
        zlatyRef.current = noteStake(zlatyRef.current, currentBet);
        const dead = sequenceX <= 0;
        const add = pityGain(scatterPeak, dead) + (specFx?.pity ?? 0);
        const drain = Math.max(0, Math.round(specFx?.drain ?? 0));
        const net = add - drain;
        if (add > 0 || drain > 0) {
          const before = readPity(pityByBetRef.current, currentBet);
          const nextMap = bumpPity(pityByBetRef.current, currentBet, net);
          const stored = readPity(nextMap, currentBet);
          if (stored >= PITY_GOAL) {
            pityByBetRef.current = spendPity(nextMap, currentBet);
            kontrolaArmedRef.current = true;
            // KONTROLA pays with the tax period of the spin that earned it (that spin already counted it down).
            pickModRef.current = chasing ? null : modRef.current;
            pendingPick = true;
            // The mode (KONTROLA / Ž-BOX) is drawn now and saved, so a reload cannot redraw it (lib/slot/bonus-mode).
            const armMod = pickModRef.current && pickModRef.current.left > 0 ? pickModRef.current : null;
            // ZLATÝ BONUS: the first bar bonus of the day (server day, Europe/Bratislava) takes today's gold now,
            // saved with the pending bonus, so a reload or a later bet change cannot move it.
            const today = braDay(serverNow());
            let gold: GoldRun | undefined;
            if (goldOn && goldWaiting(zlatyRef.current, today)) {
              gold = { day: today, stake: usualStake(zlatyRef.current.stakes, currentBet) };
              zlatyRef.current = claimGold(zlatyRef.current, today);
              setZlaty(zlatyRef.current);
            }
            bonusPendingRef.current = {
              mode: drawBonusMode(createRng()),
              bet: currentBet,
              mod: armMod?.kind ?? null,
              modLeft: armMod?.left ?? 0,
              at: Date.now(),
              ...(gold ? { gold } : {}),
              // SUCHO: the bonus pays with the multiplier of the spin that filled the bar.
              ...(suchoMul < 1 ? { sucho: suchoMul } : {}),
            };
            persistNow();
          } else {
            pityByBetRef.current = nextMap;
            if (drain > 0 && stored !== before) persistNow();
          }
          pityAdd = add;
          // Visual only: the stored bar is already the new value. The red trail shows what ČAKAČKA took.
          if (drain > 0 && stored < before && stored < PITY_GOAL) {
            const goal = PITY_GOAL > 0 ? PITY_GOAL : 100;
            const from = Math.min(100, (before / goal) * 100);
            const to = Math.max(0, Math.min(100, (stored / goal) * 100));
            if (from > to) {
              const key = ++cbDamageKey.current;
              setCbDamage({ from, to, key });
              window.setTimeout(() => setCbDamage((cur) => (cur && cur.key === key ? null : cur)), 1700);
            }
          }
          const actualDelta = stored >= PITY_GOAL ? add : stored - before;
          if (actualDelta !== 0) {
            setPityDelta(actualDelta);
            window.setTimeout(() => setPityDelta(0), 1100);
          }
          setPityByBet({ ...pityByBetRef.current });
        }
      }

      // ČISTIČ moved the cans (gravity): read their new cells, same uids and values.
      const orbs = specFx?.clean || specFx?.morphRun?.tumbles ? listOrbs(board) : boardOrbs;
      const orbSum = boardOrbSum;
      // SIGNÁL ZÁMOK v 4KA TV: Spektrum sa vo free spinoch nepočíta, ale zamknutá plechovka drží aj tam.
      // Jej hodnota sa pripočíta k násobiču každej výhry (aj tumble), kým zámok trvá; každý free spin ho odpočíta.
      const fsLockVal =
        (isFree || inFsRef.current) && Boolean(fsLockValue(spectrumRef.current.lock)) ? fsLockValue(spectrumRef.current.lock) : 0;
      const willThrow = sequenceX > 0 && (orbSum > 0 || fsLockVal > 0);
      // ZÁMOK v základnej hre: keď na ploche nie je plechovka, výhra sa aj tak násobí zámkom, ale prezentácia
      // násobiča (willThrow) sa nespustila a ticker nikdy neukázal ×5. Teraz sa zámok ukáže aj sám.
      const lockNow = fsLockVal > 0 ? fsLockVal : specFx && specFx.lockUsed > 0 ? specFx.lockUsed : 0;
      const lockThrow = sequenceX > 0 && lockNow > 0;
      const lockAt = lockBefore ?? spectrumRef.current.lock;
      let applied = 1;
      tally.scatters = scatterPeak;
      tally.tumbles = tumbleN;
      if (willThrow) tally.cans = orbs.map((o) => o.mult);
      lastTallyRef.current = tally;

      // 4KA TV KONTRABAND NOSIČ: no win → the can is dead and its piece is lost.
      if (!willThrow && (isFree || inFsRef.current)) {
        const lost = collectKontra(board, false).lost;
        if (lost > 0) setTopLine(lost > 1 ? "KONTRABAND ×" + lost + " PREPADOL · BEZ VÝHRY" : "KONTRABAND PREPADOL · BEZ VÝHRY");
      }
      if (willThrow || lockThrow) {
        setLockPart(lockNow);
        if (lockThrow) {
          const lk = lockAt ?? spectrumRef.current.lock;
          const key = flyKey.current++;
          setLockFire({ key, r: lk?.r ?? 2, c: lk?.c ?? 2, val: lockNow });
          window.setTimeout(() => setLockFire((cur) => (cur && cur.key === key ? null : cur)), 1100);
        }
        setPhase("mult");
        setActivatingMult(true);
        setThrowBolt(true);
        playCanCue("activate");
        await wait(dur(200), abort.current);
        for (const orb of orbs) {
          setStrike({ r: orb.r, c: orb.c });
          setStruckUids((ids) => [...ids, orb.uid]);
          // Blesk do plechovky once for this spin, on the first bolt. Later cans stay silent.
          if (orb === orbs[0]) sfx.playCanLightning(canBoltKey(canSpin));
          const key = flyKey.current++;
          setFlies((f) => [...f, { key, r: orb.r, c: orb.c, mult: orb.mult }]);
          window.setTimeout(() => setFlies((f) => f.filter((x) => x.key !== key)), 700);
          await wait(dur(280), abort.current);
          setStrike(null);
          await wait(dur(40), abort.current);
        }
        // 4KA TV KONTRABAND NOSIČ: the can fired (win + multiplier), so its piece is collected.
        if (isFree || inFsRef.current) {
          const kontra = collectKontra(board, true);
          if (kontra.n > 0) {
            playDrop({ parts: kontra.bag, tokens: 0 });
            // ULT-36: kus padne na spodný rám a ostane tam do konca bonusu (do kufra letí až potom, naraz).
            parkOnRail({ parts: kontra.bag, tokens: 0, source: "katv" });
            setTopLine(kontra.n > 1 ? "KONTRABAND ×" + kontra.n + " NA RÁM" : "KONTRABAND NA RÁM");
          }
        }
        if (isFree || inFsRef.current) {
          const gm = globalMultRef.current + orbSum;
          if (orbSum > 0) {
            globalMultRef.current = gm;
            setGlobalMult(gm);
          }
          // Bez plechovky na ploche sa nazbieraný násobič 4KA TV nepoužije (ako doteraz); zámok sa pripočíta vždy.
          applied = fsAppliedWithLock(gm, orbSum, fsLockVal);
        } else {
          applied = specFx?.touched ? Math.max(0, specFx.appliedSum) : orbSum;
        }
        setSeqMult(applied > 0 ? applied : 1);
        const baseCash = +(sequenceX * currentBet).toFixed(2);
        const shownX = specFx ? specFx.paidX : sequenceX * applied;
        const boosted = +(shownX * currentBet).toFixed(2);
        // 1-FTTB take: the win first counts up in full, then the ripped share is torn out of it.
        const grossShown = ripSplit ? ripSplit.gross : boosted;
        if (!roundEscrowRef.current) {
          setBaseWin(baseCash);
          setSpinWin(baseCash);
          if (!isFree) setDisplayWin(baseCash);
        }
        await wait(dur(120), abort.current);
        if (!roundEscrowRef.current) {
          setSpinWin(grossShown);
          if (!isFree) setDisplayWin(grossShown);
          setTopLine(`TUMBLE ${formatMoney(grossShown)}`);
        }
        sfx.playMult();
        await wait(specFx?.label ? (speedNow().turbo ? 300 : 780) : dur(520), abort.current);
        if (ripSplit && ripSplit.parked > 0) {
          const id = (ripIdRef.current += 1);
          const scale = Math.min(1, dur(1000) / 1000);
          const t = ripTimes(scale);
          setFttbRip({ id, amount: ripSplit.parked, gross: ripSplit.gross, net: ripSplit.cash, total: spectrumRef.current.pending, scale });
          setTopLine(`−${formatMoney(ripSplit.parked)} → ${tierPotLabel(tierIndexRef.current, "ulica", ticketLabel("ulica"))}`);
          await wait(t.tug, abort.current);
          if (!roundEscrowRef.current) {
            setSpinWin(ripSplit.cash);
            if (!isFree) setDisplayWin(ripSplit.cash);
          }
          await wait(Math.max(0, t.end - t.tug), abort.current);
          window.setTimeout(() => setFttbRip((cur) => (cur?.id === id ? null : cur)), 700);
        }
        setThrowBolt(false);
        setActivatingMult(false);
      } else {
        setSeqMult(1);
        setLockPart(0);
      }

      if ((isFree || inFsRef.current) && spectrumRef.current.lock) {
        const lk = spectrumRef.current.lock;
        spectrumRef.current.lock = tickLock(lk);
        setSpecHud(spectrumHud(spectrumRef.current, spectrumOnRef.current));
      }
      let paidX = specFx ? specFx.paidX : sequenceX * applied;
      if (chasing) paidX *= ZASAH.BOOST;
      // 4KA TV triggered in ZÁSAH: ×2 on every free-spin win, before the MAX WIN cap and before the tax period.
      const zasahFs = isFree && fsSessionRef.current.zasah && !roundEscrowRef.current;
      const capped = fsSpinX(paidX, zasahFs, isFree ? Infinity : MAX_WIN_X - featureXRef.current);
      paidX = capped.paidX;
      const hitMax = capped.hitMax;
      featureXRef.current += paidX;
      // With a 1-FTTB take the paid cash is the whole win minus the parked cents, so parked + paid never drift by a cent.
      const cash0 = ripSplit && paidX === specFx?.paidX ? ripSplit.cash : +(paidX * currentBet).toFixed(2);
      // Tax period (BEZ DANE +23 % / DAŇOVÝ ÚNIK −23 %): every paid, bought and free spin pays with it and
      // counts it down; ZÁSAH and duel spins do not. A bonus resumed from an old save (modMul ≠ 1) keeps the
      // old rule: its free spins neither pay with nor count the period, the end multiplier does.
      const legacyFs = isFree && fsSessionRef.current.modMul !== 1;
      const modScope: ModScope = roundModScope({ chasing, duel: roundEscrowRef.current, free: isFree, buy: Boolean(opts?.buy) });
      const { net: cashTax, delta: taxDelta } = legacyFs ? { net: cash0, delta: 0 } : applyMod(cash0, modRef.current, modScope);
      const mul = legacyFs ? 1 : stepMod(modRef.current, modScope).mul;
      // DAŇOVÝ BONUS: výhra sa vyplatí celá a +23 % Top-Up sa zapíše do bočnej tabule (vyplatí ho len Preplatok na dani).
      const topUp = legacyFs ? 0 : taxBonusTopUp(cash0, modRef.current, modScope);
      if (isFree) lastTaxDeltaRef.current = taxDelta;
      // SUCHO: credited = after the tax period × the SUCHO multiplier. Heat and tickets read cashTax.
      const suchoPaid = suchoCash(cashTax, suchoMul);
      let cash = suchoPaid.net;
      const suchoDelta = suchoPaid.delta;
      if (cash > 0 && !roundEscrowRef.current) {
        const mulMgr = isFree || inFsRef.current ? liveBonusWinMultiplier() : liveMoneyMultiplier();
        if (mulMgr > 1) {
          cash = +(cash * mulMgr).toFixed(2);
          flashManager(isFree || inFsRef.current ? "bonusy" : "peniaze", liveRoleCharacter(isFree || inFsRef.current ? "bonusy" : "peniaze"));
        }
      }
      if (isFree) lastSuchoDeltaRef.current = suchoDelta;
      const suchoShown = cashTax > 0 && Math.abs(suchoDelta) >= 0.01;
      setTaxFly(null);
      let chaseEnded = false;
      // Feature tickets read the running ZÁSAH: start, HACK count and win (× bet, ZÁSAH spins only).
      const chaseStartSpin = Boolean(chasing && chaseRef.current && chaseRef.current.spin === 0);
      if (chasing) chaseXRef.current = (chaseStartSpin ? 0 : chaseXRef.current) + paidX;
      let chaseHitsNow = 0;
      if (chasing && chaseRef.current) {
        const live = chaseRef.current;
        const separChance = liveSeparCancelChance();
        const rolled = rollWindows(
          Math.random,
          board,
          live,
          windowCount(live.spin),
          customZasah(separChance, chaseStartSpin) ?? (separChance > 0 ? () => Math.random() < separChance : undefined),
        );
        // Settled board: target and FS cells lock as EVIDENCE (no pay) for the windows; the next spin is clean.
        const marked = markEvidence(board, live);
        if (marked.some((row, r) => row.some((cell, c) => cell !== board[r][c]))) {
          setGrid((g) => markEvidence(g, live));
          await wait(dur(320), abort.current);
        }
        const slow = live.hits >= 3 ? 1.6 : 1;
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const shown: HackWindow[] = [];
        let hits = live.hits;
        let strikes = live.strikes;
        for (let i = 0; i < rolled.windows.length; i += 1) {
          const w = rolled.windows[i];
          shown.push(w);
          setHackWindows([...shown]);
          setActiveWindow(i);
          const reveal = () => {
            if (w.result === "hit") hits += 1;
            else if (w.result === "fs" && !w.cancelled) strikes += 1;
            if (w.cancelled) flashManager("zasah", customZasahFired());
            const partial: ChaseState = { ...live, hits, strikes };
            chaseRef.current = partial;
            setChase(partial);
            if (strikes >= 2) sfx.startHeartbeat();
          };
          if (reduced || abort.current.skip) {
            setWindowPhase("reveal");
            reveal();
            noteStat({ t: "chaseWindow", result: w.result, lock: Boolean(w.lock) });
            continue;
          }
          setWindowPhase("travel");
          sfx.playHackTravel();
          await wait(dur(420 * slow), abort.current);
          setWindowPhase("hover");
          await wait(dur(180 * slow), abort.current);
          setWindowPhase("land");
          reveal();
          if (w.result === "hit") sfx.playHack();
          else if (w.result === "fs" && !w.cancelled) sfx.playStrike();
          noteStat({ t: "chaseWindow", result: w.result, lock: Boolean(w.lock) });
          // Land holds long enough for the corner snap and the FS seal stamp.
          await wait(dur(260 * slow), abort.current);
          setWindowPhase("reveal");
          await wait(dur(200 * slow), abort.current);
          await wait(dur(160 * slow), abort.current);
        }
        setActiveWindow(-1);
        chaseHitsNow = rolled.next.hits;
        const played = live.spin + 1;
        if (rolled.outcome || played >= ZASAH.SPINS) {
          chaseEnded = true;
          endChase(rolled.outcome ?? "neutral", currentBet);
        } else {
          const nextChase: ChaseState = advanceChase(Math.random, board, live, rolled);
          chaseRef.current = nextChase;
          setChase(nextChase);
          persistNow();
        }
      }
      if (modRef.current && !legacyFs && modRef.current.kind === "bezDane") {
        const noted = noteTaxBonusWin(modRef.current, cash0, modScope);
        if (noted !== modRef.current) {
          modRef.current = noted;
          setChaseMod(noted);
        }
      }
      const modBeforeStep = modRef.current;
      if (modRef.current && !legacyFs) {
        const nextMod = stepMod(modRef.current, modScope).next;
        if (nextMod !== modRef.current) {
          modRef.current = nextMod;
          setChaseMod(nextMod);
          if (modBeforeStep?.kind === "bezDane" && !nextMod) settleTaxBonusPeriod(modBeforeStep);
          else if (isTaxFinalPhase(nextMod)) void sfx.preloadBirds();
        }
      }
      if (cashTax > 0 && !chaseEnded && !roundEscrowRef.current) noteHeat(cashTax, currentBet, Boolean(isFree || opts?.buy || pendingFs || inFsRef.current));
      if (specFx && specFx.heat > 0 && !chaseRef.current && !roundEscrowRef.current) {
        heatRef.current = Math.min(HEAT_MAX, heatRef.current + specFx.heat);
        setHeat(heatRef.current);
      }
      if (!isFree && cash0 > 0 && Math.abs(taxDelta) >= 0.01) {
        // Gross first, then the modifier chip, then the meter glides to the net amount.
        setSpinWin(cash0);
        setDisplayWin(cash0);
        await wait(dur(520), abort.current);
        setTaxKey((k) => k + 1);
        setTaxFly({ kind: taxDelta < 0 ? "danUrad" : "bezDane", gross: cash0, net: cashTax, delta: taxDelta });
        playTaxCue(taxDelta, modBeforeStep?.left ?? modRef.current?.left, true);
        sfx.playEvent("ev_tax_fly", () => sfx.playMult());
        await wait(dur(260), abort.current);
      } else if (isFree && cash0 > 0 && Math.abs(taxDelta) >= 0.01) {
        // Inside 4KA TV: a quicker gross → chip → net step on the spin ticker (the bonus meter adds the net).
        setSpinWin(cash0);
        await wait(dur(240), abort.current);
        setTaxKey((k) => k + 1);
        setTaxFly({ kind: taxDelta < 0 ? "danUrad" : "bezDane", gross: cash0, net: cashTax, delta: taxDelta });
        playTaxCue(taxDelta, modBeforeStep?.left ?? modRef.current?.left, true);
        sfx.playEvent("ev_tax_fly", () => sfx.playMult());
      } else if (cash0 > 0 && topUp >= 0.01) {
        // DAŇOVÝ BONUS: výhra ostáva celá, čip ukáže +23 % Top-Up, ktorý odletí do bočnej tabule.
        setTaxKey((k) => k + 1);
        setTaxFly({ kind: "bezDane", gross: cash0, net: cash0, delta: topUp });
        playTaxCue(1, modBeforeStep?.left ?? modRef.current?.left, true);
      } else if (!isFree && modBeforeStep && modBeforeStep.left <= 1) {
        // Final spin of the 15-spin period without a win: still guarantee at least 1 cue in the period.
        playTaxCue(modBeforeStep.kind === "danUrad" ? -1 : 1, 1, false);
      }
      if (suchoShown) {
        // SUCHO step: the amount after the tax period, then the red SUCHO chip, then the meter glides to the credit.
        setSpinWin(cashTax);
        if (!isFree) setDisplayWin(cashTax);
        await wait(dur(isFree ? 200 : 380), abort.current);
        setTaxKey((k) => k + 1);
        setTaxFly({ kind: "sucho", gross: cashTax, net: cash, delta: suchoDelta });
      }
      if (!roundEscrowRef.current) {
        setSpinWin(cash);
        if (!isFree) setDisplayWin(cash);
      }
      if ((Math.abs(taxDelta) >= 0.01 || suchoShown) && cash0 > 0) await wait(dur(isFree ? 480 : 900), abort.current);

      lastPaidXRef.current = currentBet > 0 ? cash / currentBet : 0;
      if (!isFree) roundCashRef.current = roundHpRef.current ? 0 : cash;
      if (!roundEscrowRef.current) {
        if (cash > 0) {
          setSpinTape((t) => [{ label: `${formatDec(lastPaidXRef.current)}×`, amount: formatMoney(cash) }, ...t].slice(0, 8));
        } else {
          setSpinTape((t) => [{ label: "0×", amount: DEAD[Math.floor(Math.random() * DEAD.length)] }, ...t].slice(0, 8));
        }
        if (cash > 0) {
          setBestWin((w) => Math.max(w, cash));
        }
      }
      await wait(dur(400));
      const escrow = roundEscrowRef.current;
      if (cash > 0 && !isFree && !inFsRef.current && !escrow) {
        // Sync the ref and save before any celebration wait: leaving mid-banner must not lose the win.
        balanceRef.current = +(balanceRef.current + cash).toFixed(2);
        setBalance(balanceRef.current);
        persistNow();
        sfx.playPayout();
      }
      const x = lastPaidXRef.current;
      let kind: WinBanner = null;
      if (hitMax) kind = "max";
      else if (x >= WIN_POP_X.massive) kind = "massive";
      else if (x >= WIN_POP_X.epic) kind = "epic";
      else if (x >= WIN_POP_X.mega) kind = "mega";
      else if (x >= WIN_POP_X.big) kind = "big";

      if (!isFree && !opts?.buy && !pendingFs) {
        if (cash0 > 0) {
          let streak = noteResult(true);
          if (specFx?.streak === 1) {
            streak += 1;
            streakRef.current = streak;
            setWinStreak(streak);
          } else if (specFx?.streak === -1) {
            streak = 0;
            streakRef.current = 0;
            holdUsedRef.current = false;
            setWinStreak(0);
          }
          if (!escrow) {
            const step = nextRebate({
              rate: 0,
              bet: currentBet,
              paid: rebateRef.current.paid,
              spins: rebateRef.current.spins,
              dead: false,
            });
            rebateRef.current = { paid: step.paid, spins: step.spins };
          }
        } else {
          noteResult(false);
          if (perk.deadRebate > 0 && !escrow) {
            const step = nextRebate({
              rate: perk.deadRebate,
              bet: currentBet,
              paid: rebateRef.current.paid,
              spins: rebateRef.current.spins,
              dead: true,
            });
            rebateRef.current = { paid: step.paid, spins: step.spins };
            // The rebate is a payout of this spin: SUCHO pays it with the same multiplier.
            const rebate = suchoCash(step.pay, suchoMul).net;
            if (rebate > 0) setBalance((b) => +(b + rebate).toFixed(2));
          } else if (!escrow && !isFree) {
            const step = nextRebate({
              rate: 0,
              bet: currentBet,
              paid: rebateRef.current.paid,
              spins: rebateRef.current.spins,
              dead: false,
            });
            rebateRef.current = { paid: step.paid, spins: step.spins };
          }
        }
      }

      const landed = findTicket(board);
      const gate = ticketResolve(pendingFs, isFree, landed?.ticket ?? null);
      if (gate === "stash" && landed) {
        pendingLiveTicketRef.current = pendingLiveTicketRef.current ?? landed.ticket;
        noteStat({ t: "jackpot", tier: landed.ticket, payout: 0, poolBefore: 0, credit: 0, stash: true });
      } else if (gate === "claim" && landed) {
        await runTicket(landed.ticket);
      }

      const missBy = missT.result();
      if (payHits.size > 0 && !duelRef.current && !duelLinkRef.current) {
        updateDeck((d) => {
          let next = recordSymbolWins(d, payHits);
          const dbl = liveProDoubleChance();
          clearCustomHit();
          if ((dbl > 0 && Math.random() < dbl) || customRoll("pro")) {
            next = recordSymbolWins(next, payHits);
            flashManager("pro_zber", liveRoleCharacter("pro_zber"));
          }
          return next;
        });
      }
      const missShown = jobRef.current?.payId ? (missBy[jobRef.current.payId] ?? 0) : 0;
      const boughtFs = Boolean(opts?.free && fsSessionRef.current.bought);
      const liveSpin = Boolean(isFree || inFsRef.current);
      if (!opts?.buy) {
        settleJob({
          win: cash0 > 0,
          dead: cash0 <= 0,
          tumbles: tumbleN,
          live: pendingFs,
          ticket: landed?.ticket ?? null,
          pdf: pdfHit,
          signal: 0,
          clusters: clusterCount,
          orbs: willThrow,
          pays: [...payHits],
          orbSum: willThrow ? orbSum : 0,
          orbCount: willThrow ? orbs.length : 0,
          bought: boughtFs,
          liveSpin,
          shown: missShown,
          shownBy: missBy,
          cash: cashTax,
          cost,
          chasing: Boolean(chasing),
          chaseStart: chaseStartSpin,
          chaseHits: chasing ? chaseHitsNow : undefined,
          chaseX: chasing ? +chaseXRef.current.toFixed(2) : undefined,
          chaseOver: chaseEnded,
          pityAdd: pityAdd || undefined,
          bonusArmed: pendingPick,
          spectrumStep: Boolean(specFx && specFx.ticket > 0),
        });
      }

      if (!isFree && cost > 0) {
        const how =
          cash > 0 && !opts?.buy
            ? winHow({
                mode: chasing ? "ZÁSAH" : "BASE",
                pops: tumbleN,
                pays: [...payHits].slice(0, 2).map((id) => payName(id)),
              })
            : "";
        const recipe: WinRecipe | null =
          cash > 0 && !opts?.buy
            ? {
                v: 1,
                mode: chasing ? "zasah" : "base",
                pays: topPays(tally),
                cans: willThrow ? topCans(tally.cans) : undefined,
                mult: willThrow && applied > 1 ? applied : undefined,
                scatters: scatterPeak >= 3 ? scatterPeak : undefined,
                tumbles: tumbleN > 0 ? tumbleN : undefined,
                ante: anteRef.current || undefined,
                mod: chasing ? ZASAH.BOOST : mul !== 1 ? mul : undefined,
              }
            : null;
        // A held-back duel win is not paid yet: count the stake now, the payout only when the duel settles.
        // A 4KA TV trigger spin's win is part of the bonus total (sess.triggerCash) that closeFs counts once at the end.
        const countNow = !(opts?.buy || escrow || pendingFs);
        bumpToday(cost, countNow ? cash : 0, countNow ? how : "", currentBet, countNow ? recipe : null);
      }

      {
        const payList = topPays(tally).map((pay) => ({ id: pay.id, count: pay.n }));
        const baseCash = +(sequenceX * currentBet).toFixed(2);
        const boosted = willThrow ? +(sequenceX * applied * currentBet).toFixed(2) : baseCash;
        noteStat({
          t: "spin",
          cost,
          bet: currentBet,
          anti: antiPlayed ? antiLevel(antiPlayed) : undefined,
          antiFs: antiPlayed ? pendingFs : undefined,
          ante: anteRef.current && !opts?.buy,
          chase: Boolean(chasing),
          buy: Boolean(opts?.buy),
          free: Boolean(isFree),
          cash: opts?.buy ? 0 : cash,
          cash0,
          x,
          tumbles: tumbleN,
          clusters: clusterCount,
          orbs: orbs.map((o) => o.mult),
          orbSum,
          applied,
          pays: payList.length ? payList : [...payHits].map((id) => ({ id, count: 8 })),
          scatters: scatterPeak,
          nearMiss: cash0 <= 0 && Boolean(evaluate(board).nearMiss),
          taxDelta,
          hitMax,
          turbo: speedNow().turbo,
          quick: speedNow().quick,
          auto: Boolean(autoRef.current),
          pdfHit,
          willThrow,
          orbBoostExtra: willThrow ? Math.max(0, boosted - baseCash) : 0,
          ticketLand: Boolean(landed),
          chain: tumbleN >= 2,
          escrow,
          holdKeep: false,
          danUrad: modRef.current?.kind === "danUrad",
          bezDane: modRef.current?.kind === "bezDane",
          rankId: tierRankRef.current,
          recipe:
            cash > 0 && !opts?.buy
              ? {
                  v: 1 as const,
                  mode: chasing ? ("zasah" as const) : isFree ? ("fs" as const) : ("base" as const),
                  pays: topPays(tally),
                  cans: willThrow ? topCans(tally.cans) : undefined,
                  mult: willThrow && applied > 1 ? applied : undefined,
                  scatters: scatterPeak >= 3 ? scatterPeak : undefined,
                  tumbles: tumbleN > 0 ? tumbleN : undefined,
                  ante: anteRef.current || undefined,
                }
              : null,
        });
        noteStat({ t: "balance", value: balanceRef.current });
      }

      if (!jpShowRef.current) setPots(boardRef.current.pots);
      setPityByBet({ ...pityByBetRef.current });
      if (pityAdd > 0) {
        setPityDelta(pityAdd);
        window.setTimeout(() => setPityDelta(0), 900);
      }

      if (kind && !isFree && !inFsRef.current && !escrow) {
        if (!escrow) postLiveHit(playerIdRef.current, x, cash);
        bannerOpen.current = true;
        setBanner(kind);
        setBannerAmount(cash);
        setBannerTax(
          !isFree && cash0 > 0 && Math.abs(taxDelta) >= 0.01
            ? { kind: taxDelta < 0 ? "danUrad" : "bezDane", gross: cash0, net: cashTax, delta: taxDelta }
            : suchoShown
              ? { kind: "sucho", gross: cashTax, net: cash, delta: suchoDelta }
              : null,
        );
        setBannerX(x);
        if (kind === "max") sfx.playMaxWin();
        else if (kind === "massive") sfx.playMassiveWin();
        else sfx.playBigWin();
        setPhase(kind === "max" ? "max" : "big");
        const halt =
          autoRef.current &&
          autoHaltRef.current &&
          (kind === "big" || kind === "mega" || kind === "epic" || kind === "massive" || kind === "max");
        const clickWait = !escrow && (halt || kind === "massive");
        if (clickWait) pauseAutoForCeremony();
        // MASÍVNA VÝHRA never auto-closes (also in autoplay): it waits for the taps (finish count, close).
        // In a duel nothing waits for a tap: the round must not stall the opponent or the duel clocks.
        await waitForBanner(escrow ? duelBannerMs(kind) : clickWait ? "click" : 2800);
      }

      setWinMask(null);
      setClusterPay(null);
      setPayHint(null);
      setWinTier(0);
      setPhase("idle");
      if (chaseRef.current) {
        const c = chaseRef.current;
        setTopLine(`ZÁSAH · SPIN ${c.spin + 1}/10 · HACK ${c.hits}/4 · FS ${c.strikes}/3${c.fsSym ? ` · FS = ${fsSymName(c.fsSym)}` : ""}`);
        setMessage(`ZÁSAH · ${c.target ? payName(c.target) : "CIEĽ"}`);
      } else {
        setTopLine(
          isFree || inFsRef.current
            ? "3× 4KA TV PRIDÁ TOČENIA"
            : "SYMBOLY PLATIA KDEKOĽVEK NA OBRAZOVKE",
        );
        setMessage(cash > 0 ? "" : pendingPick ? "BONUS" : isFree ? "" : DEAD[Math.floor(Math.random() * DEAD.length)]);
      }
      sfx.duckMusic(1);

      if (hitMax) return "max";
      if (pendingFs) return "fs";
      if (pendingPick) return "pick";
      return "ok";
    },
    [maybeVeducko, dur, waitForBanner, noteResult, feedPool, runTicket, settleJob, armChase, endChase, flashTaxZero, settleTaxBonusPeriod, noteHeat, persistNow, showFsReveal, pauseAutoForCeremony],
  );

  /** Credit a finished duel once per duel and seat, show the result and record it. */
  const payDuel = useCallback((d: Duel) => {
    const key = duelSettleKey(d, duelStartedAtRef.current);
    if (settledKeysRef.current.has(key)) return;
    settledKeysRef.current.add(key);
    // "Paid" only after the credit had time to render and be saved (persist effect), never mid-update.
    const startedAt = duelStartedAtRef.current;
    window.setTimeout(() => {
      if (duelStartedAtRef.current === startedAt) duelPaidRef.current = true;
    }, 1500);
    // A new build waited for this duel: reload once the credit is saved and the result was on screen.
    if (reloadDeferredRef.current) window.setTimeout(() => checkReleaseRef.current(), 4000);
    const out = duelOutcome(d);
    if (out.credit > 0) setBalance((b) => +(b + out.credit).toFixed(2));
    const pot = out.pot;
    const w = d.aborted ? null : duelWinner(d);
    const meOut = d.kind === "online" && Boolean(d.seats[d.you]?.out);
    if (meOut) {
      setTopLine(d.seats.length > 2 ? "VZDAL SI SA · tvoj stack ostáva v banku" : "VZDAL SI SA · stack berie súper");
      setJobToast("VZDAŤ");
    } else if (d.forfeit != null && d.seats.length <= 2) {
      setTopLine(`SÚPER SA VZDAL · BANK ${formatMoney(pot)}`);
      setJobToast(`BANK ${formatMoney(pot)}`);
    } else if (w === null) {
      setTopLine(d.seats.length > 2 && !d.aborted ? "REMÍZA NA ČELE · bank sa delí" : "DUEL REMÍZA · každý si necháva svoju výhru");
      setJobToast("REMÍZA");
    } else {
      const take = `${d.seats[w].name} BERIE BANK ${formatMoney(pot)}`;
      setTopLine(take);
      setJobToast(`BANK ${formatMoney(pot)}`);
      setSpinTape((t) => [{ label: `${versusMode(d.seats.length).short} BANK`, amount: formatMoney(pot) }, ...t].slice(0, 8));
    }
    // Desk / board: duel spins only counted their stakes; the payout is counted once, here.
    if (out.credit > 0) {
      const mine = Math.round(d.seats[d.you]!.score);
      // 3-4 seats: the board recipe keeps its "mine vs best other" pair.
      const other = Math.max(0, ...d.seats.filter((_, i) => i !== d.you).map((s) => Math.round(s.score)));
      bumpToday(0, out.credit, winHow({ mode: "DUEL", duel: `${mine} vs ${other}` }), BETS[betIndexRef.current] ?? 0, {
        v: 1,
        mode: "duel",
        pays: [],
        vs: [mine, other],
      });
    }
    noteStat({
      t: "duel",
      result: out.result,
      pot,
      forfeit: out.forfeit,
      kind: d.kind,
      blanks: duelBlankTotal.current || undefined,
    });
    // Kaucia: the game ending normally or failing returns it, my own leaving burns it.
    if (d.aborted) settleDeposit(abortReasonRef.current, { toast: false });
    else if (d.forfeit == null) settleDeposit("finish", { toast: false });
    else if (d.kind === "hotseat") {
      const outs = d.seats.map((s, i) => (s.out ? i : -1)).filter((i) => i >= 0);
      settleDeposit(forfeitCauseRef.current === "idle" ? "idle" : "forfeit", { burnSeats: outs.length ? outs : [d.forfeit], toast: false });
    } else {
      settleDeposit(
        forfeitReason({
          mine: Boolean(d.seats[d.you]?.out),
          cause: forfeitCauseRef.current ?? "timeout",
          netFault: depositRef.current?.netFault,
        }),
        { toast: false },
      );
    }
    // VERSUS rewards, once per duel and seat (this function already ran its exactly-once guard above).
    const predpisyBefore = getDeck().tokens;
    const granted = grantVersusRewards(d, getDeck(), Math.random);
    if (granted.rewards.seats.length) {
      setDeck(granted.deck);
      dropVersusTokenForPredpis(granted.deck.tokens - predpisyBefore);
      setDuelRewards(granted.rewards);
    } else setDuelRewards(null);
    if (isLiveHp(d)) {
      const won = granted.rewards.seats.find((s) => s.seat === d.you && s.role === "winner");
      if (won) sharePacks(won.packs.map((p) => ({ id: p.pack.id, parts: { ...p.loot.parts }, bp: p.loot.blueprint })));
    }
    rematchFlushRef.current();
  }, [bumpToday, noteStat, settleDeposit]);

  /** Online HP: show and pay only the result stored in the room. */
  const finishLiveHp = useCallback((final: Duel) => {
    cancelSettle();
    duelSettled.current = true;
    settlingRef.current = false;
    foldingRef.current = false;
    killAuto(null);
    duelRef.current = final;
    setDuel(final);
    setDuelAlone(false);
    liveNet()?.markEnded();
    payDuel(final);
    if (final.aborted) setTopLine("VERSUS ZRUŠENÝ · VSTUP SPÄŤ");
  }, [payDuel]);

  const proposeLiveHp = useCallback((d: Duel, proposal: HpResult) => {
    if (duelSettled.current) return;
    duelSettled.current = true;
    settlingRef.current = true;
    killAuto(null);
    if (proposal.kind === "ko") patchDeposit({ finished: true });
    const held: Duel = { ...d, phase: "play", hpPending: true };
    duelRef.current = held;
    setDuel(held);
    void settleVersus(d, proposal).then((final) => {
      if (final) finishLiveHp(final);
    });
  }, [finishLiveHp, patchDeposit]);

  const adoptLiveHp = useCallback((snap: DuelSnap) => {
    noteRoomLobby(snap);
    const cur = duelRef.current;
    if (!cur || !isLiveHp(cur) || cur.phase !== "play") return;
    const final = adoptResult(cur, snap);
    if (final) finishLiveHp(final);
  }, [finishLiveHp]);

  const settleDuel = useCallback((d: Duel) => {
    if (d.phase !== "done" || duelSettled.current) return;
    if (isLiveHp(d)) {
      proposeLiveHp(d, d.forfeit != null ? makeHpResult(d, "forfeit", d.forfeit) : makeHpResult(d, "ko"));
      return;
    }
    duelSettled.current = true;
    killAuto(null);
    const link = duelLinkRef.current;
    if (d.kind === "online" && link) {
      const gen = settleGen.current;
      settlingRef.current = true;
      // A reload while the final write is in flight must not burn the deposit of a finished duel.
      if (d.forfeit == null) patchDeposit({ finished: true });
      // Final write first. The row it returns decides: a forfeit already recorded there wins over this
      // local finish, so a finish and a forfeit can never both be paid.
      // Never wait forever for the row: after 8 s the local result is paid (as before this check existed).
      const timeout = new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error("timeout")), 8000));
      void Promise.race([
        duelTick(link.room, link.seat ?? (link.role === "host" ? 0 : 1), d.seats[d.you]!.have, d.seats[d.you]!.score, {
          name: link.name,
          ante: Boolean(link.ante),
          net: false,
        }, d.round ?? link.round ?? 1),
        timeout,
      ])
        .then((snap) => reconcileDuel(d, snap))
        .catch(() => d)
        .then((synced) => {
          const final = synced.phase === "done" ? synced : d;
          if (gen === settleGen.current && duelRef.current?.room === d.room) {
            duelRef.current = final;
            setDuel(final);
          }
          settlingRef.current = false;
          payDuel(final);
        });
      return;
    }
    payDuel(d);
  }, [payDuel, patchDeposit, proposeLiveHp]);

  /** A round, 4KA TV, KONTROLA or a banner is still running: VZDAŤ waits (a forfeit must not keep a running win). */
  const roundRunning = () =>
    busyRef.current || inFsRef.current || fsSessionRef.current.left > 0 || pickOpenRef.current || bannerOpen.current;

  /**
   * Forfeit my seat. Online the room row moves to `<me>_out` only while nobody has finished; if that
   * conditional write does not land, the row (finish or the opponent's forfeit) decides instead.
   */
  const forfeitSelf = useCallback((cur: Duel, cause: "fold" | "idle" = "fold") => {
    if (cur.phase !== "play" || duelSettled.current || foldingRef.current) return;
    forfeitCauseRef.current = cause;
    const who = cur.kind === "online" ? cur.you : cur.turn;
    if (isLiveHp(cur)) {
      proposeLiveHp(cur, makeHpResult(cur, "forfeit", who));
      return;
    }
    const link = duelLinkRef.current;
    const local = () => {
      const live = duelRef.current;
      if (!live || live.phase !== "play" || duelSettled.current) return;
      const next = forfeitDuel(live, who);
      duelRef.current = next;
      setDuel(next);
      settleDuel(next);
    };
    if (cur.kind !== "online" || !link) {
      local();
      return;
    }
    foldingRef.current = true;
    const follow = async () => {
      const snap: DuelSnap = await duelPoll(link.room);
      const live = duelRef.current;
      if (!live || live.room !== cur.room || duelSettled.current) return;
      const next = reconcileDuel(live, snap);
      duelRef.current = next;
      setDuel(next);
      if (next.phase === "done") settleDuel(next);
    };
    void duelForfeitIf(
      link.room,
      link.seat ?? (link.role === "host" ? 0 : 1),
      cur.need,
      "self",
      { have: cur.seats[who]!.have, score: cur.seats[who]!.score },
      link.players ?? cur.seats.length,
    )
      .then(
        (ok) => (ok ? local() : follow().catch(() => {})),
        // Offline: forfeit locally; the opponent's client ends the duel on its own (silent seat).
        () => local(),
      )
      .finally(() => {
        foldingRef.current = false;
      });
  }, [settleDuel, proposeLiveHp]);

  const playRound = useCallback(
    async (opts?: { buy?: boolean; resumeFs?: boolean; resumeBonus?: boolean }) => {
      if (busyRef.current || chaseCardRef.current) return;
      const gate = duelRef.current;
      if (gate && isHpDuel(gate) && gate.phase === "play" && !opts?.resumeFs && !inFsRef.current && !opts?.buy && hpQueueFull(gate)) {
        triggerVsQueueWait();
        return;
      }
      if (
        gate &&
        gate.phase === "play" &&
        gate.kind === "online" &&
        !opts?.resumeFs &&
        !inFsRef.current &&
        !opts?.buy &&
        !canDuelSpin(gate)
      ) {
        return;
      }
      if (opts?.buy && duelRef.current) return;
      // Full hlásenie: the buy button plays an ordinary spin and that spin starts ZÁSAH.
      if (opts?.buy && heatRef.current >= HEAT_MAX && !chaseRef.current && !inFsRef.current) opts = undefined;
      busyRef.current = true;
      setBusy(true);
      abort.current.aborted = false;
      roundCashRef.current = 0;
      // Decided once: a round started outside a live duel never counts for it, one started inside stays
      // held back even if the duel ends while it runs (see the end of the round).
      const roundDuel = duelRef.current && duelRef.current.phase === "play" ? duelRef.current : null;
      roundEscrowRef.current = Boolean(roundDuel);
      roundHpRef.current = Boolean(roundDuel && isHpDuel(roundDuel));
      if (roundDuel && isHpDuel(roundDuel)) {
        const seatN = roundDuel.kind === "online" ? roundDuel.you : 0;
        hpSpinSeatRef.current = seatN;
        hpSpinStepsRef.current = [];
        hpSpinLiveRef.current = hpSpinResolvesNow(roundDuel, seatN);
        hpWorkMetersRef.current = hpSpinBaseMeters(roundDuel, seatN);
        beginTurn(roundDuel, hpSpinLiveRef.current);
        hpLiveShownRef.current = hpSpinLiveRef.current;
      }
      if (!opts?.buy && !opts?.resumeFs && !inFsRef.current) setDisplayWin(0);
      setTaxFly(null);

      try {

      const playFsSpins = async () => {
        const sess = fsSessionRef.current;
        let hitCap = false;
        const duelCap = roundEscrowRef.current ? Date.now() + 90_000 : 0;
        persistNow();
        while (sess.left > 0) {
          if (duelCap && Date.now() >= duelCap) {
            duelFastRef.current = true;
            abort.current.skip = true;
          }
          setFsLeft(sess.left);
          persistNow();
          lastTaxDeltaRef.current = 0;
          lastSuchoDeltaRef.current = 0;
          const inner = await runSequence({ free: true });
          sess.taxDelta = +(sess.taxDelta + lastTaxDeltaRef.current).toFixed(2);
          sess.suchoDelta = +(sess.suchoDelta + lastSuchoDeltaRef.current).toFixed(2);
          mergeTally(fsTallyRef.current, lastTallyRef.current);
          sess.left -= 1;
          sess.played += 1;
          setFsLeft(sess.left);
          const betNow = BETS[betIndexRef.current];
          sess.cash = +(sess.cash + lastPaidXRef.current * betNow).toFixed(2);
          sess.peak = Math.max(sess.peak, globalMultRef.current);
          if (!roundEscrowRef.current) setDisplayWin(+(sess.triggerCash + sess.cash).toFixed(2));
          if (extraFsRef.current > 0) {
            const add = extraFsRef.current;
            extraFsRef.current = 0;
            sess.extra += add;
            sess.left += add;
            sess.total += add;
            setFsLeft(sess.left);
            setFsTotal(sess.total);
            setMessage(`+${freeSpinsLabel(add)}`);
            // +5 announcement: thunder + Zber (no harp: harp is the exact-3 settle cue, already played if it was 3).
            sfx.playRetrigger();
            persistNow();
            await wait(dur(720), abort.current);
          }
          persistNow();
          if (inner === "max") {
            hitCap = true;
            break;
          }
          await wait(dur(160), abort.current);
        }
        duelFastRef.current = false;
        return hitCap;
      };

      const closeFs = async (hitCap: boolean, applyBoughtRank: (returned: number, extra: { mult: number; bannerHit: boolean; retriggers?: number }) => void) => {
        const sess = fsSessionRef.current;
        const betNow = BETS[betIndexRef.current];
        // sess.cash already holds the free spins net of the tax period; only a bonus resumed from an old save
        // still carries an end multiplier.
        const mul = sess.bought ? 1 : sess.modMul || 1;
        const fsPaid = +(sess.cash * mul).toFixed(2);
        const fsCash = fsPaid;
        const featureTotal = +(fsPaid + sess.triggerCash).toFixed(2);
        // Display only: the BEZ DANE / DAŇOVÝ ÚNIK step on the bonus part (the trigger spin was shown on its own).
        const fsDelta = +(fsPaid - sess.cash + sess.taxDelta).toFixed(2);
        // SUCHO part of the free spins (≤ 0, already inside sess.cash): its own chip after the tax one.
        const suchoD = sess.suchoDelta || 0;
        const fsTax: TaxFly | null =
          fsPaid > 0 && Math.abs(fsDelta) >= 0.01
            ? {
                kind: fsDelta < 0 ? "danUrad" : "bezDane",
                gross: +(featureTotal - fsDelta - suchoD).toFixed(2),
                net: +(featureTotal - suchoD).toFixed(2),
                delta: fsDelta,
              }
            : null;
        const fsSucho: TaxFly | null =
          fsPaid > 0 && suchoD <= -0.01 ? { kind: "sucho", gross: +(featureTotal - suchoD).toFixed(2), net: featureTotal, delta: suchoD } : null;
        /** Free-spin win before SUCHO: the win streak reads it (SUCHO only cuts credits). */
        const fsGameCash = +(fsPaid - suchoD).toFixed(2);
        await wait(400);
        setInFs(false);
        inFsRef.current = false;
        setFsLeft(0);
        setGlobalMult(0);
        globalMultRef.current = 0;
        if (fsTax) {
          // Gross first, then the modifier chip, then the meter glides to what is credited.
          setDisplayWin(fsTax.gross);
          setSpinWin(fsTax.gross);
          await wait(dur(520), abort.current);
          setTaxKey((k) => k + 1);
          setTaxFly(fsTax);
          sfx.playEvent("ev_tax_fly", () => sfx.playMult());
          await wait(dur(260), abort.current);
        }
        if (fsSucho) {
          setDisplayWin(fsSucho.gross);
          setSpinWin(fsSucho.gross);
          await wait(dur(380), abort.current);
          setTaxKey((k) => k + 1);
          setTaxFly(fsSucho);
          await wait(dur(260), abort.current);
        }
        if (!roundEscrowRef.current) {
          setDisplayWin(featureTotal);
          setSpinWin(featureTotal);
        }
        if (fsTax || fsSucho) await wait(dur(900), abort.current);
        const featureX = betNow > 0 ? featureTotal / betNow : 0;
        // 4KA TV pops no per-spin banners, so a massive bonus is announced once, at the end, before the summary.
        const massive = featureX >= WIN_POP_X.massive;
        const escrow = roundEscrowRef.current;
        const bought = sess.bought;
        const peak = sess.peak;
        const extra = sess.extra;
        const played = sess.played;
        const triggerCash = sess.triggerCash;
        const wasZasah = sess.zasah || undefined;
        // Credit + board + clear session + persist BEFORE any celebration wait.
        // Leaving mid-MASÍVNA / mid-fsTotal previously dropped fsPaid (KREDIT never moved; board best never updated).
        if (fsPaid > 0 && !escrow) {
          balanceRef.current = +(balanceRef.current + fsPaid).toFixed(2);
          setBalance(balanceRef.current);
        }
        if (featureTotal > 0 && !escrow) {
          bumpToday(
            0,
            featureTotal,
            winHow({
              mode: "PARKNET",
              spins: played,
              mult: peak,
              bought,
            }),
            betNow,
            {
              v: 1,
              mode: bought ? "buy" : "fs",
              pays: topPays(fsTallyRef.current),
              cans: topCans(fsTallyRef.current.cans),
              mult: peak > 1 ? peak : undefined,
              scatters: fsTallyRef.current.scatters >= 3 ? fsTallyRef.current.scatters : undefined,
              tumbles: recipeTumbles(fsTallyRef.current.tumbles),
              spins: played || undefined,
              extra: extra || undefined,
              ante: (!bought && fsAnteRef.current) || undefined,
              mod: mul !== 1 ? mul : undefined,
            },
          );
        }
        roundCashRef.current = roundHpRef.current ? 0 : featureTotal;
        noteStat({
          t: "fsEnd",
          total: fsPaid,
          trigger: triggerCash,
          played,
          extra,
          peak,
          bought,
          buyCost: bought ? +(betNow * buyXOf(tierRankRef.current)).toFixed(2) : 0,
          modMul: mul,
          gross: sess.cash,
          ms: Math.max(0, Date.now() - (fsStartedAtRef.current || Date.now())),
          empty: featureTotal <= 0,
          zasah: wasZasah,
          recipe: {
            v: 1,
            mode: bought ? "buy" : "fs",
            pays: topPays(fsTallyRef.current),
            cans: topCans(fsTallyRef.current.cans),
            mult: peak > 1 ? peak : undefined,
            scatters: fsTallyRef.current.scatters >= 3 ? fsTallyRef.current.scatters : undefined,
            tumbles: recipeTumbles(fsTallyRef.current.tumbles),
            spins: played || undefined,
            extra: extra || undefined,
            ante: (!bought && fsAnteRef.current) || undefined,
            mod: mul !== 1 ? mul : undefined,
          },
        });
        fsSessionRef.current = {
          left: 0,
          total: 0,
          cash: 0,
          played: 0,
          extra: 0,
          peak: 0,
          bought: false,
          triggerCash: 0,
          modMul: 1,
          taxDelta: 0,
          zasah: false,
          sucho: 1,
          suchoDelta: 0,
        };
        setFsZasah(false);
        persistNow();
        if (!roundEscrowRef.current) postLiveHit(playerIdRef.current, featureX, featureTotal);
        if (massive) {
          bannerOpen.current = true;
          setBanner("massive");
          setBannerAmount(featureTotal);
          setBannerTax(fsTax ?? fsSucho);
          setBannerX(featureX);
          setPhase("big");
          setTopLine("MASÍVNA VÝHRA");
          sfx.playMassiveWin();
          if (!roundEscrowRef.current) pauseAutoForCeremony();
          // Never auto-closes: autoplay waits here (paused) until the player taps it away. In a duel it does.
          // Win is already in the save — dismiss / navigate / reload cannot lose it.
          await waitForBanner(roundEscrowRef.current ? duelBannerMs("massive") : "click");
        }
        setBannerMeta({
          spins: played,
          extra,
          peakMult: peak,
          terminated: hitCap,
          zasah: wasZasah,
        });
        bannerOpen.current = true;
        setBanner("fsTotal");
        setBannerAmount(featureTotal);
        setBannerTax(fsTax ?? fsSucho);
        setPhase(hitCap ? "max" : "big");
        setTopLine("4KA TV SKONČILA");
        setMessage(!escrow && featureTotal > 0 ? `VÝHRA ${formatMoney(featureTotal)}` : "4KA TV SKONČILA");
        if (massive) sfx.playPayout();
        else if (featureTotal > 0 || hitCap) sfx.playBigWin();
        else sfx.playPayout();
        sfx.stopLiveBed();
        sfx.rerollBonusSet();
        if (!escrow) pauseAutoForCeremony();
        await waitForBanner(escrow ? duelBannerMs("fsTotal") : "click");
        // ULT-36: až po odkliknutí súhrnu 4KA TV sa Kontraband z rámu naraz vysype do kufra (len prezentácia).
        sweepRail();

        setBannerMeta(null);
        const stashed = pendingLiveTicketRef.current;
        pendingLiveTicketRef.current = null;
        if (stashed) await runTicket(stashed);
        if (!bought) {
          settleJob({
            win: fsCash > 0,
            dead: fsCash <= 0,
            tumbles: 0,
            live: true,
            ticket: stashed,
            pdf: false,
            signal: peak,
            clusters: 0,
            orbs: peak > 0,
            spun: false,
            featureOver: true,
          });
        } else {
          settleJob({
            win: false,
            dead: false,
            tumbles: 0,
            live: false,
            ticket: stashed,
            pdf: false,
            signal: 0,
            clusters: 0,
            orbs: false,
            spun: false,
            bought: true,
            buyOver: true,
            featureOver: true,
          });
        }
        setPhase("idle");
        setTopLine("SYMBOLY PLATIA KDEKOĽVEK NA OBRAZOVKE");
        await wait(600);
        if (bought) {
          applyBoughtRank(+(fsGameCash + triggerCash).toFixed(2), {
            mult: Math.max(1, peak),
            bannerHit: hitCap,
            retriggers: extra > 0 ? Math.round(extra / FS_RETRIGGER) : 0,
          });
        } else if (escrow) {
          // Held-back duel bonus: no rank from it.
        } else if (fsCash > 0) {
          noteResult(true);
        } else {
          noteResult(false);
        }
      };

      const makeApplyBought = (_betNow: number, buyCost: number, _buyXNow: number, _rankIdNow: string) =>
        (returned: number, _extra: { mult: number; bannerHit: boolean; retriggers?: number }) => {
          // ULT-40: kúpa 4KA TV už neposúva RP, ráta sa len séria (zisk = vrátilo aspoň cenu kúpy).
          noteResult(returned >= buyCost);
        };

      if (opts?.resumeBonus) {
        // A filled bar saved before a reload: play the mode that was drawn then (never a new draw).
        if (bonusPendingRef.current && !inFsRef.current && !roundEscrowRef.current) await runBonus();
        busyRef.current = false;
        setBusy(false);
        return;
      }

      if (opts?.resumeFs) {
        const sess = fsSessionRef.current;
        if (sess.left <= 0) {
          busyRef.current = false;
          setBusy(false);
          return;
        }
        const betNow = BETS[betIndexRef.current];
        const rankIdNow = tierRankRef.current;
        const buyXNow = buyXOf(rankIdNow);
        const buyCost = +(betNow * buyXNow).toFixed(2);
        setInFs(true);
        inFsRef.current = true;
        setPhase("fs");
        setFsLeft(sess.left);
        setFsTotal(sess.total);
        setDisplayWin(+(sess.triggerCash + sess.cash).toFixed(2));
        setMessage(freeSpinsLabel(sess.left));
        setTopLine(`4KA TV · ${sess.left}`);
        fsStartedAtRef.current = Date.now();
        noteStat({ t: "fsStart", bought: sess.bought, ante: false, scatters: 4, spins: sess.left });
        // mark resume on next fsEnd via empty flag unused — bump resume counter
        noteStat({
          t: "fsEnd",
          total: 0,
          trigger: 0,
          played: 0,
          extra: 0,
          peak: 0,
          bought: false,
          buyCost: 0,
          modMul: 1,
          gross: 0,
          ms: 0,
          resumed: true,
        });
        persistNow();
        sfx.startLiveBed();
        const hitCap = await playFsSpins();
        await closeFs(hitCap, makeApplyBought(betNow, buyCost, buyXNow, rankIdNow));
        // The same round filled the bar too: its bonus waits for the 4KA TV (as without a reload).
        if (bonusPendingRef.current && !roundEscrowRef.current) await runBonus();
        // A 4KA TV resumed inside a duel still counts as that round's duel spin.
        const resumedIn = duelRef.current;
        if (roundEscrowRef.current && resumedIn?.phase === "play") {
          const next = isHpDuel(resumedIn) ? commitTurn(resumedIn, resumedIn.kind === "online" ? resumedIn.you : 0, { steps: hpSpinStepsRef.current }, hpSpinLiveRef.current) : tickDuel(resumedIn, roundCashRef.current);
          duelRef.current = next;
          setDuel(next);
          duelBlanks.current = 0;
          if (next.phase === "done") settleDuel(next);
        }
        busyRef.current = false;
        setBusy(false);
        return;
      }

      const r = await runSequence(opts);
      if (r === "skip") {
        // Nothing was charged or played: no rank, no buy settle, no duel tick. Auto must not burn its count.
        if (autoRef.current) killAuto("AUTO STOP · MÁLO KREDITU");
        return;
      }
      const betNow = BETS[betIndexRef.current];
      const triggerCash = +(lastPaidXRef.current * betNow).toFixed(2);
      const rankIdNow = tierRankRef.current;
      const buyXNow = buyXOf(rankIdNow);
      const buyCost = +(betNow * buyXNow).toFixed(2);
      const mathRank = roundEscrowRef.current ? "kredit" : rankIdNow;
      const fsCount = fsTriggerSpins(triggerScatterRef.current, fsSpinsOf(mathRank));
      const applyBoughtRank = makeApplyBought(betNow, buyCost, buyXNow, rankIdNow);

      if (r === "fs" && roundHpRef.current && duelRef.current && isHpDuel(duelRef.current) && duelRef.current.phase === "play") {
        // VERSUS 4KA BONUS: namiesto zdržujúcich free spinov spustí jeden zo 4 náhodných efektov.
        const fx = rollVersusEffect(Math.random);
        const fxCode = effectToCode(fx);
        const who = hpSpinSeatRef.current;
        const curD = duelRef.current;
        const curMeters = hpWorkMetersRef.current ?? hpSpinBaseMeters(curD, who);
        if (hpSpinStepsRef.current.length > 0) {
          const lastIdx = hpSpinStepsRef.current.length - 1;
          hpSpinStepsRef.current = hpSpinStepsRef.current.map((st, idx) => (idx === lastIdx ? { ...st, fxId: fxCode } : st));
        } else {
          hpSpinStepsRef.current = [{ meters: curMeters, damage: 0, fxId: fxCode }];
        }
        if (hpSpinLiveRef.current) {
          const updated = applyHpBoardStep(curD, curMeters, 0, who, { fxId: fxCode });
          duelRef.current = updated;
          setDuel(updated);
        }
        const meta = VERSUS_FX_META[fx];
        showVsEffectCue(fx, who);
        setTopLine("4KA BONUS · " + meta.title);
        setMessage(meta.detail);
        sfx.playEvent("ev_versus_fx_trigger", () => sfx.playThunder());
        sfx.playEvent(meta.soundEvent, () => sfx.playWin("spark"));
      } else if (r === "fs") {
        await wait(300);
        fsTallyRef.current = { ...emptyTally(), scatters: triggerScatterRef.current };
        mergeTally(fsTallyRef.current, lastTallyRef.current);
        // tumbles = cascades during the free spins only, not the trigger spin
        fsTallyRef.current.tumbles = 0;
        fsAnteRef.current = Boolean(anteRef.current && !opts?.buy);
        const zasahFs = fsZasahArmed({
          triggerChasing: lastChasingRef.current,
          bought: Boolean(opts?.buy),
          duel: Boolean(roundEscrowRef.current || duelRef.current),
        });
        fsSessionRef.current = {
          left: fsCount,
          total: fsCount,
          cash: 0,
          played: 0,
          extra: 0,
          peak: 0,
          bought: Boolean(opts?.buy),
          triggerCash,
          // The tax period now pays per free spin (see runSequence), never as one end multiplier.
          modMul: 1,
          taxDelta: 0,
          zasah: zasahFs,
          // SUCHO: the whole 4KA TV pays with the multiplier of the spin that triggered / bought it.
          sucho: roundEscrowRef.current ? 1 : lastSuchoMulRef.current,
          suchoDelta: 0,
        };
        setFsZasah(zasahFs);
        setInFs(true);
        inFsRef.current = true;
        setPhase("fs");
        if (!roundEscrowRef.current) setDisplayWin(triggerCash);
        setGlobalMult(0);
        globalMultRef.current = 0;
        setFsLeft(fsCount);
        setFsTotal(fsCount);
        setMessage(freeSpinsLabel(fsCount));
        fsStartedAtRef.current = Date.now();
        noteStat({
          t: "fsStart",
          bought: Boolean(opts?.buy),
          ante: Boolean(fsAnteRef.current),
          scatters: triggerScatterRef.current,
          spins: fsCount,
          zasah: zasahFs || undefined,
        });
        persistNow();
        sfx.playFsStart();
        sfx.startLiveBed();
        bannerOpen.current = true;
        setBanner("fs");
        setBannerAmount(fsCount);
        setBannerTax(null);
        setTopLine(`GRATULUJEME · 4KA TV · ${fsCount}`);
        await waitForBanner();
        await wait(200);

        const hitCap = await playFsSpins();
        await closeFs(hitCap, applyBoughtRank);
      } else if (opts?.buy) {
        applyBoughtRank(triggerCash, { mult: 1, bannerHit: r === "max" });
      }

      if (r === "max" || roundEscrowRef.current) {
        kontrolaArmedRef.current = false;
        if (bonusPendingRef.current) {
          const dropped = bonusPendingRef.current;
          bonusPendingRef.current = null;
          // Max win and a duel round never play the bar. Gold reserved on that spin goes back on the SIM.
          if (dropped.gold) {
            zlatyRef.current = abortGold(zlatyRef.current, dropped.gold.day);
            setZlaty(zlatyRef.current);
          }
          persistNow();
        }
      } else if (r === "pick" || kontrolaArmedRef.current) {
        kontrolaArmedRef.current = false;
        await runBonus();
      }

      if (tiketSpinRef.current) {
        const td = tiketSpinCheck();
        if (!td.go) killAuto(tiketSpinReason(td.stop));
      }

      if (autoRef.current && !tiketSpinRef.current && autoHaltRef.current && !duelRef.current && !chaseRef.current && balanceRef.current <= autoFloorRef.current) {
        killAuto("AUTO STOP · 50% KREDIT");
        noteStat({ t: "ui", what: "autoStop", why: "credit" });
      }

      const live = duelRef.current;
      if (roundEscrowRef.current && live && live.phase === "done" && !skipDuelTick.current && !isHpDuel(live)) {
        // The duel ended while this round ran (the opponent forfeited or timed out): the held-back
        // win of this round belongs to this player. A self-forfeit cannot happen mid-round (VZDAŤ is locked).
        const won = roundCashRef.current;
        const mineOut = live.kind === "online" && live.forfeit === live.you;
        if (won > 0 && !mineOut) {
          setBalance((b) => +(b + won).toFixed(2));
          // Board: label it like a settled duel. Without a label the server keeps the previous best's text
          // next to this new amount (board_put2 ignores an empty how), so the row showed the wrong win type.
          const mineScore = Math.round(live.seats[live.you]?.score ?? 0);
          const otherScore = Math.max(0, ...live.seats.filter((_, i) => i !== live.you).map((st) => Math.round(st.score)));
          bumpToday(0, won, winHow({ mode: "DUEL", duel: `${mineScore} vs ${otherScore}` }), BETS[betIndexRef.current] ?? 0, {
            v: 1,
            mode: "duel",
            pays: [],
            vs: [mineScore, otherScore],
          });
        }
      }
      if (roundEscrowRef.current && live?.phase === "play" && !skipDuelTick.current) {
        const next = isHpDuel(live) ? commitTurn(live, live.kind === "online" ? live.you : 0, { steps: hpSpinStepsRef.current }, hpSpinLiveRef.current) : tickDuel(live, roundCashRef.current);
        duelRef.current = next;
        setDuel(next);
        duelBlanks.current = 0;
        if (next.phase === "swap" || next.phase === "done") killAuto(null);
        if (next.phase === "done") settleDuel(next);
      }
    } catch {
      // The app failed inside a duel round: the player is not to blame, the deposit comes back.
      if (roundEscrowRef.current && depositRef.current?.started) {
        settleDeposit("appError", { toast: false });
        setJobToast("CHYBA HRY · VSTUP SPÄŤ");
      }
      sfx.stopLiveBed();
      sfx.stopSpin();
      sfx.stopAnticipate();
      setBanner(null);
      bannerOpen.current = false;
      setPhase(inFsRef.current ? "fs" : "idle");
      setAnticipate(false);
      setHoldGrid(null);
      setSpinStrips(null);
      // KONTROLA clears its pending row when it starts. A crash before the result must not leave the day spent.
      // Ž-BOX / KOLESO keep pending gold and replay it, so they are left for goldOnLoad.
      if (zlatyRef.current.openDay && !bonusPendingRef.current?.gold) {
        zlatyRef.current = abortGold(zlatyRef.current, zlatyRef.current.openDay);
        setZlaty(zlatyRef.current);
        persistNow();
      }
    } finally {
      hpLiveShownRef.current = false;
      busyRef.current = false;
      setBusy(false);
      roundEscrowRef.current = false;
      roundHpRef.current = false;
      abort.current.skip = false;
      abort.current.aborted = false;
    }
  },
    [dur, runSequence, waitForBanner, runBonus, noteResult, persistNow, runTicket, settleJob, settleDuel, bumpToday, settleDeposit],
  );

  useEffect(() => {
    if (!started || !hydrated || resumeOnce.current || nocnaLockRef.current) return;
    if (!inFsRef.current || fsSessionRef.current.left <= 0) return;
    resumeOnce.current = true;
    void playRound({ resumeFs: true });
  }, [started, hydrated, playRound]);

  useEffect(() => {
    if (!started || !hydrated || bonusResumeOnce.current || nocnaLockRef.current) return;
    if (!bonusPendingRef.current || inFsRef.current || fsSessionRef.current.left > 0 || duelRef.current) return;
    bonusResumeOnce.current = true;
    const t = window.setTimeout(() => void playRound({ resumeBonus: true }), 600);
    return () => window.clearTimeout(t);
  }, [started, hydrated, playRound]);

  const stopReels = useCallback(() => {
    noteStat({ t: "ui", what: "stopReels" });
    abort.current.skip = true;
    setReelFast(true);
    sfx.stopAnticipate();
  }, [noteStat]);

  /** A duel lobby is open (code shown / waiting for start): no spins until the duel starts or the lobby closes. */
  const inDuelLobby = () => Boolean(duelLinkRef.current && !duelRef.current);

  const spin = useCallback(async () => {
    if (!started || staleRef.current) return;
    if (busyRef.current) return;
    if (inDuelLobby()) return;
    if (inFsRef.current) {
      void playRound({ resumeFs: true });
      return;
    }
    const d = duelRef.current;
    if (d) {
      if (d.phase !== "play") return;
      if (!canDuelSpin(d)) return;
    }
    await playRound();
  }, [started, playRound]);

  const buyBonus = useCallback(() => {
    if (chaseRef.current) {
      setJobToast("Počas ZÁSAHU zamknuté");
      return;
    }
    if (!started || busyRef.current || inFsRef.current) return;
    if (duelRef.current || duelLinkRef.current) return;
    if (heatRef.current >= HEAT_MAX) {
      setBuyAsk(false);
      void playRound();
      return;
    }
    setBuyAsk(true);
  }, [started, playRound]);

  const cancelBuy = useCallback(() => setBuyAsk(false), []);

  const confirmBuy = useCallback(async () => {
    if (chaseRef.current) {
      setJobToast("Počas ZÁSAHU zamknuté");
      return;
    }
    if (!started || busyRef.current || inFsRef.current || duelRef.current) return;
    if (heatRef.current >= HEAT_MAX) {
      setBuyAsk(false);
      await playRound();
      return;
    }
    setBuyAsk(false);
    await playRound({ buy: true });
  }, [started, playRound]);

  const ensureDaily = useCallback(() => {
    const day = deskToday();
    const cur = dailyRef.current;
    if (cur && cur.day === day && cur.cards.length === 3) {
      // ULT-32: POT is offered only from bet 50; swap an unplayed POT card if the bet dropped since the deal.
      // Tikety podľa tieru: neodohrané sa prepočítajú pri zmene stupňa tieru.
      const potFixed = dropUnplayablePot(cur, balanceRef.current, BETS[betIndexRef.current], createRng(), dealCtxNow());
      const fixed = refreshDaily(potFixed, balanceRef.current, BETS[betIndexRef.current], createRng(), dealCtxNow(), jobRef.current?.id);
      if (fixed !== cur) {
        dailyRef.current = fixed;
        setDaily(fixed);
      }
      return fixed;
    }
    const next = freshDaily(createRng(), balanceRef.current, BETS[betIndexRef.current], day, dealCtxNow());
    dailyRef.current = next;
    setDaily(next);
    return next;
  }, []);

  const openSpend = useCallback(() => {
    if (chaseRef.current) {
      setJobToast("Počas ZÁSAHU zamknuté");
      return;
    }
    if (busyRef.current || inFsRef.current) return;
    if (duelRef.current) return;
    if (!canSpend(balanceRef.current)) return;
    ensureDaily();
    if (!jobRef.current) {
      const dealt = dealJobs(createRng(), balanceRef.current, BETS[betIndexRef.current], dealCtxNow());
      setJobOffer(dealt.filter((c) => c.mystery));
    }
    setSpendOpen(true);
    sfx.playClick();
  }, [ensureDaily]);

  const takeJob = useCallback((card: JobCard) => {
    if (chaseRef.current) {
      setJobToast("Počas ZÁSAHU zamknuté");
      return;
    }
    if (busyRef.current || inFsRef.current || jobRef.current || duelRef.current) return;
    if (!canSpend(balanceRef.current)) return;
    if (balanceRef.current < card.stake) return;
    const board = dailyRef.current;
    if (!card.mystery) {
      const i = board?.cards.findIndex((c) => c.id === card.id) ?? -1;
      if (!board || i < 0 || board.marks[i]) return;
    }
    const betNow = BETS[betIndexRef.current];
    // ULT-32: POT is offered only from bet 50. A card left over from a higher bet is swapped silently, never taken.
    if (jobNeedsPot(card) && !potOffered(betNow)) {
      ensureDaily();
      if (card.mystery) {
        const dealt = dealJobs(createRng(), balanceRef.current, betNow, dealCtxNow());
        setJobOffer(dealt.filter((c) => c.mystery));
      }
      return;
    }
    const taken = { ...card, lockBet: card.lockBet || betNow };
    noteStat({
      t: "job",
      phase: "take",
      card: {
        floor: taken.floor,
        kind: taken.kind,
        stake: taken.stake,
        payout: taken.payout,
        spun: taken.spun,
        limit: taken.limit,
        mystery: taken.mystery,
        kindB: taken.kindB,
        tries: taken.tries,
        triesUsed: taken.triesUsed,
      },
    });
    {
      // After paying the ticket there must be credit for at least one spin at the locked bet
      // (a buy ticket: for the buy). Otherwise it would be dead on arrival.
      const rankIdNow = tierRankRef.current;
      const left = +(balanceRef.current - taken.stake).toFixed(2);
      const spinCost = BETS[betIndexRef.current];
      const buyCost = +(spinCost * buyXOf(rankIdNow)).toFixed(2);
      if (left < spinCost || jobParknetBroke(taken, left, spinCost, buyCost)) {
        setJobToast("Málo kreditu na tiket aj točenie");
        return;
      }
    }
    setBalance((b) => +(b - taken.stake).toFixed(2));
    jobRef.current = taken;
    setJob(taken);
    job2Ref.current = null;
    setJob2(null);
    veduckoRef.current = veduckoTicket(veduckoRef.current);
    writeVeducko(veduckoRef.current);
    setTicketSeal(null);
    setSpendOpen(Boolean(taken.mystery));
    setTicketFx({ id: Date.now(), kind: "pay", job: taken });
    setTopLine(`${jobShownGoal(taken)} · stávka ${formatMoney(taken.lockBet)} zamknutá`);
    if (taken.mystery) {
      setJobToast(`OTRS OTVORENÝ · ${jobShownGoal(taken)}`);
    }
    sfx.playClick();
  }, []);

  const startAuto = useCallback((n: number) => {
    if (busyRef.current) {
      setJobToast("Počkaj, kým dotočí");
      return;
    }
    if (inFsRef.current) {
      setJobToast("Počas 4KA TV zamknuté");
      return;
    }
    if (chaseRef.current) {
      setJobToast("Počas ZÁSAHU zamknuté");
      return;
    }
    if (inDuelLobby()) {
      setJobToast("Najprv spusti VERSUS");
      return;
    }
    const d = duelRef.current;
    if (d && (d.phase !== "play" || !canDuelSpin(d))) {
      setJobToast("Teraz nie si na ťahu");
      return;
    }
    const capped = d ? Math.min(n, duelLeft(d)) : n;
    if (capped <= 0) {
      setJobToast("VERSUS je dohraný");
      return;
    }
    tiketSpinRef.current = false;
    tiketSpinIdRef.current = null;
    tiketSpinId2Ref.current = null;
    setTiketSpin(false);
    autoFloorRef.current = balanceRef.current * 0.5;
    autoHoldRef.current = false;
    autoHoldLeftRef.current = 0;
    autoRef.current = true;
    autoLeftRef.current = capped;
    setAutoReason(null);
    setAutoOn(true);
    setAutoLeft(capped);
  }, []);

  /** Tiket spin decision from live refs. */
  const tiketSpinCheck = useCallback(() => {
    const cur = jobRef.current;
    const seal = ticketSealRef.current;
    const betNow = BETS[betIndexRef.current];
    const perk = perkOf(tierRankRef.current);
    const stake = anteRef.current ? +(betNow * perk.anteMul).toFixed(2) : betNow;
    const buyMode = tiketNeedsBuy(cur);
    const buyCost = +(betNow * buyXOf(tierRankRef.current)).toFixed(2);
    return tiketSpinDecide({
      trackedId: tiketSpinIdRef.current,
      activeId: cur ? cur.id : null,
      trackedB: tiketSpinId2Ref.current,
      activeB: job2Ref.current ? job2Ref.current.id : null,
      sealedB: sealLogRef.current.find((x) => x.id === tiketSpinId2Ref.current) ?? null,
      sealed: sealLogRef.current.find((x) => x.id === tiketSpinIdRef.current) ?? (seal ? { id: seal.job.id, verdict: seal.verdict } : null),
      balance: balanceRef.current,
      stake,
      freeSpin: inFsRef.current || fsSessionRef.current.left > 0,
      minBet: BETS[0],
      buyMode,
      buyCost,
    });
  }, []);

  const beginTiketSpinLoop = useCallback((cur: JobCard) => {
    tiketSpinIdRef.current = cur.id;
    tiketSpinId2Ref.current = job2Ref.current ? job2Ref.current.id : null;
    const d = tiketSpinCheck();
    if (!d.go) {
      tiketSpinIdRef.current = null;
      setJobToast(tiketSpinReason(d.stop));
      return;
    }
    autoFloorRef.current = 0;
    autoHoldRef.current = false;
    autoHoldLeftRef.current = 0;
    autoRef.current = true;
    autoLeftRef.current = 1_000_000;
    tiketSpinRef.current = true;
    setTiketSpin(true);
    setAutoReason(null);
    setAutoOn(true);
    setAutoLeft(1_000_000);
  }, [tiketSpinCheck]);

  const startTiketSpin = useCallback(() => {
    if (busyRef.current) {
      setJobToast("Počkaj, kým dotočí");
      return;
    }
    if (inFsRef.current) {
      setJobToast("Počas 4KA TV zamknuté");
      return;
    }
    if (chaseRef.current) {
      setJobToast("Počas ZÁSAHU zamknuté");
      return;
    }
    if (inDuelLobby() || duelRef.current) {
      setJobToast("TIKET SPIN · VO VERSUS NIE");
      return;
    }
    const cur = jobRef.current;
    if (!cur) {
      setJobToast(tiketSpinReason("no_ticket"));
      return;
    }
    if (tiketNeedsBuy(cur)) {
      const betNow = BETS[betIndexRef.current];
      const buyCost = +(betNow * buyXOf(tierRankRef.current)).toFixed(2);
      const est = tiketBuyEstimate(cur, buyCost);
      setTiketBuyAsk({
        minCredit: est.minCredit,
        buyCost,
        buysNeeded: est.buysNeeded,
        canAfford: balanceRef.current >= buyCost,
        title: cur.title,
      });
      return;
    }
    beginTiketSpinLoop(cur);
  }, [beginTiketSpinLoop]);

  const cancelTiketBuySpin = useCallback(() => setTiketBuyAsk(null), []);

  const confirmTiketBuySpin = useCallback(() => {
    const ask = tiketBuyAsk;
    setTiketBuyAsk(null);
    const cur = jobRef.current;
    if (!cur || !ask) return;
    if (balanceRef.current < ask.buyCost) {
      setJobToast("Málo kreditu na kúpu 4KA TV");
      return;
    }
    beginTiketSpinLoop(cur);
  }, [tiketBuyAsk, beginTiketSpinLoop]);

  const stopAuto = useCallback(() => {
    // A win or jackpot screen owns the tap (VIDENÉ). That click must not also hit STOP.
    if (bannerOpen.current || jpShowRef.current || autoHoldRef.current || Date.now() < ceremonyUntil.current) return;
    killAuto(null);
  }, [killAuto]);

  useEffect(() => {
    playRoundRef.current = () => playRound();
    playBuyRoundRef.current = () => playRound({ buy: true });
  }, [playRound]);

  useEffect(() => {
    if (!autoOn || busy || inFs || !started || nocnaLockRef.current) return;
    if (bannerOpen.current || jpShowRef.current || autoHoldRef.current) return;
    if (autoLeft <= 0) {
      setAutoOn(false);
      autoRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      if (!autoRef.current || busyRef.current || bannerOpen.current || jpShowRef.current || autoHoldRef.current) return;
      if (inDuelLobby()) return;
      const live = duelRef.current;
      if (live && hpHitQueue.until() > Date.now()) {
        setAutoPace((n) => n + 1);
        return;
      }
      if (live && !canDuelSpin(live)) return;
      if (tiketSpinRef.current) {
        const td = tiketSpinCheck();
        if (!td.go) {
          killAuto(tiketSpinReason(td.stop));
          return;
        }
      }
      const next = tiketSpinRef.current ? autoLeftRef.current : Math.max(0, autoLeftRef.current - 1);
      autoLeftRef.current = next;
      setAutoLeft(next);
      if (tiketSpinRef.current && tiketNeedsBuy(jobRef.current)) {
        void playBuyRoundRef.current();
      } else {
        void playRoundRef.current();
      }
    }, duel ? versusAutoDelay(Date.now(), hpHitQueue.until()) : 200);
    return () => window.clearTimeout(timer);
  }, [autoOn, autoLeft, busy, inFs, started, duel, autoPace]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" && e.code !== "Enter" && e.code !== "Escape") return;
      e.preventDefault();
      if (!started || nocnaLockRef.current) return;
      if (statsOpenRef.current) {
        if (e.code === "Escape") setStatsOpen(false);
        return;
      }
      if (pickOpenRef.current) {
        if (pickEndedRef.current && (e.code === "Space" || e.code === "Enter")) finishPick();
        return;
      }
      if (stripWait.current) {
        finishModeStrip();
        return;
      }
      if (zboxWait.current || kolesoWait.current || zvrateneWait.current) return;
      if (jpWait.current) {
        dismissJp();
        return;
      }
      if (bannerOpen.current) {
        closeBanner();
        return;
      }
      if (fsRevealWait.current && (e.code === "Space" || e.code === "Enter" || e.code === "Escape")) {
        e.preventDefault();
        closeFsReveal();
        return;
      }
      if (chaseCardRef.current && (e.code === "Space" || e.code === "Enter" || e.code === "Escape")) {
        chaseCardRef.current = null;
        setChaseCard(null);
        return;
      }
      if (busyRef.current || staleRef.current) return;
      if (inFsRef.current) {
        // Free spins left paused (error / reload) resume from the keyboard too.
        if (fsSessionRef.current.left > 0) void playRound({ resumeFs: true });
        return;
      }
      if (inDuelLobby()) return;
      const live = duelRef.current;
      if (live && !canDuelSpin(live)) return;
      void playRound();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [started, playRound, stopReels, closeBanner, dismissJp, finishPick, finishModeStrip, closeFsReveal]);

  /** A deposit left pending with no duel or lobby around it (should not happen): refund it before a new one. */
  useEffect(() => {
    bindWallet(deviceId, (entryId, msg) => {
      const d = depositRef.current;
      if (!d || d.id !== entryId) return;
      const back = depositTotal(d);
      setDeposit(null);
      balanceRef.current = +(balanceRef.current + back).toFixed(2);
      setBalance((b) => +(b + back).toFixed(2));
      persistNow();
      setJobToast(msg);
      const cur = duelRef.current;
      if (cur && cur.phase === "play") forfeitSelf(cur);
      else endDuelRef.current();
    });
  }, [deviceId, forfeitSelf, persistNow, setDeposit]);

  const clearStaleDeposit = () => {
    const d = depositRef.current;
    if (d) settleDeposit(d.started ? "roomFailure" : "notStarted", { toast: false });
  };

  // Crash marker: an uncaught error during a running duel makes the next (user) reload count as the
  // app's fault (refund) for APP_RELOAD_FRESH_MS.
  useEffect(() => {
    const onError = () => {
      if (depositRef.current?.started) writeAppReloadMarker("crash");
    };
    window.addEventListener("error", onError);
    return () => window.removeEventListener("error", onError);
  }, []);

  const duelSpinOpen = Boolean(
    duel && duel.kind === "online" && duel.phase === "play" && !busy && !inFs && canDuelSpin(duel),
  );
  const duelMyHave = duel ? duel.seats[duel.you].have : -1;
  useEffect(() => {
    if (!duelSpinOpen) return;
    // Re-armed after every blank too (duelMyHave changes), so an idle seat reaches the forfeit.
    const t = window.setTimeout(() => {
      const cur = duelRef.current;
      if (!cur || cur.phase !== "play" || busyRef.current || inFsRef.current || !canDuelSpin(cur)) return;
      if (import.meta.env.DEV && (window as unknown as { __versusTest?: unknown }).__versusTest) return;
      const step = blankStep(duelBlanks.current);
      duelBlanks.current = step.blanks;
      duelBlankTotal.current += 1;
      if (step.forfeit) {
        forfeitSelf(cur, "idle");
        return;
      }
      // VERSUS: vynechané točenie tiež nič nestojí.
      const next = isHpDuel(cur) ? commitTurn(cur, cur.kind === "online" ? cur.you : 0, { steps: [] }, false) : tickDuel(cur, 0);
      duelRef.current = next;
      setDuel(next);
      setTopLine(`ČAS · SPIN ${next.seats[cur.you].have} = 0`);
      if (next.phase === "done") settleDuel(next);
    }, VERSUS_T.turnTimeout);
    return () => window.clearTimeout(t);
  }, [duelSpinOpen, duelMyHave, settleDuel, forfeitSelf]);

  // Local preview HP battle: the opponent is simulated in this browser and spins on its own clock,
  // so the local player can spin several times in a row. Its spins enter the alternating turn queue.
  const hpOnlineRoom = duel && duel.mode === "hp" && duel.kind === "online" && duel.room ? duel.room : "";
  const hpOnlineSeat = duel && duel.kind === "online" ? duel.you : 0;
  const hpOnlineRound = duel && duel.kind === "online" ? (duel.round ?? 1) : 1;
  const adoptRef = useRef(adoptLiveHp);
  adoptRef.current = adoptLiveHp;
  const settleRef = useRef(settleDuel);
  settleRef.current = settleDuel;
  useEffect(() => {
    const cur = duelRef.current;
    if (!hpOnlineRoom || !cur || !isLiveHp(cur)) {
      closeVersus();
      return;
    }
    openVersus(cur, {
      get: () => duelRef.current,
      set: (next) => {
        duelRef.current = next;
        setDuel(next);
      },
      end: (next) => settleRef.current(next),
      adopt: (snap) => adoptRef.current(snap),
    });
    return () => closeVersus();
  }, [hpOnlineRoom, hpOnlineSeat, hpOnlineRound]);

  // Hits & queue window effects from resolved turns: damage, brutal damage, healing, nothing.
  useEffect(() => {
    watchTurns((turns, d) => {
      const me = d.kind === "online" ? d.you : 0;
      const shownLive = hpLiveShownRef.current;
      hpLiveShownRef.current = false;
      const groups: { seat: number; dmg: number }[] = [];
      for (const t of turns) {
        if (shownLive && t.seat === me) continue;
        const target = d.seats.length === 2 ? 1 - t.seat : t.seat === me ? 1 : me;
        const tMax = d.seats[target]?.maxHp ?? 1;
        const kind = t.kind ?? classifyQueueKind(t.dmg, t.heal, tMax);
        const qSfx = queueKindSoundEvent(kind);
        if (kind === "brutal") sfx.playEvent(qSfx, () => sfx.playThunder());
        else if (kind === "damage") sfx.playEvent(qSfx, () => sfx.playWin("spark"));
        else if (kind === "healing") {
          sfx.playEvent(qSfx, () => sfx.playWin("spark"));
          if (t.seat === me && t.heal > 0) {
            const myMax = d.seats[me]?.maxHp ?? 1;
            emitVersusFx({ kind: "heal", hp: t.heal, pct: Math.round((t.heal / myMax) * 100), best: Math.round((t.heal / myMax) * 100), queued: false, full: false });
          }
        } else {
          sfx.playEvent(qSfx, () => sfx.playClick());
        }
        if (t.fx) {
          showVsEffectCue(t.fx, t.seat);
          sfx.playEvent(VERSUS_FX_META[t.fx].soundEvent, () => sfx.playThunder());
        }
        if (t.dmg > 0) {
          const attacker = t.seat;
          const last = groups[groups.length - 1];
          if (last && last.seat === attacker) last.dmg = Math.round((last.dmg + t.dmg) * 100) / 100;
          else groups.push({ seat: attacker, dmg: t.dmg });
        }
      }
      for (const g of groups) {
        const attacker = g.seat;
        const target = d.seats.length === 2 ? 1 - attacker : attacker === me ? 1 : me;
        const tHp = d.seats[target]?.hp ?? 0;
        const tMax = d.seats[target]?.maxHp ?? 1;
        const sev = hitSeverity(g.dmg, tMax, tHp);
        hpHitSeq.current += 1;
        hpHitQueue.resolved({ key: hpHitSeq.current, attacker, target, damage: g.dmg, severity: sev, hits: [], targetHpAfter: tHp, targetMaxHp: tMax });
        if (!reducedMotion()) {
          setShake(true);
          window.setTimeout(() => setShake(false), sev === "finish" || sev === "brutal" ? VERSUS_T.shakeBig : VERSUS_T.shake);
        }
      }
    });
    return () => {
      watchTurns(null);
      hpHitQueue.clear();
    };
  }, [hpHitQueue, showVsEffectCue]);

  const hpLocalOn = Boolean(duel && duel.mode === "hp" && duel.kind !== "online");
  useEffect(() => {
    if (hpLocalOn) resetVersusUi();
  }, [hpLocalOn]);

  const hpBotOn = Boolean(duel && duel.mode === "hp" && duel.kind === "hotseat" && duel.phase === "play");
  useEffect(() => {
    if (!hpBotOn) return;
    const t = window.setInterval(() => {
      const cur = duelRef.current;
      if (!cur || cur.mode !== "hp" || cur.kind !== "hotseat" || cur.phase !== "play") return;
      const opp = 1;
      const seat = cur.seats[opp];
      if (!seat || seat.out) return;
      if ((seat.hp ?? 0) <= 0 && cur.hpMatch !== opp) return;
      const bet = cur.bet;
      const rng = Math.random;
      const heal = (g: Cell[][]) => { const d = zeusDrop(g, rng, healDropCount(rng)); return markHealCans(d.grid, d.drops, rng); };
      const budget = newSpinBudget();
      const power = deckSlotPower(getDeck());
      const oppDeckPow = seat.deckPower ?? deckPower(getDeck());
      const mySeatPow = cur.seats[cur.you]?.deckPower ?? deckPower(getDeck());
      let board = heal(generateGrid(rng, false));
      let meters = hpSpinBaseMeters(cur, opp);
      const steps: HpQueuedStep[] = [];
      for (let guard = 0; guard < 24; guard++) {
        const ev = evaluate(board);
        const step = combatStep(budget, meters, board, ev.wins, bet, power, 1, {
          deckPower: oppDeckPow,
          opponentDeckPower: mySeatPow,
          attackerHp: seat.hp,
          attackerMaxHp: seat.maxHp,
          isFirstHitInSpin: guard === 0,
        });
        meters = step.meters;
        steps.push(step.step);
        const mask = ev.winMask.map((row, r) => row.map((v, c) => (board[r]![c]!.kind === "scatter" || board[r]![c]!.kind === "park" ? false : v)));
        if (!ev.wins.some((w) => w.payId !== "scatter") || !mask.some((row) => row.some(Boolean))) break;
        board = heal(tumble(board, mask, rng, false));
      }
      const next = commitTurn(cur, opp, { steps }, false);
      duelRef.current = next;
      setDuel(next);
      if (next.phase === "done") settleDuel(next);
    }, VERSUS_T.localOpponent);
    return () => window.clearInterval(t);
  }, [hpBotOn, settleDuel]);

  const flushRematch = useCallback(() => {
    const cur = duelRef.current;
    const pending = pendingRematchRef.current;
    const want = wantRematchRef.current;
    if (!want && !pending) return;
    if (cur && cur.phase === "play" && pending && (cur.round ?? 1) >= (pending.round ?? 1)) {
      pendingRematchRef.current = null;
      wantRematchRef.current = false;
      return;
    }
    if (!cur || cur.phase !== "done" || cur.aborted) return;
    if (rematchLockRef.current || settlingRef.current || depositRef.current || roundRunning()) return;
    const tj = jobRef.current;
    const reserve = tj ? ticketReserve(tj, buyXOf(tierRankRef.current)) : 0;
    const noEntry = entryBlock(reserve);
    if (noEntry) {
      wantRematchRef.current = false;
      pendingRematchRef.current = null;
      setJobToast(noEntry);
      return;
    }
    const startLocal = (round: number, ante: boolean) => {
      rematchLockRef.current = false;
      wantRematchRef.current = false;
      pendingRematchRef.current = null;
      settleGen.current += 1;
      duelSettled.current = false;
      duelBlanks.current = 0;
      duelBlankTotal.current = 0;
      duelStartedAtRef.current = Date.now();
      duelPaidRef.current = false;
      forfeitCauseRef.current = null;
      abortReasonRef.current = "roomFailure";
      setAnte(ante);
      anteRef.current = ante;
      const i = BETS.reduce((best, v, idx) => (Math.abs(v - cur.bet) < Math.abs(BETS[best] - cur.bet) ? idx : best), 0);
      setBetIndex(i);
      betIndexRef.current = i;
      const link = duelLinkRef.current;
      if (cur.kind === "online" && link) {
        const nextLink: DuelLink = { ...link, round };
        duelLinkRef.current = nextLink;
        setDuelLink(nextLink);
        payEntry("online", link.room, true);
      } else {
        payEntry("hotseat", "", true);
      }
      const hpSnap = (calcMachineHp(getDeck()).maxHp * liveVersusHpMultiplier());
      const next = startDuel({
        mode: cur.mode === "live" ? "spins" : cur.mode,
        names: cur.seats.map((s) => s.name),
        bet: cur.bet,
        kind: cur.kind,
        you: cur.you,
        room: cur.room,
        need: cur.need,
        round: cur.kind === "online" ? round : undefined,
        seatHp: cur.mode === "hp" ? cur.seats.map((s) => s.maxHp ?? hpSnap) : undefined,
        seatPower: cur.mode === "hp" ? cur.seats.map((s) => s.deckPower ?? deckPower(getDeck())) : undefined,
      });
      duelRef.current = next;
      setDuel(next);
      setDuelVotes([]);
      rematchVoteFired.current = false;
      dissolveFired.current = false;
      setDuelOpen(false);
      setTopLine(`${versusMode(next.seats.length).label} · ODVETA`);
      sfx.playClick();
    };
    if (cur.kind !== "online") {
      rematchLockRef.current = true;
      startLocal(1, anteRef.current);
      return;
    }
    const link = duelLinkRef.current;
    if (!link) return;
    const ante = pending?.ante ?? link.ante;
    if (pending && !want) {
      if (pending.names.some((n) => !n)) {
        pendingRematchRef.current = null;
        setJobToast("Niekto odišiel z miestnosti.");
        return;
      }
      rematchLockRef.current = true;
      startLocal(pending.round ?? (cur.round ?? 1) + 1, ante);
      return;
    }
    rematchLockRef.current = true;
    wantRematchRef.current = false;
    const fromRound = cur.round ?? link.round ?? 1;
    void duelRematch(link.room, fromRound, cur.seats.length)
      .then(async (snap) => {
        const live = snap ?? (await duelPoll(link.room).catch(() => null));
        if (!live || live.round <= fromRound) {
          rematchLockRef.current = false;
          rematchVoteFired.current = false;
          pendingRematchRef.current = null;
          return;
        }
        if (!live.seats.every((s) => s.name)) {
          rematchLockRef.current = false;
          setJobToast("Niekto odišiel z miestnosti.");
          return;
        }
        if (duelRef.current?.phase === "play" && (duelRef.current.round ?? 1) === live.round) {
          rematchLockRef.current = false;
          pendingRematchRef.current = null;
          return;
        }
        startLocal(live.round, live.ante);
      })
      .catch(() => {
        rematchLockRef.current = false;
        setJobToast("Odveta sa nepodarila.");
      });
  }, [payDeposit]);
  rematchFlushRef.current = flushRematch;

  const closeFinishedDuel = () => {
    const cur = duelRef.current;
    const link = duelLinkRef.current;
    if (cur && cur.phase === "play") return;
    if (link && !cur) void duelLeave(link.room, link.seat ?? link.role, link.players ?? 2).catch(() => {});
    if (link?.matched) clearVersusPairing(deviceId);
    if (!cur) settleDeposit(depositRef.current?.started ? "roomFailure" : "notStarted");
    else if (cur.phase === "done" && !settlingRef.current) settleDeposit(cur.aborted ? "roomFailure" : "finish");
    settleGen.current += 1;
    duelSettled.current = false;
    wantRematchRef.current = false;
    pendingRematchRef.current = null;
    rematchLockRef.current = false;
    rematchVoteFired.current = false;
    dissolveFired.current = false;
    setDuelVotes([]);
    setDuelRewards(null);
    duelBlanks.current = 0;
    duelFastRef.current = false;
    duelRef.current = null;
    setDuel(null);
    hpHitQueue.clear();
    setDuelAlone(false);
    setDuelLink(null);
    setDuelPeer("");
    setDuelOpen(false);
    setAutoReason(null);
    setTopLine("SYMBOLY PLATIA KDEKOĽVEK NA OBRAZOVKE");
    if (reloadDeferredRef.current) window.setTimeout(() => checkReleaseRef.current(), 800);
  };
  endDuelRef.current = closeFinishedDuel;

  resolveVotesRef.current = (votes) => {
    const cur = duelRef.current;
    if (!cur || cur.kind !== "online" || cur.phase !== "done" || cur.aborted) return;
    const outcome = voteOutcome(votes);
    // Live lobby stays open so the remaining player sees that the other one left.
    if (outcome === "stop" && isLiveHp(cur)) return;
    if (outcome === "wait") return;
    if (outcome === "go") {
      if (rematchVoteFired.current || rematchLockRef.current) return;
      rematchVoteFired.current = true;
      wantRematchRef.current = true;
      flushRematch();
      return;
    }
    if (dissolveFired.current) return;
    dissolveFired.current = true;
    setJobToast("Odveta neprešla");
    closeFinishedDuel();
  };

  /* ZLATÝ BONUS: server clock (P0 server day), day roll at Bratislava midnight, daily teaser. */
  useEffect(() => {
    let dead = false;
    const sync = () =>
      void syncServerClock().then(() => {
        if (!dead) setGoldDay(braDay(serverNow()));
      });
    sync();
    const onVis = () => {
      if (document.visibilityState === "visible") sync();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      dead = true;
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => setGoldDay(braDay(serverNow())), Math.min(msToReset(serverNow()) + 800, 6 * 3600 * 1000));
    return () => window.clearTimeout(id);
  }, [goldDay]);

  const goldWaitingNow = goldOn && goldWaiting(zlaty, goldDay);

  useEffect(() => {
    if (!started || !goldWaitingNow || duel || zlaty.teasedDay >= goldDay) return;
    const id = window.setTimeout(() => {
      if (busyRef.current || inFsRef.current) return;
      zlatyRef.current = { ...zlatyRef.current, teasedDay: goldDay };
      setZlaty(zlatyRef.current);
      setGoldTeaser(true);
      persistNow();
    }, 1200);
    return () => window.clearTimeout(id);
  }, [started, goldWaitingNow, duel, zlaty.teasedDay, goldDay, persistNow]);

  const goldUsual = usualStake(zlaty.stakes, BETS[betIndex]);

  // SUCHO guard + RTP for the UI (chip, toasts): the same rules the spin uses (lib/slot/sucho-guard, sucho-rtp).
  const suchoRankId = tierRankId;
  // Derived from the ticket alone, so a loaded save is judged by the current rule on the first render.
  const ticketShieldUi: TicketShield = ticketShield(job, Boolean(ticketPause && job && ticketPause.jobId === job.id));
  const suchoOn: boolean = false;
  const suchoOnPrev = useRef<boolean | null>(null);
  const shieldPrev = useRef<{ id: string; s: TicketShield } | null>(null);
  useEffect(() => {
    if (!hydrated) return;
    const prev = suchoOnPrev.current;
    suchoOnPrev.current = suchoOn;
    const sh = shieldPrev.current;
    const now = { id: job?.id ?? "", s: ticketShieldUi };
    shieldPrev.current = now;
    if (prev === null) return;
    if (prev !== suchoOn) {
      setJobToast(
        suchoOn
          ? ticketShieldUi === "buy"
            ? "TIKET ČAKÁ NA KÚPU · SUCHO beží · RTP 96 %"
            : "SUCHO · RTP 96 % · zober tiket"
          : "SUCHO SKONČILO · RTP späť na plné",
      );
      return;
    }
    // Same SUCHO phase, but the open ticket just stopped holding it (only the buy is left).
    if (job && sh && sh.id === now.id && sh.s !== now.s && suchoLeague(suchoRankId)) {
      if (now.s === "buy") setJobToast("TIKET ČAKÁ NA KÚPU 4KA TV · SUCHO sa odpočítava");
    } else if (job && (!sh || sh.id !== now.id) && now.s === "buy" && suchoLeague(suchoRankId)) {
      setJobToast("TIKET ČAKÁ NA KÚPU 4KA TV · SUCHO nestojí");
    }
  }, [hydrated, suchoOn, ticketShieldUi, job, suchoRankId]);

  /* TIER REMAKE: násobič výplaty a art vybavených kariet na valcoch (vo VERSUS klasika). */
  useEffect(() => {
    setDeckPayBoost(duel || duelLink ? null : deckPayBoost(deckNow));
    setDeckReelArt(deckReelArt(deckNow));
    setDeckPayNames(deckPayNames(deckNow));
  }, [deckNow, duel, duelLink]);
  useEffect(() => () => {
    setDeckPayBoost(null);
    setDeckReelArt(null);
    setDeckPayNames(null);
  }, []);
  /* Stávka podľa Tieru: nový vyšší Tier → stávka tieru; nižší Tier (exekúcia) → strop. Počas spinu, 4KA TV, tiketu a VERSUS sa nemení. */
  useEffect(() => {
    if (!hydrated || busy || inFs || job || duel || duelLink) return;
    const prev = prevTierRef.current;
    const cur = tierInfo.tier.index;
    prevTierRef.current = cur;
    if (prev !== null && cur > prev) {
      const fromTier = DECK_TIERS[prev];
      const toTier = DECK_TIERS[cur];
      if (fromTier && toTier) {
        setTierUpEvent({ fromTier, toTier, fromBet: fromTier.bet, toBet: toTier.bet });
      }
    }
    setBetIndex((i) => (prev !== null && cur > prev ? maxBetIndex : Math.min(i, maxBetIndex)));
  }, [hydrated, busy, inFs, job, duel, duelLink, tierInfo.tier.index, maxBetIndex]);
  const tierStand: Standing = useMemo(() => {
    const t = tierInfo.tier;
    const rid = perkRankOfTier(t.id);
    const single = t.id === "fiveg" || t.id === "nekonecno" || t.id === "fttb4";
    return {
      power: tierInfo.power,
      rankIndex: Math.max(0, RANKS.findIndex((r) => r.id === rid)),
      division: single ? 0 : Math.max(1, 4 - Math.floor(tierInfo.fill / 25)),
      roman: "",
      name: t.name,
      product: "Zostava",
      id: rid,
      color: t.color,
      ink: t.ink,
      entry: RANKS.find((r) => r.id === rid)?.entry ?? 0,
      into: Math.max(0, tierInfo.power - t.minPower),
      need: tierInfo.next ? tierInfo.next.minPower - t.minPower : 0,
      floor: t.minPower,
      nextFloor: tierInfo.nextAt,
    };
  }, [tierInfo]);

  const spendCredit = useCallback((amount: number) => {
    if (!readySave.current) return false;
    const cost = Math.round(Math.max(0, amount) * 100) / 100;
    if (!(cost > 0) || balanceRef.current + 1e-9 < cost) return false;
    balanceRef.current = +Math.max(0, balanceRef.current - cost).toFixed(2);
    setBalance(balanceRef.current);
    persistNow();
    return true;
  }, [persistNow]);

  /** ULT-122 náhľad: pripíše vianočný darček do kreditu (len localStorage, žiadny server). */
  const addGiftCredit = useCallback((amount: number) => {
    if (!readySave.current) return false;
    const add = Math.round(Math.max(0, amount) * 100) / 100;
    if (!(add > 0)) return false;
    balanceRef.current = +(balanceRef.current + add).toFixed(2);
    setBalance(balanceRef.current);
    persistNow();
    return true;
  }, [persistNow]);

  const noteNocna = useCallback((stats: Stats) => {
    nocnaRef.current = foldNocna(nocnaRef.current, stats);
    setNocna(nocnaRef.current);
    persistNow();
  }, [persistNow]);

  const lockNocna = useCallback((on: boolean) => {
    nocnaLockRef.current = on;
  }, []);

  const returnToBoot = useCallback(() => {
    nocnaLockRef.current = false;
    setStarted(false);
    setPhase("boot");
  }, []);

  return {
    started,
    bootReady,
    bootPct,
    bootSnap,
    bootRetry,
    bootSkip,
    booting,
    start,
    saveReady: hydrated,
    balance,
    spendCredit,
    addGiftCredit,
    nocna,
    noteNocna,
    lockNocna,
    returnToBoot,
    bet,
    stake,
    betIndex,
    changeBet,
    muted,
    toggleMute,
    turbo: duel ? false : turbo,
    setTurbo: (v: import("react").SetStateAction<boolean>) => {
      if (duelRef.current) return;
      setTurbo(v);
    },
    quick: duel ? true : quick,
    setQuick: (v: import("react").SetStateAction<boolean>) => {
      if (duelRef.current) return;
      setQuick(v);
    },
    speedLocked: Boolean(duel),
    ante,
    setAnte: (v: boolean) => {
      if (busyRef.current || inFsRef.current || fsSessionRef.current.left > 0) return;
      // Turning ante OFF is always allowed between spins (also in ZÁSAH). Turning it on stays locked there.
      if (duelRef.current || duelLinkRef.current || (chaseRef.current && v)) {
        if (chaseRef.current && v) setJobToast("Počas ZÁSAHU zamknuté");
        return;
      }
      anteRef.current = v;
      setAnte(v);
      sfx.playClick();
    },
    grid,
    holdGrid,
    phase,
    busy,
    winMask,
    spinWin,
    displayWin,
    baseWin,
    fsLeft,
    fsZasah,
    fsTotal,
    inFs,
    globalMult,
    seqMult,
    banner,
    bannerAmount,
    bannerX,
    bannerMeta,
    bannerTax,
    closeBanner,
    dismissJp,
    pickOpen,
    pickTiles,
    pickRevealed,
    pickEnded,
    pickClear,
    pickKontra,
    pickBonusKontra,
    pickPickedIds,
    pickPackName,
    freePackFx,
    closeFreePackFx,
    taxZeroFx,
    preplatok,
    closePreplatok: () => setPreplatok(null),
    jpPacks,
    tiketBuyAsk,
    confirmTiketBuySpin,
    cancelTiketBuySpin,
    pickTotalX,
    pickKillId,
    pickPicks,
    revealPick,
    finishPick,
    modeStrip,
    finishModeStrip,
    zlaty,
    goldOn,
    goldDay,
    goldWaiting: goldWaitingNow,
    goldUsual,
    goldRun,
    goldReveal,
    finishGoldReveal,
    goldResult,
    finishGoldResult,
    goldTeaser,
    closeGoldTeaser: () => setGoldTeaser(false),
    goldSheet,
    setGoldSheet,
    zbox,
    finishZbox,
    koleso,
    finishKoleso,
    zvratene,
    finishZvratene,
    pity,
    pityDelta,
    cbDamage,
    pityGoal: PITY_GOAL,
    heat,
    windows: hackWindows,
    activeWindow,
    windowPhase,
    chase: chase && {
      ...chase,
      total: ZASAH.SPINS,
      windows: hackWindows,
      phase: windowPhase,
      activeWindow,
      tension: chase.strikes >= 2 ? "danger" : chase.hits >= 3 ? "close" : null,
    },
    chaseMod,
    chaseCard,
    fsReveal,
    dismissFsReveal: closeFsReveal,
    dismissChaseCard: () => {
      chaseCardRef.current = null;
      setChaseCard(null);
    },
    taxFly,
    taxKey,
    rank: tierStand,
    tier: tierInfo,
    tierRankId,
    maxBetIndex,
    deckDrops,
    consumeDeckDrops,
    kontraRail,
    kontraSweep,
    endSweep,
    winStreak,
    perk,
    rankId,
    specHud,
    specMark,
    specLast,
    fttbRip,
    mirrorFx,
    specPaint,
    specLock: specHud.on ? specHud.lock : null,
    specTip,
    buyX,
    pots,
    desk,
    mine,
    stale,
    nick,
    deviceId,
    nickAsk,
    setNickName: async (name: string) => {
      const id = playerIdRef.current || crypto.randomUUID();
      playerIdRef.current = id;
      setDeviceId(id);
      const err = await saveNick(id, name);
      if (!err) {
        setNick(readNick());
        setNickAsk(false);
        persistNow();
        const mineNow = mineRef.current;
        if (mineNow.wagered > 0 || mineNow.paid > 0 || mineNow.best > 0) {
          void putBoard(
            id,
            mineNow.wagered,
            mineNow.paid,
            mineNow.best,
            bestHowRef.current,
            bestStakeRef.current,
            bestRecipeRef.current,
          ).catch(() => {});
        }
      }
      return err;
    },
    dismissNick: () => {
      skipNick();
      setNickAsk(false);
    },
    jpHit,
    ticketLock,
    poolEligible: isEligibleBet(bet),
    autoOn,
    tiketSpin,
    startTiketSpin,
    autoHalt,
    setAutoHalt: (v: boolean) => {
      setAutoHalt(v);
      autoHaltRef.current = v;
    },
    autoLeft,
    autoReason,
    startAuto,
    stopAuto,
    throwBolt,
    shake,
    paytableOpen,
    setPaytableOpen,
    statsOpen,
    stats: statsSnap,
    openStats,
    closeStats,
    setStats: (s: PlayerStats) => {
      statsRef.current = s;
      writeStats(s);
      setStatsSnap(s);
    },
    message,
    stoppedCols,
    reelFast,
    spinPace,
    cam,
    spinStrips,
    winTier,
    anticipate,
    onReelSettled,
    activatingMult,
    struckUids,
    strike,
    flies,
    lockFire,
    lockPart,
    clusterPay,
    payHint,
    winLog,
    spinTape,
    expiredUids,
    topLine,
    spin,
    stopReels,
    buyBonus,
    buyAsk,
    confirmBuy,
    cancelBuy,
    refill: askBust,
    bustAsk,
    askBust,
    cancelBust,
    confirmBust,
    exekucia,
    dismissExekucia: () => setExekucia(null),
    broke: balance < BETS[0],
    canBust:
      balance < BETS[0] &&
      !busy &&
      !inFs &&
      fsLeft <= 0 &&
      !duel &&
      !duelLink &&
      !ticketLock &&
      !jpHit,
    canLowerBet: !busy && !inFs && fsLeft <= 0 && !job && !duel && !duelLink && betIndex > 0,
    canAnteOff: !busy && !inFs && fsLeft <= 0 && !duel && !duelLink,
    bestWin,
    canSpin:
      started &&
      !stale &&
      !busy &&
      !buyAsk &&
      !chaseCard &&
      // Free spins left over after an error or a reload resume from the spin button (no stake).
      (inFs
        ? fsLeft > 0
        : duel
          ? duel.phase === "play" && canDuelSpin(duel)
          : balance >= stake),
    canBuy:
      started &&
      !stale &&
      !busy &&
      !inFs &&
      !buyAsk &&
      !duel &&
      !duelLink &&
      !chase &&
      balance >= (heat >= HEAT_MAX ? stake : +(bet * buyX).toFixed(2)),
    surplus: canSpend(balance),
    spendOpen,
    setSpendOpen,
    openSpend,
    takeJob,
    job2,
    veduckoMsg,
    dismissVeducko,
    job,
    ticketSeal,
    ticketFx,
    clearTicketFx,
    jobOffer,
    daily,
    jobToast,
    suchoLeague: suchoLeague(tierRankId),
    /** Open ticket vs SUCHO: run (holds it), buy (waits only for a 4KA TV buy, SUCHO runs), none. */
    ticketShield: ticketShieldUi,
    /** SUCHO je od TIER REMAKE vypnuté (vždy false); ostáva len kvôli starým uloženiam rozohratých bonusov. */
    suchoOn,
    /** Payout multiplier while SUCHO runs, at the current rank and ante (display). */
    suchoMul: suchoPayMul(suchoRankId, ante ? "ante" : "base"),
    ticketActive: Boolean(job) && !(ticketPause && job && ticketPause.jobId === job.id),
    lcdFlash,
    surplusX: JOB_BANK,
    duel,
    ticketPaused: Boolean(ticketPause && job && ticketPause.jobId === job.id),
    ticketReserve: job && !job.seal ? ticketReserve(job, buyX) : 0,
    duelOpen,
    setDuelOpen,
    duelLink,
    duelPeer,
    setDuelPeer,
    duelDeposit,
    depositNote,
    duelRewards,
    depositMult: DUEL_DEPOSIT_MULT,
    hostDuel: (mode: DuelMode, name: string, betAmt?: number, need = 10, anteOn = false, players = 2) => {
      if (chaseRef.current || chaseCardRef.current) return "Počas ZÁSAHU zamknuté";
      if (busyRef.current) return "Počkaj, kým dotočí.";
      if (autoRef.current) return "Najprv vypni AUTO.";
      if (jobRef.current?.seal) return "Najprv dokonči tiket (čaká na bonus).";
      if (duelRef.current) return "Už beží VERSUS.";
      if (inFsRef.current) {
        setTopLine("DOTOČ 4KA TV, POTOM VERSUS");
        return "Dotoč 4KA TV, potom VERSUS.";
      }
      const stake = betAmt && betAmt > 0 ? betAmt : BETS[betIndexRef.current];
      const spins = need > 0 ? Math.round(need) : 10;
      const i = BETS.reduce((best, v, idx) => (Math.abs(v - stake) < Math.abs(BETS[best] - stake) ? idx : best), 0);
      // Stakes reserve + kaucia (DUEL_DEPOSIT_MULT x bet).
      // A running ticket keeps a reserve for its locked bet on top of the duel: a lost duel cannot kill it.
      const tj = jobRef.current;
      const reserve = tj ? ticketReserve(tj, buyXOf(tierRankRef.current)) : 0;
      const noEntry = entryBlock(reserve);
      if (noEntry) return noEntry;
      setBetIndex(i);
      betIndexRef.current = i;
      if (tj && !ticketPauseRef.current) setTicketPause(pauseTicket(tj, anteRef.current, Date.now()));
      setAnte(anteOn);
      anteRef.current = anteOn;
      const room = makeRoomCode();
      clearStaleDeposit();
      payEntry("online", room);
      setDuelLink({
        room,
        role: "host",
        seat: 0,
        players: clampPlayers(players),
        name: name.trim().slice(0, 16) || "HRÁČ 1",
        mode,
        bet: BETS[i],
        need: spins,
        ante: anteOn,
      });
      setDuelPeer("");
      setDuelOpen(true);
      sfx.playClick();
      return "";
    },
    enterMatchedDuel: (role: "host" | "guest", roomCode: string, name: string, betAmt?: number) => {
      if (chaseRef.current || chaseCardRef.current) return "Počas ZÁSAHU zamknuté";
      if (busyRef.current) return "Počkaj, kým dotočí.";
      if (autoRef.current) return "Najprv vypni AUTO.";
      if (jobRef.current?.seal) return "Najprv dokonči tiket (čaká na bonus).";
      if (duelRef.current) return "Už beží VERSUS.";
      if (inFsRef.current) {
        setTopLine("DOTOČ 4KA TV, POTOM VERSUS");
        return "Dotoč 4KA TV, potom VERSUS.";
      }
      const room = roomCode.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 4);
      if (room.length < 4) return "Spojenie sa nepodarilo.";
      const stake = betAmt && betAmt > 0 ? betAmt : BETS[betIndexRef.current];
      const i = BETS.reduce((best, v, idx) => (Math.abs(v - stake) < Math.abs(BETS[best] - stake) ? idx : best), 0);
      const tj = jobRef.current;
      const reserve = tj ? ticketReserve(tj, buyXOf(tierRankRef.current)) : 0;
      const noEntry = entryBlock(reserve);
      if (noEntry) return noEntry;
      setBetIndex(i);
      betIndexRef.current = i;
      if (tj && !ticketPauseRef.current) setTicketPause(pauseTicket(tj, anteRef.current, Date.now()));
      setAnte(false);
      anteRef.current = false;
      clearStaleDeposit();
      payEntry("online", room);
      setDuelLink({
        room,
        role,
        seat: role === "host" ? 0 : 1,
        players: 2,
        name: name.trim().slice(0, 16) || (role === "host" ? "HRÁČ 1" : "HRÁČ 2"),
        mode: "hp",
        bet: BETS[i],
        need: 100000,
        ante: false,
        matched: true,
      });
      setDuelPeer("");
      setDuelOpen(true);
      sfx.playClick();
      return "";
    },
    joinDuel: (mode: DuelMode, name: string, code: string, betAmt?: number, need = 10, anteOn = false) => {
      if (chaseRef.current || chaseCardRef.current) return "Počas ZÁSAHU zamknuté";
      if (busyRef.current) return "Počkaj, kým dotočí.";
      if (autoRef.current) return "Najprv vypni AUTO.";
      if (jobRef.current?.seal) return "Najprv dokonči tiket (čaká na bonus).";
      if (duelRef.current) return "Už beží VERSUS.";
      if (inFsRef.current) {
        setTopLine("DOTOČ 4KA TV, POTOM VERSUS");
        return "Dotoč 4KA TV, potom VERSUS.";
      }
      const room = code.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 4);
      if (room.length < 4) return "Kód má 4 znaky.";
      const stake = betAmt && betAmt > 0 ? betAmt : BETS[betIndexRef.current];
      const spins = need > 0 ? Math.round(need) : 10;
      const i = BETS.reduce((best, v, idx) => (Math.abs(v - stake) < Math.abs(BETS[best] - stake) ? idx : best), 0);
      // A running ticket keeps a reserve for its locked bet on top of the duel: a lost duel cannot kill it.
      const tj = jobRef.current;
      const reserve = tj ? ticketReserve(tj, buyXOf(tierRankRef.current)) : 0;
      const noEntry = entryBlock(reserve);
      if (noEntry) return noEntry;
      clearStaleDeposit();
      payEntry("online", room);
      setBetIndex(i);
      betIndexRef.current = i;
      if (tj && !ticketPauseRef.current) setTicketPause(pauseTicket(tj, anteRef.current, Date.now()));
      setAnte(anteOn);
      anteRef.current = anteOn;
      setDuelLink({
        room,
        role: "guest",
        name: name.trim().slice(0, 16) || "HRÁČ 2",
        mode,
        bet: BETS[i],
        need: spins,
        ante: anteOn,
      });
      setDuelPeer("");
      setDuelOpen(true);
      sfx.playClick();
      return "";
    },
    beginOnline: (info: { names: string[]; you: number; bet: number; mode: DuelMode; need?: number; ante?: boolean; round?: number }) => {
      if (chaseRef.current) return "Počas ZÁSAHU zamknuté";
      const link = duelLinkRef.current;
      if (!link) return;
      if (duelRef.current?.room === link.room && duelRef.current.phase === "play") return;
      const you = Math.max(0, Math.min(info.names.length - 1, info.you));
      const names = info.names.map((n, k) => (k === you ? link.name : n || (k === 0 ? "HOSŤ" : `HRÁČ ${k + 1}`)));
      const need = info.need ?? 10;
      const spins = need > 0 ? Math.round(need) : link.need || 10;
      const matchRound = info.round ?? link.round ?? 1;
      const i = BETS.reduce((best, v, idx) => (Math.abs(v - info.bet) < Math.abs(BETS[best] - info.bet) ? idx : best), 0);
      setBetIndex(i);
      betIndexRef.current = i;
      const anteMatch = Boolean(info.ante) || link.ante;
      setAnte(anteMatch);
      anteRef.current = anteMatch;
      const nextLink: DuelLink = { ...link, seat: you, players: names.length, round: matchRound };
      duelLinkRef.current = nextLink;
      setDuelLink(nextLink);
      const hpSnap = (calcMachineHp(getDeck()).maxHp * liveVersusHpMultiplier());
      const next = startDuel({
        mode: info.mode === "live" ? "spins" : info.mode,
        names,
        bet: BETS[i],
        kind: "online",
        you,
        room: link.room,
        need: spins,
        round: matchRound,
        seatHp: info.mode === "hp" ? names.map(() => hpSnap) : undefined,
        seatPower: info.mode === "hp" ? names.map(() => deckPower(getDeck())) : undefined,
      });
      duelSettled.current = false;
      duelBlanks.current = 0;
      duelBlankTotal.current = 0;
      duelStartedAtRef.current = Date.now();
      duelPaidRef.current = false;
      forfeitCauseRef.current = null;
      abortReasonRef.current = "roomFailure";
      if (depositRef.current && depositRef.current.room === link.room) patchDeposit({ started: true });
      duelRef.current = next;
      setDuel(next);
      setDuelOpen(false);
      setTopLine("SYMBOLY PLATIA KDEKOĽVEK NA OBRAZOVKE");
      const pending = pendingPeerTick.current;
      if (pending) {
        pendingPeerTick.current = null;
        let synced = next;
        pending.forEach((p, seatN) => {
          synced = applyPeerTick(synced, p.have, p.score, seatN < 0 ? undefined : seatN);
        });
        duelRef.current = synced;
        setDuel(synced);
        if (synced.phase === "done") settleDuel(synced);
      }
    },
    /** A peer seat's progress (2 seats: `seatN` omitted = the other seat). */
    applyRemoteTick: (have: number, score: number, seatN?: number) => {
      const cur = duelRef.current;
      if (!cur || cur.kind !== "online") {
        const map = pendingPeerTick.current ?? new Map<number, { have: number; score: number }>();
        map.set(seatN ?? -1, { have, score });
        pendingPeerTick.current = map;
        return;
      }
      const next = applyPeerTick(cur, have, score, seatN);
      if (next === cur) return;
      duelRef.current = next;
      setDuel(next);
      if (next.phase === "done") settleDuel(next);
    },
    notePeerNet: (net: boolean, seatN?: number) => {
      const cur = duelRef.current;
      if (!cur) return;
      if (seatN === undefined) {
        if (Boolean(cur.peerNet) === net) return;
        const next = { ...cur, peerNet: net };
        duelRef.current = next;
        setDuel(next);
        return;
      }
      const nets = cur.nets ? [...cur.nets] : cur.seats.map(() => false);
      if (Boolean(nets[seatN]) === net) return;
      nets[seatN] = net;
      const next = { ...cur, nets, peerNet: nets.some((v, k) => v && k !== cur.you) };
      duelRef.current = next;
      setDuel(next);
    },
    noteForfeit: (who: number) => {
      const cur = duelRef.current;
      if (!cur || cur.phase === "done" || duelSettled.current) return;
      if (cur.seats[who]?.out) return;
      if (isLiveHp(cur)) {
        // The room already holds this forfeit; read the stored numbers.
        proposeLiveHp(cur, makeHpResult(cur, "forfeit", who));
        return;
      }
      const next = forfeitDuel(cur, who);
      duelRef.current = next;
      setDuel(next);
      if (next.phase === "done") settleDuel(next);
    },
    /**
     * DuelLink: the room vanished mid-duel ("gone"), polls/writes kept failing ("net"), or this client
     * came back from a long absence to a peer that is silent too ("both").
     */
    noteHpEnd: adoptLiveHp,
    noteRoomFail: (kind: "gone" | "net" | "both") => {
      const cur = duelRef.current;
      if (kind === "net") {
        if (depositRef.current?.started && !depositRef.current.netFault) patchDeposit({ netFault: true });
        return;
      }
      if (!cur || cur.kind !== "online" || cur.phase !== "play" || duelSettled.current) return;
      if (kind === "gone" && roundRunning()) return;
      abortReasonRef.current = kind === "both" ? "bothDropped" : "roomFailure";
      if (kind === "both" && isLiveHp(cur)) {
        proposeLiveHp(cur, makeHpResult(cur, "abort"));
        return;
      }
      // The game failed, not a player: each seat keeps its own stack, the deposit comes back.
      duelSettled.current = true;
      killAuto(null);
      const next = abortDuel(cur);
      duelRef.current = next;
      setDuel(next);
      setTopLine(kind === "both" ? (cur.seats.length > 2 ? "VŠETCI VYPADLI" : "OBAJA VYPADLI") + " · VERSUS ZRUŠENÝ · VSTUP SPÄŤ" : "MIESTNOSŤ ZMIZLA · VERSUS ZRUŠENÝ · VSTUP SPÄŤ");
      payDuel(next);
    },
    foldDuel: () => {
      const cur = duelRef.current;
      if (!cur || cur.phase !== "play") return;
      if (roundRunning()) {
        setJobToast("VZDAŤ až po dotočení");
        return;
      }
      forfeitSelf(cur);
    },
    /**
     * The other seats stopped answering. Leaving here is not a forfeit: the kaucia comes back and
     * nobody takes the bank. The room is removed so a peer that wakes up gets the same refund.
     */
    leaveAlone: () => {
      const cur = duelRef.current;
      if (!cur || cur.kind !== "online" || cur.phase !== "play" || duelSettled.current) return;
      if (roundRunning()) {
        setJobToast("ODÍSŤ až po dotočení");
        return;
      }
      abortReasonRef.current = "roomFailure";
      if (isLiveHp(cur)) {
        setDuelAlone(false);
        proposeLiveHp(cur, makeHpResult(cur, "abort"));
        return;
      }
      duelSettled.current = true;
      killAuto(null);
      const next = abortDuel(cur);
      duelRef.current = next;
      setDuel(next);
      setDuelAlone(false);
      setTopLine("SÚPER ODIŠIEL · VSTUP SPÄŤ");
      payDuel(next);
      const link = duelLinkRef.current;
      if (link) void duelLeave(link.room, "host").catch(() => {});
      if (link?.matched) clearVersusPairing(deviceId);
    },
    noteAlone: (alone: boolean) => setDuelAlone(alone),
    duelAlone,
    canFold: Boolean(duel && duel.phase === "play" && !busy && !inFs && !pickOpen && !banner),
    /** Hot-seat VERSUS: 2-4 names, all seats play from this phone, one after another. */
    beginDuel: (mode: DuelMode, names: string[], betAmt?: number, need = 10, anteOn = false) => {
      const seatsN = clampPlayers(names.length);
      if (chaseRef.current || chaseCardRef.current) return "Počas ZÁSAHU zamknuté";
      if (busyRef.current) return "Počkaj, kým dotočí.";
      if (autoRef.current) return "Najprv vypni AUTO.";
      if (jobRef.current?.seal) return "Najprv dokonči tiket (čaká na bonus).";
      if (inFsRef.current) return "Dotoč 4KA TV, potom VERSUS.";
      if (duelRef.current) return "Už beží VERSUS.";
      const stake = betAmt && betAmt > 0 ? betAmt : BETS[betIndexRef.current];
      const spins = need > 0 ? Math.round(need) : 10;
      const i = BETS.reduce((best, v, idx) => (Math.abs(v - stake) < Math.abs(BETS[best] - stake) ? idx : best), 0);
      // Hot-seat: both seats spin from this one wallet while the winnings sit in the duel bank;
      // both seats also pay their kaucia from it.
      // A running ticket keeps a reserve for its locked bet on top of the duel: a lost duel cannot kill it.
      const tj = jobRef.current;
      const reserve = tj ? ticketReserve(tj, buyXOf(tierRankRef.current)) : 0;
      const noEntry = entryBlock(reserve);
      if (noEntry) return noEntry;
      setBetIndex(i);
      betIndexRef.current = i;
      if (tj && !ticketPauseRef.current) setTicketPause(pauseTicket(tj, anteRef.current, Date.now()));
      setAnte(anteOn);
      anteRef.current = anteOn;
      const hpSnap = (calcMachineHp(getDeck()).maxHp * liveVersusHpMultiplier());
      const next = startDuel({
        mode,
        names: names.slice(0, seatsN),
        bet: BETS[i],
        need: spins,
        seatHp: mode === "hp" ? Array.from({ length: seatsN }, () => hpSnap) : undefined,
        seatPower: mode === "hp" ? Array.from({ length: seatsN }, () => deckPower(getDeck())) : undefined,
      });
      clearStaleDeposit();
      payEntry("hotseat", "");
      forfeitCauseRef.current = null;
      abortReasonRef.current = "roomFailure";
      duelSettled.current = false;
      duelBlanks.current = 0;
      duelBlankTotal.current = 0;
      duelStartedAtRef.current = Date.now();
      duelPaidRef.current = false;
      duelRef.current = next;
      setDuel(next);
      setDuelOpen(false);
      setTopLine("SYMBOLY PLATIA KDEKOĽVEK NA OBRAZOVKE");
      sfx.playClick();
      return "";
    },
    swapDuel: () => {
      const cur = duelRef.current;
      if (!cur || cur.phase !== "swap") return;
      const next = confirmSwap(cur);
      duelRef.current = next;
      setDuel(next);
      setTopLine(`${versusMode(next.seats.length).label} · ${next.seats[next.turn]!.name}`);
      sfx.playClick();
    },
    endDuel: () => {
      const cur = duelRef.current;
      if (cur && cur.phase === "play") {
        if (roundRunning()) {
          setJobToast("VZDAŤ až po dotočení");
          return;
        }
        forfeitSelf(cur);
        return;
      }
      closeFinishedDuel();
    },
    duelVotes,
    voteDuel: (vote: "rematch" | "port") => {
      const cur = duelRef.current;
      const link = duelLinkRef.current;
      if (!cur || cur.kind !== "online" || cur.phase !== "done" || cur.aborted || !link) return;
      if (vote === "rematch") {
        const tj = jobRef.current;
        const noEntry = entryBlock(tj ? ticketReserve(tj, buyXOf(tierRankRef.current)) : 0);
        if (noEntry) { setJobToast(noEntry); return; }
      }
      const me = cur.you;
      if (isLiveHp(cur) && vote === "port") {
        const round = cur.round ?? link.round ?? 1;
        void duelVote(link.room, me, round, "port").catch(() => duelVote(link.room, me, round, "port")).catch(() => {});
        closeFinishedDuel();
        return;
      }
      setDuelVotes((prev) => {
        const next = Array.from({ length: cur.seats.length }, (_, i) => prev[i] ?? null);
        if (next[me]) return prev;
        next[me] = vote;
        return next;
      });
      void duelVote(link.room, me, cur.round ?? link.round ?? 1, vote).catch(() => {
        setDuelVotes((prev) => {
          const next = [...prev];
          if (next[me] === vote) next[me] = null;
          return next;
        });
        setJobToast("Hlas sa nepodarilo odoslať.");
      });
    },
    noteVotes: (votes: SeatVote[]) => {
      const me = duelRef.current?.you ?? -1;
      setDuelVotes((prev) => {
        const next = votes.map((v, i) => v ?? (i === me ? prev[i] ?? null : null));
        if (next.length === prev.length && next.every((v, i) => v === prev[i])) return prev;
        return next;
      });
      resolveVotesRef.current(votes);
    },
    rematchDuel: () => {
      const cur = duelRef.current;
      if (!cur || cur.phase !== "done" || cur.aborted) return;
      wantRematchRef.current = true;
      flushRematch();
    },
    followRematch: (info: { names: string[]; you: number; bet: number; mode: DuelMode; need: number; ante: boolean; round?: number }) => {
      pendingRematchRef.current = { names: info.names, round: info.round, ante: info.ante };
      flushRematch();
    },
    machineHp,
    hpHit,
    hpMetersAdded,
    vsEffectCue,
    vsQueueWait,
    vsQueueFull: hpQueueFull(duel),
    triggerVsQueueWait,
    deckEquipped: deckNow.equipped,
    tierIndex: tierInfo.tier.index,
    tierUpEvent,
    dismissTierUp,
    noteDrMaxAction,
    sellToOrder,
  };
}
