import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";
import { ArrowRight, Check, Layers, ScrollText, SkipForward, Sparkles } from "lucide-react";
import {
  DECK_PARTS,
  TOKEN,
  duplicateParts,
  symbolArt,
  symbolDef,
  type PackDef,
  type PartBag,
  type RevealItem,
  type TierDef,
} from "@/lib/slot/deck";
import { playClick, playCoin, playCollect, playSoftHit, playZboxOpen } from "@/lib/slot/audio";
import "./pack-premium.css";
import "./pack3d.css";
import { Pack3D, webglAvailable } from "./Pack3D";
import type { PackScenePhase } from "./pack3d/pack-scene";
import { PartChips } from "./DeckParts";
import { partColor } from "./deck-part-color";

/**
 * Otváranie balíčka (Zostava / CarPlay). Choreografia podľa Zvrátených myšlienok (PackCinema):
 * nabíjanie 1 s → výbuch 0,5 s → karty po jednej, trasenie a iskry v farbe tieru.
 * Dieliky sú vždy obrázkové symboly s ×N, nikdy text.
 */

const CHARGE_MS = 1000;
/** ULT-47: 3D balíček – krátke chytenie, roztrhnutie 0,15 s a výbuch; potom odhalenie nad starburstom. */
const CHARGE_3D_MS = 300;
const BURST_3D_MS = 760;

/** ULT-35: vzácne a najvzácnejšie kusy Kontrabandu dostanú pri odhalení vlastnú žiaru a zvuk. */
const RARE: ReadonlySet<string> = new Set(["vzácny", "najvzácnejší"]);
function rareCls(id: keyof typeof DECK_PARTS): string {
  const r = DECK_PARTS[id].rarity;
  return RARE.has(r) ? (r === "najvzácnejší" ? " is-rare is-ultra" : " is-rare") : "";
}
const BURST_MS = 520;
const FLIP_STAGGER_MS = 85;
const TEAR_Y = 17;

type Phase = "sealed" | "charge" | "burst" | "reveal";

