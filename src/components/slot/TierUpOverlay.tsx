import { useEffect, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { type TierDef } from "@/lib/slot/deck";
import { formatMoney } from "@/lib/slot/format";
import { TierEmblem } from "./TierEmblem";
import { eventSfx, playEvent, playCollect, playSoftHit, playThunder } from "@/lib/slot/audio";
import "./tier-up.css";

export interface TierUpEvent {
  fromTier: TierDef;
  toTier: TierDef;
  fromBet: number;
  toBet: number;
}

type Phase = "fill" | "reveal" | "bet";

function safe(fn: () => void) {
  try {
    fn();
  } catch {
    /* ignore audio errors */
  }
}

/**
 * Full-screen Tier-Up animácia inšpirovaná XpReward.tsx zo Zvrátených kariet:
 * 1) naplnenie baru, 2) prechod starý → nový 3D Blender tier emblém + zvuk, 3) animované navýšenie max stávky.
 */
export function TierUpOverlay({ event, onClose }: { event: TierUpEvent | null; onClose: () => void }) {
  const [phase, setPhase] = useState<Phase>("fill");
  const [barFill, setBarFill] = useState(18);
  const [shownBet, setShownBet] = useState(0);
  const [canClose, setCanClose] = useState(false);

  useEffect(() => {
    if (!event) return;
    const reduced =
      typeof window !== "undefined" &&
      (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
        document.documentElement.classList.contains("gfx-low"));

    if (reduced) {
      setPhase("bet");
      setBarFill(100);
      setShownBet(event.toBet);
      setCanClose(true);
      safe(eventSfx("ev_tier_bet", playCollect));
      return;
    }

    setPhase("fill");
    setBarFill(22);
    setShownBet(event.fromBet);
    setCanClose(false);
    safe(() => playEvent("ev_tier_charge", () => playSoftHit("riser")));

    const tFill = window.setTimeout(() => setBarFill(100), 60);
    const tReveal = window.setTimeout(() => {
      setPhase("reveal");
      safe(eventSfx("ev_tier_reveal", playThunder));
    }, 820);

    let raf = 0;
    const tBet = window.setTimeout(() => {
      setPhase("bet");
      safe(eventSfx("ev_tier_bet", playCollect));
      const start = performance.now();
      const dur = 720;
      const from = event.fromBet;
      const to = event.toBet;
      const step = (now: number) => {
        const p = Math.min(1, (now - start) / dur);
        const eased = 1 - (1 - p) ** 3;
        setShownBet(Math.round(from + (to - from) * eased));
        if (p < 1) {
          raf = requestAnimationFrame(step);
        } else {
          setShownBet(to);
          setCanClose(true);
        }
      };
      raf = requestAnimationFrame(step);
    }, 1780);

    return () => {
      window.clearTimeout(tFill);
      window.clearTimeout(tReveal);
      window.clearTimeout(tBet);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [event]);

  useEffect(() => {
    if (!event) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "Escape" || e.key === "Enter" || e.key === " ") && canClose) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [event, canClose, onClose]);

  if (!event || typeof document === "undefined") return null;

  const { fromTier, toTier, fromBet, toBet } = event;
  const style = {
    "--tu-from": fromTier.color,
    "--tu-to": toTier.color,
    "--tu-ink": toTier.ink,
  } as CSSProperties;

  const node = (
    <div
      className={"tu-backdrop is-" + phase}
      style={style}
      role="dialog"
      aria-modal="true"
      aria-label={"Postup na Tier " + toTier.name}
    >
      <div className="tu-burst" aria-hidden="true" />
      <div className="tu-card">
        <div className="tu-kicker">POSTUP PROFILU · TIER UP</div>

        <div className="tu-stage">
          <div className={"tu-emblem is-old" + (phase !== "fill" ? " is-out" : "")}>
            <TierEmblem tierIndex={fromTier.index} subTier={0} alt={fromTier.name} />
            <span>{fromTier.name}</span>
          </div>
          <div className="tu-arrow" aria-hidden="true">→</div>
          <div className={"tu-emblem is-new" + (phase !== "fill" ? " is-in" : "")}>
            <TierEmblem tierIndex={toTier.index} subTier={0} alt={toTier.name} />
            <strong>{toTier.name}</strong>
          </div>
        </div>

        <h2 className="tu-title">
          {phase === "fill" ? fromTier.name + " → " + toTier.name : toTier.name}
        </h2>

        <div className="tu-bar-wrap" aria-hidden="true">
          <div className="tu-bar-track">
            <i className="tu-bar-fill" style={{ width: barFill + "%" }} />
          </div>
          <div className="tu-bar-labels">
            <span>{fromTier.name}</span>
            <span>{barFill >= 100 ? "ODOMKNUTÉ!" : "NABÍJANIE…"}</span>
            <span>{toTier.name}</span>
          </div>
        </div>

        <div className={"tu-bet-box" + (phase === "bet" ? " is-show" : "")}>
          <span className="tu-bet-tag">MAX STÁVKA AUTOMATICKY NAVÝŠENÁ</span>
          <div className="tu-bet-row">
            <s>{formatMoney(fromBet)}</s>
            <span className="tu-bet-arr">→</span>
            <b>{formatMoney(shownBet)}</b>
          </div>
          <small>Aktívna stávka bola nastavená na {formatMoney(toBet)}. Manuálne si ju môžeš kedykoľvek znížiť.</small>
        </div>

        <button
          type="button"
          className="tu-cta"
          disabled={!canClose}
          onClick={onClose}
        >
          {canClose ? "Pokračovať" : "Odomykám tier…"}
        </button>
      </div>
    </div>
  );

  return createPortal(node, document.body);
}
