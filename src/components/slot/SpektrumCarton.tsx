import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { COLORS, type SpectrumHud, type SpectrumMark } from "@/lib/slot/spectrum";
import { SPEK_RING, SPEK_WEATHER, spekCanSrc } from "@/lib/slot/spektrum-art";
import { COLOR_SHORT, spektrumSummary, timerChips, type LastCombo } from "@/lib/slot/spektrum-summary";
import { cashbackLabel } from "@/lib/slot/cashback";
import { canSideArrow } from "@/lib/slot/spektrum-side";

/** VERNOSŤ: its can wears the stored Cashback multiplier. */
const VERNOST_ID = 6;
import "./spektrum-carton.css";

/** The spiked colour ring: base, lit segments (opacity = spins left), centre gem, weather icon. */
function Ring({ hud }: { hud: SpectrumHud }) {
  return (
    <span className="spec-ring spk-ring" aria-hidden="true">
      <img src={SPEK_RING.base} alt="" decoding="async" loading="lazy" draggable={false} />
      {COLORS.map((c, i) => {
        const left = hud.lit[i] ?? 0;
        return left > 0 ? (
          <img key={c.id} src={SPEK_RING.segs[i]} alt="" decoding="async" draggable={false} style={{ opacity: 0.4 + 0.6 * (left / 12) }} />
        ) : null;
      })}
      <img src={SPEK_RING.center} alt="" decoding="async" loading="lazy" draggable={false} />
      <img className="spk-weather" src={SPEK_WEATHER[hud.weather] ?? SPEK_WEATHER[1]} alt="" width={13} height={13} decoding="async" loading="lazy" draggable={false} />
    </span>
  );
}

/**
 * PARKVOLT multipack carton with today's three colour cans. Portrait: under the rank / SUCHO
 * (TIKET BEŽÍ) chips. Landscape: under the QUICK / TURBO / TIKETY / VERSUS grid in the left panel
 * (the slot under TIKET BEŽÍ there belongs to the ticket card). Always absolute: it takes no layout
 * space, so the reels keep their size and nothing moves when a ticket starts or ends.
 * Tapping it opens the short "Dnes v automate" popover (portal on <body>, tap outside closes).
 */
