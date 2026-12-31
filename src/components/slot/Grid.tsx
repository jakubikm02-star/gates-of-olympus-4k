import { createContext, memo, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { noteReelSpin } from "@/lib/slot/debug-hud";
import { nextFrame, onFrame } from "@/lib/slot/frame-loop";
import { formatDec } from "@/lib/slot/format";
import { predecode } from "@/lib/slot/predecode";
import { reportSpinFrames } from "@/lib/slot/perf-guard";
import { emptySettle, settleReports, type SettleState } from "@/lib/slot/scatter-sfx";
import { COLS, ROWS, deckReelArtSrcs, symbolSrc, ticketArt, canTier, CAN_ART, FS_SYMBOL, PAY_SYMBOLS, SCATTER, TICKETS, equippedPayName, equippedPaySrc, type Cell, type PayId } from "@/lib/slot/symbols";
import { isFsCell, type FsSymId, type HackWindow, type StickyCell } from "@/lib/slot/zasah";
import { subscribeTicketNames, ticketLabel } from "@/lib/slot/ticket-names";
import { deckTier, hasPremiumWinFx } from "@/lib/slot/deck";
import { getDeck } from "@/lib/slot/deck-store";
import { tierPotLabel } from "@/lib/slot/tier-pots";
import { COLORS, paintCan, type PaintPlan, type SpectrumLock, type SpectrumMark } from "@/lib/slot/spectrum";
import { spekCanSrc } from "@/lib/slot/spektrum-art";
import { CanFx, CanValue } from "./Can";
import { VERSUS_HEAL_ART, VERSUS_TOLUEN_ART } from "@/lib/slot/versus-assets";
import { healTier, shortHp } from "@/lib/slot/versus-combat";
import "./versus-economy.css";
import "./premium-win.css";
import "./magda-flip.css";
import { TaxPhaseStrip, TaxZeroShine, type TaxZeroFx } from "./TaxFx";
import type { ChaseMod } from "@/lib/slot/zasah";
import { DECK_PARTS } from "@/lib/slot/deck";

const KONTRA_CAN_SRC = "/symbols/can-kontra.webp";

export interface ClusterPay {
  x: number;
  y: number;
  amount: string;
}

interface Props {
  grid: Cell[][];
  holdGrid: Cell[][] | null;
  winMask: boolean[][] | null;
  spinning: boolean;
  landing: boolean;
  popping: boolean;
  stoppedCols: number;
  anticipate: boolean;
  activatingMult: boolean;
  struckUids: number[];
  expiredUids: number[];
  clusterPay: ClusterPay | null;
  taxMod?: ChaseMod | null;
  taxZero?: TaxZeroFx | null;
  reduced: boolean;
  fast?: boolean;
  turbo?: boolean;
  quick?: boolean;
  onTap?: () => void;
  spinPace?: "up" | "full";
  spinStrips?: Cell[][] | null;
  ticketLock?: boolean;
  hackWindows?: HackWindow[];
  /** ZÁSAH sticky cells: drawn static over their reel while it spins, so they never spin away. */
  pinned?: readonly StickyCell[] | null;
  activeWindow?: number;
  windowPhase?: "travel" | "hover" | "land" | "reveal";
  chaseTarget?: PayId | null;
  /** ZÁSAH result on screen: cells with chaseTarget get a soft green tint, the rest dim slightly. */
  aimOn?: boolean;
  /** Symbol Finančná správa holds this ZÁSAH. Those cells wear the FS seal. */
  fsSym?: FsSymId | null;
  /** Rank cabinet layer (MachineFrame), painted in the bezel only. */
  frame?: import("react").ReactNode;
  /**
   * A reel visually stopped during a spin: its travel/brake animation ended (or, without travel, the hook
   * stopped it). Once per reel per spin, in stop order. Drives the scatter land sound.
   */
  onReelSettled?: (c: number) => void;
  /** PARKVOLT SPEKTRUM tint for the can that just resolved. Does not change cell size. */
  specMark?: SpectrumMark | null;
  /** CHÉMIA PLECHOVIEK: paint plan of the running Spektrum spin. Cans show their colour the moment they land. */
  specPaint?: PaintPlan | null;
  /** SIGNÁL ZÁMOK: pinned can with its spins left. */
  specLock?: SpectrumLock | null;
  /** ZÁMOK práve násobí výhru: zamknutá plechovka pulzuje. */
  specLockFire?: boolean;
  /** UPOMIENKA: this ZÁSAH drops cans at the 4KA TV rate. */
  yellowChase?: boolean;
}

/** Reel strips and the board read the swapped symbol from here, so every CellView agrees. */
const FsSymContext = createContext<FsSymId | null>(null);
const SpecMarkContext = createContext<SpectrumMark | null>(null);
const SpecPaintContext = createContext<PaintPlan | null>(null);

/** Colour + face of one can: the settled mark wins, else the live paint (colour only). */
function canSpec(cell: Cell, mark: SpectrumMark | null, paint: PaintPlan | null): SpectrumMark["cans"][number] | null {
  if (cell.kind !== "mult" || cell.gone || cell.heal || cell.toluen) return null;
  const hit = mark?.cans?.[cell.uid];
  if (hit) return hit;
  if (!paint) return null;
  const color = paintCan(paint, cell.uid);
  return color == null ? null : { color, good: null, label: "" };
}

/**
 * Memoized: the board re-renders on every hook state change (column stops, pots, toasts), often while
 * the reels run. Unchanged cells (most of the ~300 in the travel strips) must not re-render then.
 */
const CellView = memo(function CellView({
  cell,
  r,
  c,
  win,
  popping,
  reduced,
  dumping,
  hot,
  dormant,
  tease,
  slam,
  expired,
  tumbleFall,
  ticketLock,
  aim = null,
}: {
  cell: Cell;
  r: number;
  c: number;
  win: boolean;
  popping: boolean;
  reduced: boolean;
  dumping: boolean;
  hot: boolean;
  dormant: boolean;
  tease: boolean;
  slam: boolean;
  expired: boolean;
  tumbleFall: number;
  ticketLock?: boolean;
  aim?: "on" | "dim" | null;
}) {
  const fsSym = useContext(FsSymContext);
  const spec = useContext(SpecMarkContext);
  const paint = useContext(SpecPaintContext);
  const own = canSpec(cell, spec, paint);
  const specOn = Boolean(own);
  const specColor = own?.color ?? -1;
  const specHex = specColor >= 0 && specColor <= 6 ? COLORS[specColor].hex : spec?.hex ?? "#fff";
  const specHue = specColor >= 0 && specColor <= 6 ? COLORS[specColor].hue : 0;
  const specLabel = own && own.good != null ? own.label : "";
  const boosted = Boolean(spec?.boost?.some((b) => b.r === r && b.c === c)) && !cell.gone;
  const morphed = Boolean(spec?.morph?.cells.some((m) => m.r === r && m.c === c)) && !cell.gone;
  const crushed = own?.good === false && own.color === 0;
  // Colour can art replaces the CSS tint. Same <img> box, so the cell size cannot change.
  const specArt = specOn ? spekCanSrc(specColor) : null;
  // 4KA TV KONTRABAND NOSIČ: own can art (hazard tape plate for the multiplier) + the carried piece.
  const kontra = cell.kind === "mult" && !specOn && cell.kontra ? cell.kontra : null;
  const heal = cell.kind === "mult" && cell.heal ? cell.heal : 0;
  const toluen = cell.kind === "mult" && Boolean(cell.toluen);
  const fsCell = isFsCell(cell, fsSym);
  const premiumWin = win && !cell.gone && !fsCell && cell.kind === "pay" && hasPremiumWinFx(symbolSrc(cell));
  const ticketId = cell.ticket ?? "stat";
  const activePotLabel = cell.kind === "park" ? tierPotLabel(deckTier(getDeck()).tier.index, ticketId, ticketLabel(ticketId)) : "";
  const ticketCustom = cell.kind === "park" && activePotLabel !== TICKETS[ticketId].name;
  const style = {
    ["--r"]: String(r),
    ["--c"]: String(c),
    ...(tumbleFall ? { ["--fall"]: String(tumbleFall) } : {}),
    ...(specOn
      ? { ["--spec-hue"]: `${specHue}deg`, ["--spec-hex"]: specHex }
      : {}),
  } as CSSProperties;
  return (
    <div
      className={[
        "cell",
        cell.gone ? "is-hole" : "",
        win ? "is-win" : "",
        premiumWin ? (reduced ? "is-premium-win is-still" : "is-premium-win") : "",
        cell.kind === "scatter" ? "is-scatter" : "",
        fsCell ? "is-fs-sym" : "",
        cell.evidence && !cell.gone && !fsCell ? "is-evidence" : "",
        cell.kind === "park" ? `is-park is-ticket-${cell.ticket ?? "stat"}` : "",
        toluen ? "is-toluen" : heal ? `is-heal heal-${healTier(heal)}` : cell.kind === "mult" ? `is-mult can-t${canTier(cell.mult ?? 2)}` : "",
        specOn && specColor >= 0 && specColor < 7 ? `is-spec spec-c${specColor}` : "",
        own?.good === true ? "is-spec-good" : "",
        own?.good === false ? "is-spec-bad" : "",
        crushed ? "is-spec-crush" : "",
        own?.flip ? `is-magda-${own.flip}` : "",
        boosted ? "is-spec-boost" : "",
        morphed ? "is-spec-morph" : "",
        specArt ? "has-spec-art" : "",
        kontra && !cell.gone ? "is-kontra" : "",
        ticketLock && cell.kind !== "park" ? "is-dim" : "",
        ticketLock && cell.kind === "park" ? "is-lock" : "",
        hot ? "is-struck" : "",
        dormant && !heal && !toluen ? "is-dormant" : "",
        popping && win ? "is-pop" : "",
        tease ? "is-tease" : "",
        slam ? "is-slam" : "",
        expired ? "is-expired" : "",
        dumping && !reduced ? "is-dump" : "",
        tumbleFall && !reduced ? "is-drop" : "",
        aim === "on" && !cell.gone ? "is-aim" : "",
        aim === "dim" && !cell.gone && !fsCell && !win ? "is-aim-dim" : "",
      ].join(" ")}
      style={style}
      data-rc={`${r}-${c}`}
    >
      {!cell.gone && (
        <img
          src={toluen ? VERSUS_TOLUEN_ART : heal ? VERSUS_HEAL_ART[healTier(heal)] : specArt ?? (kontra ? KONTRA_CAN_SRC : fsCell ? FS_SYMBOL.src : cell.kind === "park" ? ticketArt(ticketId, ticketCustom) : symbolSrc(cell))}
          alt=""
          draggable={false}
          className="cell-img"
          // ULT-118: decode before the first paint. With the default async decode a freshly mounted travel
          // strip (300 new <img>) painted empty cells for a few frames on phones while the bitmaps decoded.
          decoding="sync"
          onError={
            specArt
              ? (e) => {
                  // Art missing: back to the plain can with the old CSS tint.
                  const img = e.currentTarget;
                  img.closest(".cell")?.classList.remove("has-spec-art");
                  img.src = symbolSrc(cell);
                }
              : undefined
          }
        />
      )}
      {!cell.gone && cell.kind === "scatter" && !fsCell && <span className="scatter-label">SCATTER</span>}
      {!cell.gone && cell.kind === "park" && ticketCustom && (
        <span className="scatter-label">{activePotLabel}</span>
      )}
      {!cell.gone && heal ? <span className="vheal-val" aria-label={`Liečenie +${Math.round(cell.healHp ?? 0)} HP (${heal} %)`}>+{cell.healHp ? shortHp(cell.healHp) : heal + "%"}</span> : null}
      {!cell.gone && toluen ? <span className="vtoluen-val" aria-label="Toluén Poison plechovka">+1 JED</span> : null}
      {!cell.gone && !heal && !toluen && cell.kind === "mult" && <CanFx mult={cell.mult ?? 2} />}
      {!cell.gone && !heal && !toluen && cell.kind === "mult" && <CanValue mult={cell.mult ?? 2} />}
      {!cell.gone && kontra ? (
        <span className="kontra-piece" role="img" aria-label={"Kontraband: " + DECK_PARTS[kontra].name + " (zoberieš pri výhre)"} title={"Kontraband: " + DECK_PARTS[kontra].name}>
          <img src={DECK_PARTS[kontra].src} alt="" draggable={false} />
        </span>
      ) : null}
      {specOn ? <span className="spec-aura" aria-hidden="true" /> : null}
      {own?.flip ? (
        <span key={own.flip} className={`magda-fx is-${own.flip}`} aria-hidden="true">
          <i className="magda-ring" />
          <i className="magda-scan" />
          <i className="magda-burst" />
        </span>
      ) : null}
      {boosted ? <span className="spec-boost" aria-hidden="true">+25 %</span> : null}
      {morphed ? <span className="spec-morph" aria-hidden="true" /> : null}
      {specLabel ? <span className={`spec-tag${own?.good === false ? " is-bad" : " is-good"}`}>{specLabel}</span> : null}
      {premiumWin && <span className="premium-win-fx" aria-hidden="true" />}
      {!cell.gone && win && <span className="win-fx" aria-hidden="true" />}
      {!cell.gone && cell.evidence && (
        <span className="ev-tag" aria-label="EVIDENCE · nevypláca">
          <b>EVIDENCE</b>
        </span>
      )}
      {hot && <span className="orb-strike" aria-hidden="true" />}
      {aim === "on" && !cell.gone && (
        <span className="aim-lock" aria-hidden="true" />
      )}
      {popping && win && (
        <span className="pop-burst" aria-hidden="true">
          {Array.from({ length: 16 }, (_, i) => (
            <i key={i} style={{ ["--i" as string]: String(i) } as CSSProperties} />
          ))}
          <b className="pop-spiral" />
        </span>
      )}
    </div>
  );
});

/** Every bitmap a reel cell can show; kept decoded between spins (lib/slot/predecode). */
const REEL_ART: readonly string[] = [
  ...PAY_SYMBOLS.map((p) => p.src),
  SCATTER.src,
  FS_SYMBOL.src,
  ...Object.values(TICKETS).flatMap((t) => [t.src, t.blank]),
  ...CAN_ART,
];

/**
 * Longest frame step the reels may take (ms ≈ 10 fps); longer gaps stall the clock.
 * This must stay well above a throttled display's frame (30 Hz battery saver = 33 ms, uneven
 * 16/50 ms pacing on a power-capped WebAPK): a lower cap (it was 32 ms spin / 50 ms landing)
 * drops real time on every long frame, so the reel visibly slows and surges frame to frame.
 */
const STEP_MAX = 100;

/**
 * Reel speed changes (anticipation ×4, fast/turbo pace) ease in over ~this time constant instead of
 * jumping in one frame. Exponential, so it is the same at 60, 90, 120 or 144 Hz.
 */
const SPEED_TAU_MS = 45;

/** Cells the strip runs on after a stop before the final symbols arrive (plus the current fraction). */
const LEAD = 2;

type LandPlan = { t0: number; from: number; to: number; linearPx: number; v: number; easeMs: number; p: number };

type DriverCol = {
  el: HTMLDivElement | null;
  n: number;
  mode: "spin" | "land" | "done";
  y: number;
  stop: boolean;
  ms: number;
  land: LandPlan | null;
  hidden: HTMLElement[];
  onDone: () => void;
};

const xf = (y: number) => `translate3d(0,${y}px,0)`;

/** requestIdleCallback with a deadline (setTimeout where it is missing, e.g. older Safari). Returns a canceller. */
function whenIdle(fn: () => void, timeout: number, fallbackMs: number): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(fn, { timeout });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(fn, fallbackMs);
  return () => window.clearTimeout(id);
}

