import { PackOpeningOverlay } from "./PackOpeningOverlay";
import { VianoceHost } from "./VianoceHost";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type PointerEvent, type CSSProperties } from "react";
const VersusMascotStage = lazy(() => import("./VersusMascot"));
import { isFxStill, isPerfLite, pinPerfLite, subscribePerfLite } from "@/lib/slot/perf-guard";
import { getGfxChoice, readDeviceSignals, gfxSnapshot, subscribeGfx, syncGfxClasses } from "@/lib/slot/gfx-quality";
import { Lock, RefreshCw, Menu, LayoutGrid } from "lucide-react";
import { CarPlayDeck, useDeckState, useMuteUpgradeDots } from "./CarPlayDeck";
import { deckBadgeCount, deckPayNames, deckReelArt, deckTier } from "@/lib/slot/deck";
import { PAY_SYMBOLS, FS_SYMBOL, canSrc, canTier, equippedPayName, equippedPaySrc, setDeckPayNames, setDeckReelArt } from "@/lib/slot/symbols";
import { fsSymName, fsSymSrc, isTaxFinalPhase, shownSticky, type FsSymId } from "@/lib/slot/zasah";
import { FsReveal } from "./FsReveal";
import { TargetHud } from "./TargetReticle";
import { useChaseAim } from "@/hooks/use-chase-aim";
import { BedVisualizer } from "./BedVisualizer";
import { TierLiveBg } from "./TierLiveBg";
import { LIVE_SCENES, liveIndex } from "@/lib/slot/tier-live";
import { TaxChip } from "./TaxChip";
import { TaxBoard, useLastDanTax, type TaxBoardWhere } from "./TaxBoard";
import { PoliceSmog } from "./PoliceSmog";
import { formatDec, formatMoney, formatMoneyShort } from "@/lib/slot/format";

import { isTierHot, TIER_BY_ID } from "@/lib/slot/jackpot";
import { jobClock, jobMeter, jobProgress, jobShownGoal, sayCluster, signedMoney, spinWord, type JobCard } from "@/lib/slot/spend";
import { GoalFace, Hazard } from "./TicketFace";
import { TaskStats, isTask } from "./DrMaxTask";
import { betMeter } from "@/lib/slot/bet-ticket";
import { TICKET_ROT_MS, ticketRotIndex, ticketRotItems } from "@/lib/slot/ticket-rot";
import { VeduckoBubble } from "./VeduckoBubble";
import { rankPeekIds } from "@/lib/slot/pick-bonus";
import { BonusModeStrip } from "./BonusModeStrip";
import { cashbackLabel } from "@/lib/slot/cashback";
import { ZboxBonus } from "./ZboxBonus";
import { ZlatyBarBadge, ZlatyHud, ZlatyResult, ZlatyReveal, ZlatySheet, ZlatyTeaser } from "./Zlaty";
import { ZasahBattery } from "./ZasahBattery";
import { ZasahForm } from "./ZasahForm";
import { KolesoBonus } from "./KolesoBonus";
import { ZvrateneBonus } from "./ZvrateneBonus";
import { dealZvrateneShow, resolveZvrateneShow } from "@/lib/slot/zvratene-bonus";
import { createRng } from "@/lib/slot/engine";
import { useSlotGame } from "@/hooks/use-slot-game";
import { RibbonBind, RibbonGalleryHost, RibbonToast } from "./RibbonBadge";
import { useLayoutFlags, useShell } from "@/hooks/use-shell";
import { useContainerVars } from "@/hooks/use-container-vars";
import { TierBackground } from "./TierBackground";
import { tierBgOrient } from "@/lib/slot/tier-bg";
import "./tier-bg.css";
import "./orient-fallback.css";
import { ProMilestoneSlider } from "./ProMilestoneSlider";

function subscribeVpWide(cb: () => void) {
  window.addEventListener("resize", cb);
  window.addEventListener("orientationchange", cb);
  return () => {
    window.removeEventListener("resize", cb);
    window.removeEventListener("orientationchange", cb);
  };
}
function getVpWide() {
  return window.innerWidth > window.innerHeight;
}
// Short-phone compaction, keyed off html[data-short-vp] / [data-phone-vp] from hooks/use-shell.
import "./short-vp.css";
import { PreplatokOverlay } from "./TaxFx";
import { FlyoverPreload } from "./TaxFlyover";
import { SlotGrid } from "./Grid";
import { SpektrumDock } from "./Spektrum";
import { SpektrumCarton } from "./SpektrumCarton";
import { CanValue } from "./Can";
import { Paytable } from "./Paytable";
import { PickBonus } from "./PickBonus";
import { CountUp } from "./CountUp";
import { TierBar, DeckDropFly, ExekuciaCard } from "./TierHud";
import { FttbDelta, FttbRipLayer, MirrorArmed, MirrorCallout, useFttbPot } from "./FttbRip";
import { BootScreen } from "./BootScreen";
import { Walkthrough, ContextTip, isNewPlayer, type TipId } from "./Walkthrough";
import { startEraRecorder } from "@/lib/slot/board-era";
import { startOrientationKeeper } from "@/lib/slot/orientation-lock";
import { entryBlock, entryPrice } from "@/lib/revier/entry";
import { HudMenu } from "./HudMenu";
import { registerInstallSw } from "@/lib/slot/a2hs-client";
import "./layouts.css";
import "./reel-lock.css";
import { LiveHits } from "./LiveHits";
import { VersusChallenge } from "./VersusMatch";
import { VersusFxToast } from "./VersusEconomy";
import { MachineFrame } from "./MachineFrame";
import { KontraRail } from "./KontraRail";
import { KontraIcons } from "./KontraIcons";
import { railTotals } from "@/lib/slot/kontra-rail";
import { SpendSheet } from "./SpendSheet";
import { TicketFx } from "./TicketFx";
import { BonusIcon, BonusNote, BonusPill, LegCounters, TicketGoals } from "./TicketBonus";
import { ticketBonus } from "@/lib/slot/ticket-bonus";
import { DuelSheet, DuelBar, DuelLink, isVersusMaintenance } from "./DuelSheet";
import { DuelHitOverlay, DuelMetersGrid } from "./DuelHpHud";
import { isHpDuel } from "@/lib/slot/duel";
import { VersusEffectBanner, VersusHit, VersusHud, VersusQueueClock, type HudMode } from "./VersusHud";
import { Settings } from "./Settings";
import { SaveNotice } from "./SavePort";
import { UpdateNoticeModal } from "./UpdateNoticeModal";
import { MoveTargetLayer, OldLinkLayer } from "./SaveMove";
import { noticeDismissed } from "@/lib/slot/save-port";
import { DebugOverlay } from "./DebugOverlay";
import { MassiveWin } from "./MassiveWin";
import { Leaderboard, NickAsk } from "./Leaderboard";
import { StatsSheet } from "./StatsSheet";
import { HEAT_MAX } from "@/lib/slot/heat";
import { subscribeTicketNames, ticketLabel } from "@/lib/slot/ticket-names";
import { tierPotAmount, tierPotLabel, tierPotTheme } from "@/lib/slot/tier-pots";
import { TierUpOverlay } from "./TierUpOverlay";
import { depositTotal, writeAppReloadMarker } from "@/lib/slot/duel-deposit";
import "./duel-ui.css";
import "./zbox.css";
import "./zasah-battery.css";
import "./zasah-form.css";
import "./koleso.css";
import "./rp-ui.css";
import "./compact-bets.css";
import "./ult68-layout.css";
import "./reel-fit.css";
import { FrameAlignedIndicators } from "./FrameAlignedIndicators";
import "./gfx-safe.css";
import { useReelFit } from "@/hooks/use-reel-fit";
import { OnlineMeter } from "./OnlineMeter";
import { DesktopPromo } from "./DesktopApp";

/** ULT-119 náhľad: tlačidlo KÚPIŤ 4KA TV – od 1 000 000 „M“, od 100 000 „K“ (aj 123 000,00 tam pretieklo), len na veľkostiach, kde preteká (CSS). */
const SHORT_FROM: 1_000_000 | 100_000 = 100_000;

/** Cena KÚPIŤ 4KA TV bez desatinných miest: 4080,00 → 4 080. */
function formatBuyPrice(n: number): string {
  return new Intl.NumberFormat("sk-SK", { maximumFractionDigits: 0 }).format(Math.round(Math.max(0, n)));
}

function formatBuyPriceShort(n: number): string {
  if (Math.max(0, n) < SHORT_FROM) return formatBuyPrice(n);
  return formatMoneyShort(n, SHORT_FROM);
}

const AUTO_OPTS = [25, 50, 100] as const;

function boltPath(x0: number, y0: number, x1: number, y1: number): string {
  const n = 8;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const px = -dy / len;
  const py = dx / len;
  let d = `M ${x0.toFixed(1)} ${y0.toFixed(1)}`;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const amp = i === n ? 0 : (i % 2 === 0 ? 18 : -18) * (0.45 + 0.55 * (1 - t));
    const x = x0 + dx * t + px * amp;
    const y = y0 + dy * t + py * amp;
    d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return d;
}

function HandBolt({ strike }: { strike: { r: number; c: number } | null }) {
  const [shot, setShot] = useState<{ d: string; w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    if (!strike) {
      setShot(null);
      return;
    }
    const stage = document.querySelector(".stage");
    const pose = document.querySelector(".park-pose.on");
    const cell = document.querySelector(`.reel-window .cell[data-rc="${strike.r}-${strike.c}"]`);
    if (!stage || !pose || !cell) return;
    const sr = stage.getBoundingClientRect();
    const pr = pose.getBoundingClientRect();
    const cr = cell.getBoundingClientRect();
    const scale = Math.min(pr.width / 900, pr.height / 936);
    const drawnW = 900 * scale;
    const drawnH = 936 * scale;
    const ox = (pr.width - drawnW) / 2;
    const oy = pr.height - drawnH;
    const hx = pr.left + ox + 0.631 * drawnW;
    const hy = pr.top + oy + 0.247 * drawnH;
    setShot({
      w: sr.width,
      h: sr.height,
      d: boltPath(hx - sr.left, hy - sr.top, cr.left + cr.width / 2 - sr.left, cr.top + cr.height / 2 - sr.top),
    });
  }, [strike]);
  if (!shot) return null;
  return (
    <svg className="god-bolt" viewBox={`0 0 ${shot.w} ${shot.h}`} preserveAspectRatio="none" aria-hidden="true">
      <path className="is-glow" d={shot.d} pathLength={1} />
      <path className="is-core" d={shot.d} pathLength={1} />
    </svg>
  );
}

const BANNER_COPY: Record<string, string> = {
  max: "MAX WIN 5000×",
  massive: "MASÍVNA VÝHRA",
  epic: "SUPER MEGA WIN",
  mega: "MEGA WIN",
  big: "BIG WIN",
  fs: "4KA TV",
  fsTotal: "4KA TV SKONČILA",
  pool: "JACKPOT",
  win: "WIN",
};

type Game = ReturnType<typeof useSlotGame>;

function HoldSpin({
  g,
  spinning,
  className,
  label,
}: {
  g: Game;
  spinning: boolean;
  className: string;
  label?: string;
}) {
  const timer = useRef(0);
  const held = useRef(false);

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    if (!g.started || g.buyAsk) return;
    if (g.busy || !g.canSpin) {
      return;
    }
    held.current = false;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      held.current = true;
      if (!g.speedLocked) g.setTurbo(true);
      void g.spin();
    }, 420);
  };

  const up = () => {
    window.clearTimeout(timer.current);
    timer.current = 0;
    if (!g.started || g.buyAsk) return;
    if (held.current) return;
    if (g.busy || !g.canSpin) return;
    void g.spin();
  };

  return (
    <button
      type="button"
      className={className}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={up}
      disabled={!g.canSpin}
      aria-label={label ?? "Točiť"}
    >
      <RefreshCw size={34} strokeWidth={2.6} />
    </button>
  );
}

