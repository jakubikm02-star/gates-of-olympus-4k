import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { DECK_PARTS, TOKEN, type PartId } from "@/lib/slot/deck";
import { railDropIds, railLayout, railSlots, railTotals, type RailDrop } from "@/lib/slot/kontra-rail";
import { playEvent, playCollect, playSoftHit, playZboxSlam } from "@/lib/slot/audio";
import { getGfxLevel, subscribeGfx } from "@/lib/slot/gfx-quality";
import { partColor } from "./deck-part-color";
import { centerBar } from "@/lib/slot/bet-ticket";
import "./kontra-rail.css";

const TOKEN_COLOR = "#ff4d6d";
const FALL_MS = 560;
const SETTLE_MS = 420;
const SWEEP_MS = 900;

const srcOf = (id: PartId | "token") => (id === "token" ? TOKEN.src : DECK_PARTS[id].src);
const nameOf = (id: PartId | "token") => (id === "token" ? TOKEN.name : DECK_PARTS[id].name);
const colorOf = (id: PartId | "token") => (id === "token" ? TOKEN_COLOR : partColor(id));

function trunkTarget(): { x: number; y: number } {
  const el = document.querySelector<HTMLElement>("[data-deck-trunk]");
  const r = el?.getBoundingClientRect();
  if (el && r && r.width > 0 && r.height > 0) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  return { x: window.innerWidth - 28, y: 28 };
}

type Fx = { key: number; x: number; rare: boolean; label: string };

export interface ShelfTicketProgress {
  /** 0..100 */
  pct: number;
  floor?: string;
  paused?: boolean;
  label?: string;
  /** BURZA tikety (POISTKA, TUTOVKA, ÚROKOVÁ SADZBA): stredový bar, pos/mark −1 … 1 z betMeter. */
  bet?: { pos: number; mark: number; trend: -1 | 0 | 1; mode: string };
}

/**
 * ULT-36 · spodný rám automatu ako kovová polica na Kontraband.
 * ULT-68 · pri aktívnom tikete sa v polici otvorí vypracované vnútro s tekutým progress barom;
 * bez tiketu ostáva len čistá kovová polica.
 */