export function SpektrumCarton({
  hud,
  mark,
  tip,
  last = null,
  where,
  hideMirror = false,
}: {
  hud: SpectrumHud;
  mark: SpectrumMark | null;
  tip: string | null;
  /** Plain-Slovak summary of the last combo, kept in the popover. */
  last?: LastCombo | null;
  /** "head": portrait, under the rank chips. "side": landscape, under QUICK / TURBO / TIKETY / VERSUS. CSS shows one. */
  where: "head" | "side";
  /** True during Cashback bonus (Kontrola / Ž-BOX / Koleso / ModeStrip): hides ZRKADLO glow & closes popover. */
  hideMirror?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number; width: number; maxH: number } | null>(null);

  const place = useCallback(() => {
    const el = btn.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(290, vw - 16);
    const left = Math.min(Math.max(8, r.left), vw - width - 8);
    const below = vh - r.bottom - 14;
    const above = r.top - 14;
    // Below the carton (portrait); above it when the carton sits low (landscape left panel).
    if (below >= 220 || below >= above) setPos({ top: r.bottom + 6, left, width, maxH: Math.max(120, below) });
    else setPos({ bottom: vh - r.top + 6, left, width, maxH: above });
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (t && (pop.current?.contains(t) || btn.current?.contains(t))) return;
      setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key);
      window.removeEventListener("resize", place);
    };
  }, [open, place]);

  useEffect(() => {
    if (!hud.on || hideMirror) setOpen(false);
  }, [hud.on, hideMirror]);

  if (!hud.on) return null;
  const sum = open && !hideMirror ? spektrumSummary(hud, last) : null;
  const chips = hideMirror ? timerChips(hud).filter((c) => c.key !== "mirror") : timerChips(hud);
  return (
    <div className={`spk-wrap is-${where}${hideMirror ? " is-cashback-open" : ""}`}>
      <button
        ref={btn}
        type="button"
        className={`spk-carton${open ? " is-open" : ""}`}
        aria-expanded={open}
        aria-label="Parkvolt spektrum: čo je dnes v automate"
        onClick={() => setOpen((v) => !v)}
      >
        <Ring hud={hud} />
        <span className="spk-box">
          <span className="spk-back" aria-hidden="true" />
          <span className="spk-cans">
            {hud.roles.map((r) => {
              const left = hud.lit[r.id] ?? 0;
              const src = spekCanSrc(r.id);
              const arrow = canSideArrow(left, hud.side?.[r.id], hud.echo?.includes(r.id) ?? false);
              return (
                <span key={r.role} className={`spk-slot${left > 0 ? " is-lit" : ""}${arrow ? ` has-side is-${arrow.side}` : ""}`} style={{ ["--spk-hex" as string]: r.hex }}>
                  <span className="spk-can">
                    {src ? <img src={src} alt="" width={14} height={28} decoding="async" loading="lazy" draggable={false} /> : null}
                    {arrow ? (
                      <span className={`spk-side is-${arrow.tone}`} role="img" aria-label={`${COLOR_SHORT[r.id] ?? r.name}: ${arrow.label}`} title={`${COLOR_SHORT[r.id] ?? r.name}: ${arrow.label}`}>
                        <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                          <circle cx="10" cy="10" r="9" className="spk-side-bg" />
                          {arrow.dir === "up" ? (
                            <path d="M10 3.6 15.6 9.6h-3.3v6.6H7.7V9.6H4.4z" className="spk-side-arrow" />
                          ) : (
                            <path d="M10 16.4 4.4 10.4h3.3V3.8h4.6v6.6h3.3z" className="spk-side-arrow" />
                          )}
                        </svg>
                      </span>
                    ) : null}
                  </span>
                  {r.id === VERNOST_ID && hud.cashback > 0 ? (
                    <span className="spk-cb" title="Cashback bonus: násobič na najbližší bonus">
                      {cashbackLabel(hud.cashback)}
                    </span>
                  ) : null}
                  <span className="spk-label">{COLOR_SHORT[r.id] ?? r.name}</span>
                  <span className="spk-left" title={left > 0 ? `${COLOR_SHORT[r.id] ?? r.name}: svieti ešte ${left} spinov` : "Farba teraz nesvieti"}>
                    {left > 0 ? `${left} sp` : "–"}
                  </span>
                </span>
              );
            })}
          </span>
          <span className="spk-front" aria-hidden="true" />
          <span className="spk-print" aria-hidden="true">
            PARKVOLT
          </span>
        </span>
      </button>
      {chips.length ? (
        <span className="spk-timers" role="list" aria-label="Aktívne odpočty a čakajúce efekty">
          {chips.map((c) => (
            <button key={c.key} type="button" role="listitem" className={`spk-timer is-${c.tone} k-${c.key}`} title={c.hint} onClick={() => setOpen(true)}>
              <span>{c.label}</span>
              {c.spins != null ? <b>ešte {c.spins} sp</b> : null}
              {c.sub ? <small className="spk-timer-sub">{c.sub}</small> : null}
            </button>
          ))}
        </span>
      ) : null}
      {mark?.label ? (
        <span className="spk-now" style={{ ["--spk-hex" as string]: mark.hex }}>
          {mark.label}
        </span>
      ) : null}
      {tip && !open ? <p className="spec-tip spk-tip">{tip}</p> : null}
      {sum && pos && typeof document !== "undefined"
        ? createPortal(
            <div ref={pop} className={`spk-pop${pos.bottom != null ? " is-up" : ""}`}
              role="dialog"
              aria-label={sum.title}
              style={{ top: pos.top, bottom: pos.bottom, left: pos.left, width: pos.width, maxHeight: pos.maxH }}>
              <header>
                <b>{sum.title}</b>
                <em>{sum.kicker}</em>
              </header>
              <ul>
                {sum.lines.map((l) => (
                  <li key={l.key}>
                    {l.hex ? <i style={{ background: l.hex }} aria-hidden="true" /> : <i className="is-plain" aria-hidden="true" />}
                    <span>
                      <strong>{l.lead}</strong> {l.text}
                      {l.good && l.bad ? (
                        <span className="spk-faces">
                          <span className="spk-face is-good">
                            <em>▲ DOBRÁ</em>
                            <b>{l.good.name}</b>
                            <small>{l.good.does}</small>
                          </span>
                          <span className="spk-face is-bad">
                            <em>▼ ZLÁ</em>
                            <b>{l.bad.name}</b>
                            <small>{l.bad.does}</small>
                          </span>
                        </span>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
              {sum.last ? (
                <section className={`spk-last ${sum.last.good ? "is-good" : "is-bad"}`}>
                  <strong>Posledné kombo: {sum.last.name}</strong>
                  <span>{sum.last.text}</span>
                </section>
              ) : null}
              <p>{sum.legend}</p>
              <p>{sum.foot}</p>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
