import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { isPerfLite } from "@/lib/slot/perf-guard";
import { formatMoney } from "@/lib/slot/format";
import { FS_SYMBOL } from "@/lib/slot/symbols";
import { ZASAH, fsSymName, fsSymSrc, isTaxFinalPhase, taxSpinNo, type ChaseMod, type FsSymId } from "@/lib/slot/zasah";
import "./tax-fx.css";

/** Fáza daňového obdobia na hornej hrane rámu. Absolútna pozícia: rám ani valce sa nehýbu. */
export function TaxPhaseStrip({ mod }: { mod: ChaseMod }) {
  const no = taxSpinNo(mod);
  const warm = isTaxFinalPhase(mod);
  useEffect(() => {
    if (warm) loadNotes();
  }, [warm]);
  if (mod.kind === "danUrad") {
    if (!mod.zeroSym) return null;
    return (
      <div className="tfx-strip is-cobra" role="status">
        <b>DAŇOVÁ KOBRA</b>
        <span className="tfx-sym">
          <img src={fsSymSrc(mod.zeroSym)} alt={fsSymName(mod.zeroSym)} draggable={false} />
          <em>0 €</em>
        </span>
        <small>−23 % · {mod.left}</small>
      </div>
    );
  }
  const final = isTaxFinalPhase(mod);
  const wins = mod.finalWins ?? 0;
  const pot = mod.pot ?? 0;
  return (
    <div className={"tfx-strip " + (final ? "is-final" : "is-clean") + (wins >= ZASAH.PREPLATOK_WINS ? " is-met" : "")} role="status">
      <span className="tfx-title">
        <small>{final ? "Záverečné zúčtovanie" : "Daňový Bonus"} · {no}/{ZASAH.MOD_SPINS}</small>
        <b>{final ? "Posledné dni pred uzávierkou" : "Čistý zisk"}</b>
      </span>
      <span key={pot} className="tfx-pot">
        <small>Top-Up +23 %</small>
        <b>{formatMoney(pot)}</b>
      </span>
      {final ? (
        <span className="tfx-pips" aria-label={`Výhry pred uzávierkou ${wins} z ${ZASAH.PREPLATOK_WINS}`}>
          {Array.from({ length: ZASAH.PREPLATOK_WINS }, (_, i) => (
            <i key={i} className={i < wins ? "is-on" : ""} />
          ))}
          <b>{Math.min(wins, ZASAH.PREPLATOK_WINS)}/{ZASAH.PREPLATOK_WINS}</b>
        </span>
      ) : null}
    </div>
  );
}

export interface TaxZeroFx {
  key: number;
  cells: { r: number; c: number }[];
  sym: FsSymId | null;
}

/** DAŇOVÁ KOBRA: Finančná správa sa zablysne nad bunkami symbolu, ktorý vyplatil 0 €. */
export function TaxZeroShine({ fx, reduced }: { fx: TaxZeroFx; reduced: boolean }) {
  return (
    <div key={fx.key} className={"tfx-zero" + (reduced ? " is-reduced" : "")} role="status" aria-label="Daňová Kobra: výhra 0 €">
      {fx.cells.map((p) => (
        <span
          key={p.r + "-" + p.c}
          className="tfx-zero-cell"
          style={{ "--x": p.c, "--y": p.r, "--d": (p.c * 55 + p.r * 25) + "ms" } as CSSProperties}
          aria-hidden="true"
        >
          <i className="tfx-zero-halo" />
          <img src={FS_SYMBOL.src} alt="" draggable={false} />
          <i className="tfx-zero-sweep" />
          <b>0 €</b>
        </span>
      ))}
    </div>
  );
}

const NOTES = ["kingfisher", "goldfinch", "owl", "hoopoe"].map((n) => "/fx/tax/note-" + n + ".webp");
let noteImgs: HTMLImageElement[] | null = null;
/** Bankovky sa načítajú až v záverečnej fáze, nie pri štarte hry. */
function loadNotes(): HTMLImageElement[] {
  noteImgs ??= NOTES.map((s) => {
    const im = new Image();
    im.src = s;
    return im;
  });
  return noteImgs;
}

