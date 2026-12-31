import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent , useSyncExternalStore } from "react";
import { ArrowRight, Check, Layers, RotateCw, SkipForward, Sparkles } from "lucide-react";
import {
  DECK_PARTS,
  DECK_TIERS,
  TOKEN,
  MAX_PRO_RANK,
  PRO_RANK_NAMES,
  PRO_RANK_SHORT,
  duplicateParts,
  type ProRank,
  type ProUpgradeCheck,
  symbolArt,
  symbolDef,
  type PackDef,
  type PartBag,
  type RevealItem,
  type TierDef,
} from "@/lib/slot/deck";
import {
  TAP_MAX_PX,
  TEAR_COMPLETE_THRESHOLD,
  cardStats,
  classifyReveal as baseClassifyReveal,
  computeTearProgress,
  highRarityBadge,
  remainingCount,
  type HighStep,
} from "@/lib/slot/pack-reveal";
import { managerVersion, managerArt } from "@/lib/slot/managers";
import { customArt } from "@/lib/slot/custom-managers";
import { eventSfx, playEvent, playClick, playCoin, playCollect, playSoftHit, playZboxOpen } from "@/lib/slot/audio";
import "./pack-premium.css";
import { DismantleConfirmModal } from "./DismantleConfirmModal";
import "./pack3d.css";
import "./pack-opening-wwe.css";
import { PackCardFrame, cardTheme } from "./PackCardFrame";
import "./pack-rip-premium.css";
import "./versus-manager-reward.css";
import { gfxSnapshot, startAutoFrameSample, subscribeGfx, type GfxLevel } from "@/lib/slot/gfx-quality";
import { preloadPackImage } from "./PharmacyShop";
import { PartChips } from "./DeckParts";
import { partColor } from "./deck-part-color";

/**
 * ULT-50: Otváranie balíčka v štýle WWE SuperCard:
 * 1) 3D fóliový balíček so swipe-to-rip doprava (aj ťuknutie), ostrým bielym svetlom z trhliny
 *    a plnoobrazovkovým bielym zábleskom priamo na líc 1. karty.
 * 2) Sekvenčný stack po jednej veľkej prémiovej karte + počítadlo ZOSTÁVA: N + PRESKOČIŤ.
 * 3) Tri úrovne choreografie:
 *    A) common: rýchly 2D horizontálny slide
 *    B) support: rýchly slide + 3 zlaté horizontálne aura prstence
 *    C) high (blueprint / najvzácnejší): starburst + silueta → arénové reflektory + rub → Y-flip + lens flare → iskry + stats panel + NOVÁ/DUPLICITA.
 * 4) Záverečný prehľad všetkých vytiahnutých položiek so ZAVRIEŤ / OTVORIŤ ĎALŠÍ.
 */

const TEAR_Y = 8;
const HIGH_STARBURST_MS = 620;
const HIGH_APPROACH_MS = 450;
const HIGH_FLIP_MS = 320;
const HIGH_FLARE_AT_MS = 135;

type Phase = "pack" | "ripping" | "reveal" | "summary";