export function KontraRail({
  active,
  drops,
  sweep,
  onSweepDone,
  reduced,
  ticketProgress,
}: {
  active: boolean;
  drops: RailDrop[];
  sweep: { key: number; drops: RailDrop[] } | null;
  onSweepDone: () => void;
  reduced: boolean;
  ticketProgress?: ShelfTicketProgress | null;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const seen = useRef<Set<number> | null>(null);
  const [falling, setFalling] = useState<{ key: number; ids: (PartId | "token")[]; slot: number } | null>(null);
  const [fx, setFx] = useState<Fx | null>(null);
  const [landedKey, setLandedKey] = useState(0);
  const [maxVisible, setMaxVisible] = useState(7);
  const [sweepView, setSweepView] = useState<{ key: number; drops: RailDrop[]; tx: number; ty: number } | null>(null);
  const gfxLevel = useSyncExternalStore(subscribeGfx, getGfxLevel, () => "high");

  // Koľko slotov sa zmestí na policu.
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.getBoundingClientRect().width;
      const slot = w < 520 ? 56 : w < 900 ? 62 : 70;
      setMaxVisible(Math.max(3, Math.floor((w * 0.86) / slot)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Nové dropy → pád.
  useEffect(() => {
    const keys = drops.map((d) => d.key);
    if (seen.current === null) {
      seen.current = new Set(keys);
      return;
    }
    const fresh = drops.filter((d) => !seen.current!.has(d.key));
    for (const k of keys) seen.current.add(k);
    if (!fresh.length) return;
    const ids: (PartId | "token")[] = [];
    for (const d of fresh) ids.push(...railDropIds(d));
    if (!ids.length) return;
    const key = fresh[fresh.length - 1].key;
    const rare = ids.some((id) => id === "token" || id === "zlaty_rj45" || id === "pervitin");
    const slotsNow = railSlots(drops);
    const slot = Math.min(maxVisible - 1, Math.max(0, slotsNow.length - 1));
    if (reduced) {
      setLandedKey((k) => k + 1);
      playEvent("ev_kontra_drop", () => playSoftHit());
      return;
    }
    setFalling({ key, ids, slot });
    const tImpact = window.setTimeout(() => {
      const x = 14 + (slot / Math.max(1, maxVisible - 1)) * 72;
      const counts = new Map<PartId | "token", number>();
      for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
      const label = [...counts.entries()].map(([id, n]) => `${nameOf(id)} +${n}`).join(" · ");
      setFx({ key, x, rare, label });
      setLandedKey((k) => k + 1);
      if (rare) playEvent("ev_kontra_rare", () => playZboxSlam());
      else playEvent("ev_kontra_drop", () => playSoftHit());
    }, FALL_MS);
    const tClear = window.setTimeout(() => {
      setFalling((cur) => (cur?.key === key ? null : cur));
      setFx((cur) => (cur?.key === key ? null : cur));
    }, FALL_MS + SETTLE_MS);
    return () => {
      window.clearTimeout(tImpact);
      window.clearTimeout(tClear);
    };
  }, [drops, maxVisible, reduced]);

  // Koniec 4KA TV → všetko naraz vyletí do kufra.
  useEffect(() => {
    if (!sweep) return;
    const el = rootRef.current;
    const r = el?.getBoundingClientRect();
    const t = trunkTarget();
    const cx = r ? r.left + r.width / 2 : window.innerWidth / 2;
    const cy = r ? r.bottom - 10 : window.innerHeight / 2;
    setSweepView({ key: sweep.key, drops: sweep.drops, tx: t.x - cx, ty: t.y - cy });
    playEvent("ev_kontra_sweep", () => playCollect());
    const trunk = document.querySelector<HTMLElement>("[data-deck-trunk]");
    const tHit = window.setTimeout(() => {
      trunk?.classList.add("is-trunk-hit");
      window.setTimeout(() => trunk?.classList.remove("is-trunk-hit"), 700);
    }, reduced ? 200 : SWEEP_MS - 120);
    const tEnd = window.setTimeout(() => {
      setSweepView(null);
      seen.current = new Set();
      onSweepDone();
    }, reduced ? 1800 : SWEEP_MS + 1500);
    return () => {
      window.clearTimeout(tHit);
      window.clearTimeout(tEnd);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sweep?.key]);

  const slots = railSlots(drops);
  const { shown, overflow } = railLayout(slots, maxVisible);
  const total = railTotals(drops).n;
  const sweepSlots = sweepView ? railLayout(railSlots(sweepView.drops), maxVisible) : null;
  const sweepTotal = sweepView ? railTotals(sweepView.drops).n : 0;
  const live = active || drops.length > 0;
  const hasTicket = ticketProgress != null;
  const pct = hasTicket ? Math.max(0, Math.min(100, ticketProgress.pct)) : 0;
  const liquidTone = !hasTicket
    ? ""
    : ticketProgress.paused
      ? " is-paused"
      : pct >= 85 || ticketProgress.floor === "draha"
        ? " is-gold"
        : " is-cyan";

  const ariaLabel = hasTicket
    ? ticketProgress.label
      ? "Priebeh tiketu: " + ticketProgress.label + " (" + pct + " %)"
      : "Priebeh tiketu: " + pct + " %"
    : undefined;

  return (
    <div
      ref={rootRef}
      className={
        "kr" +
        (live ? " is-live" : "") +
        (hasTicket ? " has-ticket" : "") +
        (reduced ? " is-reduced" : "") +
        (fx ? " is-hit" : "") +
        (sweepView ? " is-sweep" : "")
      }
      data-gfx={gfxLevel}
      aria-hidden={!live && !sweepView && !hasTicket}
    >
      <div className="kr-shelf">
        <i className="kr-top" />
        <i className="kr-face" />
        {hasTicket && ticketProgress.bet ? (
          (() => {
            const cb = centerBar(ticketProgress.bet.pos, ticketProgress.bet.mark);
            return (
              <div
                className={"kr-liquid-well kr-center is-" + cb.side + " trend-" + ticketProgress.bet.trend + (ticketProgress.paused ? " is-paused-c" : "")}
                role="meter"
                aria-valuemin={-100}
                aria-valuemax={100}
                aria-valuenow={Math.round(ticketProgress.bet.pos * 100)}
                aria-label={ariaLabel}
              >
                <span className="kr-c-zone kr-c-bad" aria-hidden="true" />
                <span className="kr-c-zone kr-c-good" aria-hidden="true" />
                <span className="kr-c-fill" style={{ "--kr-l": cb.left + "%", "--kr-w": cb.width + "%" } as CSSProperties} aria-hidden="true" />
                <i className="kr-c-zero" aria-hidden="true" />
                <i className={"kr-c-flag is-" + ticketProgress.bet.mode} style={{ left: cb.mark + "%" }} aria-hidden="true" />
                <i className="kr-c-needle" style={{ left: cb.needle + "%" }} aria-hidden="true" />
                <span className="kr-liquid-glass" aria-hidden="true" />
              </div>
            );
          })()
        ) : hasTicket ? (
          <div
            className={"kr-liquid-well" + liquidTone + (pct > 0 ? " has-fill" : "") + (pct >= 100 ? " is-full" : "")}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            aria-label={ariaLabel}
          >
            <span className="kr-liquid-ticks" aria-hidden="true" />
            <span className="kr-liquid-fill" style={{ "--kr-pct": pct + "%" } as CSSProperties}>
              <i className="kr-liquid-sheen" aria-hidden="true" />
              <i className="kr-liquid-meniscus" aria-hidden="true" />
            </span>
            <span className="kr-liquid-glass" aria-hidden="true" />
          </div>
        ) : null}
        <i className="kr-bolt kr-bolt-l" />
        <i className="kr-bolt kr-bolt-r" />
        {live ? (
          <span className="kr-tag" aria-hidden="true">
            KONTRABAND{total > 0 ? <b> ×{total}</b> : null}
          </span>
        ) : null}
      </div>
      {live && shown.length ? (
        <div className="kr-items" role="status" aria-live="polite" aria-label={"Kontraband na ráme: " + shown.map((s) => nameOf(s.id) + " ×" + s.n).join(", ")}>
          {shown.map((s, i) => (
            <span
              key={s.id + "-" + (i === shown.length - 1 ? landedKey : 0)}
              className={"kr-item" + (!reduced && landedKey ? " is-landed" : "")}
              style={{ "--rar": colorOf(s.id), "--k": i } as CSSProperties}
            >
              <img src={srcOf(s.id)} alt="" draggable={false} />
              {s.n > 1 ? <b className="kr-n">×{s.n}</b> : null}
            </span>
          ))}
          {overflow > 0 ? <span className="kr-more">+{overflow}</span> : null}
        </div>
      ) : null}
      {falling ? (
        <div className="kr-fall" aria-hidden="true">
          {falling.ids.map((id, i) => (
            <span key={i} className="kr-falling" style={{ "--rar": colorOf(id), "--i": i, "--fall": FALL_MS + "ms" } as CSSProperties}>
              <img className="kr-trail kr-trail-2" src={srcOf(id)} alt="" draggable={false} />
              <img className="kr-trail kr-trail-1" src={srcOf(id)} alt="" draggable={false} />
              <img src={srcOf(id)} alt="" draggable={false} />
            </span>
          ))}
        </div>
      ) : null}
      {fx ? (
        <div key={fx.key} className={"kr-impact" + (fx.rare ? " is-rare" : "")} aria-hidden="true">
          <i className="kr-flash" />
          <span className="kr-drop-toast">{fx.label}</span>
          <i className="kr-dust kr-dust-l" />
          <i className="kr-dust kr-dust-r" />
          <i className="kr-ring" />
          <i className="kr-dust kr-dust-c" />
          {Array.from({ length: 16 }, (_, i) => (
            <b key={i} className={"kr-spark" + (i % 2 ? " is-sm" : "")} style={{ "--a": (-170 + i * 21.5) + "deg", "--d": (30 + (i % 4) * 14) + "px" } as CSSProperties} />
          ))}
        </div>
      ) : null}
      {sweepView && sweepSlots ? (
        <div key={sweepView.key} className="kr-sweep" style={{ "--tx": sweepView.tx + "px", "--ty": sweepView.ty + "px" } as CSSProperties} role="status" aria-live="polite">
          <div className="kr-sweep-items" aria-hidden="true">
            {sweepSlots.shown.map((s, i) => (
              <span key={s.id} className="kr-item kr-fly" style={{ "--rar": colorOf(s.id), "--k": i } as CSSProperties}>
                <img src={srcOf(s.id)} alt="" draggable={false} />
                {s.n > 1 ? <b className="kr-n">×{s.n}</b> : null}
              </span>
            ))}
          </div>
          <div className="kr-summary">
            <small>KONTRABAND Z RÁMU</small>
            <strong>×{sweepTotal} DO KUFRA</strong>
            <span className="kr-summary-row">
              {railSlots(sweepView.drops).map((s) => (
                <span key={s.id} className="kr-sum" style={{ "--rar": colorOf(s.id) } as CSSProperties}>
                  <img src={srcOf(s.id)} alt="" draggable={false} />
                  <em>{nameOf(s.id)}</em>
                  <b>×{s.n}</b>
                </span>
              ))}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