/**
 * Travel strip: 3× the spin filler + the previous board, rendered ONCE per spin and moved only with a
 * compositor transform. The stop does not rebuild it (that was a React commit + a ~800-object layout per
 * reel stop, with the column frozen meanwhile): the final symbols are the column's normal board strip,
 * already mounted under it and carried in lockstep by the driver (see SlotGrid).
 */
const TravelColumn = memo(
  function TravelColumn({
    filler,
    oldCol,
    bind,
  }: {
    filler: Cell[];
    oldCol: Cell[];
    bind: (el: HTMLDivElement | null, n: number) => void;
  }) {
    const n = filler.length;
    const stripRef = useRef<HTMLDivElement>(null);
    const [cells] = useState<Cell[]>(() => [...filler, ...filler, ...filler, ...oldCol]);
    useLayoutEffect(() => {
      bind(stripRef.current, n);
      return () => bind(null, n);
    }, [bind, n]);
    return (
      <div ref={stripRef} className="strip strip-travel" style={{ ["--reel-n" as string]: String(n) }}>
        {cells.map((cell, i) => (
          <CellView
            key={`t-${i}-${cell.uid}`}
            cell={cell}
            r={i % ROWS}
            c={0}
            win={false}
            popping={false}
            reduced
            dumping={false}
            hot={false}
            dormant={false}
            tease={false}
            slam={false}
            expired={false}
            tumbleFall={0}
          />
        ))}
      </div>
    );
  },
  (a, b) => a.filler === b.filler && a.oldCol === b.oldCol && a.bind === b.bind,
);