function prefersReduced(): boolean {
  try {
    return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function safe(fn: () => void): void {
  try {
    fn();
  } catch {
    /* ticho */
  }
}

const TEETH = 14;
const zig = Array.from({ length: TEETH + 1 }, (_, i) => ({ x: (i * 100) / TEETH, y: TEAR_Y + (i % 2 ? 1.7 : -1.7) }));
const CLIP_TOP = "polygon(0 0, 100% 0, " + [...zig].reverse().map((p) => p.x + "% " + p.y + "%").join(", ") + ")";
const CLIP_BODY = "polygon(" + zig.map((p) => p.x + "% " + p.y + "%").join(", ") + ", 100% 100%, 0 100%)";

const CARD_SPARKS = Array.from({ length: 16 }, (_, i) => ({
  sx: 6 + ((i * 61) % 88) + "%",
  ss: 3 + (i % 3) * 1.4 + "px",
  sd: 1.45 + (i % 5) * 0.28 + "s",
  sdel: (i % 7) * 0.24 + "s",
  sdx: (i % 2 ? 1 : -1) * (6 + (i % 4) * 6) + "px",
}));

interface Props {
  pack: PackDef;
  tier: TierDef;
  items: RevealItem[];
  /** Zmení duplicitný blueprint na dieliky; vráti ich, alebo null ak sa nepodarilo. */
  onConvert?: (symbolId: string) => PartBag | null;
  onClose: () => void;
  /** Voliteľné: otvorí ďalší rovnaký balíček priamo zo súhrnu. */
  canOpenAnother?: boolean;
  onOpenAnother?: () => void;
  /** PRO zlúčenie duplikátu blueprintu. */
  onProUpgrade?: (symbolId: string) => ProRank | null;
  proCheck?: ProUpgradeCheck | null;
  /** Voliteľný nadpis sekvencie (napr. VERSUS ODMENA · BALÍČEK 1 / 3). */
  sequenceLabel?: string;
  /** Voliteľný text tlačidla pre ďalší bezplatný balíček v sekvencii (bez ceny v Predpisoch). */
  nextPackLabel?: string;
  /** VERSUS: manažér sa odhalí plnou prémiovou animáciou ako vzácna karta. */
  premiumManagers?: boolean;
}

function itemAccent(item: RevealItem, packTier: TierDef): string {
  if (item.kind === "manager") {
    const v = managerVersion(item.id);
    return (v ? DECK_TIERS[v.tierIndex] : undefined)?.color ?? packTier.color;
  }
  if (item.kind === "blueprint") {
    const def = symbolDef(item.id);
    if (def) return (DECK_TIERS[def.tierIndex] ?? packTier).color;
    return packTier.color;
  }
  return partColor(item.id);
}

function itemMeta(item: RevealItem, packTier: TierDef) {
  if (item.kind === "manager") {
    const v = managerVersion(item.id);
    const t = (v ? DECK_TIERS[v.tierIndex] : undefined) ?? packTier;
    return {
      tierLabel: "MANAŽÉR · " + t.name,
      qty: item.duplicate ? "DUPLICITA" : "NOVÝ",
      img: v ? customArt(v.character, v.tierIndex, "portrait") || managerArt(v) || v.fallbackArt || TOKEN.src : TOKEN.src,
      name: v?.name ?? "Manažér",
      sub: item.duplicate ? "Duplicita · ďalší kus" : "Nový manažér v zbierke",
      accent: t.color,
    };
  }
  if (item.kind === "blueprint") {
    const def = symbolDef(item.id);
    const t = def ? DECK_TIERS[def.tierIndex] ?? packTier : packTier;
    return {
      tierLabel: t.name,
      qty: item.duplicate ? (item.unlockStage ? PRO_RANK_SHORT[item.unlockStage] : "DUPL.") : "BP",
      img: def ? symbolArt(def, 1) : TOKEN.src,
      name: def?.name ?? item.id,
      sub: item.duplicate
        ? item.unlockStage
          ? "Odomyká " + PRO_RANK_NAMES[item.unlockStage] + " · Slot " + (def?.slot ?? "")
          : "Duplicitný blueprint"
        : "Blueprint · Slot " + (def?.slot ?? ""),
      accent: t.color,
    };
  }
  const part = DECK_PARTS[item.id];
  return {
    tierLabel: part.rarity,
    qty: "×" + item.n,
    img: part.src,
    name: part.name,
    sub: "Kontraband · " + part.source,
    accent: partColor(item.id),
  };
}

export function PackOpeningOverlay({ pack, tier, items, onConvert, onClose, canOpenAnother, onOpenAnother, onProUpgrade, proCheck, sequenceLabel, nextPackLabel, premiumManagers = false }: Props) {
  const reduced = useMemo(prefersReduced, []);
  const gfxSnap = useSyncExternalStore(subscribeGfx, gfxSnapshot, () => "auto:high");
  const gfxLevel = (gfxSnap.split(":")[1] || "high") as "high" | "medium" | "low";
  useEffect(() => startAutoFrameSample(28), []);
  const [phase, setPhase] = useState<Phase>(reduced || items.length === 0 ? "summary" : "pack");
  const [tearProgress, setTearProgress] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [whiteout, setWhiteout] = useState<"off" | "peak" | "fade">("off");
  const [index, setIndex] = useState(0);
  const [outgoing, setOutgoing] = useState<{ item: RevealItem; key: number } | null>(null);
  const [highStep, setHighStep] = useState<HighStep>("revealed");
  const [lensFlare, setLensFlare] = useState(false);
  const [burstN, setBurstN] = useState(0);
  const [shake, setShake] = useState(false);
  const [converted, setConverted] = useState<PartBag | null>(null);
  const [proDone, setProDone] = useState<ProRank | null>(null);
  const [confirmDismantle, setConfirmDismantle] = useState(false);
  const [packReady, setPackReady] = useState(false);
  useEffect(() => {
    let alive = true;
    setPackReady(false);
    void preloadPackImage(pack.packSrc).then(() => {
      if (alive) setPackReady(true);
    });
    return () => {
      alive = false;
    };
  }, [pack.packSrc]);
  const stageRef = useRef<HTMLDivElement>(null);
  const swipeRef = useRef<HTMLDivElement>(null);
  const phaseRef = useRef<Phase>(phase);
  phaseRef.current = phase;
  const indexRef = useRef(index);
  indexRef.current = index;
  const highStepRef = useRef<HighStep>(highStep);
  highStepRef.current = highStep;
  const timers = useRef<number[]>([]);
  const highTimers = useRef<number[]>([]);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const dragRef = useRef<{ id: number; startX: number; startY: number; maxMove: number; width: number } | null>(null);

  const bp = items.find((i): i is Extract<RevealItem, { kind: "blueprint" }> => i.kind === "blueprint") ?? null;
  const bpDef = bp ? symbolDef(bp.id) : null;
  const preview = useMemo(() => (bp?.duplicate && bpDef ? duplicateParts(bpDef) : null), [bp, bpDef]);

  const revealChoreo = useCallback((item: RevealItem) => baseClassifyReveal(item, premiumManagers), [premiumManagers]);

  const currentItem = items[index] ?? null;
  const currentChoreo = currentItem ? revealChoreo(currentItem) : "common";
  const remaining = remainingCount(items.length, index);

  const clearHighTimers = useCallback(() => {
    highTimers.current.forEach((t) => window.clearTimeout(t));
    highTimers.current = [];
  }, []);

  const clearAllTimers = useCallback(() => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    clearHighTimers();
  }, [clearHighTimers]);

  useEffect(() => clearAllTimers, [clearAllTimers]);

  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);

  const laterHigh = useCallback((fn: () => void, ms: number) => {
    highTimers.current.push(window.setTimeout(fn, ms));
  }, []);

  const bump = useCallback(() => {
    setBurstN((n) => n + 1);
    setShake(true);
    later(() => setShake(false), 420);
  }, [later]);

  const enterCard = useCallback(
    (idx: number) => {
      clearHighTimers();
      setLensFlare(false);
      const item = items[idx];
      if (!item) return;
      const choreo = revealChoreo(item);
      if (choreo === "high" && !reduced) {
        highStepRef.current = "starburst";
        setHighStep("starburst");
        bump();
        safe(() => playEvent("ev_pack_charge", () => playSoftHit("riser")));
        laterHigh(() => {
          highStepRef.current = "approach";
          setHighStep("approach");
          safe(() => playEvent("ev_pack_charge", () => playSoftHit("big")));
        }, HIGH_STARBURST_MS);
        laterHigh(() => {
          highStepRef.current = "flip";
          setHighStep("flip");
          safe(eventSfx("ev_pack_flip", playZboxOpen));
          laterHigh(() => setLensFlare(true), HIGH_FLARE_AT_MS);
          laterHigh(() => setLensFlare(false), HIGH_FLARE_AT_MS + 290);
        }, HIGH_STARBURST_MS + HIGH_APPROACH_MS);
        laterHigh(() => {
          highStepRef.current = "revealed";
          setHighStep("revealed");
          bump();
          safe(eventSfx("ev_pack_rare", playCollect));
        }, HIGH_STARBURST_MS + HIGH_APPROACH_MS + HIGH_FLIP_MS);
      } else {
        highStepRef.current = "revealed";
        setHighStep("revealed");
        if (choreo === "support") {
          safe(() => playEvent("ev_pack_card", () => playSoftHit("big")));
          safe(eventSfx("ev_pack_card", playCoin));
        } else {
          safe(eventSfx("ev_pack_card", playCoin));
        }
      }
    },
    [bump, clearHighTimers, items, laterHigh, reduced, revealChoreo],
  );

  const completeRip = useCallback(
    (fromDrag: boolean) => {
      if (phaseRef.current !== "pack") return;
      dragRef.current = null;
      setDragging(false);
      setTearProgress(1);
      phaseRef.current = "ripping";
      setPhase("ripping");
      safe(playClick);
      safe(() => playEvent("ev_pack_rip", () => playSoftHit("riser")));

      // ULT-78: žiadny biely záblesk ani tras — pás odletí, z hrdla stúpa tierové svetlo a karta sa vysúva
      const ripMs = fromDrag ? 120 : 240;
      later(() => {
        setBurstN((n) => n + 1);
        safe(eventSfx("ev_pack_open", playZboxOpen));
      }, ripMs);

      later(() => {
        if (items.length === 0) {
          phaseRef.current = "summary";
          setPhase("summary");
          setWhiteout("fade");
          later(() => setWhiteout("off"), 400);
          return;
        }
        indexRef.current = 0;
        setIndex(0);
        setOutgoing(null);
        phaseRef.current = "reveal";
        setPhase("reveal");
        enterCard(0);
        setWhiteout("fade");
        later(() => setWhiteout("off"), 400);
      }, ripMs + 760);
    },
    [enterCard, items.length, later],
  );

  const skipToSummary = useCallback(() => {
    clearAllTimers();
    dragRef.current = null;
    setDragging(false);
    setWhiteout("off");
    setShake(false);
    setOutgoing(null);
    setLensFlare(false);
    highStepRef.current = "revealed";
    setHighStep("revealed");
    phaseRef.current = "summary";
    setPhase("summary");
    safe(playClick);
  }, [clearAllTimers]);

  const advance = useCallback(() => {
    if (phaseRef.current === "pack") {
      completeRip(false);
      return;
    }
    if (phaseRef.current !== "reveal") return;

    const cur = items[indexRef.current];
    if (cur && revealChoreo(cur) === "high" && highStepRef.current !== "revealed") {
      clearHighTimers();
      setLensFlare(false);
      highStepRef.current = "revealed";
      setHighStep("revealed");
      bump();
      safe(eventSfx("ev_pack_rare", playCollect));
      return;
    }

    const nextIdx = indexRef.current + 1;
    if (nextIdx >= items.length) {
      setOutgoing(null);
      phaseRef.current = "summary";
      setPhase("summary");
      safe(playClick);
      return;
    }

    const prevItem = items[indexRef.current];
    const nextItem = items[nextIdx]!;
    if (prevItem && revealChoreo(nextItem) !== "high") {
      setOutgoing({ item: prevItem, key: Date.now() + nextIdx });
      later(() => setOutgoing(null), 260);
    } else {
      setOutgoing(null);
    }
    indexRef.current = nextIdx;
    setIndex(nextIdx);
    enterCard(nextIdx);
  }, [bump, clearHighTimers, completeRip, enterCard, items, later, revealChoreo]);

  const finish = useCallback(() => {
    safe(playClick);
    onClose();
  }, [onClose]);

  const convert = () => {
    if (!bp || converted || !onConvert) return;
    const bag = onConvert(bp.id);
    if (bag) {
      setConverted(bag);
      setConfirmDismantle(false);
      safe(eventSfx("ev_pack_convert", playCollect));
    }
  };

  /* ── Swipe-to-rip pointer handlery ── */
  const onSwipeDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (phaseRef.current !== "pack") return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.stopPropagation();
    const rect = swipeRef.current?.getBoundingClientRect();
    dragRef.current = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      maxMove: 0,
      width: rect?.width ?? 210,
    };
    setDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* nič */
    }
  };

  const onSwipeMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId || phaseRef.current !== "pack") return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    d.maxMove = Math.max(d.maxMove, Math.hypot(dx, dy));
    const p = computeTearProgress(dx, d.width);
    setTearProgress(p);
    if (p >= TEAR_COMPLETE_THRESHOLD) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* nič */
      }
      completeRip(true);
    }
  };

  const onSwipeEnd = (e: RPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    if (phaseRef.current !== "pack") return;
    const dx = e.clientX - d.startX;
    const p = computeTearProgress(dx, d.width);
    if (d.maxMove <= TAP_MAX_PX) {
      completeRip(false);
    } else if (p >= TEAR_COMPLETE_THRESHOLD) {
      completeRip(true);
    } else {
      setTearProgress(0);
    }
  };

  /* ── Klávesnica (Space / Enter posúva, Escape preskočí/zavrie) ── */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (confirmDismantle) return;
      if (e.key === "Escape") {
        e.preventDefault();
        if (phaseRef.current === "summary") finish();
        else skipToSummary();
        return;
      }
      if (e.key === " " || e.key === "Enter") {
        const active = document.activeElement;
        if (active && active.tagName === "BUTTON" && phaseRef.current === "summary") return;
        if (phaseRef.current === "pack" || phaseRef.current === "reveal") {
          e.preventDefault();
          advance();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [advance, confirmDismantle, finish, skipToSummary]);

  useEffect(() => {
    if (phase === "summary" || phase === "pack") primaryRef.current?.focus({ preventScroll: true });
  }, [phase]);

  const tilt = (e: RPointerEvent<HTMLElement>) => {
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    el.dataset.t = "1";
    el.style.setProperty("--mx", String(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))));
    el.style.setProperty("--my", String(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))));
  };
  const untilt = (e: RPointerEvent<HTMLElement>) => {
    const el = e.currentTarget;
    delete el.dataset.t;
    el.style.removeProperty("--mx");
    el.style.removeProperty("--my");
  };

  const style = {
    "--acc": pack.accent || tier.color,
    "--ink": tier.ink,
    "--pearl": pack.pearlColor,
    "--pearl-tint": pack.pearlTint,
  } as CSSProperties;
  const hot = phase === "ripping" || tearProgress > 0.2;

  const announce =
    phase === "summary"
      ? "Odhalené: " +
        items
          .map((i) => (i.kind === "part" ? DECK_PARTS[i.id].name + " ×" + i.n : i.kind === "manager" ? "Manažér " + (managerVersion(i.id)?.name ?? "") : "Blueprint " + (symbolDef(i.id)?.name ?? "")))
          .join(", ")
      : phase === "reveal" && currentItem
        ? itemMeta(currentItem, tier).name
        : "";

  const showHighStats = currentChoreo === "high" && highStep === "revealed" && currentItem !== null;
  const curMeta = currentItem ? itemMeta(currentItem, tier) : null;
  const curStats = showHighStats && currentItem ? cardStats(currentItem, tier) : null;
  const curBadge = showHighStats && currentItem ? highRarityBadge(currentItem) : null;

  return (
    <div
      data-tier={tier.index + 1}
      data-gfx={gfxLevel}
      className={
        "pk" +
        (tier.index >= 5 ? " is-luxe" : "") +
        (hot ? " is-hot" : "") +
        (phase === "ripping" ? " is-burst" : "") +
        (reduced ? " is-calm" : "") +

        (phase === "reveal" || phase === "summary" ? " is-rev" : "")
      }
      role="dialog"
      aria-modal="true"
      aria-label="Otváranie balíčka"
      style={style}
    >

      <i className="pk-rays" aria-hidden="true" />
      <i className="pk-vig" aria-hidden="true" />
      {reduced || gfxLevel === "low" ? null : <Sparks color={tier.color} burstN={burstN} quality={gfxLevel} />}

      <header className="pk-bar">
        <span className="pk-bar-t">
          <em>{sequenceLabel ?? ("DR. MAX BET · TIER " + (tier.index + 1) + " · " + tier.name)}</em>
          <b>{pack.medicine}</b>
        </span>
        {phase !== "summary" ? (
          <button type="button" className="pk-skip" onClick={skipToSummary}>
            <SkipForward size={13} /> Preskočiť
          </button>
        ) : null}
      </header>

      <div
        ref={stageRef}
        className={"pk-stage" + (shake ? " is-shake" : "")}
        onClick={phase === "reveal" ? advance : phase === "pack" ? () => completeRip(false) : undefined}
      >
        {phase === "pack" || phase === "ripping" ? (
          <div className="pk-center">
            <i className={"pk-pedestal " + (phase === "ripping" ? "burst" : tearProgress > 0.15 ? "charge" : "sealed")} aria-hidden="true" />
            <div
              ref={swipeRef}
              className={"pk-swipe-zone" + (dragging ? " is-dragging" : "")}
              style={{ "--tear": tearProgress } as CSSProperties}
              onPointerDown={onSwipeDown}
              onPointerMove={onSwipeMove}
              onPointerUp={onSwipeEnd}
              onPointerCancel={onSwipeEnd}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                className={"pk-packwrap pk-shelf-deliver " + (packReady ? "is-ready " : "") + (phase === "ripping" ? "burst" : "sealed") + (tearProgress > 0.01 ? " is-tearing" : "")}
                style={{ "--ty": TEAR_Y + "%", "--clip-top": CLIP_TOP, "--clip-body": CLIP_BODY, "--tear": tearProgress } as CSSProperties}
              >
                <button
                  type="button"
                  className="pk-pack"
                  aria-label={"Rozbaliť balíček " + tier.name}
                  onPointerMove={tilt}
                  onPointerLeave={untilt}
                  onPointerCancel={untilt}
                >
                  <PackFace tier={tier} pack={pack} cls="pk-body" />
                  <PackFace tier={tier} pack={pack} cls="pk-top" hidden />
                </button>
                <i className="pk-leak" aria-hidden="true" />
                {phase === "ripping" ? (
                  <>
                    <i className="pk-mouth-shaft" aria-hidden="true" />
                    <span className="pk-mouth-sparks" aria-hidden="true">
                      {[0, 1, 2, 3, 4, 5, 6, 7].map((k) => (
                        <i key={k} style={{ "--sx": ((k * 37) % 100) + "%", "--sd": k * 70 + "ms", "--sr": ((k % 3) - 1) * 14 + "px" } as CSSProperties} />
                      ))}
                    </span>
                    <span className="pk-emerge-card" aria-hidden="true">
                      <i />
                    </span>
                  </>
                ) : null}
              </div>

              {/* Prerušovaná čiara a animovaná šípka doprava */}
              <div className={"pk-swipe-guide" + (phase === "ripping" ? " is-hidden" : "")} aria-hidden="true">
                <span className="pk-swipe-dash">
                  <span className="pk-swipe-arrow">
                    TRHAJ <ArrowRight size={13} />
                  </span>
                </span>
              </div>

              {/* Ostré biele svetlo unikajúce z trhliny počas ťahania */}
              {tearProgress > 0.02 && phase === "pack" ? <i className="pk-tear-slit" aria-hidden="true" /> : null}
            </div>
            <p className="pk-med-note" aria-hidden="true">
              <b>{pack.medicine}</b> · {pack.humorLine} <span>{pack.humorSub}</span>
            </p>
          </div>
        ) : phase === "reveal" && currentItem && curMeta ? (
          <div className="pk-seq" style={{ "--c-acc": curMeta.accent } as CSSProperties}>
            {/* Level C: Starburst (krok 1) */}
            {currentChoreo === "high" && highStep === "starburst" ? <i className="pk-pull-starburst" aria-hidden="true" /> : null}

            {/* Level C: Arénové reflektory (kroky 2–4) */}
            {currentChoreo === "high" && highStep !== "starburst" ? (
              <div className="pk-spotlights" aria-hidden="true">
                <i className="pk-spot s1" />
                <i className="pk-spot s2" />
                <i className="pk-spot s3" />
              </div>
            ) : null}

            {/* Level B: 3 veľké horizontálne zlaté aura prstence */}
            {currentChoreo === "support" ? (
              <div key={"aura-" + index} className="pk-aura-rings" aria-hidden="true">
                <i className="pk-aura-ring" style={{ "--rd": "90ms" } as CSSProperties} />
                <i className="pk-aura-ring" style={{ "--rd": "175ms" } as CSSProperties} />
                <i className="pk-aura-ring" style={{ "--rd": "260ms" } as CSSProperties} />
              </div>
            ) : null}

            {/* Odchádzajúca karta (Level A/B rýchly 2D slide doľava) */}
            {outgoing ? (
              <div
                key={"out-" + outgoing.key}
                className="pk-solo-wrap is-outgoing"
                style={{ "--c-acc": itemAccent(outgoing.item, tier) } as CSSProperties}
                aria-hidden="true"
              >
                <SoloCardFace item={outgoing.item} packTier={tier} isHigh={false} />
              </div>
            ) : null}

            {/* Aktuálna veľká karta uprostred */}
            <div
              key={"cur-" + index}
              className={
                "pk-solo-wrap" +
                (currentChoreo !== "high" ? (index === 0 ? " is-first-in" : " is-slide-in") : "") +
                (showHighStats ? " has-stats" : "")
              }
            >
              {currentChoreo === "high" && highStep === "starburst" ? (
                <div className="pk-pull-silhouette" aria-label={currentItem?.kind === "manager" ? "Odhaľuje sa manažér" : "Odhaľuje sa vzácny symbol"} />
              ) : (
                <>
                  {/* Vysunutý stats panel z ľavej hrany */}
                  {curStats ? (
                    <aside className="pk-stats-panel" aria-label={currentItem?.kind === "manager" ? "Štatistiky manažéra" : "Štatistiky symbolu"}>
                      {curStats.map((r) => (
                        <div key={r.label} className="pk-stat-row">
                          <em>{r.label}</em>
                          <b>{r.value}</b>
                        </div>
                      ))}
                    </aside>
                  ) : null}

                  {/* Odznak NOVÁ / DUPLICITA / +N v pravom hornom rohu */}
                  {curBadge ? (
                    <span className={"pk-pull-badge is-" + curBadge.kind}>{curBadge.text}</span>
                  ) : null}

                  {/* 3D karta (rub + líc) */}
                  <div
                    className={
                      "pk-solo-3d" +
                      (currentChoreo === "high" && highStep === "approach" ? " is-approach" : "") +
                      (currentChoreo === "high" && highStep === "flip" ? " is-flip" : "")
                    }
                    onPointerMove={highStep === "revealed" ? tilt : undefined}
                    onPointerLeave={untilt}
                    onPointerCancel={untilt}
                  >
                    <div className="pk-solo-face pk-solo-back" aria-hidden="true">
                      <span className="pk-back-crystal">
                        <img src={TOKEN.src} alt="" draggable={false} />
                      </span>
                    </div>
                    <SoloCardFace item={currentItem} packTier={tier} isHigh={currentChoreo === "high"} />
                  </div>

                  {/* Biely horizontálny lens flare presne pri 90° Y-flipe */}
                  {lensFlare ? <i className="pk-lens-flare" aria-hidden="true" /> : null}

                  {/* Stúpajúce iskry zo spodného okraja kovového rámu */}
                  {showHighStats && !reduced ? (
                    <div className="pk-card-sparks" aria-hidden="true">
                      {CARD_SPARKS.map((sp, i) => (
                        <i
                          key={i}
                          style={{ "--sx": sp.sx, "--ss": sp.ss, "--sd": sp.sd, "--sdel": sp.sdel, "--sdx": sp.sdx } as CSSProperties}
                        />
                      ))}
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </div>
        ) : (
          /* Záverečný súhrn všetkých vytiahnutých položiek */
          <div className="pk-summary" onClick={(e) => e.stopPropagation()}>
            <span className="pk-sum-title">VYTIAHNUTÉ Z BALÍČKA ({items.length})</span>
            <div className="pk-sum-grid">
              {items.map((it, idx) => {
                const m = itemMeta(it, tier);
                const isBp = it.kind === "blueprint";
                const sumTheme = revealCardTheme(it, tier);
                return (
                  <div
                    key={(isBp ? "bp-" : "p-") + it.id + "-" + idx}
                    className={"pk-sum-card pc-sum" + (isBp ? " is-bp" : "") + (premiumManagers && it.kind === "manager" ? " is-manager" : "")}
                    data-card-tier={cardTheme(sumTheme.tierIndex, sumTheme.pro)["data-card-tier"]}
                    data-card-pro={sumTheme.pro}
                    style={{ "--c-acc": m.accent, ...cardTheme(sumTheme.tierIndex, sumTheme.pro).style } as CSSProperties}
                  >
                    <span
                      className={
                        "pk-sum-tag" +
                        (isBp && !converted && !proDone && it.duplicate && it.unlockStage
                          ? it.unlockStage >= MAX_PRO_RANK
                            ? " is-ultra"
                            : " is-pro"
                          : "")
                      }
                    >
                      {isBp
                        ? proDone
                          ? PRO_RANK_NAMES[proDone]
                          : converted
                            ? "PREMENENÉ"
                            : it.duplicate
                              ? it.unlockStage
                                ? PRO_RANK_NAMES[it.unlockStage]
                                : "DUPLICITA"
                              : "NOVÁ"
                        : m.qty}
                    </span>
                    <img className="pk-sum-img" src={m.img} alt="" draggable={false} />
                    <span className="pk-sum-name">{m.name}</span>
                    {premiumManagers && it.kind === "manager" ? <span className="pk-sum-manager-tier">{m.tierLabel}</span> : null}
                  </div>
                );
              })}
            </div>
            {preview && !proDone ? (
              <div className="pk-sum-conv">
                <span>
                  {converted
                    ? "Premenené na kontraband"
                    : bp?.unlockStage
                      ? PRO_RANK_NAMES[bp.unlockStage] + " · alebo rozobrať → kontraband"
                      : "Duplicita → kontraband"}
                </span>
                <PartChips bag={converted ?? preview} size="sm" />
              </div>
            ) : proDone ? (
              <div className="pk-sum-conv is-pro-done">
                <span>Zlúčené → {PRO_RANK_NAMES[proDone]}</span>
              </div>
            ) : null}
          </div>
        )}
      </div>

      {/* Plnoobrazovkový biely záblesk */}

      <footer className={"pk-foot" + (phase === "reveal" ? " is-seq" : "")} onClick={(e) => e.stopPropagation()}>
        {phase === "pack" ? (
          <>
            <span className="pk-hint">Potiahni prstom doprava alebo ťukni</span>
            <button ref={primaryRef} type="button" className="pk-btn is-primary" onClick={() => completeRip(false)}>
              <Sparkles size={16} /> Rozbaliť
            </button>
          </>
        ) : phase === "ripping" ? (
          <span className="pk-hint is-live">Trhá sa…</span>
        ) : phase === "reveal" ? (
          <>
            <span className="pk-remaining" aria-live="polite">
              ZOSTÁVA: <b>{remaining}</b>
            </span>
            <span className="pk-hint">
              {currentChoreo === "high" && highStep !== "revealed"
                ? "Odhaľuje sa…"
                : remaining > 0
                  ? "Ťukni pre ďalšiu"
                  : "Ťukni pre súhrn"}
            </span>
            <button type="button" className="pk-btn" onClick={skipToSummary}>
              <Layers size={15} /> Všetko
            </button>
          </>
        ) : (
          <>
            {bp?.duplicate && !converted && !proDone ? (
              <>
                {onProUpgrade && proCheck && proCheck.currentRank < MAX_PRO_RANK ? (
                  <button
                    type="button"
                    className="pk-btn is-gold"
                    disabled={!proCheck.ok}
                    title={proCheck.ok ? "Zlúčiť duplikát na " + PRO_RANK_NAMES[proCheck.nextRank!] : proCheck.reason}
                    onClick={() => {
                      const r = onProUpgrade(bp.id);
                      if (r !== null) setProDone(r);
                    }}
                  >
                    <Sparkles size={15} /> {proCheck.ok ? "Zlúčiť → " + PRO_RANK_NAMES[proCheck.nextRank!] : (proCheck.duplicatesHave < 1 ? "Vyžaduje duplikát pre postup" : proCheck.currentRank === 0 && proCheck.winsHave < proCheck.winsNeed ? "Chýba " + (proCheck.winsNeed - proCheck.winsHave) + " výhier symbolom (" + proCheck.winsHave + "/" + proCheck.winsNeed + ")" : proCheck.reason ?? "PRO")}
                  </button>
                ) : null}
                {onConvert ? (
                  <button type="button" className="pk-btn" onClick={() => setConfirmDismantle(true)}>
                    <ArrowRight size={16} /> Rozobrať na kontraband
                  </button>
                ) : null}
              </>
            ) : null}
            {onOpenAnother && nextPackLabel ? (
              <>
                <button ref={primaryRef} type="button" className="pk-btn is-primary" disabled={!canOpenAnother} onClick={onOpenAnother}>
                  <Sparkles size={16} /> {nextPackLabel}
                </button>
                <button type="button" className="pk-btn" onClick={finish}>
                  <Check size={16} /> Zavrieť
                </button>
              </>
            ) : (
              <>
                {onOpenAnother ? (
                  <button type="button" className="pk-btn" disabled={!canOpenAnother} onClick={onOpenAnother}>
                    <RotateCw size={15} /> Otvoriť ďalší
                    <img className="pk-btn-tok" src={TOKEN.src} alt="" />
                    {pack.price}
                  </button>
                ) : null}
                <button ref={primaryRef} type="button" className="pk-btn is-primary" onClick={finish}>
                  <Check size={16} /> Zavrieť
                </button>
              </>
            )}
          </>
        )}
      </footer>

      {confirmDismantle && bp ? (
        <DismantleConfirmModal
          symbolId={bp.id}
          targetStage={
            bp.unlockStage
              ? {
                  nextRank: bp.unlockStage,
                  label: PRO_RANK_NAMES[bp.unlockStage],
                  shortLabel: PRO_RANK_SHORT[bp.unlockStage],
                }
              : null
          }
          canProNow={Boolean(proCheck?.ok)}
          onCancel={() => setConfirmDismantle(false)}
          onConfirm={convert}
        />
      ) : null}

      <p className="pk-sr" role="status" aria-live="polite">
        {announce}
      </p>
    </div>
  );
}

function revealCardTheme(item: RevealItem, packTier: TierDef): { tierIndex: number; pro: number } {
  if (item.kind === "manager") return { tierIndex: managerVersion(item.id)?.tierIndex ?? packTier.index, pro: 0 };
  if (item.kind === "blueprint") return { tierIndex: symbolDef(item.id)?.tierIndex ?? packTier.index, pro: item.unlockStage ?? 0 };
  const rarity = ["najčastejší", "častý", "stredný", "vzácny", "najvzácnejší"].indexOf(DECK_PARTS[item.id].rarity);
  return { tierIndex: [0, 1, 4, 6, 8][Math.max(0, rarity)]!, pro: 0 };
}

function SoloCardFace({ item, packTier, isHigh }: { item: RevealItem; packTier: TierDef; isHigh: boolean }) {
  const m = itemMeta(item, packTier);
  const theme = revealCardTheme(item, packTier);
  const stats = cardStats(item, packTier).filter((r) => r.label !== "TIER" && !(item.kind === "part" && r.label === "VZÁCNOSŤ")).slice(-3);
  return (
    <PackCardFrame className={(isHigh ? " is-high" : "") + (isHigh && item.kind === "manager" ? " is-manager" : "")} tierIndex={theme.tierIndex} pro={theme.pro}>
      <div className="pk-solo-head">
        <span className="pk-solo-tier">{m.tierLabel}</span>
        {!isHigh ? <span className="pk-solo-qty">{m.qty}</span> : null}
      </div>
      <div className="pk-solo-art">
        <img
          src={m.img}
          alt=""
          draggable={false}
          onError={
            item.kind === "manager"
              ? (e) => {
                  const fallback = managerVersion(item.id)?.fallbackArt;
                  if (fallback && e.currentTarget.getAttribute("src") !== fallback) e.currentTarget.src = fallback;
                }
              : undefined
          }
        />
      </div>
      <div className="pk-solo-foot">
        <span className="pk-solo-name">{m.name}</span>
        <span className="pk-solo-sub">{m.sub}</span>
        <div className="pc-pack-stats" data-kind={item.kind} style={{ gridTemplateColumns: "repeat(" + stats.length + ", minmax(0, 1fr))" }}>
          {stats.map((r) => (
            <span className="pc-pack-stat" key={r.label} title={r.label + ": " + r.value}>
              <em>{r.label}</em>
              <b>{r.value}</b>
            </span>
          ))}
        </div>
      </div>
    </PackCardFrame>
  );
}

function PackFace({ pack, cls, hidden }: { tier: TierDef; pack: PackDef; cls: string; hidden?: boolean }) {
  return (
    <span className={"pk-face is-med " + cls} style={{ ["--pack-mask" as string]: "url(" + pack.packSrc + ")" } as CSSProperties} aria-hidden={hidden ? "true" : undefined}>
      <img className="pk-med-img" src={pack.packSrc} alt={hidden ? "" : pack.medicine} decoding="sync" draggable={false} />
      <i className="pk-foil-pearl" aria-hidden="true" />
      <i className="pk-holo pk-foil-sheen" aria-hidden="true" />
      <i className="pk-sheen" aria-hidden="true" />
      <span className="pk-tearlbl">
        <ArrowRight size={11} /> TRHAJ
      </span>
    </span>
  );
}

function Sparks({ color, burstN, quality = "high" }: { color: string; burstN: number; quality?: GfxLevel }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const burstRef = useRef(burstN);
  burstRef.current = burstN;

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const med = quality === "medium";
    const dpr = med ? 1 : Math.min(2, window.devicePixelRatio || 1);
    let w = 0;
    let h = 0;
    const fit = () => {
      w = canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
      h = canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    };
    fit();
    window.addEventListener("resize", fit);
    type P = { x: number; y: number; vx: number; vy: number; life: number; size: number };
    const bits: P[] = [];
    const spawn = (n: number, explode: boolean) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = explode ? 3 + Math.random() * 8 : 0.3 + Math.random() * 0.9;
        bits.push({
          x: w / 2 + (explode ? 0 : (Math.random() - 0.5) * w * 0.6),
          y: h * (explode ? 0.48 : 0.5 + (Math.random() - 0.5) * 0.5),
          vx: Math.cos(a) * sp * dpr,
          vy: Math.sin(a) * sp * dpr - (explode ? 1.5 * dpr : 0.4 * dpr),
          life: explode ? 1 : 0.5 + Math.random() * 0.5,
          size: (explode ? 1.6 + Math.random() * 3 : 0.8 + Math.random() * 1.2) * dpr,
        });
      }
    };
    spawn(med ? 10 : 22, false);
    let last = burstRef.current;
    let lastT = 0;
    let raf = 0;
    const tick = (t: number) => {
      if (med && t - lastT < 32) {
        raf = requestAnimationFrame(tick);
        return;
      }
      lastT = t;
      if (burstRef.current !== last) {
        last = burstRef.current;
        spawn(med ? 35 : 80, true);
      }
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = color;
      for (let i = bits.length - 1; i >= 0; i--) {
        const p = bits[i]!;
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.1 * dpr;
        p.life -= 0.016;
        if (p.life <= 0) {
          bits.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (bits.length < 16) spawn(4, false);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", fit);
    };
  }, [color, quality]);

  return <canvas ref={ref} className="pk-sparks" aria-hidden="true" />;
}
