import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { playKontrolaGlass, playKontrolaSlam } from "@/lib/slot/audio";
import "./kontrola-pov.css";

export type KontrolaPovPhase = "approach" | "windup" | "slam" | "handoff";

const POV_FRAMES: Record<KontrolaPovPhase, string> = {
  approach: "/kontrola-pov/01-approach.webp",
  windup: "/kontrola-pov/02-windup.webp",
  slam: "/kontrola-pov/03-slam.webp",
  handoff: "/kontrola-pov/04-handoff.webp",
};

const POV_FRAME_LIST = [
  POV_FRAMES.approach,
  POV_FRAMES.windup,
  POV_FRAMES.slam,
  POV_FRAMES.handoff,
] as const;

interface Shard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  size: number;
  pts: [number, number][];
  alpha: number;
  glint: number;
  delay: number;
}

function makeShards(w: number, h: number): Shard[] {
  const cx = w * 0.44;
  const cy = h * 0.48;
  const count = 38;
  const out: Shard[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
    const speed = 260 + Math.random() * 780;
    const len = 12 + Math.random() * 34;
    const wid = len * (0.26 + Math.random() * 0.24);
    const pts: [number, number][] = [
      [-len * 0.55, 0],
      [-len * 0.08, -wid],
      [len * 0.6, (Math.random() - 0.5) * wid * 0.4],
      [len * 0.06, wid * 0.85],
    ];
    out.push({
      x: cx + (Math.random() - 0.5) * w * 0.12,
      y: cy + (Math.random() - 0.5) * h * 0.12,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 120 - Math.random() * 140,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 14,
      size: len,
      pts,
      alpha: 0.92,
      glint: Math.random(),
      delay: Math.random() * 0.04,
    });
  }
  return out;
}

interface KontrolaPovSceneProps {
  onOffered: () => void;
  onPhaseChange?: (phase: KontrolaPovPhase) => void;
  /** Lístok v ruke PAAS kontrolóra (KontrolaTicket); vykreslí sa vnútri kamery, takže sleduje jej pohyb. */
  ticket?: (phase: KontrolaPovPhase) => ReactNode;
}