/** Ohňostroj z eurobankoviek s vtákmi: niekoľko výbuchov, potom bankovky trepotavo padajú. */
function NoteFireworks() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = W * dpr;
    cv.height = H * dpr;
    ctx.scale(dpr, dpr);
    const imgs = loadNotes();
    const unit = Math.max(62, Math.min(110, Math.min(W, H) * 0.12));
    const speed = Math.max(W, H) * 0.9;
    type P = { x: number; y: number; vx: number; vy: number; rot: number; vr: number; ph: number; vph: number; w: number; im: number; t0: number };
    type Sp = { x: number; y: number; vx: number; vy: number; life: number; hue: number };
    const ps: P[] = [];
    const sparks: Sp[] = [];
    const bursts: [number, number, number][] = [[0.5, 0.45, 0], [0.22, 0.3, 0.45], [0.78, 0.32, 0.8], [0.35, 0.6, 1.3], [0.65, 0.55, 1.6]];
    const per = Math.round((W < 600 ? 11 : 15) * (isPerfLite() ? 0.5 : 1));
    const fired = bursts.map(() => false);
    bursts.forEach(([bx, by, t0], bi) => {
      for (let i = 0; i < per; i++) {
        const a = (i / per) * Math.PI * 2 + Math.random() * 0.4;
        const v = speed * (0.35 + Math.random() * 0.65);
        ps.push({ x: bx * W, y: by * H, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.15, rot: (Math.random() - 0.5) * 1.6, vr: (Math.random() - 0.5) * 4, ph: Math.random() * 6.28, vph: 3 + Math.random() * 5, w: unit * (0.7 + Math.random() * 0.6), im: (i + bi) % 4, t0 });
      }
    });
    let raf = 0;
    const start = performance.now();
    let last = start;
    const tick = (now: number) => {
      const t = (now - start) / 1000;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, W, H);
      bursts.forEach(([bx, by, t0], bi) => {
        if (fired[bi] || t < t0) return;
        fired[bi] = true;
        for (let i = 0; i < 26; i++) {
          const a = (i / 26) * 6.283;
          const v = speed * (0.5 + Math.random() * 0.4);
          sparks.push({ x: bx * W, y: by * H, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.9, hue: bi % 2 ? 140 : 46 });
        }
      });
      const fade = t > 5.2 ? Math.max(0, 1 - (t - 5.2)) : 1;
      for (const s of sparks) {
        if (s.life <= 0) continue;
        s.life -= dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vx *= 0.95;
        s.vy = s.vy * 0.95 + 120 * dt;
        ctx.globalAlpha = Math.max(0, s.life / 0.9);
        ctx.strokeStyle = `hsl(${s.hue} 100% 70%)`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - s.vx * 0.05, s.y - s.vy * 0.05);
        ctx.stroke();
      }
      ctx.globalAlpha = fade;
      const drag = Math.exp(-3.2 * dt);
      for (const p of ps) {
        if (t < p.t0) continue;
        p.vx *= drag;
        p.vy = p.vy * drag + H * 0.42 * dt;
        p.ph += p.vph * dt;
        p.rot += p.vr * dt;
        p.vr *= Math.exp(-0.8 * dt);
        p.x += p.vx * dt + Math.sin(p.ph * 0.6) * 30 * dt;
        p.y += p.vy * dt;
        const im = imgs[p.im];
        if (!im.complete || !im.naturalWidth) continue;
        const grow = Math.min(1, (t - p.t0) * 5);
        const flip = 0.62 + 0.38 * Math.cos(p.ph);
        const h = (p.w * 9) / 16;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot + Math.sin(p.ph) * 0.25);
        ctx.scale(grow, grow * flip);
        ctx.drawImage(im, -p.w / 2, -h / 2, p.w, h);
        ctx.restore();
      }
      if (t < 6.3) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className="tfx-confetti" aria-hidden="true" />;
}

export interface PreplatokFx {
  key: number;
  ok: boolean;
  paid: number;
  pot: number;
  finalWins: number;
}

export function PreplatokOverlay(props: { fx: PreplatokFx; reduced: boolean; onClose: () => void }) {
  return typeof document === "undefined" ? null : createPortal(<PreplatokBody {...props} />, document.body);
}

function PreplatokBody({ fx, reduced, onClose }: { fx: PreplatokFx; reduced: boolean; onClose: () => void }) {
  const [shown, setShown] = useState(reduced ? fx.paid : 0);
  useEffect(() => {
    if (!fx.ok || reduced) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - t0 - 250) / 1400));
      setShown(+(fx.paid * (1 - Math.pow(1 - k, 3))).toFixed(2));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [fx.ok, fx.paid, reduced]);
  if (!fx.ok) {
    if (fx.pot <= 0) return null;
    return (
      <div className="tfx-lost" role="status">
        <b>Uzávierka bez preplatku</b>
        <span>{fx.finalWins}/{ZASAH.PREPLATOK_WINS} výhry · Top-Up {formatMoney(fx.pot)} prepadol</span>
      </div>
    );
  }
  return (
    <div className={"tfx-win" + (reduced ? " is-reduced" : "")} role="status" aria-label={"Preplatok na dani " + formatMoney(fx.paid)} onClick={onClose}>
      {reduced ? null : <NoteFireworks />}
      <div className="tfx-stage">
      <div className="tfx-card">
        <small>Daňový Bonus · uzávierka</small>
        <h2>Preplatok na dani</h2>
        <strong>{formatMoney(shown)}</strong>
        <p>{fx.finalWins} výhry pred uzávierkou · celý Top-Up vyplatený</p>
      </div>
      </div>
    </div>
  );
}