/** Chase HUD: which symbol is Finančná správa this round. */
function FsChip({ sym, full }: { sym: FsSymId; full?: boolean }) {
  const name = fsSymName(sym);
  return (
    <span className={`chase-fs${sym === "scatter" ? " is-blocked" : ""}${full ? " is-full" : ""}`} aria-label={`Finančná správa: ${name}`} title={`FS = ${name}`}>
      <img src={fsSymSrc(sym)} alt="" />
      <i aria-hidden="true" />
      <img src={FS_SYMBOL.src} alt="" />
      {full ? <em>{sym === "scatter" ? "FS · BONUS STOP" : `FS = ${name}`}</em> : <em>FS</em>}
    </span>
  );
}

export function SlotGame() {
  const g = useSlotGame();
  const versusMaint = isVersusMaintenance();
  const deckState = useDeckState();
  // Názvy a art vybavených kariet musia byť v symbols.ts platné už pri tomto renderi (nie až po efekte).
  setDeckPayNames(deckPayNames(deckState));
  setDeckReelArt(deckReelArt(deckState));
  const muteUpgradeDots = useMuteUpgradeDots();
  const deckBadge = deckBadgeCount(deckState, g.balance, muteUpgradeDots);
  useEffect(() => {
    registerInstallSw();
    startOrientationKeeper();
  }, []);
  const shell = useShell();
  const layout = useLayoutFlags();
  // ULT-35: orientácia pozadia podľa pomeru okna (PC je na šírku, aj keď layout.land platí len pre mobil na šírku).
  // ULT-106: server aj prvý klientský render = true (bez hydration #418), skutočný pomer až po mount.
  const [vpWide, setVpWide] = useState(true);
  useEffect(() => {
    const upd = () => setVpWide(getVpWide());
    upd();
    return subscribeVpWide(upd);
  }, []);
  const [zvrDemo, setZvrDemo] = useState<null | { gold: boolean }>(null);
  useEffect(() => {
    const q = window.location.search;
    if (q.includes("zvrateneDemo=1")) setZvrDemo({ gold: q.includes("gold=1") });
  }, []);
  // Board containers publish their size as px vars (see hooks/use-container-vars): no cq re-resolve per layout.
  const boardStageRef = useContainerVars();
  const reelHostRef = useContainerVars();
  const [reducedMotion, setReducedMotion] = useState(false);
  const fttbPot = useFttbPot(g.specHud.pending, g.fttbRip, reducedMotion);
  // ULT-51: DAŇOVÝ ÚRAD LED tabuľa – len počas obdobia DAŇOVÉHO ÚRADU, pod 1-FTTB potom a nad ANTE BET.
  const lastDanTax = useLastDanTax(g.chaseMod, g.taxFly);
  // Daňový úrad = červené LED, BEZ DANE = zelené LED (nahrádzajú starý plávajúci mod-badge).
  const taxBoardOn = !!g.chaseMod && g.chaseMod.left > 0;
  // ULT-68: široké PC (vrátane tabletov na šírku >= 960 px) má tabuľu vpravo pod 1-FTTB potom;
  // mobil na výšku a kompaktné PC (Fold / portrét tablet) ju majú v .side-left hneď vpravo od KÚPIŤ / ANTE BET (pod Bonus metrom).
  const pcDesk = shell === "pc" && !layout.land && !layout.pcCompact;
  const stackedPortrait = !layout.land && (shell !== "pc" || layout.pcCompact);
  // ULT-186: na výšku vodorovný pás vo voľnom mieste nad metrom HLÁSENIE, mimo toku rozloženia.
  const reelFitRef = useReelFit(stackedPortrait, stackedPortrait && layout.fold !== "inner");
  const taxBoardAt: TaxBoardWhere = pcDesk ? "ramp" : layout.land ? "rank" : "strip";
  const taxBoard = (where: TaxBoardWhere) =>
    taxBoardOn && taxBoardAt === where ? <TaxBoard mod={g.chaseMod} lastTax={lastDanTax} reduced={reducedMotion} where={where} /> : null;
  const [portOpen, setPortOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deckOpen, setDeckOpen] = useState(false);
  const [deckTab, setDeckTab] = useState<"zostava" | "tiery" | "balicky">("zostava");
  const [manFocus, setManFocus] = useState<string | null>(null);
  const [boardOpen, setBoardOpen] = useState(false);
  const [walkOpen, setWalkOpen] = useState(false);
  const walkChecked = useRef(false);
  useEffect(() => startEraRecorder(), []);
  useEffect(() => {
    if (!g.started || walkChecked.current) return;
    walkChecked.current = true;
    if (isNewPlayer()) setWalkOpen(true);
  }, [g.started]);
  const tip: TipId | null = !g.started || walkOpen
    ? null
    : g.inFs
      ? "fs"
      : g.zbox || g.koleso || g.zvratene || g.pickOpen || g.modeStrip
        ? "bonus"
        : g.chase
          ? "zasah"
          : deckOpen
            ? "zostava"
            : g.job
              ? "ticket"
              : null;
  const [autoMenu, setAutoMenu] = useState(false);
  const [gate, setGate] = useState<"menu" | "klasicky" | "nocna">("menu");
  const gateRef = useRef(gate);
  useEffect(() => {
    if (!autoMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAutoMenu(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [autoMenu]);
  const [jobOpen, setJobOpen] = useState(false);
  const [jobPick, setJobPick] = useState<0 | 1>(0);
  const [, names] = useState(0);
  useEffect(() => subscribeTicketNames(() => names((n) => n + 1)), []);
  useEffect(() => {
    if (g.stale || noticeDismissed()) return;
    setPortOpen(true);
  }, [g.stale]);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setReducedMotion(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);
  const spinning = g.phase === "spinning" || g.phase === "landing";
  const aim = useChaseAim(g.chase, g.phase === "spinning");
  // Slow / hot phone (perf-guard): heavy decorative effects off, see .stage.perf-lite in styles.css.
  const perfLite = useSyncExternalStore(subscribePerfLite, isPerfLite, () => false);
  // Still under 30 fps in lite during ZÁSAH: the police haze freezes (PoliceSmog).
  const fxStill = useSyncExternalStore(subscribePerfLite, isFxStill, () => false);
  const gfxSnap = useSyncExternalStore(subscribeGfx, gfxSnapshot, () => "auto:high");
  useEffect(() => syncGfxClasses(() => { if (getGfxChoice() === "auto" && readDeviceSignals().tablet) pinPerfLite(); }), []);
  const gfxLevel = (gfxSnap.split(":")[1] || "high") as "high" | "medium" | "low";
  const resolving =
    spinning ||
    g.phase === "eval" ||
    g.phase === "win" ||
    g.phase === "pop" ||
    g.phase === "tumble" ||
    g.phase === "mult" ||
    g.phase === "big" ||
    g.phase === "max" ||
    Boolean(g.banner) ||
    Boolean(g.jpHit) ||
    g.ticketLock;
  const hideVersusWin = Boolean(g.duel && g.duel.phase === "play");
  const vhMode: HudMode | null = g.duel && isHpDuel(g.duel) && g.duel.phase === "play" && g.duel.seats.length === 2 ? (layout.land ? "land" : pcDesk ? "pc" : "portrait") : null;
  const showDisplayWin = !hideVersusWin && g.displayWin > 0;
  const showPayHint = !hideVersusWin && Boolean(g.payHint);
  const showSpinWin = !hideVersusWin && g.spinWin > 0;
  const winLine =
    g.inFs
      ? "4KA TV"
      : spinning && !showDisplayWin && !showPayHint
        ? g.message === "TOČÍ SA..."
          ? "TOČÍ SA..."
          : "GOOD LUCK!"
        : showDisplayWin || showPayHint
          ? null
          : "GOOD LUCK";
  const liveJob = g.job;
  const seal = liveJob ? null : g.ticketSeal;
  const shelfTicketProgress = liveJob
    ? {
        pct: Math.max(0, Math.min(100, Math.round(jobProgress(liveJob) * 100))),
        floor: liveJob.floor,
        paused: Boolean(g.ticketPaused),
        label: jobMeter(liveJob),
        bet: liveJob.bet ? { ...betMeter(liveJob.bet.mode, liveJob.bet.net, liveJob.bet.goal, liveJob.bet.prev), mode: liveJob.bet.mode } : undefined,
      }
    : null;
  const zasahMeterEl = g.chase ? (
    <ZasahBattery spin={g.chase.spin} total={g.chase.total} />
  ) : (
    <ZasahForm heat={g.heat} max={HEAT_MAX} nick={g.nick} turbo={g.turbo} />
  );
  const boardMeterEl = (
            <div className="board-meter">
              {g.inFs ? (
                <div className="fs-hero" aria-live="polite">
                  <div className={`wing-mult ${g.flies.length ? "is-feed" : ""}`}>
                    <span>Mbps</span>
                    <b>{g.globalMult || 0}×</b>
                  </div>
                  <div className="fs-left">
                    4KA TV
                    <strong>
                      {g.fsLeft}/{g.fsTotal || 15}
                    </strong>
                  </div>
                  {g.fsZasah ? (
                    <div className="fs-zasah-x2" title="4KA TV spustená počas ZÁSAHU: všetky výhry ×2">
                      ×2 <span>ZÁSAH</span>
                    </div>
                  ) : null}
                  {g.chase ? (
                    <ZasahBattery spin={g.chase.spin} total={g.chase.total} />
                  ) : (
                  <ZasahForm heat={g.heat} max={HEAT_MAX} nick={g.nick} turbo={g.turbo} className="fs-heat-form" />
                  )}
                </div>
              ) : (
                <div className="meter-split">
                  <div className={`pity-bar ${g.pityDelta > 0 ? "is-feed" : ""} ${g.pityDelta < 0 && !g.cbDamage ? "is-drain" : ""} ${g.cbDamage ? "is-cb-dmg" : ""} ${g.pity >= g.pityGoal ? "is-hot" : ""} ${g.pity <= 0 ? "is-quiet" : ""} ${g.goldWaiting && !g.duel ? "is-gold" : ""} ${g.specHud.cashback > 0 && !g.duel ? "has-cb" : ""}`}>
                    {g.goldOn && !g.duel ? <ZlatyBarBadge waiting={g.goldWaiting} onOpen={() => g.setGoldSheet(true)} /> : null}
                    <span className="pity-kicker" title="CASHBACK BONUS: plný bar spustí náhodne KONTROLU, Ž-BOX alebo KOLESO NEŠŤASTIA">CASHBACK BONUS</span>
                    {g.specHud.cashback > 0 && !g.duel ? (
                      <span
                        className={`pity-cb${g.specHud.on ? "" : " is-idle"}`}
                        title={g.specHud.on ? "VERNOSŤ: najbližší Cashback bonus vyplatí s týmto násobičom" : "Cashback čaká: platí len v ranku NEKONEČNO"}
                      >
                        <span className="pity-cb-w">CASHBACK </span>
                        {cashbackLabel(g.specHud.cashback)}
                      </span>
                    ) : null}
                    <span className="pity-mini" aria-hidden="true">BONUS</span>
                    <div
                      className={`pity-track${g.cbDamage ? " is-cb-dmg" : ""}`}
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={g.pityGoal}
                      aria-valuenow={Math.min(g.pityGoal, g.pity)}
                      aria-label="Cashback bonus: KONTROLA, Ž-BOX alebo KOLESO"
                    >
                      <i style={{ ["--pity" as string]: `${Math.min(100, (g.pity / g.pityGoal) * 100)}%` }} />
                      {g.cbDamage ? (
                        <span
                          key={g.cbDamage.key}
                          className={`pity-dmg${g.cbDamage.to <= 0 ? " is-empty" : ""}`}
                          aria-hidden="true"
                          style={{
                            ["--dmg-from" as string]: `${g.cbDamage.from}%`,
                            ["--dmg-to" as string]: `${g.cbDamage.to}%`,
                          }}
                        />
                      ) : null}
                    </div>
                    <b>
                      {Math.min(g.pityGoal, g.pity)}/{g.pityGoal}
                    </b>
                  </div>
                  {/* ULT-73: na výšku (mobil, Fold) je vpravo od Bonusu daňová tabuľa; ZÁSAH ide dole ku KÚPIŤ + ANTE. */}
                  {stackedPortrait ? null : zasahMeterEl}
                </div>
              )}
            </div>
  );

  return (
    <div
      data-gfx={gfxLevel}
      data-versus={g.duel ? "1" : undefined}
      className={`stage shell-${shell} rk-${g.rank.id} ${layout.land ? "is-land" : ""} ${layout.fold ? `fold-${layout.fold}` : ""} ${layout.pcCompact ? "is-pc-compact" : ""} ${layout.upright ? "is-upright" : ""} ${autoMenu ? "is-auto-open" : ""} ${g.started ? "is-on" : "is-boot"} ${gate === "nocna" && g.started ? "is-nocna" : ""} ${g.inFs ? "in-fs" : ""} ${g.chase ? "in-chase" : ""} ${g.chase?.tension === "danger" ? "chase-danger" : ""} ${g.chase?.tension === "close" ? "chase-close" : ""} ${g.throwBolt ? "is-bolt" : ""} ${g.shake ? "is-shake" : ""} ${g.anticipate ? "is-anti" : ""} ${resolving ? "is-resolving" : ""} ${g.ticketLock || g.jpHit ? "is-ticket" : ""} ${g.duel && g.duel.phase === "play" && !g.busy && !g.canSpin ? "is-duel-wait" : ""} ${g.winTier ? `win-tier-${g.winTier}` : ""} ${g.exekucia ? "is-exekucia" : ""}${perfLite ? " perf-lite" : ""}${vhMode ? ` vh-on vh-${vhMode}` : ""}`}
    >
      {g.stale ? (
        <div className="release-lock" role="alertdialog" aria-label="Nová verzia">
          <div>
            <b>NOVÁ VERZIA</b>
            <span>Táto hra už neplatí. Načítavam posledný deploy.</span>
            <button
              type="button"
              onClick={() => {
                // App-initiated reload (new build): a pending duel kaucia is refunded on the next boot.
                writeAppReloadMarker("version");
                window.location.reload();
              }}
            >
              OBNOVIŤ
            </button>
          </div>
        </div>
      ) : null}
      <div className="stage-bg" aria-hidden="true" />
      {!g.duel ? <FrameAlignedIndicators /> : null}
      <TierBackground tierIndex={deckTier(deckState).tier.index} orient={tierBgOrient(vpWide, layout.fold)} active={g.started} />
      {g.inFs ? <TierLiveBg tierIndex={deckTier(deckState).tier.index} orient={tierBgOrient(vpWide, layout.fold)} reduced={reducedMotion} lite={perfLite} still={fxStill} /> : null}
      <DesktopPromo active={g.started} />
      <FttbRipLayer rip={g.fttbRip} reduced={reducedMotion} onLand={fttbPot.onLand} potLabel={tierPotLabel(g.tierIndex, "ulica", ticketLabel("ulica"))} />
      <MirrorCallout fx={g.mirrorFx} reduced={reducedMotion} hidden={Boolean(g.pickOpen || g.zbox || g.koleso || g.zvratene || g.modeStrip)} />
      <MirrorArmed mirror={g.specHud.on ? g.specHud.mirror : 0} hidden={g.mirrorFx != null || Boolean(g.pickOpen || g.zbox || g.koleso || g.zvratene || g.modeStrip)} />
      <div className="stage-glow" />
      <div className="park-lines" aria-hidden="true" />
      {g.chase ? <PoliceSmog danger={g.chase.tension === "danger"} full={g.chase.strikes >= 2} reduced={reducedMotion} lite={perfLite} still={fxStill} /> : null}
      {g.strike ? <HandBolt key={`${g.strike.r}-${g.strike.c}`} strike={g.strike} /> : null}

      {g.started && gate === "nocna" ? (
        <div className="ns-yard" role="dialog" aria-modal="true" aria-label="Under construction">
          <div>
            <b>UNDER CONSTRUCTION</b>
            <span>Nočná smena je zatvorená.</span>
            <button
              type="button"
              onClick={() => {
                gateRef.current = "menu";
                setGate("menu");
                g.returnToBoot();
              }}
            >
              SPÄŤ
            </button>
          </div>
        </div>
      ) : null}

      {!g.started && (
        <BootScreen
          ready={g.bootReady}
          pct={g.bootPct}
          snap={g.bootSnap}
          onRetry={g.bootRetry}
          onSkip={g.bootSkip}
          booting={g.booting}
          rank={g.rank}
          onStart={() => {
            if (gateRef.current !== "menu") return;
            gateRef.current = "klasicky";
            setGate("klasicky");
            void g.start();
          }}
          onNocna={() => {
            /* Nočná smena je zatvorená. Kredit sa nestrháva a hra sa nespustí. */
          }}
          nocnaPrice={entryPrice(g.balance)}
          nocnaBlock={!g.saveReady ? "NAČÍTAVAM ÚČET" : entryBlock(g.balance)}
          onRank={() => {
            setDeckTab("tiery");
            setDeckOpen(true);
          }}
          onTransfer={() => setPortOpen(true)}
        />
      )}

      <div className="table is-jp-tier is-jtp2 is-jtp3">
        <SpektrumDock hud={g.specHud} />
        <div className="table-head">
          <div className="head-rank">
            <TierBar
              info={g.tier}
              onOpen={() => {
                setDeckTab("tiery");
                setDeckOpen(true);
              }}
            />
            <SpektrumCarton hud={g.specHud} mark={g.specMark} tip={g.specTip} last={g.specLast} where="head" hideMirror={Boolean(g.pickOpen || g.zbox || g.koleso || g.zvratene || g.modeStrip)} />
            {taxBoard("rank")}
          </div>
          <div className="head-center">
            <div className="logo-plate compact">
              <span className="logo-kicker">{g.inFs ? "4KA" : "PORTS of"}</span>
              <span className="logo-main">{g.inFs ? "TV" : "PARKIZMUS"}</span>
            </div>
          </div>
          <div className="head-end is-jp-only">
            <div
              className={`jp-stack is-strip ${g.jpHit ? "is-hit" : ""} ${g.poolEligible ? "is-live" : "is-feed"}`}
              data-pot-tier={tierPotTheme(g.tierIndex).tierId}
              style={{ "--pot-acc": tierPotTheme(g.tierIndex).accent, "--pot-glow": tierPotTheme(g.tierIndex).glow } as CSSProperties}
              aria-label={"Park jackpoty · " + tierPotTheme(g.tierIndex).mark}
            >
              <span className="jp-mark">{g.inFs ? "4KA TV" : tierPotTheme(g.tierIndex).mark}</span>
              {(["stat", "kraj", "okres", "ulica"] as const).map((id) => {
                const t = g.pots[id];
                const def = TIER_BY_ID[id];
                // 1-FTTB: the pot shows the shared pool plus the player's own parked stash (PRÍPLATOK / ECHO EXEKÚCIA).
                const stash = id === "ulica" ? fttbPot.stash : 0;
                return (
                  <div
                    key={id}
                    className={`jp-row ${id} ${isTierHot(def, t.pool) ? "is-hot" : ""} ${g.jpHit?.id === id ? "is-win" : ""}${stash > 0 ? " has-stash" : ""}${id === "ulica" && fttbPot.potClass ? " " + fttbPot.potClass : ""}`}
                    data-fttb-pot={id === "ulica" ? "" : undefined}
                    title={stash > 0 ? `V poti ${tierPotLabel(g.tierIndex, "ulica", ticketLabel("ulica"))} máš odložených ${formatMoney(stash)} z výhier, ktoré ti zobral PRÍPLATOK. Vyplatia sa s ${tierPotLabel(g.tierIndex, "ulica", ticketLabel("ulica"))}.` : undefined}
                  >
                    <span>{tierPotLabel(g.tierIndex, id, ticketLabel(id))}</span>
                    <b>
                      <CountUp
                        value={
                          g.jpHit?.id === id && g.jpHit.poolBefore > 0
                            ? g.jpHit.poolBefore
                            : tierPotAmount(t.pool, g.tierIndex) + stash
                        }
                        meter
                      />
                    </b>
                    {id === "ulica" ? <FttbDelta pulse={fttbPot.pulse} /> : null}
                  </div>
                );
              })}
              {g.jpHit ? (
                <em>
                  {tierPotLabel(g.tierIndex, g.jpHit.id, ticketLabel(g.jpHit.id))} · celý pot {formatMoney(g.jpHit.payout)}
                </em>
              ) : g.poolEligible ? null : (
                <em title={"Pod stávkou 100 hráš len o " + tierPotTheme(g.tierIndex).labels.ulica + ", so šancou úmernou stávke. Vyššie poty od stávky 100."}>{tierPotTheme(g.tierIndex).lowBetNote}</em>
              )}
            </div>
            </div>
          </div>

        <div className="arena">
          {stackedPortrait ? taxBoard("strip") : null}
          {stackedPortrait ? boardMeterEl : null}
          <aside
            className={`side-left${g.duel && g.duel.phase === "play" && !vhMode ? (shell !== "pc" ? " has-duel" : g.duel.seats.length > 2 ? " has-versus" : "") : ""}`}
          >
            {taxBoard("side")}
            {/* ULT-53b: KÚPIŤ 4KA TV (so symbolom bonusu 4KA TV) a ANTE BET v jednom malom spoločnom boxe. */}
            <div className="bet-box">
            <button
              type="button"
              className={"parchment buy" + ((g.busy || resolving || g.autoOn) ? " is-spin-lock" : "")}
              onClick={() => void g.buyBonus()}
              disabled={!g.canBuy}
              aria-label={"Kúpiť 4KA TV za " + formatBuyPrice(g.bet * g.buyX)}
            >
              <img className="buy-sym" src="/symbols/tv4ka-buy.webp" alt="" draggable={false} decoding="async" />
              <span className="buy-txt">
                <em>KÚPIŤ</em>
                <strong>
                  <span className="buy-amt-full">{formatBuyPrice(g.bet * g.buyX)}</span>
                  <span className="buy-amt-short" aria-hidden="true">{formatBuyPriceShort(g.bet * g.buyX)}</span>
                </strong>
              </span>
            </button>
            <button
              type="button"
              className={"parchment ante" + (g.ante ? " on" : "") + ((g.busy || resolving || g.autoOn) ? " is-spin-lock" : "")}
              onClick={() => g.setAnte(!g.ante)}
              disabled={!g.canAnteOff || (Boolean(g.chase) && !g.ante)}
              aria-pressed={g.ante}
            >
              <em>ANTE BET</em>
              <strong>{g.perk.anteMul.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}×</strong>
              {g.ante ? <span className="ante-pool">4KA TV ×2</span> : null}
              <span className={"ante-switch " + (g.ante ? "on" : "")}>{g.ante ? "ON" : "OFF"}</span>
            </button>
            </div>
            {stackedPortrait && !g.inFs ? <div className="side-zasah">{zasahMeterEl}</div> : null}
            <ol className="win-log" aria-label="História výhier">
              {(() => {
                const rows = g.spinTape.length
                  ? g.spinTape
                  : g.winLog.slice(-5).map((row) => ({ label: `${row.count}×`, amount: row.amount }));
                if (!rows.length) {
                  return (
                    <li>
                      <span>ČAKÁM LÍSTOK</span>
                    </li>
                  );
                }
                return rows.map((row, i) => (
                  <li key={`${row.amount}-${i}`}>
                    <span>
                      {row.label} <b>{row.amount}</b>
                    </span>
                  </li>
                ));
              })()}
            </ol>
            {/* Desktop: the duel panel lives in the side column, never under the jackpot strip at the top.
                Phones: a versus strip laid over the KÚPIŤ / ANTE row (both locked during a duel). It never
                takes height from the board, so the reels stay exactly as big as in normal play. */}
            {shell !== "pc" && !vhMode && g.duel && isHpDuel(g.duel) && g.duel.phase === "play" ? (
              <div className="duel-hp-mobile-stack">
                <DuelBar
                  duel={g.duel}
                  onForfeit={g.duelAlone ? g.leaveAlone : g.foldDuel}
                  alone={g.duelAlone}
                  canFold={g.canFold}
                  deposit={depositTotal(g.duelDeposit)}
                  ticketPaused={g.ticketPaused}
                  hpHit={g.hpHit}
                  hpMetersAdded={g.hpMetersAdded}
                  deckEquipped={g.deckEquipped}
                  variant="strip"
                />
                <DuelMetersGrid
                  meters={g.duel.seats[g.duel.kind === "online" ? g.duel.you : 0]?.meters ?? [0, 0, 0, 0, 0, 0, 0, 0, 0]}
                  added={g.hpMetersAdded}
                  hit={g.hpHit}
                  deckEquipped={g.deckEquipped}
                  variant="strip"
                />
              </div>
            ) : null}
            {g.duel && g.duel.phase === "play" && !vhMode && (shell === "pc" || !isHpDuel(g.duel)) ? (
              <DuelBar duel={g.duel} onForfeit={g.duelAlone ? g.leaveAlone : g.foldDuel} alone={g.duelAlone} canFold={g.canFold} deposit={depositTotal(g.duelDeposit)} ticketPaused={g.ticketPaused} hpHit={g.hpHit} hpMetersAdded={g.hpMetersAdded} deckEquipped={g.deckEquipped} variant={shell === "pc" ? "card" : "strip"} />
            ) : null}
          </aside>

          <section className="board-wrap">
            <div className="board-stage" ref={boardStageRef}>
            <div className="board-stage-inner">
            {!stackedPortrait ? boardMeterEl : null}
            <div className={`top-ticker ${g.chase ? "is-chase" : ""} ${g.chase || showSpinWin ? "has-win" : g.topLine && !g.topLine.startsWith("SYMBOLY PLATIA") ? "" : "is-idle"}`}>
              {g.chase ? (
                <TargetHud aim={aim} strikes={g.chase.strikes} fsSym={g.chase.fsSym} turbo={g.turbo} />
              ) : showSpinWin ? (
                <>
                  TUMBLE
                  <strong>
                    <CountUp value={g.taxFly ? g.spinWin : g.seqMult > 1 && g.baseWin > 0 ? g.baseWin : g.spinWin} glide={Boolean(g.taxFly)} ms={g.taxFly ? 850 : undefined} />
                    {g.seqMult > 1 && !g.taxFly ? <em className="ticker-x"> ×{formatDec(g.seqMult)}</em> : null}
                    {g.lockPart > 0 && !g.taxFly ? (
                      <em className="ticker-lock" title="Zamknutá zelená plechovka">
                        🔒 ×{formatDec(g.lockPart)}
                      </em>
                    ) : null}
                  </strong>
                  {g.taxFly ? <TaxChip key={g.taxKey} tax={g.taxFly} className="is-ticker" /> : null}
                </>
              ) : g.topLine && !g.topLine.startsWith("SYMBOLY PLATIA") ? (
                g.topLine
              ) : null}
            </div>
            <div className="reel-slot" ref={reelFitRef}>
            <div className="reel-host" ref={reelHostRef}>
            {vhMode ? <VersusHit hit={g.hpHit} duel={g.duel} /> : <DuelHitOverlay hit={g.hpHit} duel={g.duel} deckEquipped={g.deckEquipped} />}
            {vhMode ? <VersusEffectBanner cue={g.vsEffectCue} duel={g.duel} /> : null}
            {g.vsQueueWait > 0 ? <VersusQueueClock key={g.vsQueueWait} /> : null}
            {g.inFs ? <BedVisualizer muted={g.muted} reduced={reducedMotion} live={LIVE_SCENES[liveIndex(deckTier(deckState).tier.index)].a} /> : null}
            <SlotGrid
              grid={g.grid}
              holdGrid={g.holdGrid}
              winMask={g.winMask}
              spinning={g.phase === "spinning"}
              landing={g.phase === "landing"}
              popping={g.phase === "pop"}
              stoppedCols={g.stoppedCols}
              onReelSettled={g.onReelSettled}
              anticipate={g.anticipate}
              activatingMult={g.activatingMult}
              struckUids={g.struckUids}
              expiredUids={g.expiredUids}
              clusterPay={g.clusterPay}
              taxMod={g.chase || g.chaseCard || (g.duel && g.duel.phase !== "done") ? null : g.chaseMod}
              taxZero={g.taxZeroFx}
              reduced={reducedMotion}
              fast={g.reelFast}
              turbo={g.turbo}
              quick={g.quick}
              spinPace={g.spinPace ?? undefined}
              spinStrips={g.spinStrips}
              ticketLock={g.ticketLock}
              hackWindows={g.windows}
              pinned={shownSticky(g.chase, g.inFs)}
              activeWindow={g.chase?.activeWindow}
              windowPhase={g.chase?.phase}
              chaseTarget={g.chase ? aim.id : null}
              aimOn={Boolean(g.chase && aim.id && aim.played && !g.inFs && g.phase !== "spinning")}
              fsSym={g.chase?.fsSym ?? null}
              frame={<MachineFrame id={g.rank.id} division={g.rank.division} vsLightning={Boolean(vhMode && g.duel && (g.duel.seats[g.duel.kind === "online" ? g.duel.you : 0]?.fx?.doubleDmg ?? 0) > 0)} />}
              specMark={g.specMark}
              specPaint={g.specPaint}
              specLock={g.specLock}
              specLockFire={Boolean(g.lockFire)}
              yellowChase={Boolean(g.chase && g.specHud.on && g.specHud.yellowChase)}
            />
            {g.flies.map((f) => (
              <span
                key={f.key}
                className={`fly-orb can-t${canTier(f.mult)}`}
                style={{ left: `${((f.c + 0.5) / 6) * 100}%`, top: `${((f.r + 0.5) / 5) * 100}%` }}
              >
                <img src={canSrc(f.mult)} alt="" />
                <CanValue mult={f.mult} />
              </span>
            ))}
            {g.lockFire ? (
              <span
                key={`lock-${g.lockFire.key}`}
                className={`fly-lock${reducedMotion ? " is-reduced" : ""}`}
                style={{ left: `${((g.lockFire.c + 0.5) / 6) * 100}%`, top: `${((g.lockFire.r + 0.5) / 5) * 100}%` }}
                aria-hidden="true"
              >
                <b>🔒 ×{formatDec(g.lockFire.val)}</b>
                <i>ZÁMOK</i>
              </span>
            ) : null}
              <KontraRail active={g.inFs} drops={g.kontraRail} sweep={g.kontraSweep} onSweepDone={g.endSweep} reduced={reducedMotion} ticketProgress={shelfTicketProgress} />
            </div>
            </div>
            <div className={`board-job ${liveJob || seal ? "has-job" : ""} ${seal ? `is-seal is-${seal.verdict}` : ""} ${g.ticketPaused ? "is-paused" : ""} ${liveJob && g.job2 ? "is-duo" : ""}`}>
              {(liveJob || seal) && (
                <JobCardCompact
                  job={liveJob ?? seal!.job}
                  duo={Boolean(liveJob && g.job2)}
                  seal={liveJob ? null : (seal?.verdict ?? null)}
                  inFs={g.inFs}
                  onOpen={() => {
                    setJobPick(0);
                    setJobOpen(true);
                  }}
                  ante={g.ante}
                  canBuy={g.canBuy}
                  canAnte={g.canAnteOff && !g.chase}
                  onBuy={() => void g.buyBonus()}
                  onAnte={() => g.setAnte(true)}
                />
              )}
              {liveJob && g.job2 ? (
                <JobCardCompact
                  job={g.job2}
                  duo
                  seal={null}
                  inFs={g.inFs}
                  onOpen={() => {
                    setJobPick(1);
                    setJobOpen(true);
                  }}
                  ante={g.ante}
                  canBuy={g.canBuy}
                  canAnte={g.canAnteOff && !g.chase}
                  onBuy={() => void g.buyBonus()}
                  onAnte={() => g.setAnte(true)}
                />
              ) : null}
            </div>
            </div>
            </div>
          </section>

          <aside className="ramp-col" aria-hidden="false">
            <span className={`led-sign ${g.inFs || g.seqMult > 1 || g.flies.length ? "is-multi" : ""}`}>
              {g.inFs || g.seqMult > 1 || g.flies.length ? (
                <>
                  Mbps <b>{formatDec(Math.max(0, g.globalMult || (g.inFs ? 0 : g.seqMult)))}×</b>
                </>
              ) : (
                <>
                  POOL <b>{formatMoney(tierPotAmount(g.pots.stat.pool, g.tierIndex))}</b>
                </>
              )}
            </span>
            <div className="ls-spin">
              <HoldSpin g={g} spinning={spinning} className={`spin-btn ls-hold ${g.busy ? "is-busy" : ""} ${!g.canSpin && g.duel ? "is-locked" : ""} ${g.vsQueueFull ? "is-queue-full" : ""} ${g.turbo ? "is-turbo" : ""}`} label={g.speedLocked ? "Točiť · Versus: pevne QUICK" : g.turbo ? "Turbo točenie" : "Točiť · drž pre turbo"} />
              <span>{g.speedLocked ? "QUICK" : g.turbo ? "TURBO" : "DRŽ PRE TURBO"}</span>
            </div>
          </aside>
        {/* ULT-57: PC – daňová LED tabuľa vpravo pod 1-FTTB potom (absolútne v .table, mimo overflow .ramp-col). */}
        {taxBoard("ramp")}
        </div>

        <footer className="bottom-hud">
          <div className="hud-left">
            <div className="hud-icons">
            <HudMenu
              muted={g.muted}
              onToggleMute={g.toggleMute}
              onInfo={() => g.setPaytableOpen(true)}
              onSettings={() => setSettingsOpen(true)}
              onBoard={() => setBoardOpen(true)}
              onStats={() => g.openStats()}
            />
            <button
              type="button"
              className="icon-btn is-gear is-deck"
              data-deck-trunk=""
              onClick={() => {
                setDeckTab("zostava");
                setDeckOpen(true);
              }}
              aria-label={deckBadge > 0 ? "Zostava, pripravené: " + deckBadge : "Zostava"}
              title="ZOSTAVA"
            >
              <LayoutGrid size={15} />
              {deckBadge > 0 ? <span className="deck-ping" aria-hidden="true">{deckBadge > 9 ? "9+" : deckBadge}</span> : null}
            </button>
            </div>
            <div className="credit-stack">
              <p>
                KREDIT <b><CountUp value={g.balance} meter /></b>
              </p>
              <p className="stake-line">
                <span>STÁVKA</span>
                <b>{formatMoney(g.stake)}</b>
                {g.job ? <em className="bet-lock">TIKET</em> : null}
              </p>
            </div>
          </div>

          <div className="win-stack">
            <p className={`win-line ${showDisplayWin ? "has-win" : ""}`} data-win-src="">
              {showDisplayWin ? (
                <>
                  VÝHRA <CountUp value={g.displayWin} glide={Boolean(g.taxFly)} ms={g.taxFly ? 850 : undefined} />
                  {g.taxFly ? <TaxChip key={g.taxKey} tax={g.taxFly} /> : null}
                </>
              ) : showPayHint ? (
                "VÝHRA"
              ) : (
                winLine
              )}
            </p>
            <p className={`pay-hint ${showPayHint ? "" : "is-idle"}`} aria-hidden={!showPayHint}>
              {showPayHint && g.payHint ? (
                <>
                  <img src={g.payHint.src} alt="" />
                  {g.payHint.count}× {g.payHint.name} = {g.payHint.amount}
                </>
              ) : (
                "\u00a0"
              )}
            </p>
          </div>

          <div className="hud-right">
            <OnlineMeter playerId={g.deviceId} desk={g.desk} mine={g.mine} />
            <div className="spin-cluster">
            <button
              type="button"
              className="round-btn"
              onClick={() => g.changeBet(-1)}
              disabled={!g.canLowerBet}
              aria-label={g.job || g.duel || g.duelLink ? "Stávka zamknutá" : "Znížiť stávku"}
            >
              −
            </button>
            <button
              type="button"
              className={`spin-btn hud-spin ${g.busy ? "is-busy" : ""} ${!g.canSpin && g.duel ? "is-locked" : ""} ${g.vsQueueFull ? "is-queue-full" : ""} ${g.turbo ? "is-turbo" : ""}`}
              onClick={() => void g.spin()}
              disabled={!g.canSpin}
              aria-label="Točiť"
            >
              <RefreshCw size={34} strokeWidth={2.6} />
            </button>
            <button
              type="button"
              className="round-btn"
              onClick={() => g.changeBet(1)}
              disabled={g.busy || g.inFs || Boolean(g.job) || Boolean(g.duel) || Boolean(g.duelLink) || Boolean(g.chase) || g.betIndex >= g.maxBetIndex}
              aria-label={g.job || g.duel || g.duelLink ? "Stávka zamknutá" : "Zvýšiť stávku"}
            >
              +
            </button>
            </div>
            {g.autoOn ? (
              <button
                type="button"
                className={`auto-pill on${g.tiketSpin ? " tiket" : ""}`}
                onClick={g.stopAuto}
                aria-label={g.tiketSpin ? "Tiket spin beží, ťukni pre zastavenie" : "Zastaviť AUTO"}
              >
                {g.tiketSpin ? "STOP TIKET" : `STOP ${g.autoLeft}`}
              </button>
            ) : (
              <div className={`auto-menu${g.chase ? " is-locked" : ""}`}>
                <button
                  type="button"
                  className="auto-pill"
                  onClick={() => setAutoMenu((v) => !v)}
                  disabled={Boolean(g.chase)}
                  aria-expanded={autoMenu}
                  aria-haspopup="dialog"
                >
                  <Menu size={12} /> AUTO
                </button>
              </div>
            )}
          </div>
        </footer>

        <div className="extra-row">
            {g.speedLocked ? (
              <button
                type="button"
                className="chip-btn on versus-speed-lock"
                disabled
                title="Versus: pevne QUICK. Po odchode z Versus sa vráti tvoja rýchlosť."
                aria-label="Versus: pevne QUICK"
              >
                <Lock size={13} aria-hidden="true" />
                <span>Versus: pevne QUICK</span>
              </button>
            ) : (
              <>
            <button
              type="button"
              className={`chip-btn ${g.quick ? "on" : ""}`}
              onClick={() => {
                g.setQuick(!g.quick);
                if (!g.quick) g.setTurbo(false);
              }}
            >
              QUICK
            </button>
            <button
              type="button"
              className={`chip-btn ${g.turbo ? "on" : ""}`}
              onClick={() => {
                g.setTurbo(!g.turbo);
                if (!g.turbo) g.setQuick(false);
              }}
            >
              TURBO
            </button>
              </>
            )}
          {g.surplus && !g.inFs && !g.duel && (
            <button type="button" className="chip-btn gold" onClick={g.openSpend} disabled={g.busy}>
              TIKETY
            </button>
          )}
          {g.started && !g.inFs && !g.duel && !g.duelLink && (
            <button
              type="button"
              className={`chip-btn${versusMaint ? " is-maintenance" : ""}`}
              onClick={() => g.setDuelOpen(true)}
              disabled={!versusMaint && g.busy}
              title={versusMaint ? "VERSUS je momentálne pozastavený (Maintenance)" : undefined}
            >
              VERSUS{versusMaint ? <span className="vs-maint-pill">MAINTENANCE</span> : null}
            </button>
          )}
          {g.autoReason && !g.autoOn && !g.duel && <span className="auto-stop">{g.autoReason}</span>}
          {g.canBust && (
            <button type="button" className="chip-btn gold" onClick={g.askBust}>
              EXEKÚCIA
            </button>
          )}
          <SpektrumCarton hud={g.specHud} mark={g.specMark} tip={g.specTip} last={g.specLast} where="side" hideMirror={Boolean(g.pickOpen || g.zbox || g.koleso || g.zvratene || g.modeStrip)} />
        </div>
      </div>

      {g.pickOpen && (
        <PickBonus
          tiles={g.pickTiles}
          revealed={g.pickRevealed}
          ended={g.pickEnded}
          totalX={g.pickTotalX}
          bet={g.bet}
          killId={g.pickKillId}
          picks={g.pickPicks}
          cleared={g.pickClear}
          kontraDrop={g.pickKontra}
          bonusKontraDrop={g.pickBonusKontra}
          pickedIds={g.pickPickedIds}
          packName={g.pickPackName}
          peekIds={
            g.duel && g.duel.phase !== "done" ? [] : rankPeekIds(g.pickTiles, g.perk.peekCap, g.perk.peekCount)
          }
          onPick={g.revealPick}
          onDone={g.finishPick}
        />
      )}

      {g.modeStrip ? (
        <BonusModeStrip key={g.modeStrip.key} mode={g.modeStrip.mode} gold={!!g.modeStrip.gold} cashback={g.modeStrip.cashback} turbo={g.turbo} reduced={reducedMotion} onDone={g.finishModeStrip} />
      ) : null}

      {g.goldReveal ? (
        <ZlatyReveal key={g.goldReveal.key} mode={g.goldReveal.mode} rankId={g.rankId} turbo={g.turbo} reduced={reducedMotion} onDone={g.finishGoldReveal} />
      ) : null}

      {g.goldRun && !g.goldReveal && !g.goldResult ? (
        <ZlatyHud mode={g.goldRun.mode} rankId={g.rankId} limited={g.goldRun.stake < g.goldRun.bet} stake={g.goldRun.stake} />
      ) : null}

      {g.goldResult ? <ZlatyResult key={g.goldResult.key} r={g.goldResult} turbo={g.turbo} auto={g.autoOn} onDone={g.finishGoldResult} /> : null}

      {g.goldTeaser && !g.goldReveal && !g.goldResult && !g.pickOpen && !g.zbox && !g.koleso && !g.zvratene ? (
        <ZlatyTeaser
          onRules={() => {
            g.closeGoldTeaser();
            g.setGoldSheet(true);
          }}
          onClose={g.closeGoldTeaser}
        />
      ) : null}

      {g.goldSheet ? (
        <ZlatySheet z={g.zlaty} waiting={g.goldWaiting} rankId={g.rankId} bet={g.bet} usual={g.goldUsual} onClose={() => g.setGoldSheet(false)} />
      ) : null}

      {g.zbox ? (
        <ZboxBonus
          key={g.zbox.key}
          play={g.zbox.play}
          bet={g.zbox.bet}
          gross={g.zbox.gross}
          net={g.zbox.net}
          tax={g.zbox.tax}
          turbo={g.turbo}
          reduced={reducedMotion}
          onDone={g.finishZbox}
        />
      ) : null}

      {g.koleso ? (
        <KolesoBonus
          key={g.koleso.key}
          play={g.koleso.play}
          replay={g.koleso.replay}
          settle={g.koleso.settle}
          picks0={g.koleso.picks0}
          onPicks={g.koleso.onPicks}
          bet={g.koleso.bet}
          turbo={g.turbo}
          reduced={reducedMotion}
          onDone={g.finishKoleso}
        />
      ) : null}

      {g.zvratene ? (
        <ZvrateneBonus
          key={g.zvratene.key}
          show={g.zvratene.show}
          picks0={g.zvratene.picks0}
          onPicks={g.zvratene.onPicks}
          settle={g.zvratene.settle}
          bet={g.zvratene.bet}
          balance={g.balance}
          onSpendHint={g.zvratene.spendHint}
          gold={g.zvratene.gold}
          reduced={reducedMotion}
          onFinish={g.finishZvratene}
        />
      ) : zvrDemo ? (
        <ZvrateneBonus
          key="zvratene-demo"
          show={dealZvrateneShow(createRng(424242), { gold: zvrDemo.gold })}
          picks0={[]}
          onPicks={() => {}}
          settle={(p) => {
            const s = dealZvrateneShow(createRng(424242), { gold: zvrDemo.gold });
            const o = resolveZvrateneShow(s, p);
            return { gross: +(o.totalX * 1).toFixed(2), net: +(o.totalX * 1).toFixed(2), tax: null };
          }}
          bet={1}
          balance={100}
          onSpendHint={() => true}
          gold={zvrDemo.gold}
          reduced={reducedMotion}
          onFinish={() => {}}
        />
      ) : null}

      {g.bustAsk && (
        <div className="buy-ask bust-ask" role="dialog" aria-label="Exekúcia">
          <p>EXEKÚCIA</p>
          <strong>Exekútor siahne na Zostavu</strong>
          <span>Náhodne zoberie polovicu alebo všetok kontraband, zhodí level symbolu, alebo zabaví Predpisy. Za Punish Points dostaneš kredit.</span>
          <em>Kredit aspoň na 200 otočov v tvojom tieri</em>
          <div className="buy-ask-btns">
            <button type="button" className="buy-x" onClick={g.cancelBust} aria-label="Zrušiť">
              ✕
            </button>
            <button type="button" className="buy-ok" onClick={g.confirmBust} aria-label="Potvrdiť exekúciu">
              ✓
            </button>
          </div>
        </div>
      )}
      {g.exekucia && <ExekuciaCard ex={g.exekucia.ex} onClose={g.dismissExekucia} />}
      {g.buyAsk && (
        <div className="buy-ask" role="dialog" aria-label="Kúpiť 4KA TV">
          <p>KÚPIŤ 4KA TV</p>
          <strong>{formatBuyPrice(g.bet * g.buyX)}</strong>
          <div className="buy-ask-btns">
            <button type="button" className="buy-x" onClick={g.cancelBuy} aria-label="Zrušiť">
              ✕
            </button>
            <button type="button" className="buy-ok" onClick={() => void g.confirmBuy()} aria-label="Potvrdiť">
              ✓
            </button>
          </div>
        </div>
      )}

      {g.chase ? (
        <aside className={`chase-ticket ${g.chase.tension === "close" ? "is-close" : ""}`} aria-live="assertive">
          <span>ZÁSAH</span>
          {(() => {
            const chase = g.chase;
            if (!chase) return null;
            const targetBase = PAY_SYMBOLS.find((s) => s.id === aim.id);
            const target = targetBase ? { src: equippedPaySrc(targetBase.id), name: equippedPayName(targetBase.id) } : null;
            return (
              <>
                {target ? (
                  <img className={`chase-target ${chase.tension === "close" ? "is-close" : ""}`} src={target.src} alt={target.name} />
                ) : (
                  <strong>CIEĽ</strong>
                )}
                <em>{target?.name ?? "losuje sa"}</em>
                <div className="chase-pins" aria-label={`HACK ${chase.hits}/4`}>
                  <em>HACK {chase.hits}/4</em>
                  {Array.from({ length: 4 }, (_, i) => (
                    <i key={`h${i}`} className={i < chase.hits ? "is-hit" : ""} />
                  ))}
                </div>
                <div className="chase-pins is-fs" aria-label={`FS ${chase.strikes}/3`}>
                  <em>FS {chase.strikes}/3</em>
                  {Array.from({ length: 3 }, (_, i) => (
                    <i key={`f${i}`} className={i < chase.strikes ? "is-fs" : ""} />
                  ))}
                </div>
                {chase.fsSym ? <FsChip sym={chase.fsSym} full /> : null}
                <b>
                  SPIN {Math.min(chase.total, chase.spin + 1)}/{chase.total}
                </b>
              </>
            );
          })()}
        </aside>
      ) : null}
      {/* Červený DAŇOVÝ ÚNIK aj zelený BEZ DANE plávajúci štítok nahradila LED tabuľa DAŇOVÝ ÚRAD
          (TaxBoard) pod 1-FTTB potom a nad ANTE BET, aby nič neprekrývalo čísla. */}
      {g.chaseMod && g.chaseMod.kind !== "danUrad" && g.chaseMod.kind !== "bezDane" && !(g.duel && g.duel.phase !== "done") ? (
        <div className={`mod-badge ${g.chaseMod.kind === "bezDane" ? "is-free" : "is-tax"}`}>
          {g.chaseMod.kind === "bezDane" ? "DAŇOVÝ BONUS" : "DAŇOVÁ KOBRA"} · {g.chaseMod.left}
        </div>
      ) : null}
      {jobOpen && (liveJob || seal) ? (
        <JobSheet
          job={jobPick === 1 && liveJob && g.job2 ? g.job2 : (liveJob ?? seal!.job)}
          seal={seal?.verdict ?? null}
          inFs={g.inFs}
          onClose={() => setJobOpen(false)}
          ante={g.ante}
          buyCost={+(g.bet * g.buyX).toFixed(2)}
          canBuy={g.canBuy}
          canAnte={g.canAnteOff && !g.chase}
          onBuy={() => {
            setJobOpen(false);
            void g.buyBonus();
          }}
          onAnte={() => g.setAnte(true)}
          onPharmacy={g.chase || g.ticketPaused ? undefined : () => {
            setJobOpen(false);
            setDeckTab("balicky");
            setDeckOpen(true);
          }}
        />
      ) : null}
      {g.fsReveal ? <FsReveal key={g.fsReveal.key} sym={g.fsReveal.sym} onClose={g.dismissFsReveal} /> : null}
      {g.chaseCard ? (
        <div className={`chase-end is-${g.chaseCard.outcome}`} role="dialog" aria-label={g.chaseCard.line}>
          <p>{g.chaseCard.outcome === "escape" ? "ÚSPEŠNÝ ZÁSAH" : g.chaseCard.outcome === "unik" ? "DAŇOVÁ KOBRA" : "UNIKOL SI"}</p>
          <strong>{g.chaseCard.line}</strong>
          <button type="button" className="chase-ok" onClick={g.dismissChaseCard}>
            OK
          </button>
        </div>
      ) : null}
      {g.banner === "massive" ? (
        <MassiveWin key={`${g.bannerAmount}-${g.bannerX}`} amount={g.bannerAmount} x={g.bannerX} tax={g.bannerTax} onClose={g.closeBanner} resume={g.autoOn && g.autoLeft > 0 ? g.autoLeft : 0} />
      ) : null}
      {g.banner && g.banner !== "massive" && (
        <div className="banner" onClick={g.closeBanner} role="presentation">
          <div className={`banner-card ${g.banner}`} role="dialog" aria-label="Výhra">
            <header className="wb-title">
              <span className="wb-ico" aria-hidden="true" />
              <span className="wb-title-text">WinBox — New Terminal [admin@parkizmus]</span>
              <span className="wb-winbtns" aria-hidden="true">
                <i className="wb-min" />
                <i className="wb-max" />
                <i className="wb-x" />
              </span>
            </header>
            <nav className="wb-menu" aria-hidden="true">
              <span>File</span>
              <span>New Terminal</span>
              <span>IP</span>
              <span>System</span>
              <span>Help</span>
            </nav>
            <div className="wb-term">
              <p className="wb-line dim">
                [admin@parkizmus] {'>'}{" "}
                {g.banner === "fsTotal"
                  ? "/log print fs-summary"
                  : g.banner === "pool"
                    ? "/log print jackpot"
                    : "/system script run win.rsc"}
              </p>
              {g.banner !== "fsTotal" && <p className="wb-line dim">  status: running…</p>}
              <p className="wb-kicker">
                {g.banner === "fs"
                  ? `GRATULUJEME · ${g.bannerAmount || 15} VOLNÝCH TOČENÍ`
                  : (BANNER_COPY[g.banner] ?? "WIN")}
              </p>
              {g.banner === "fs" && g.fsZasah ? <p className="wb-line wb-zasah">×2 ZÁSAH · všetky výhry v tejto 4KA TV dvojnásobné</p> : null}
              {g.banner === "fs" ? (
                <p className="wb-amt">free-spins: {g.bannerAmount || 15}</p>
              ) : g.banner === "fsTotal" ? (
                <table className="wb-table">
                  <tbody>
                    <tr>
                      <td>free-spins</td>
                      <td>{g.bannerMeta?.spins ?? 15}</td>
                    </tr>
                    <tr>
                      <td>retrigger</td>
                      <td>+{g.bannerMeta?.extra ?? 0}</td>
                    </tr>
                    <tr>
                      <td>peak-mult</td>
                      <td>{g.bannerMeta?.peakMult ?? 0}X</td>
                    </tr>
                    {g.bannerMeta?.zasah ? (
                      <tr className="wb-zasah">
                        <td>zásah</td>
                        <td>×2 ZÁSAH</td>
                      </tr>
                    ) : null}
                    {g.bannerMeta?.terminated && (
                      <tr className="err">
                        <td>status</td>
                        <td>4KA TV UKONČENÁ</td>
                      </tr>
                    )}
                    {g.bannerTax ? (
                      <tr className="tax">
                        <td>{g.bannerTax.kind === "danUrad" ? "Daňová Kobra −23 %" : "Daňový Bonus +23 %"}</td>
                        <td>
                          <TaxChip tax={g.bannerTax} detail />
                        </td>
                      </tr>
                    ) : null}
                    {g.kontraRail.length > 0 ? (
                      <tr className="wb-kontra">
                        <td>kontraband</td>
                        <td>
                          <KontraIcons drop={railTotals(g.kontraRail)} size={30} plusPrefix animate={!reducedMotion} />
                        </td>
                      </tr>
                    ) : null}
                    <tr className="total">
                      <td>TOTAL WIN</td>
                      <td>
                        <CountUp value={g.bannerAmount} />
                      </td>
                    </tr>
                  </tbody>
                </table>
              ) : (
                <>
                  <p className="wb-amt">
                    credit-out: <CountUp value={g.bannerAmount} />
                  </p>
                  {g.bannerTax ? (
                    <p className="wb-tax">
                      <TaxChip tax={g.bannerTax} detail />
                    </p>
                  ) : null}
                </>
              )}
              {g.banner === "max" && <p className="wb-err">status: 4KA TV UKONČENÁ</p>}
              {g.banner !== "max" && g.banner !== "fs" && g.banner !== "fsTotal" && (
                <p className="wb-line dim">status: ok</p>
              )}
              <p className="wb-line">
                [admin@parkizmus] {'>'}{" "}
                {g.banner === "fsTotal" ? (
                  <span className="wb-hint">ťukni — 4KA TV ostane, kým neklikneš</span>
                ) : g.banner === "fs" ? (
                  <span className="wb-hint">ťukni sem</span>
                ) : (
                  <button type="button" className="wb-seen">
                    VIDENÉ{g.autoOn && g.autoLeft > 0 ? ` · AUTO ${g.autoLeft}` : ""}
                  </button>
                )}
                <span className="wb-caret" aria-hidden="true" />
              </p>
            </div>
            <footer className="wb-status">
              <span>connected</span>
              <span>192.168.88.1</span>
              <span>ether1</span>
              <span>8291</span>
            </footer>
          </div>
        </div>
      )}

      <Paytable
        open={g.paytableOpen}
        focus={manFocus}
        onClose={() => {
          g.setPaytableOpen(false);
          setManFocus(null);
        }}
        bet={g.bet}
        desk={g.desk}
        mine={g.mine}
        tierIndex={g.tierIndex}
        onReplayWalkthrough={() => setWalkOpen(true)}
      />
      <Walkthrough open={walkOpen} nick={g.nick} onSaveNick={g.setNickName} onClose={() => setWalkOpen(false)} />
      <ContextTip tip={tip} />
      <RibbonBind id={g.deviceId} nick={g.nick} />
      <RibbonToast turbo={g.turbo} />
      <RibbonGalleryHost />
      <ProMilestoneSlider deck={deckState} />
      <CarPlayDeck open={deckOpen} startTab={deckTab} onClose={() => setDeckOpen(false)} credits={g.balance} spendCredit={g.spendCredit} userName={g.nick} onDrMaxAction={g.noteDrMaxAction} task={g.ticketPaused ? null : ([g.job, g.job2].find((j) => isTask(j)) ?? null)} onSellOrder={g.sellToOrder} />
      <TierUpOverlay event={g.tierUpEvent} onClose={g.dismissTierUp} />
      <Settings open={settingsOpen} onClose={() => setSettingsOpen(false)} playerId={g.deviceId} portBusy={g.busy || Boolean(g.duel) || Boolean(g.duelLink)} />
      <OldLinkLayer started={g.started} busy={g.busy || Boolean(g.duel) || Boolean(g.duelLink)} playerId={g.deviceId} />
      <MoveTargetLayer busy={g.busy || Boolean(g.duel) || Boolean(g.duelLink)} />
      <SaveNotice
        open={portOpen && !g.stale}
        busy={g.busy || Boolean(g.duel) || Boolean(g.duelLink)}
        playerId={g.deviceId}
        onClose={() => setPortOpen(false)}
      />
      <UpdateNoticeModal suppressed={Boolean(portOpen || g.stale)} />
      <DebugOverlay busy={g.busy} perfLite={perfLite} reduced={reducedMotion} />
      {g.freePackFx ? (
        <PackOpeningOverlay
          key={g.freePackFx.key}
          pack={g.freePackFx.pack}
          tier={g.freePackFx.tier}
          items={g.freePackFx.items}
          onClose={g.closeFreePackFx}
        />
      ) : null}
      {g.tiketBuyAsk ? (
        <div className="auto-layer">
          <button type="button" className="auto-back" aria-label="Zavrieť" onClick={g.cancelTiketBuySpin} />
          <div className="auto-pop tiket-buy-pop" role="alertdialog" aria-modal="true" aria-label="Tiket spin – kúpa bonusu">
            <p className="auto-kicker">TIKET SPIN · KÚPA 4KA TV</p>
            <p className="tiket-buy-msg">
              Tiket <b>{g.tiketBuyAsk.title}</b> vyžaduje kúpu bonusu. Potrebuješ minimálne{" "}
              <b>{formatMoney(g.tiketBuyAsk.minCredit)}</b> kreditu (1 kúpa = {formatMoney(g.tiketBuyAsk.buyCost)}), povoliť?
            </p>
            <div className="tiket-buy-btns">
              <button type="button" className="tiket-buy-no" onClick={g.cancelTiketBuySpin}>
                Zrušiť
              </button>
              <button
                type="button"
                className="tiket-buy-go"
                disabled={!g.tiketBuyAsk.canAfford}
                onClick={g.confirmTiketBuySpin}
              >
                {g.tiketBuyAsk.canAfford ? "Povoliť" : "Málo kreditu"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {autoMenu && !g.autoOn ? (
        <div className="auto-layer">
          <button type="button" className="auto-back" aria-label="Zavrieť" onClick={() => setAutoMenu(false)} />
          <div className="auto-pop" role="dialog" aria-modal="true" aria-label="AUTO točenie">
            <p className="auto-kicker">KOĽKO TOČENÍ</p>
            <div className="auto-counts" role="group" aria-label="Počet točení">
              <button
                type="button"
                className="tiket-spin-opt"
                title="Tiket spin — točí do úspešného alebo neúspešného tiketu"
                aria-label="Tiket spin — točí do úspešného alebo neúspešného tiketu. Ak by mal točiť do sucha, zastaví."
                onClick={() => {
                  setAutoMenu(false);
                  g.startTiketSpin();
                }}
              >
                TIKET
              </button>
              {AUTO_OPTS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => {
                    setAutoMenu(false);
                    g.startAuto(n);
                  }}
                >
                  {n}
                </button>
              ))}
            </div>
            <p className="auto-hint">
              {g.autoHalt
                ? "Výhra len pozastaví AUTO. Po VIDENÉ pokračuje. Jackpot tiež. ZÁSAH ručne. Pod 50 % kreditu stop."
                : "Bez zastávky do konca AUTO. Jackpot aj tak čaká na VIDENÉ. ZÁSAH ručne."}
            </p>
            <button type="button" className={`auto-halt${g.autoHalt ? " on" : ""}`} onClick={() => g.setAutoHalt(!g.autoHalt)}>
              PAUZA PRI VÝHRE {g.autoHalt ? "ON" : "OFF"}
            </button>
          </div>
        </div>
      ) : null}
      <Leaderboard open={boardOpen} nick={g.nick} deviceId={g.deviceId} onClose={() => setBoardOpen(false)} onSave={g.setNickName} />
      <StatsSheet
        open={g.statsOpen}
        onClose={g.closeStats}
        stats={g.stats}
        nick={g.nick}
        stand={g.rank}
        balance={g.balance}
        winStreak={g.winStreak}
        playerId={g.deviceId}
        onStatsChange={g.setStats}
      />
      {g.nickAsk ? <NickAsk onSave={g.setNickName} onSkip={g.dismissNick} /> : null}
      <SpendSheet
        open={g.spendOpen}
        onClose={() => g.setSpendOpen(false)}
        credit={g.balance}
        job={g.job}
        daily={g.daily}
        offer={g.jobOffer}
        onJob={g.takeJob}
        buyX={g.buyX}
        pcPick={shell === "pc"}
      />
      <VeduckoBubble msg={g.veduckoMsg} onClose={g.dismissVeducko} reduced={reducedMotion} nick={g.nick} />
      <TicketFx fx={g.ticketFx} reduced={reducedMotion} onDone={g.clearTicketFx} current={g.job} />
      {vhMode && g.duel ? (
        <VersusHud
          duel={g.duel}
          mode={vhMode}
          busy={g.busy}
          hit={g.hpHit}
          added={g.hpMetersAdded}
          deckEquipped={g.deckEquipped}
          onForfeit={g.duelAlone ? g.leaveAlone : g.foldDuel}
          alone={g.duelAlone}
          canFold={g.canFold}
        />
      ) : null}
      {g.duel && (vhMode || (isHpDuel(g.duel) && g.duel.phase === "done" && g.duel.seats.length === 2)) ? (
        <Suspense fallback={null}>
          <VersusMascotStage
            duel={g.duel}
            mode={vhMode ?? (layout.land ? "land" : pcDesk ? "pc" : "mobile")}
            hit={g.hpHit}
            effectCue={g.vsEffectCue}
            queueWait={g.vsQueueWait}
            busy={g.busy}
            winTier={g.winTier}
            spinWin={g.spinWin}
            message={g.message}
            anticipate={Boolean(g.anticipate)}
          />
        </Suspense>
      ) : null}
      <DuelSheet
        open={g.duelOpen}
        duel={g.duel}
        link={g.duelLink}
        peerName={g.duelPeer}
        bet={g.bet}
        credit={g.balance}
        onClose={() => g.setDuelOpen(false)}
        onStart={g.beginDuel}
        onHost={g.hostDuel}
        onJoin={g.joinDuel}
        onSwap={g.swapDuel}
        onEnd={g.endDuel}
        onRematch={g.rematchDuel}
        onVote={g.voteDuel}
        votes={g.duelVotes}
        depositNote={g.depositNote}
        rewards={g.duelRewards}
        nick={g.nick}
        anteMul={g.perk.anteMul}
        ticketReserve={g.ticketReserve}
        ticketPaused={g.ticketPaused}
        machineHp={g.machineHp}
        selfId={g.deviceId}
        tierIndex={deckTier(deckState).tier.index}
        tierName={deckTier(deckState).tier.name}
        onMatched={(match) => g.enterMatchedDuel(match.role, match.room, g.nick || "HRÁČ", g.bet)}
      />
      {g.duelLink ? (
        <DuelLink
          key={g.duelLink.room + g.duelLink.role}
          link={g.duelLink}
          duel={g.duel}
          bet={g.bet}
          onPeerName={g.setDuelPeer}
          onGo={g.beginOnline}
          onTick={g.applyRemoteTick}
          onForfeit={g.noteForfeit}
          onPeerNet={g.notePeerNet}
          onEnd={g.endDuel}
          onRematch={g.followRematch}
          onVotes={g.noteVotes}
          onAlone={g.noteAlone}
          onRoomFail={g.noteRoomFail}
          onHpEnd={g.noteHpEnd}
          peerName={g.duelPeer}
          ticketPaused={g.ticketPaused}
          inFs={g.inFs || g.busy}
        />
      ) : null}
      <VersusFxToast />
      {g.started ? <LiveHits selfId={g.deviceId} on paused={Boolean(g.duel)} /> : null}
      {g.started && !versusMaint ? (
        <VersusChallenge
          self={{
            id: g.deviceId || "local-self",
            nick: g.nick || "HRÁČ",
            tier: deckTier(deckState).tier.index,
            tierName: deckTier(deckState).tier.name,
          }}
          enabled={!g.duel && !g.duelLink}
          onAccepted={(match) => {
            if (!match) {
              g.setDuelOpen(true);
              return;
            }
            const err = g.enterMatchedDuel(match.role, match.room, g.nick || "HRÁČ", g.bet);
            if (err) g.setDuelOpen(true);
          }}
        />
      ) : null}
      <FlyoverPreload active={isTaxFinalPhase(g.chaseMod)} reduced={reducedMotion} />
      {g.preplatok ? <PreplatokOverlay key={g.preplatok.key} fx={g.preplatok} reduced={reducedMotion} onClose={g.closePreplatok} /> : null}
      {g.jpHit && (
        <div className="ticket-banner" onClick={g.dismissJp}>
          <strong>
            <b>{tierPotLabel(g.tierIndex, g.jpHit.id, ticketLabel(g.jpHit.id))}</b>
            {g.jpHit.poolBefore > 0 ? <em>{formatMoney(g.jpHit.poolBefore)}</em> : null}
            <span>
              celý pot = {formatMoney(g.jpHit.payout)}
            </span>
            {g.jpPacks.length ? (
              <span className="jp-pack-reward" aria-label={"Balíček navyše: " + g.jpPacks.map((p) => p.medicine).join(", ")}>
                {g.jpPacks.map((p) => (
                  <i key={p.id} style={{ "--jp-pack-acc": p.accent } as CSSProperties}>
                    <img src={p.packSrc} alt="" />
                    <small>+ BALÍČEK</small>
                    <b>{p.medicine}</b>
                  </i>
                ))}
              </span>
            ) : null}
            <button type="button" className="jp-seen" onClick={g.dismissJp}>
              VIDENÉ{g.autoOn && g.autoLeft > 0 ? ` · AUTO ${g.autoLeft}` : ""}
            </button>
          </strong>
        </div>
      )}
      {g.started ? <VianoceHost tierIndex={deckTier(deckState).tier.index} started={g.started} onCredit={g.addGiftCredit} /> : null}
      <DeckDropFly drops={g.deckDrops} onConsume={g.consumeDeckDrops} />
      {g.jobToast && !g.jpHit && (
        <div className="job-toast" aria-live="polite">
          {g.jobToast}
        </div>
      )}
    </div>
  );
}

function sayGoal(text: string): string {
  // ULT-115: the same display rewrite as every other ticket text (old POP / Cluster tumble → Tumble, cluster → výherné zhluky).
  return sayCluster(text);
}

function jobGoalLines(job: JobCard): string[] {
  return sayGoal(jobShownGoal(job)).split(" + ");
}

/** Fixed-height ticket strip under the reels. Long goals never wrap; tap opens the sheet. */
function JobCardCompact({
  job,
  seal,
  inFs,
  onOpen,
  ante,
  canBuy,
  canAnte,
  onBuy,
  onAnte,
  duo = false,
}: {
  job: JobCard;
  seal: "ok" | "fail" | null;
  inFs: boolean;
  onOpen: () => void;
  ante: boolean;
  canBuy: boolean;
  canAnte: boolean;
  onBuy: () => void;
  onAnte: () => void;
  /** Two tickets side by side: shorter clock. */
  duo?: boolean;
}) {
  const left = job.limit - job.spun;
  const goal = jobGoalLines(job).join(" + ");
  const bonus = ticketBonus(job);
  const flag = Boolean(bonus.need) && !seal;
  // CTA only between spins outside 4KA TV. Buy opens the usual confirmation; ante is the same switch as the side panel.
  const cta = !flag || inFs ? null : bonus.cta === "buy" ? "buy" : bonus.cta === "ante" ? (ante ? "ante-on" : "ante") : null;
  const live = inFs && (bonus.need === "fs" || bonus.need === "buy");
  // ULT-41e: cieľ pri tlačidle KÚPIŤ / ANTE je na telefóne presunutý doľava do spodného riadku.
  // Spodný riadok si odsadí presne šírku cieľa (+ medzera), aby sa pri dvoch cieľoch (OTRS) neprekrýval s priebehom.
  const chipRef = useRef<HTMLButtonElement>(null);
  const clockText = duo && /^ešte \d+ /.test(jobClock(job, inFs)) ? `↻ ${left}` : flag && bonus.dual ? jobClock(job, inFs).replace(/^ešte /, "") : jobClock(job, inFs);
  const rotName = `${job.mystery ? "OTRS · " : ""}${sayCluster(job.title)}`;
  const rotProfit = seal ? null : `${signedMoney(+(job.payout - (job.veducko === "gift" ? 0 : job.stake)).toFixed(2))} €`;
  // ULT-56b: „ešte xx točení“ → kompaktné „xx ↻“ (číslo + ikona točenia); iné stavy hodín ostávajú textom.
  const spinsLeft = /^(ešte \d+ |\d+ točen|↻ \d+$)/.test(clockText) || clockText === "posledné točenie" ? Math.max(0, left) : null;
  const rotClock = spinsLeft != null ? `${spinsLeft} ↻` : clockText;
  // DR. MAX BET: točenia sú čas úlohy, preto ostávajú stále viditeľné.
  const rotItems = flag && isTask(job) ? ticketRotItems({ clock: rotClock }) : ticketRotItems({ profit: rotProfit, name: rotName, clock: flag && bonus.split ? null : rotClock });
  // ULT-66: zlúčený, re-entrancy chránený layout efekt s pevným zoznamom závislostí.
  // Zabraňuje nekonečnej ResizeObserver slučke a 30× reflow na snímku pri dlhých feature tiketoch (napr. Cashback 2×).
  const meterText = jobMeter(job);
  useLayoutEffect(() => {
    const chip = chipRef.current;
    if (!chip) return;
    let alive = true;
    let running = false;
    let rafId = 0;
    let lastChipW = -1;
    let lastGoalW = -1;

    const measure = () => {
      if (!alive || running) return;
      running = true;
      try {
        lastChipW = chip.clientWidth;
        const stageEl = chip.closest(".stage");
        const isPcPortrait = Boolean(stageEl?.classList.contains("shell-pc") && !stageEl.classList.contains("is-land"));

        // 1) ULT-56: fit zoom (len mimo PC — na PC sa lišta zalamuje v CSS).
        const goals = [...chip.querySelectorAll<HTMLElement>(".jc-goal .tf-goal")];
        const meters = [...chip.querySelectorAll<HTMLElement>(".jc-meter, .tb-legs")];
        if (isPcPortrait) {
          for (const el of [...goals, ...meters]) {
            if (el.style.getPropertyValue("zoom")) el.style.removeProperty("zoom");
          }
          chip.classList.remove("ult56-nobar");
        } else {
          for (const el of [...goals, ...meters]) el.style.removeProperty("zoom");
          chip.classList.remove("ult56-nobar");
          const rows = [...chip.querySelectorAll<HTMLElement>(":scope > .jc-row")];
          const single = rows.length > 0 && getComputedStyle(rows[0]).display === "contents";
          const boxes: { box: HTMLElement; els: HTMLElement[] }[] = single
            ? [{ box: chip, els: [...goals, ...meters] }]
            : rows.map((r, i) => ({ box: r, els: i === 0 ? goals : meters }));
          const over = (b: HTMLElement) => {
            if (b.scrollWidth > b.clientWidth + 0.5) return true;
            const right = b.getBoundingClientRect().right - (parseFloat(getComputedStyle(b).paddingRight) || 0);
            for (const el of b.querySelectorAll<HTMLElement>(".jc-goal, .jc-goal .tf-goal, .jc-goal .tf-leg, .jc-meter, .tb-legs, .jc-rot, .jc-rot-item")) {
              if (el.getClientRects().length === 0) continue;
              if (el.scrollWidth > el.clientWidth + 1) return true;
              const r = el.getBoundingClientRect();
              if (r.width > 0 && r.right > right + 0.5) return true;
            }
            return false;
          };
          if (boxes.some(({ box }) => over(box))) chip.classList.add("ult56-nobar");
          for (const { box, els } of boxes) {
            if (!els.length || !over(box)) continue;
            // Binárne vyhľadávanie (max 6 iterácií namiesto 30 reflowov).
            let lo = 0.3;
            let hi = 1.0;
            for (let n = 0; n < 6; n++) {
              const mid = (lo + hi) * 0.5;
              const z = mid.toFixed(3);
              els.forEach((e) => e.style.setProperty("zoom", z));
              if (over(box)) hi = mid;
              else lo = mid;
            }
            els.forEach((e) => e.style.setProperty("zoom", lo.toFixed(3)));
          }
        }

        // 2) ULT-41e: šírka cieľa pre spodný riadok na mobile (zapíše sa len pri zmene px).
        const goalEl = chip.querySelector<HTMLElement>(":scope > .jc-row > .jc-goal");
        if (goalEl) {
          const w = Math.ceil(Math.max(goalEl.getBoundingClientRect().width, goalEl.scrollWidth) + 7);
          if (w > 7 && w !== lastGoalW) {
            lastGoalW = w;
            chip.style.setProperty("--ult41-goal-w", `${w}px`);
          }
        }
      } finally {
        running = false;
      }
    };

    const schedule = () => {
      if (!alive || rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (!alive) return;
        // Prepočítaj len keď sa naozaj zmenila šírka kontajnera (nie vlastné zoom/CSS var mutácie).
        if (Math.abs(chip.clientWidth - lastChipW) > 1) measure();
      });
    };

    measure();
    const ro = new ResizeObserver(schedule);
    ro.observe(chip);
    if (document.fonts && document.fonts.status !== "loaded") {
      document.fonts.ready.then(() => alive && measure()).catch(() => {});
    }
    return () => {
      alive = false;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [goal, meterText, flag, bonus.need, bonus.dual, bonus.split, cta, duo, seal, rotClock]);
  return (
    <>
      <button
        ref={chipRef}
        type="button"
        className={`job-chip is-compact ${!seal && left <= 5 && !(flag && bonus.split) ? "is-late" : ""} ${seal ? "is-sealed" : ""} ${flag ? `has-bonus is-${bonus.need}` : ""} ${flag && bonus.dual ? "is-dual" : ""} ${flag && bonus.split ? "is-split" : ""} ${cta ? "has-cta" : ""}`}
        onClick={onOpen}
        aria-label={`Tiket: ${goal}. ${flag ? `${bonus.badge}. ` : ""}${jobMeter(job)}. ${jobClock(job, inFs)}. Ťukni pre detail.`}
      >
        <span className="jc-row">
          {flag ? (
            <BonusPill info={bonus} live={live} />
          ) : seal ? (
            <span className="job-kicker">{seal === "ok" ? "ÚSPEŠNÝ" : "NEÚSPEŠNÝ"}</span>
          ) : (
            <Hazard job={job} />
          )}
          {job.veducko ? <span className="jc-ved" title="Od Vedúcka">{job.veducko === "gift" ? "ZADARMO" : "VEDÚCKO"}</span> : null}
          <span className="jc-name-m">{job.mystery ? "OTRS · " : ""}{sayCluster(job.title)}</span>
          <span className="jc-goal">
            <GoalFace job={job} />
          </span>
          {cta && !seal ? <ProfitTag job={job} top /> : null}
          <span className="jc-more" aria-hidden="true">▴</span>
        </span>
        <span className="jc-row">
          {flag && bonus.dual ? (
            <LegCounters info={bonus} compact />
          ) : (
            <>
              {/* ULT-143: progress bar tiketu je v poličke pod automatom, v lište tiketu ostáva len textový priebeh. */}
              <b className="jc-meter">{jobMeter(job)}</b>
            </>
          )}
          {flag && bonus.split ? null : <em className="jc-clock">{spinsLeft != null ? <SpinsLeft n={spinsLeft} label={jobClock(job, inFs)} /> : clockText}</em>}
          {!seal ? <ProfitTag job={job} /> : null}
          <TicketRot items={rotItems} spins={spinsLeft != null ? { n: spinsLeft, label: jobClock(job, inFs) } : null} />
        </span>
      </button>
      {!duo && !seal ? <JobFacts job={job} inFs={inFs} /> : null}
      {cta === "buy" ? (
        <button type="button" className="jc-cta is-buy" onClick={onBuy} disabled={!canBuy} aria-label="Kúpiť 4KA TV (s potvrdením)">
          <BonusIcon need="buy" size={14} />
          <span>KÚPIŤ</span>
        </button>
      ) : cta === "ante" ? (
        <button type="button" className="jc-cta is-ante" onClick={onAnte} disabled={!canAnte} aria-label="Zapnúť ANTE">
          <BonusIcon need="ante" size={14} />
          <span>ANTE</span>
        </button>
      ) : cta === "ante-on" ? (
        <span className="jc-cta is-ante is-on" aria-label="ANTE zapnuté">
          <BonusIcon need="ante" size={14} />
          <span>ON</span>
        </span>
      ) : null}
    </>
  );
}

/**
 * ULT-56: rotujúci slot mobilného panela tiketu. Všetky položky ležia v jednej bunke mriežky, takže slot je široký
 * ako najširšia z nich a pri striedaní nemení šírku. Krok sa počíta z absolútneho času (Date.now / 5 s), preto ho
 * re-render pri točení nereštartuje a viac panelov (dva tikety) beží synchrónne.
 */
function TicketRot({ items, spins }: { items: { key: string; text: string }[]; spins?: { n: number; label: string } | null }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    let id = 0;
    setStep(Math.floor(Date.now() / TICKET_ROT_MS));
    const tick = () => {
      const now = Date.now();
      setStep(Math.floor(now / TICKET_ROT_MS));
      id = window.setTimeout(tick, TICKET_ROT_MS - (now % TICKET_ROT_MS) + 20);
    };
    id = window.setTimeout(tick, TICKET_ROT_MS - (Date.now() % TICKET_ROT_MS) + 20);
    return () => window.clearTimeout(id);
  }, []);
  const active = ticketRotIndex(step, items.length);
  return (
    <span className="jc-rot" aria-hidden="true" data-rot={items[active]?.key ?? ""}>
      {items.map((it, i) => (
        <span key={it.key} className={`jc-rot-item is-${it.key} ${i === active ? "is-on" : i === ticketRotIndex(active - 1, items.length) ? "is-prev" : ""}`}>
          {it.key === "profit" ? <b>{it.text}</b> : it.key === "clock" && spins ? <SpinsLeft n={spins.n} label={spins.label} /> : it.text}
        </span>
      ))}
    </span>
  );
}

/** ULT-56b: zostávajúce točenia tiketu kompaktne – číslo a ostrá ikona točenia (↻) namiesto „ešte xx točení“. */
function SpinsLeft({ n, label }: { n: number; label: string }) {
  return (
    <span className="jc-spins" role="img" aria-label={label} title={label}>
      <b>{n}</b>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M20 12a8 8 0 1 1-2.6-5.9" />
        <path d="M20.4 3.6v4.9h-4.9" />
      </svg>
    </span>
  );
}

/** ULT-41: očakávaný čistý zisk tiketu (výplata − vklad; darček od Vedúcka nič nestál). Len mobilný kompaktný panel. */
function ProfitTag({ job, top = false }: { job: JobCard; top?: boolean }) {
  const net = +(job.payout - (job.veducko === "gift" ? 0 : job.stake)).toFixed(2);
  return (
    <span className={`jc-profit-m ${top ? "is-top" : "is-bottom"}`}>
      <i>ZISK</i>
      <b>{signedMoney(net)} €</b>
    </span>
  );
}

/** ULT-38: viac údajov o bežiacom tikete priamo v okne priebehu, bez rozkliknutia. */
function JobFacts({ job, inFs }: { job: JobCard; inFs: boolean }) {
  const bonus = ticketBonus(job);
  const name = job.mystery ? `OTRS · ${sayCluster(job.title)}` : sayCluster(job.title);
  return (
    <div className="jc-facts" aria-hidden="true">
      <span className="jc-name">{name}</span>
      <span className="jc-goal-line">{jobGoalLines(job).join(" + ")}</span>
      <span className="jc-grid">
        <span>
          <i>Priebeh</i>
          <b>{jobMeter(job)}</b>
        </span>
        <span>
          <i>Točenia</i>
          <b>
            {job.spun}/{job.limit} {spinWord(job.limit)}
          </b>
        </span>
        <span>
          <i>Limit</i>
          <b>{jobClock(job, inFs)}</b>
        </span>
        <span>
          <i>Stávka</i>
          <b>{formatMoney(job.lockBet || 0)}</b>
        </span>
        <span className="jc-wide">
          <i>Vklad → výhra</i>
          <b>
            {formatMoney(job.stake)} → {formatMoney(job.payout)}
          </b>
        </span>
      </span>
      {bonus.need ? <span className={`jc-restr is-${bonus.need}`}>{bonus.badge}</span> : null}
    </div>
  );
}

function JobSheet({
  job,
  seal,
  inFs,
  onClose,
  ante,
  buyCost,
  canBuy,
  canAnte,
  onBuy,
  onAnte,
  onPharmacy,
}: {
  onPharmacy?: () => void;
  job: JobCard;
  seal: "ok" | "fail" | null;
  inFs: boolean;
  onClose: () => void;
  ante: boolean;
  buyCost: number;
  canBuy: boolean;
  canAnte: boolean;
  onBuy: () => void;
  onAnte: () => void;
}) {
  const bonus = ticketBonus(job);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const two = bonus.legs.length > 1;
  return (
    <div className="job-sheet-scrim" onClick={onClose}>
      <div className="job-sheet" role="dialog" aria-label="Detail tiketu" onClick={(e) => e.stopPropagation()}>
        <span className="job-sheet-grip" aria-hidden="true" />
        <p className="job-kicker">
          {seal ? (seal === "ok" ? "ÚSPEŠNÝ TIKET" : "NEÚSPEŠNÝ TIKET") : sayCluster(job.title)}
          {seal ? null : <Hazard job={job} size={13} />}
        </p>
        <span className="job-sheet-face">
          <GoalFace job={job} />
        </span>
        {two ? null : jobGoalLines(job).map((line, i) => <small className="job-sheet-line" key={i}>{line}</small>)}
        {job.veducko ? <small className="job-sheet-line is-ved">{job.veducko === "gift" ? "Od Vedúcka · zadarmo, neúspech nič nestojí" : "Od Vedúcka · vymenený za rovnaký vklad"}</small> : null}
        {!seal && isTask(job) ? <TaskStats job={job} /> : null}
        {!seal && bonus.need ? (
          <BonusNote info={bonus} buyCost={buyCost} rows={!two}>
            {inFs ? null : (
              <span className="tb-actions">
                {isTask(job) && job.template !== "drmaxZber" && onPharmacy ? (
                  <button type="button" className="tb-btn is-drmax" onClick={onPharmacy}>
                    <BonusIcon need="drmax" size={15} /> OTVORIŤ LEKÁREŇ
                  </button>
                ) : null}
                {bonus.cta === "buy" ? (
                  <button type="button" className="tb-btn is-buy" onClick={onBuy} disabled={!canBuy}>
                    <BonusIcon need="buy" size={15} /> KÚPIŤ 4KA TV · {formatBuyPrice(buyCost)}
                  </button>
                ) : null}
                {bonus.need === "trigger" || bonus.need === "fs" ? (
                  <button type="button" className={`tb-btn is-ante ${ante ? "is-on" : ""}`} onClick={onAnte} disabled={ante || !canAnte}>
                    <BonusIcon need="ante" size={15} /> {ante ? "ANTE ZAPNUTÉ" : "ZAPNÚŤ ANTE · 4KA TV ×2"}
                  </button>
                ) : null}
              </span>
            )}
          </BonusNote>
        ) : null}
        {/* ULT-143: bez progress baru v detaile (priebeh ukazuje polička pod automatom); dvojcieľový tiket si nechá zoznam cieľov s textom x/y. */}
        {two && !job.bet ? <TicketGoals info={bonus} say={sayGoal} /> : null}
        <dl>
          {!seal && isTask(job) ? null : (
            <>
              <dt>Stav</dt>
              <dd>{two ? `hotové ${bonus.legs.filter((l) => l.done).length} z ${bonus.legs.length}` : jobMeter(job)}</dd>
              <dt>Čas</dt>
              <dd>{jobClock(job, inFs)}</dd>
            </>
          )}
          <dt>Vklad → výplata</dt>
          <dd>
            {formatMoney(job.stake)} → {formatMoney(job.payout)}
          </dd>
        </dl>
        <button type="button" className="job-sheet-ok" onClick={onClose}>
          OK
        </button>
      </div>
    </div>
  );
}