export function KontrolaPovScene({ onOffered, onPhaseChange, ticket }: KontrolaPovSceneProps) {
  const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [phase, setPhase] = useState<KontrolaPovPhase>(reduced ? "handoff" : "approach");
  const [flashOn, setFlashOn] = useState(false);
  const offeredRef = useRef(onOffered);
  offeredRef.current = onOffered;
  const phaseChangeRef = useRef(onPhaseChange);
  phaseChangeRef.current = onPhaseChange;
  const offeredCalledRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const fireOffered = useCallback(() => {
    if (offeredCalledRef.current) return;
    offeredCalledRef.current = true;
    offeredRef.current();
  }, []);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  }, []);

  const stopCanvas = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const c = canvasRef.current;
    if (c) {
      const ctx = c.getContext("2d");
      ctx?.clearRect(0, 0, c.width, c.height);
    }
  }, []);

  const launchGlassBurst = useCallback(() => {
    const c = canvasRef.current;
    if (!c) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = c.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width));
    const h = Math.max(240, Math.round(rect.height));
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const shards = makeShards(w, h);
    const start = performance.now();
    let prev = start;

    const tick = (now: number) => {
      const elapsed = (now - start) / 1000;
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;

      ctx.clearRect(0, 0, w, h);

      // Brief radial spiderweb crack flash on first 0.22s
      if (elapsed < 0.22) {
        const crackAlpha = (1 - elapsed / 0.22) * 0.85;
        const cx = w * 0.44;
        const cy = h * 0.48;
        ctx.save();
        ctx.strokeStyle = `rgba(255, 250, 235, ${crackAlpha.toFixed(3)})`;
        ctx.lineWidth = 2.2;
        for (let r = 0; r < 14; r++) {
          const a = (r / 14) * Math.PI * 2 + 0.17;
          const len = Math.min(w, h) * (0.28 + (r % 3) * 0.12);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a) * len * 0.45, cy + Math.sin(a) * len * 0.45);
          ctx.lineTo(cx + Math.cos(a + 0.08) * len, cy + Math.sin(a + 0.08) * len);
          ctx.stroke();
        }
        ctx.restore();
      }

      let alive = false;
      for (const s of shards) {
        if (elapsed < s.delay) {
          alive = true;
          continue;
        }
        s.vy += 1280 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.rot += s.vrot * dt;
        if (elapsed > 0.72) s.alpha = Math.max(0, s.alpha - dt * 1.9);
        if (s.alpha <= 0.01 || s.y > h + 90) continue;
        alive = true;

        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.rot);
        ctx.globalAlpha = s.alpha;

        ctx.beginPath();
        ctx.moveTo(s.pts[0][0], s.pts[0][1]);
        for (let p = 1; p < s.pts.length; p++) ctx.lineTo(s.pts[p][0], s.pts[p][1]);
        ctx.closePath();

        const shimmer = 0.55 + 0.45 * Math.sin(elapsed * 22 + s.glint * 10);
        ctx.fillStyle = `rgba(220, 244, 255, ${(0.18 + shimmer * 0.28).toFixed(3)})`;
        ctx.fill();

        ctx.lineWidth = 1.4;
        ctx.strokeStyle = "#0b1118";
        ctx.stroke();

        ctx.lineWidth = 1.25;
        ctx.strokeStyle = `rgba(255, 255, 255, ${(0.65 + shimmer * 0.35).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(s.pts[0][0], s.pts[0][1]);
        ctx.lineTo(s.pts[1][0], s.pts[1][1]);
        ctx.stroke();

        ctx.restore();
      }

      if (alive && elapsed < 1.5) {
        rafRef.current = window.requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, w, h);
        rafRef.current = null;
      }
    };

    rafRef.current = window.requestAnimationFrame(tick);
  }, []);

  const skipToHandoff = useCallback(() => {
    clearTimers();
    stopCanvas();
    setFlashOn(false);
    setPhase("handoff");
    fireOffered();
  }, [clearTimers, stopCanvas, fireOffered]);

  useEffect(() => {
    phaseChangeRef.current?.(phase);
  }, [phase]);

  useEffect(() => {
    // Lazy preload all 4 keyframes when the reward screen mounts
    for (const src of [...POV_FRAME_LIST, "/kontrola-pov/01-grip.webp", "/kontrola-pov/02-grip.webp", "/kontrola-pov/03-grip.webp", "/kontrola-pov/04-grip.webp"]) {
      const im = new Image();
      im.decoding = "async";
      im.src = src;
    }

    if (reduced) {
      setPhase("handoff");
      fireOffered();
      return;
    }

    const t1 = window.setTimeout(() => {
      setPhase("windup");
    }, 520);

    const t2 = window.setTimeout(() => {
      setPhase("slam");
      setFlashOn(true);
      playKontrolaSlam();
      launchGlassBurst();
    }, 920);

    const t2b = window.setTimeout(() => {
      playKontrolaGlass();
    }, 955);

    const t2c = window.setTimeout(() => {
      setFlashOn(false);
    }, 1090);

    const t3 = window.setTimeout(() => {
      setPhase("handoff");
      fireOffered();
    }, 1580);

    timersRef.current = [t1, t2, t2b, t2c, t3];

    return () => {
      clearTimers();
      stopCanvas();
    };
  }, [reduced, fireOffered, launchGlassBurst, clearTimers, stopCanvas]);

  const canSkip = phase !== "handoff";

  return (
    <div
      className={`pk-pov-stage is-${phase}${flashOn ? " is-flash" : ""}${reduced ? " is-reduced" : ""}`}
      data-pov-phase={phase}
      onClick={canSkip ? skipToHandoff : undefined}
      role={canSkip ? "button" : undefined}
      tabIndex={canSkip ? 0 : undefined}
      aria-label={canSkip ? "PAAS kontrolór rozbíja okno vodiča — ťukni pre preskočenie" : "PAAS kontrolór podáva pokutu cez rozbité okno vodiča"}
      onKeyDown={
        canSkip
          ? (e) => {
              if (e.key === "Enter" || e.key === " " || e.key === "Escape") {
                e.preventDefault();
                skipToHandoff();
              }
            }
          : undefined
      }
    >
      <div className="pk-pov-cam">
        {ticket ? (
          <img src={POV_FRAMES[phase]} alt="" aria-hidden="true" className="pk-pov-backdrop" />
        ) : null}
        {POV_FRAME_LIST.map((src, idx) => {
          const k: KontrolaPovPhase =
            idx === 0 ? "approach" : idx === 1 ? "windup" : idx === 2 ? "slam" : "handoff";
          const active = phase === k;
          return (
            <img
              key={k}
              src={src}
              alt={active ? "PAAS kontrolór pri okne vodiča vľavo" : ""}
              aria-hidden={!active}
              decoding="sync"
              loading="eager"
              className={`pk-pov-img is-frame-${k}${active ? " is-active" : ""}`}
            />
          );
        })}
        {ticket ? ticket(phase) : null}
      </div>

      {/* Anime radial speedlines on windup & slam */}
      {!reduced && (phase === "windup" || phase === "slam") && (
        <svg className="pk-pov-speedlines" viewBox="0 0 1280 720" preserveAspectRatio="none" aria-hidden="true">
          <g stroke="currentColor" strokeLinecap="round" fill="none">
            {Array.from({ length: 28 }, (_, i) => {
              const a = (i / 28) * Math.PI * 2;
              const cx = 560;
              const cy = 345;
              const r1 = 220 + (i % 3) * 45;
              const r2 = 820;
              return (
                <line
                  key={i}
                  x1={Math.round(cx + Math.cos(a) * r1)}
                  y1={Math.round(cy + Math.sin(a) * r1)}
                  x2={Math.round(cx + Math.cos(a) * r2)}
                  y2={Math.round(cy + Math.sin(a) * r2)}
                  strokeWidth={i % 2 === 0 ? 4 : 2}
                  opacity={i % 3 === 0 ? 0.72 : 0.42}
                />
              );
            })}
          </g>
        </svg>
      )}

      {/* High-contrast anime impact flash */}
      <div className={`pk-pov-flash${flashOn ? " is-on" : ""}`} aria-hidden="true" />

      {/* Real-time cel-shaded glass shatter shards */}
      <canvas ref={canvasRef} className="pk-pov-shards" aria-hidden="true" />

      {/* Subtle anime vignette for crisp UI legibility */}
      <div className="pk-pov-vignette" aria-hidden="true" />

      {canSkip && (
        <span className="pk-pov-skip" aria-hidden="true">
          Ťukni pre preskočenie
        </span>
      )}
    </div>
  );
}