function prefersReduced(): boolean {
  try {
    return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** Zvuk nikdy nesmie zhodiť animáciu (stíšené / nedostupné audio). */
function safe(fn: () => void): void {
  try {
    fn();
  } catch {
    /* ticho */
  }
}

/** Zúbkovaná roztrhnutá hrana (horná a spodná časť sáčku používajú rovnaký rez). */
const TEETH = 14;
const zig = Array.from({ length: TEETH + 1 }, (_, i) => ({ x: (i * 100) / TEETH, y: TEAR_Y + (i % 2 ? 1.7 : -1.7) }));
const CLIP_TOP = "polygon(0 0, 100% 0, " + [...zig].reverse().map((p) => p.x + "% " + p.y + "%").join(", ") + ")";
const CLIP_BODY = "polygon(" + zig.map((p) => p.x + "% " + p.y + "%").join(", ") + ", 100% 100%, 0 100%)";

interface Props {
  pack: PackDef;
  tier: TierDef;
  items: RevealItem[];
  /** Zmení duplicitný blueprint na dieliky; vráti ich, alebo null ak sa nepodarilo. */
  onConvert: (symbolId: string) => PartBag | null;
  onClose: () => void;
}

export function PackOpeningOverlay({ pack, tier, items, onConvert, onClose }: Props) {
  const reduced = useMemo(prefersReduced, []);
  const [phase, setPhase] = useState<Phase>(reduced ? "reveal" : "sealed");
  const [shown, setShown] = useState(reduced ? items.length : 0);
  const [all, setAll] = useState(false);
  const [stagFrom, setStagFrom] = useState(0);
  const [burstN, setBurstN] = useState(0);
  const [shake, setShake] = useState(false);
  const [converted, setConverted] = useState<PartBag | null>(null);
  const [gl, setGl] = useState<"off" | "loading" | "ready">(() => (reduced || !webglAvailable() ? "off" : "loading"));
  const [mode3d, setMode3d] = useState(false);
  const glRef = useRef(gl);
  glRef.current = gl;
  const stageRef = useRef<HTMLDivElement>(null);
  const phaseRef = useRef<Phase>(phase);
  const shownRef = useRef(shown);
  const timers = useRef<number[]>([]);
  const primaryRef = useRef<HTMLButtonElement>(null);
  phaseRef.current = phase;
  shownRef.current = shown;

  const parts = items.filter((i): i is Extract<RevealItem, { kind: "part" }> => i.kind === "part");
  const bp = items.find((i): i is Extract<RevealItem, { kind: "blueprint" }> => i.kind === "blueprint") ?? null;
  const bpDef = bp ? symbolDef(bp.id) : null;
  const bpIndex = bp ? items.length - 1 : -1;
  const done = phase === "reveal" && shown >= items.length;
  const preview = useMemo(() => (bp?.duplicate && bpDef ? duplicateParts(bpDef) : null), [bp, bpDef]);

  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);
  useEffect(() => {
    const list = timers.current;
    return () => list.forEach((t) => window.clearTimeout(t));
  }, []);

  const bump = useCallback(() => {
    setBurstN((n) => n + 1);
    setShake(true);
    later(() => setShake(false), 460);
  }, [later]);

  const rip = useCallback(() => {
    if (phaseRef.current !== "sealed") return;
    const is3d = glRef.current === "ready";
    if (is3d) setMode3d(true);
    const charge = is3d ? CHARGE_3D_MS : CHARGE_MS;
    const burst = is3d ? BURST_3D_MS : BURST_MS;
    phaseRef.current = "charge";
    setPhase("charge");
    safe(playClick);
    safe(() => playSoftHit("riser"));
    later(() => {
      phaseRef.current = "burst";
      setPhase("burst");
      // v 3D robí záblesk, trasenie a črepy samotná scéna
      if (!is3d) bump();
      safe(playZboxOpen);
    }, charge);
    later(() => {
      phaseRef.current = "reveal";
      setPhase("reveal");
    }, charge + burst);
  }, [bump, later]);

  const reveal = useCallback(
    (to: number, stagger: boolean) => {
      const from = shownRef.current;
      const target = Math.min(items.length, to);
      if (target <= from) return;
      shownRef.current = target;
      setAll(stagger);
      setStagFrom(from);
      setShown(target);
      safe(playCoin);
      if (items.slice(from, target).some((it) => it.kind === "part" && RARE.has(DECK_PARTS[it.id].rarity))) safe(() => playSoftHit("big"));
      if (bpIndex >= from && bpIndex < target) {
        later(() => {
          bump();
          safe(playCollect);
        }, stagger ? (bpIndex - from) * FLIP_STAGGER_MS + 260 : 200);
      }
    },
    [bpIndex, bump, items.length, later],
  );

  const next = useCallback(() => {
    if (phaseRef.current === "sealed") return rip();
    if (phaseRef.current === "reveal") reveal(shownRef.current + 1, false);
  }, [reveal, rip]);

  const revealAll = useCallback(() => reveal(items.length, true), [items.length, reveal]);

  const skip = useCallback(() => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    phaseRef.current = "reveal";
    setPhase("reveal");
    setShake(false);
    if (shownRef.current < items.length) {
      shownRef.current = items.length;
      setAll(false);
      setShown(items.length);
    }
  }, [items.length]);

  const finish = useCallback(() => {
    safe(playClick);
    onClose();
  }, [onClose]);

  const convert = () => {
    if (!bp || converted) return;
    const bag = onConvert(bp.id);
    if (bag) {
      setConverted(bag);
      safe(playCollect);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (phaseRef.current === "reveal" && shownRef.current >= items.length) finish();
      else skip();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [finish, items.length, skip]);

  useEffect(() => {
    if (done || phase === "sealed") primaryRef.current?.focus({ preventScroll: true });
  }, [done, phase]);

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

  const cols = (n: number) => (n <= 3 ? Math.max(1, n) : n === 4 ? 2 : 3);
  const style = { "--acc": tier.color, "--ink": tier.ink, "--cp": cols(parts.length), "--cl": Math.max(1, parts.length) } as CSSProperties;
  const hot = phase === "charge" || phase === "burst";
  const phase3d: PackScenePhase = phase === "sealed" ? "idle" : !mode3d ? "reveal" : phase === "charge" ? "charge" : phase === "burst" ? "tear" : "reveal";
  const pack3d = gl === "ready" && (phase === "sealed" || mode3d);

  const announce = done
    ? "Odhalené: " + items.map((i) => (i.kind === "part" ? DECK_PARTS[i.id].name + " ×" + i.n : "Blueprint " + (symbolDef(i.id)?.name ?? ""))).join(", ")
    : "";

  return (
    <div data-tier={tier.index + 1} className={"pk" + (tier.index >= 5 ? " is-luxe" : "") + (hot ? " is-hot" : "") + (phase === "burst" ? " is-burst" : "") + (reduced ? " is-calm" : "") + (gl === "ready" ? " is-3d" : "") + (pack3d ? " is-3dpack" : "") + (phase === "reveal" ? " is-rev" : "")} role="dialog" aria-modal="true" aria-label="Otváranie balíčka" style={style}>
      {gl !== "off" ? <Pack3D tier={tier} pack={pack} phase={phase3d} stageRef={stageRef} onReady={() => setGl("ready")} onFail={() => setGl("off")} /> : null}
      <i className="pk-rays" aria-hidden="true" />
      <i className="pk-vig" aria-hidden="true" />
      {reduced ? null : <Sparks color={tier.color} burstN={burstN} />}

      <header className="pk-bar">
        <span className="pk-bar-t">
          <em>BALÍČEK · TIER {tier.index + 1}</em>
          <b>{tier.name}</b>
        </span>
        {!done ? (
          <button type="button" className="pk-skip" onClick={skip}>
            <SkipForward size={13} /> Preskočiť
          </button>
        ) : null}
      </header>

      <div ref={stageRef} className={"pk-stage" + (shake ? " is-shake" : "")} onClick={next}>
        {phase !== "reveal" ? (
          <div className="pk-center">
            <i className={"pk-pedestal " + phase} aria-hidden="true" />
            <div className={"pk-packwrap " + phase} style={{ "--ty": TEAR_Y + "%", "--clip-top": CLIP_TOP, "--clip-body": CLIP_BODY } as CSSProperties}>
              <button type="button" className="pk-pack" aria-label={"Rozbaliť balíček " + tier.name} onPointerMove={tilt} onPointerLeave={untilt} onPointerCancel={untilt}>
                <PackFace tier={tier} pack={pack} cls="pk-body" />
                <PackFace tier={tier} pack={pack} cls="pk-top" hidden />
              </button>
              <i className="pk-leak" aria-hidden="true" />
            </div>
            {phase === "burst" ? (
              <>
                <i className="pk-flash" aria-hidden="true" />
                <i className="pk-ring" aria-hidden="true" />
              </>
            ) : null}
          </div>
        ) : (
          <div className="pk-board">
            <div className="pk-parts">
              {parts.map((it, i) => (
                <button
                  key={it.id}
                  type="button"
                  className={"pk-card" + rareCls(it.id) + (i < shown ? " is-flipped" : "") + (i === shown - 1 && !all ? " is-latest" : "") + (i === shown ? " is-next" : "")}
                  style={{ "--i": i, "--rar": partColor(it.id), "--d": (all ? Math.max(0, i - stagFrom) * FLIP_STAGGER_MS : 0) + "ms" } as CSSProperties}
                  aria-label={i < shown ? DECK_PARTS[it.id].name + " ×" + it.n : "Zatvorená karta, ťukni a odhaľ"}
                >
                  <span className="pk-pop">
                    <span className="pk-card-in">
                      <span className="pk-cf pk-cb">
                        <img src={TOKEN.src} alt="" draggable={false} />
                      </span>
                      <span className="pk-cf pk-cfront">
                        <img className="pk-pimg" src={DECK_PARTS[it.id].src} alt="" draggable={false} />
                        <b className="pk-n">×{it.n}</b>
                      </span>
                    </span>
                  </span>
                </button>
              ))}
            </div>

            {bp && bpDef ? (
              <div className={"pk-bpcol" + (bp.duplicate ? " is-dupe" : " is-new") + (shown > bpIndex ? " is-on" : "") + (converted ? " is-converted" : "")}>
                <button
                  type="button"
                  className={"pk-card pk-bpcard" + (shown > bpIndex ? " is-flipped" : "") + (shown === bpIndex + 1 && !all ? " is-latest" : "") + (shown === bpIndex ? " is-next" : "")}
                  style={{ "--i": parts.length, "--rar": tier.color, "--d": all ? Math.max(0, bpIndex - stagFrom) * FLIP_STAGGER_MS + "ms" : "0ms" } as CSSProperties}
                  aria-label={shown > bpIndex ? (bp.duplicate ? "Duplicitný blueprint " : "Blueprint ") + bpDef.name : "Zatvorený blueprint, ťukni a odhaľ"}
                >
                  <i className="pk-bpaura" aria-hidden="true" />
                  <span className="pk-pop">
                    <span className="pk-card-in">
                      <span className="pk-cf pk-cb">
                        <ScrollText size={28} />
                      </span>
                      <span className="pk-cf pk-cfront">
                        <img className="pk-bpimg" src={symbolArt(bpDef, 1)} alt="" draggable={false} />
                        <em className="pk-bptag">{converted ? "PREMENENÉ" : bp.duplicate ? "DUPLICITA" : "NOVÝ BLUEPRINT"}</em>
                      </span>
                    </span>
                  </span>
                </button>
                {preview ? (
                  <div className={"pk-conv" + (converted ? " is-done" : "")} role="img" aria-label={converted ? "Premenené na kontraband" : "Duplicita sa premení na kontraband"} title={converted ? "Premenené na kontraband" : "Duplicita sa premení na kontraband"}>
                    <ArrowRight size={14} />
                    <span key={converted ? "done" : "pre"} className="pk-conv-chips">
                      <PartChips bag={converted ?? preview} size="sm" />
                    </span>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        )}
      </div>

      <footer className="pk-foot" onClick={(e) => e.stopPropagation()}>
        {phase === "sealed" ? (
          <>
            <span className="pk-hint">Ťukni na balíček a roztrhni ho</span>
            <button ref={primaryRef} type="button" className="pk-btn is-primary" onClick={rip}>
              <Sparkles size={16} /> Rozbaliť
            </button>
          </>
        ) : phase === "reveal" && !done ? (
          <>
            <span className="pk-hint">
              Ťukni pre ďalšiu · {shown}/{items.length}
            </span>
            <button type="button" className="pk-btn" onClick={revealAll}>
              <Layers size={16} /> Odhaľ všetko
            </button>
          </>
        ) : done ? (
          <>
            {bp?.duplicate && !converted ? (
              <button type="button" className="pk-btn is-gold" onClick={convert}>
                <ArrowRight size={16} /> Premeniť na kontraband
              </button>
            ) : null}
            <button ref={primaryRef} type="button" className="pk-btn is-primary" onClick={finish}>
              <Check size={16} /> Zobrať
            </button>
          </>
        ) : (
          <span className="pk-hint is-live">{phase === "charge" ? "Trhá sa…" : "…"}</span>
        )}
      </footer>
      <p className="pk-sr" role="status" aria-live="polite">
        {announce}
      </p>
    </div>
  );
}

function PackFace({ tier, pack, cls, hidden }: { tier: TierDef; pack: PackDef; cls: string; hidden?: boolean }) {
  return (
    <span className={"pk-face " + cls} aria-hidden={hidden ? "true" : undefined}>
      <i className="pk-crimp is-top" />
      <i className="pk-crimp is-bot" />
      <i className="pk-holo" />
      <i className="pk-sheen" />
      <span className="pk-tearlbl">
        <ArrowRight size={11} /> TRHAJ
      </span>
      <span className="pk-badge">
        <em>TIER {tier.index + 1}</em>
        <b>{tier.name}</b>
      </span>
      <span className="pk-core">
        <i className="pk-halo" />
        <img src={TOKEN.src} alt="" draggable={false} />
      </span>
      <span className="pk-price">
        <img src={TOKEN.src} alt="" draggable={false} /> {pack.price}
      </span>
    </span>
  );
}

/** Iskry v farbe tieru; výbuch pri `burstN` (rovnaký princíp ako Sparks v Zvrátených myšlienkach). */
function Sparks({ color, burstN }: { color: string; burstN: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const burstRef = useRef(burstN);
  burstRef.current = burstN;

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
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
    spawn(22, false);
    let last = burstRef.current;
    let raf = 0;
    const tick = () => {
      if (burstRef.current !== last) {
        last = burstRef.current;
        spawn(80, true);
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
  }, [color]);

  return <canvas ref={ref} className="pk-sparks" aria-hidden="true" />;
}