export function SlotGrid({
  grid,
  holdGrid,
  winMask,
  spinning,
  landing,
  popping,
  stoppedCols,
  anticipate,
  activatingMult,
  struckUids,
  expiredUids,
  clusterPay,
  taxMod,
  taxZero,
  reduced,
  fast,
  turbo,
  quick,
  onTap,
  spinPace,
  spinStrips,
  ticketLock,
  hackWindows,
  pinned,
  activeWindow = -1,
  windowPhase = "reveal",
  chaseTarget,
  aimOn = false,
  fsSym = null,
  frame = null,
  onReelSettled,
  specMark = null,
  specPaint = null,
  specLock = null,
  specLockFire = false,
  yellowChase = false,
}: Props) {
  const [, names] = useState(0);
  useEffect(() => subscribeTicketNames(() => names((n) => n + 1)), []);
  const cascading = spinning || landing;
  const [landed, setLanded] = useState<boolean[]>(() => Array(COLS).fill(true));
  const [token, setToken] = useState(0);
  /** Token whose travel strips were unmounted after every reel landed (deferred to idle time). */
  const [swept, setSwept] = useState(0);
  /**
   * ULT-118: token whose travel strips have every <img> loaded and decoded. Until then the previous board
   * (hold strip) stays visible and the travel strips stay hidden, so a freshly mounted strip never paints
   * empty cells while its deck art / evicted bitmaps are still loading or decoding (phones).
   */
  const [travelReady, setTravelReady] = useState(0);
  const travelReadyRef = useRef(0);
  const cache = useRef<{ token: number; hold: Cell[][]; strips: Cell[][]; olds: Cell[][] } | null>(null);
  const spinToken = holdGrid?.[0]?.[0]?.uid ?? 0;
  if (holdGrid && spinStrips && spinStrips.length === COLS && (cache.current?.token !== spinToken || cache.current.strips !== spinStrips)) {
    cache.current = {
      token: spinToken,
      hold: holdGrid,
      strips: spinStrips,
      // Built once per spin so the memoized travel strips keep stable props through every re-render.
      olds: Array.from({ length: COLS }, (_, c) => Array.from({ length: ROWS }, (_, r) => holdGrid[r][c])),
    };
  }
  if (cache.current && cache.current.token !== token) {
    setToken(cache.current.token);
    setLanded(Array(COLS).fill(false));
  }
  const frozen = cache.current && cache.current.token === token ? cache.current : null;
  const allLanded = landed.every(Boolean);
  /** Travel strips stay mounted (hidden once their reel landed) until every reel is down, then go in one idle commit. */
  const travelOn = !reduced && Boolean(frozen) && swept !== token;
  const colTravel = (c: number) => travelOn && Boolean(frozen && frozen.strips[c]?.length >= ROWS);
  // Reel settle report (scatter land sound): a column must be seen spinning in this spin, then settled.
  const settledCols = Array.from({ length: COLS }, (_, c) => {
    const pending = cascading && c >= stoppedCols;
    const travel = colTravel(c) && !landed[c];
    return !pending && !travel;
  });
  const settleRef = useRef<SettleState>(emptySettle());
  const onSettledRef = useRef(onReelSettled);
  onSettledRef.current = onReelSettled;
  const settledKey = settledCols.map((v) => (v ? 1 : 0)).join("");
  useLayoutEffect(() => {
    const done = settleReports(settleRef.current, token, settledKey.split("").map((v) => v === "1"));
    for (const c of done) onSettledRef.current?.(c);
  }, [token, settledKey]);
  const windowRef = useRef<HTMLDivElement>(null);

  // Driver state per column. Render only writes plain values here (stop flag, pace); the frame job owns the DOM.
  const colsRef = useRef<DriverCol[]>(
    Array.from({ length: COLS }, () => ({ el: null, n: 0, mode: "done", y: 0, stop: false, ms: 84, land: null, hidden: [], onDone: () => {} })),
  );
  const finalRefs = useRef<(HTMLDivElement | null)[]>(Array(COLS).fill(null));
  const binds = useRef(
    Array.from({ length: COLS }, (_, i) => (el: HTMLDivElement | null, n: number) => {
      const col = colsRef.current[i];
      col.el = el;
      col.n = n;
    }),
  );
  const finalBinds = useRef(
    Array.from({ length: COLS }, (_, i) => (el: HTMLDivElement | null) => {
      finalRefs.current[i] = el;
    }),
  );
  const landedSetters = useRef(
    Array.from({ length: COLS }, (_, c) => () =>
      setLanded((prev) => {
        if (prev[c]) return prev;
        const next = prev.slice();
        next[c] = true;
        return next;
      }),
    ),
  );

  // Row height from the window content box. That box is sized from the viewport
  // (dvh, width, orientation, safe area) minus fixed chrome slots — see reel-lock.css —
  // so a tumble line, win, ticket, or bonus does not change --cell-h.
  const cellH = useRef(0);
  useLayoutEffect(() => {
    const win = windowRef.current;
    if (!win || typeof ResizeObserver === "undefined") return;
    const apply = (innerW: number, innerH: number) => {
      if (innerW <= 0 || innerH <= 0) return;
      // Every layout: five rows share the window height and six columns share its width.
      // A square min() left empty bands beside and above the grid.
      const h = Math.round((innerH / ROWS) * 64) / 64;
      if (h <= 0) return;
      if (h !== cellH.current) {
        cellH.current = h;
        win.style.setProperty("--cell-h", `${h}px`);
      }
      if (win.style.getPropertyValue("--grid-x")) win.style.removeProperty("--grid-x");
      if (win.style.getPropertyValue("--grid-y")) win.style.removeProperty("--grid-y");
    };
    const read = () => {
      const r = win.getBoundingClientRect();
      const cs = getComputedStyle(win);
      const padX = (Number.parseFloat(cs.paddingLeft) || 0) + (Number.parseFloat(cs.paddingRight) || 0);
      const padY = (Number.parseFloat(cs.paddingTop) || 0) + (Number.parseFloat(cs.paddingBottom) || 0);
      apply(r.width - padX, r.height - padY);
    };
    read();
    const ro = new ResizeObserver((entries) => {
      const e = entries[entries.length - 1];
      if (e.target !== win) {
        read();
        return;
      }
      const box = e.contentBoxSize?.[0];
      apply(box ? box.inlineSize : e.contentRect.width, box ? box.blockSize : e.contentRect.height);
    });
    ro.observe(win);
    const table = win.closest(".table");
    const host = win.closest(".reel-host");
    if (table instanceof HTMLElement) ro.observe(table);
    if (host instanceof HTMLElement) ro.observe(host);
    return () => ro.disconnect();
  }, []);

  // Board idle: keep every reel bitmap decoded and referenced for the next spin.
  useEffect(() => {
    if (cascading) return;
    // ULT-118: the equipped deck art (higher tiers) is on the reels too; hold it decoded like the base art.
    return whenIdle(() => void predecode([...REEL_ART, ...deckReelArtSrcs()]), 1500, 300);
  }, [cascading]);

  // Every reel landed: drop the hidden travel strips (~300 cells) in one commit when the main thread is idle.
  useEffect(() => {
    if (!token || !allLanded || swept === token) return;
    return whenIdle(() => setSwept(token), 700, 250);
  }, [token, allLanded, swept]);

  useLayoutEffect(() => {
    if (!token || reduced) return;
    const strips = cache.current?.token === token ? cache.current.strips : null;
    if (strips) void predecode(strips.flatMap((st) => st.map(symbolSrc)));
    const cols = colsRef.current;
    for (const col of cols) {
      col.mode = col.el ? "spin" : "done";
      col.land = null;
      col.hidden = [];
    }
    let h = 0;
    let scroll = 0;
    let primed = false;
    let v = 0;

    const sharedY = (col: DriverCol) => {
      const span = col.n * h;
      const limit = -span;
      let y = -3 * span + scroll;
      const shift = y - limit;
      if (shift > 0) y -= Math.ceil(shift / span) * span;
      return y;
    };

    // Frame-interval sample for the perf guard (raw, uncapped), reported once per spin.
    const t0 = performance.now();
    let frameSum = 0;
    let frameN = 0;
    let frameMax = 0;
    let cellsRun = 0;
    let spinMs = 0;
    let reported = false;
    const report = () => {
      if (reported) return;
      reported = true;
      if (frameN > 0) {
        reportSpinFrames(frameSum / frameN, frameN);
        noteReelSpin({
          frames: frameN,
          meanFrameMs: frameSum / frameN,
          maxFrameMs: frameMax,
          cellsPerSec: spinMs > 0 ? (cellsRun * 1000) / spinMs : 0,
          reelMs: performance.now() - t0,
        });
      }
    };

    const finish = (c: number, col: DriverCol) => {
      col.mode = "done";
      const fin = finalRefs.current[c];
      if (fin) {
        fin.style.transform = "";
        fin.style.visibility = "visible";
      }
      if (col.el) {
        col.el.style.visibility = "hidden";
        for (const cell of col.hidden) cell.style.visibility = "";
      }
      col.hidden = [];
      col.onDone();
    };

    const job = (now: number, raw: number): boolean => {
      const dt = Math.min(STEP_MAX, raw);
      if (primed && raw > 0 && raw < 1000) {
        frameSum += raw;
        frameN++;
        if (raw > frameMax) frameMax = raw;
      }
      // ULT-118: hold the reels on the previous board until the travel strips can paint their symbols.
      if (travelReadyRef.current !== token) return true;
      if (!primed) {
        h = cellH.current;
        if (h <= 0) return true;
        for (const col of cols) if (col.el && col.mode === "spin") col.el.style.transform = xf((col.y = -3 * col.n * h));
        primed = true;
        return true;
      }

      // Shared spin speed: the first still-spinning column's pace, eased toward (never a one-frame jump).
      let ms = 0;
      for (const col of cols) {
        if (col.el && col.mode === "spin") {
          ms = col.ms;
          break;
        }
      }
      if (ms > 0) {
        const target = h / Math.max(16, ms);
        v = v === 0 ? target : v + (target - v) * (1 - Math.exp(-dt / SPEED_TAU_MS));
        scroll += v * dt;
        cellsRun += (v * dt) / h;
        spinMs += dt;
      }

      let alive = false;
      for (let c = 0; c < cols.length; c++) {
        const col = cols[c];
        if (!col.el || col.mode === "done") continue;
        alive = true;
        if (col.mode === "spin") {
          const y = sharedY(col);
          const fin = col.stop ? finalRefs.current[c] : null;
          if (fin) {
            // Stop: the final board strip goes LEAD cells (+ the current fraction) above the window, at
            // strip index p, and rides with the strip from here. The travel cells it covers are hidden.
            const top = -y / h;
            const p = Math.floor(top) - LEAD - ROWS;
            if (p >= 0) {
              const to = -p * h;
              const dist = to - y;
              const brakePx = 1.5 * h;
              const vv = v > 0 ? v : h / Math.max(16, col.ms);
              col.land = {
                t0: now,
                from: y,
                to,
                linearPx: Math.max(0, dist - brakePx),
                v: vv,
                easeMs: Math.max(1, (2 * Math.min(brakePx, dist)) / vv),
                p,
              };
              const kids = col.el.children;
              for (let i = p; i < p + ROWS && i < kids.length; i++) {
                const k = kids[i] as HTMLElement;
                k.style.visibility = "hidden";
                col.hidden.push(k);
              }
              fin.style.visibility = "visible";
              col.mode = "land";
            }
          }
          if (col.mode === "spin") {
            col.y = y;
            col.el.style.transform = xf(y);
            continue;
          }
        }
        if (col.mode === "land" && col.land) {
          const plan = col.land;
          // A long frame (GC, React commit, thermal throttling) must not teleport the strip: past
          // STEP_MAX the landing clock stalls instead, so the reel slows for a frame, never skips.
          if (raw > STEP_MAX) plan.t0 += raw - STEP_MAX;
          const elapsed = Math.max(0, now - plan.t0);
          const linearMs = plan.v > 0 ? plan.linearPx / plan.v : 0;
          let ny: number;
          if (elapsed <= linearMs) ny = plan.from + plan.v * elapsed;
          else {
            // Quadratic ease-out from the spin speed to rest: velocity is continuous at the switch.
            const u = Math.min(1, (elapsed - linearMs) / plan.easeMs);
            const eased = 1 - (1 - u) * (1 - u);
            const easeFrom = plan.from + plan.linearPx;
            ny = easeFrom + (plan.to - easeFrom) * eased;
          }
          col.y = ny;
          col.el.style.transform = xf(ny);
          const fin = finalRefs.current[c];
          if (fin) fin.style.transform = xf(ny + plan.p * h);
          if (elapsed >= linearMs + plan.easeMs) finish(c, col);
        }
      }
      if (!alive) {
        report();
        return false;
      }
      return true;
    };

    const stop = onFrame(job);
    return () => {
      stop();
      report();
    };
  }, [token, reduced]);

  // ULT-118: reveal the travel strips only once all their images are loaded and decoded (or after a cap,
  // so a broken image can never freeze the reels).
  useLayoutEffect(() => {
    if (!token || reduced) return;
    let cancelled = false;
    const win = windowRef.current;
    const imgs = win ? [...win.querySelectorAll<HTMLImageElement>(".strip-travel img.cell-img")] : [];
    const ready = () => {
      if (cancelled) return;
      travelReadyRef.current = token;
      setTravelReady(token);
    };
    if (!imgs.length) {
      ready();
      return;
    }
    const one = (img: HTMLImageElement) =>
      typeof img.decode === "function"
        ? img.decode().catch(() => undefined)
        : img.complete
          ? Promise.resolve()
          : new Promise<void>((res) => {
              img.addEventListener("load", () => res(), { once: true });
              img.addEventListener("error", () => res(), { once: true });
            });
    void Promise.all(imgs.map(one)).then(ready);
    const cap = window.setTimeout(ready, 1500);
    return () => {
      cancelled = true;
      window.clearTimeout(cap);
    };
  }, [token, reduced]);

  return (
    <FsSymContext.Provider value={fsSym}>
    <SpecMarkContext.Provider value={specMark}>
    <SpecPaintContext.Provider value={specPaint}>
    <div
      className={`reel-frame${fsSym ? " has-fs-sym" : ""}${aimOn && chaseTarget ? " is-aiming" : ""}`}
      aria-label="Herné pole 6×5"
      onClick={onTap}
    >
      <div className="frame-skin" aria-hidden="true" />
      {frame}
      <i className="frame-bolt nw" aria-hidden="true" />
      <i className="frame-bolt ne" aria-hidden="true" />
      <i className="frame-bolt sw" aria-hidden="true" />
      <i className="frame-bolt se" aria-hidden="true" />
      <div className="frame-chip" aria-hidden="true" />
      <div className="frame-chip is-back" aria-hidden="true" />
      {taxMod && taxMod.left > 0 ? <TaxPhaseStrip mod={taxMod} /> : null}
      <div
        ref={windowRef}
        className={`reel-window ${spinning ? "is-spinning" : ""} ${landing ? "is-landing" : ""} ${anticipate ? "is-anticipate" : ""} ${activatingMult ? "is-zeus-strike" : ""} ${fast ? "is-fast" : ""} ${spinPace === "up" ? "is-spin-up" : ""} ${spinPace === "full" ? "is-spin-full" : ""}`}
      >
        {Array.from({ length: COLS }, (_, c) => {
          const pending = cascading && c >= stoppedCols;
          const justLand = landing && c === stoppedCols - 1;
          const colAnti = anticipate && pending;
          const filler = frozen?.strips[c];
          const oldCol = frozen ? frozen.olds[c] : null;
          const travel = colTravel(c) && Boolean(filler && oldCol);
          // ULT-118: travel strips mounted but not yet paintable → keep the previous board on screen.
          const warming = travel && travelReady !== token;
          const moving = travel && !landed[c];
          // Final symbols known (landing phase or later): the board strip is mounted, and while this reel
          // still travels it is "staged" (hidden, then carried by the driver into place).
          const finalsKnown = landing || !pending;
          const showHold = !travel && pending && Boolean(oldCol);
          // ULT-118: while the travel strips warm up, the board strip that was on screen before the spin stays
          // mounted (same key) and visible, so its already painted symbols never blink out.
          const showNew = travel ? finalsKnown || warming : !pending;
          const staged = moving && showNew && !warming;
          const shown = !moving;
          const msPerCell = colAnti ? 22 : fast ? 44 : turbo ? 30 : quick ? 52 : spinPace === "up" ? 156 : 84;
          const drv = colsRef.current[c];
          drv.stop = !pending && (landing || !cascading);
          drv.ms = msPerCell;
          drv.onDone = landedSetters.current[c];
          return (
            <div
              key={c}
              className={[
                "reel-col",
                moving ? "is-charging" : "",
                warming ? "is-warming" : "",
                justLand ? "is-landing" : "",
                colAnti ? "is-anticipate" : "",
              ].join(" ")}
              style={{ ["--c" as string]: String(c) } as CSSProperties}
            >
              {travel && filler && oldCol ? (
                <TravelColumn key={`${token}-${c}`} filler={filler} oldCol={oldCol} bind={binds.current[c]} />
              ) : null}
              {showHold && oldCol ? (
                <div key="hold" className="strip">
                  {oldCol.map((cell, r) => (
                    <CellView
                      key={cell.uid}
                      cell={cell}
                      r={r}
                      c={c}
                      win={false}
                      popping={false}
                      reduced={reduced}
                      dumping={false}
                      hot={false}
                      dormant={false}
                      tease={false}
                      slam={false}
                      expired={false}
                      tumbleFall={0}
                    />
                  ))}
                </div>
              ) : null}
              {showNew ? (
                <div key="board" ref={travel ? finalBinds.current[c] : undefined} className={`strip${staged ? " is-staged" : ""}`}>
                  {Array.from({ length: ROWS }, (_, r) => {
                    const cell = grid[r][c];
                    return (
                      <CellView
                        key={cell.uid}
                        cell={cell}
                        r={r}
                        c={c}
                        win={!cascading && !!winMask?.[r]?.[c]}
                        popping={popping}
                        reduced={reduced}
                        dumping={false}
                        hot={struckUids.includes(cell.uid)}
                        dormant={cell.kind === "mult" && !struckUids.includes(cell.uid) && !cascading}
                        tease={shown && anticipate && !pending && cell.kind === "scatter"}
                        slam={shown && justLand && cell.kind === "scatter"}
                        expired={expiredUids.includes(cell.uid)}
                        tumbleFall={cell.fall ?? 0}
                        ticketLock={ticketLock}
                        aim={
                          aimOn && chaseTarget && !ticketLock
                            ? cell.kind === "pay" && cell.payId === chaseTarget
                              ? "on"
                              : "dim"
                            : null
                        }
                      />
                    );
                  })}
                </div>
              ) : null}
            </div>
          );
        })}
        {specMark && !cascading ? <SpecChemistry mark={specMark} grid={grid} /> : null}
        {specLock && specLock.spins > 0 ? (
          <span
            className={`spec-lock${specLockFire ? " is-fire" : ""}`}
            style={{ ["--x" as string]: String(specLock.c), ["--y" as string]: String(specLock.r), ["--spec-hex" as string]: COLORS[specLock.color]?.hex ?? "#3dde6a" } as CSSProperties}
            aria-label={`Zámok: plechovka ×${specLock.val}, ešte ${specLock.spins} spinov`}
          >
            <b>×{formatDec(specLock.val)}</b>
            <i>🔒 {specLock.spins}</i>
          </span>
        ) : null}
        {yellowChase ? <span className="spec-yellow-chase">4KA TV PLECHOVKY</span> : null}
        {clusterPay && (
          <div className="cluster-pay" style={{ left: `${clusterPay.x}%`, top: `${clusterPay.y}%` }}>
            {clusterPay.amount}
          </div>
        )}
        {taxZero && !spinning ? <TaxZeroShine fx={taxZero} reduced={reduced} /> : null}
        {pinned && pinned.length > 0 && cascading ? (
          <div className="pin-layer" aria-hidden="true">
            {pinned
              // Held until the reel has visually stopped: stoppedCols runs ahead of the braking animation.
              .filter((k) => !settledCols[k.c])
              .map((k) => {
                const art = k.evidence ? (PAY_SYMBOLS.some((p) => p.id === k.sym) ? equippedPaySrc(k.sym as PayId) : undefined) : FS_SYMBOL.src;
                return (
                  <span
                    key={`${k.r}-${k.c}`}
                    className={`pin-cell${k.evidence ? " is-evidence" : " is-fs"}`}
                    style={{ ["--x" as string]: String(k.c), ["--y" as string]: String(k.r) } as CSSProperties}
                  >
                    {art ? <img src={art} alt="" draggable={false} /> : null}
                    {k.evidence ? (
                      <span className="ev-tag">
                        <b>EVIDENCE</b>
                      </span>
                    ) : null}
                  </span>
                );
              })}
          </div>
        ) : null}
        {hackWindows && hackWindows.length > 0 ? (
          <div className="hack-layer">
            {hackWindows.map((w, i) => {
              const target = PAY_SYMBOLS.find((p) => p.id === chaseTarget);
              return (
                <HackFrame
                  key={`${w.cell}-${i}`}
                  w={w}
                  state={hackState(i, activeWindow, windowPhase)}
                  target={target ? { src: equippedPaySrc(target.id), name: equippedPayName(target.id) } : null}
                />
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
    </SpecPaintContext.Provider>
    </SpecMarkContext.Provider>
    </FsSymContext.Provider>
  );
}

type HackState = "pending" | "travel" | "hover" | "land" | "reveal";

/** Earlier windows are settled, the live one follows the hook phase, later ones stay hidden. */
function hackState(i: number, active: number, phase: "travel" | "hover" | "land" | "reveal"): HackState {
  if (active < 0 || i < active) return "reveal";
  if (i > active) return "pending";
  return phase;
}

/** Travel origin: top centre of the board, slightly enlarged. */
const HACK_ORIGIN = { x: 2.5, y: 0, s: 1.3 };

function HackFrame({
  w,
  state,
  target,
}: {
  w: HackWindow;
  state: HackState;
  target: { src: string; name: string } | null;
}) {
  // One painted frame at the origin so the transform transition actually runs.
  const [launched, setLaunched] = useState(state !== "travel");
  useLayoutEffect(() => {
    if (state !== "travel" || launched) return;
    let b = () => {};
    const a = nextFrame(() => {
      b = nextFrame(() => setLaunched(true));
    });
    return () => {
      a();
      b();
    };
  }, [state, launched]);
  if (state === "pending") return null;
  const atOrigin = state === "travel" && !launched;
  const place = state === "travel" || state === "hover" ? w.hover : w.cell;
  const pos = atOrigin ? HACK_ORIGIN : { x: place % COLS, y: Math.floor(place / COLS), s: 1 };
  const showResult = state === "land" || state === "reveal";
  const result = showResult ? w.result : "scan";
  const style = {
    ["--x" as string]: String(pos.x),
    ["--y" as string]: String(pos.y),
    ["--s" as string]: String(pos.s),
    ["--fall" as string]: String(Math.floor(w.cell / COLS) + 1),
  } as CSSProperties;
  return (
    <i
      className={`hack-window is-${state} is-${result}${showResult && w.lock ? " is-lock" : ""}`}
      style={style}
      aria-hidden="true"
    >
      <span className="hw-rain" />
      <span className="hw-glow" />
      <svg className="hw-frame" viewBox="0 0 100 100" preserveAspectRatio="none">
        <path className="hw-outer" d="M14 2 H58 L62 6 H86 L98 18 V70 L94 74 V86 L86 98 H40 L36 94 H14 L2 82 V30 L6 26 V14 Z" />
        <path className="hw-inner" d="M17 7 H56 L60 11 H84 L93 20 V68 L89 72 V84 L84 93 H42 L38 89 H16 L7 80 V32 L11 28 V17 Z" />
        <path className="hw-tick" d="M66 6 H80 M20 94 H32 M98 30 V44 M2 56 V70" />
      </svg>
      <span className="hw-dots"><i /><i /><i /></span>
      <span className="hw-chev">▾▾▾</span>
      <b className="hw-c hw-tl" />
      <b className="hw-c hw-tr" />
      <b className="hw-c hw-bl" />
      <b className="hw-c hw-br" />
      <span className="hw-sweep" />
      {showResult && w.result === "hit" && w.lock && target ? <img className="hw-sym" src={target.src} alt={target.name} /> : null}
      {/* The cell already wears the FS seal: the strike is a red lock and a shock ring, nothing drops in. */}
      {showResult && w.result === "fs" ? <span className="hw-fs-ring" /> : null}
      {showResult ? <b className="hw-tag">{w.result === "hit" ? "HACK" : w.result === "fs" ? (w.cancelled ? "ZRUŠENÉ" : "FS") : "MIMO"}</b> : null}
    </i>
  );
}

/**
 * CHÉMIA PLECHOVIEK overlay: energy beams between the reacting cans (SVG strokes in the two colours),
 * a sweep for an extra fall, and the combo banner. Transform / opacity / stroke-dashoffset only.
 */
function SpecChemistry({ mark, grid }: { mark: SpectrumMark; grid: Cell[][] }) {
  const combo = mark.combo;
  const pts: { x: number; y: number; hex: string }[] = [];
  if (combo && combo.uids.length > 1) {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = grid[r]?.[c];
        if (!cell || cell.kind !== "mult" || !combo.uids.includes(cell.uid)) continue;
        const col = mark.cans?.[cell.uid]?.color ?? combo.colors[0] ?? 0;
        pts.push({ x: c + 0.5, y: r + 0.5, hex: COLORS[col]?.hex ?? "#fff" });
      }
    }
  }
  const tone = combo ? (combo.kind === "clash" ? "volt" : combo.good ? "good" : "bad") : mark.tone === "bad" ? "bad" : "good";
  const flip = mark.flip;
  // Banner premeny uhne plechovke, aby ju nezakryl.
  const flipRow = flip ? grid.findIndex((cells) => cells.some((cell) => mark.cans?.[cell.uid]?.flip)) : -1;
  const flipPos = flipRow < 0 ? "" : flipRow < (ROWS - 1) / 2 ? " is-low" : flipRow === (ROWS - 1) / 2 ? " is-edge" : "";
  const showBanner = Boolean(combo) || Object.keys(mark.cans ?? {}).length > 0 || Boolean(mark.explain) || mark.tumbleCut < 1;
  return (
    <div className={`spec-chem is-${flip ? flip.phase : tone}`} aria-hidden={!showBanner}>
      {pts.length > 1 ? (
        <svg className="spec-links" viewBox={`0 0 ${COLS} ${ROWS}`} preserveAspectRatio="none">
          {pts.slice(1).map((p, i) => {
            const a = pts[i];
            const id = `spl-${i}`;
            return (
              <g key={id}>
                <defs>
                  <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={a.x} y1={a.y} x2={p.x} y2={p.y}>
                    <stop offset="0" stopColor={a.hex} />
                    <stop offset="1" stopColor={p.hex} />
                  </linearGradient>
                </defs>
                <line className="spl-glow" x1={a.x} y1={a.y} x2={p.x} y2={p.y} stroke={`url(#${id})`} />
                <polyline
                  className="spl-arc"
                  points={`${a.x},${a.y} ${(a.x * 2 + p.x) / 3 + 0.12},${(a.y * 2 + p.y) / 3 - 0.14} ${(a.x + p.x * 2) / 3 - 0.12},${(a.y + p.y * 2) / 3 + 0.14} ${p.x},${p.y}`}
                  stroke={`url(#${id})`}
                />
              </g>
            );
          })}
        </svg>
      ) : null}
      {mark.sweep ? <span className="spec-sweep" /> : null}
      {flip?.phase === "good" ? null : flip ? (
        <div key={flip.phase} className={`magda-banner is-${flip.phase}${flipPos}`} role="status">
          {flip.phase === "bad" ? (
            <>
              <em>▼ HROZBA NÁJDENÁ</em>
              <b>{mark.label}</b>
            </>
          ) : (
            <>
              <em>▲ {flip.by ?? "MAGDA OD VEDĽA"}</em>
              <b>
                <s>{flip.from}</s> <span aria-hidden="true">→</span> <strong>{flip.to}</strong>
              </b>
              {flip.by ? null : <small>„{flip.quip}“</small>}
              {mark.explain ? <small className="magda-more">{mark.explain}</small> : null}
            </>
          )}
        </div>
      ) : showBanner ? (
        <div className={`spec-banner${mark.explain ? " has-sub" : ""}`} role="status">
          <b>{mark.label}</b>
          {mark.explain ? <small className="spec-banner-sub">{mark.explain}</small> : null}
        </div>
      ) : null}
    </div>
  );
}
