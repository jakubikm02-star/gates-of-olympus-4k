import { useLayoutEffect, useRef, useState } from "react";
import { KontraIcons } from "./KontraIcons";
import { CustomPickExtra, useCustomPick } from "./managers/CustomManagerLive";
import type { KontraDropSummary } from "@/lib/slot/deck";
import type { KontrolaPovPhase } from "./KontrolaPovScene";

type Pt = [number, number];

/** Rohy lístka v kresbe (TL, TR, BR, BL) v pixeloch obrázka 1280×720. */
const QUADS: Record<KontrolaPovPhase, [Pt, Pt, Pt, Pt]> = {
  approach: [[494, 296], [550, 320], [503, 410], [447, 386]],
  windup: [[404, 74], [444, 106], [414, 150], [374, 116]],
  slam: [[640, 318], [702, 328], [680, 422], [624, 414]],
  handoff: [[400, 277], [633, 281], [632, 549], [398, 545]],
};

const IMG_W = 1280;
const IMG_H = 720;
/** Návrhová veľkosť lístka v CSS px; matica ho premietne na štvoruholník v kresbe. */
const BASE_W = 300;
const BASE_H = 356;

export type FineSeverity = "small" | "big" | "odtah";

export function fineSeverity(cash: number, totalX: number): FineSeverity {
  if (cash <= 0) return "odtah";
  return totalX >= 8 ? "big" : "small";
}

function eur(n: number): string {
  return `${n.toFixed(2).replace(".", ",")}`;
}

function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/** CSS matrix3d, ktorá premietne obdĺžnik BASE_W×BASE_H na štvoruholník q (TL, TR, BR, BL). */
export function quadMatrix(q: Pt[]): string {
  const src: Pt[] = [[0, 0], [BASE_W, 0], [BASE_W, BASE_H], [0, BASE_H]];
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i];
    const [u, v] = q[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solve(A, b);
  if (!h) return "none";
  const [a, bb, c, d, e, f, g, hh] = h;
  const m = [a, d, 0, g, bb, e, 0, hh, 0, 0, 1, 0, c, f, 0, 1];
  return `matrix3d(${m.map((v) => +v.toFixed(6)).join(",")})`;
}

function dist(a: Pt, b: Pt): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

interface Props {
  phase: KontrolaPovPhase;
  cash: number;
  totalX: number;
  picks: number;
  packFound: boolean;
  packName: string | null;
  kontraDrop: KontraDropSummary | null;
  bonusKontraDrop: KontraDropSummary | null;
}

export function KontrolaTicket({ phase, cash, totalX, picks, packFound, packName, kontraDrop, bonusKontraDrop }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [matrix, setMatrix] = useState<string>("none");
  const [ready, setReady] = useState(false);
  const cmCount = useCustomPick().length;
  const severity = fineSeverity(cash, totalX);
  const final = phase === "handoff";

  useLayoutEffect(() => {
    const host = hostRef.current;
    const cam = host?.parentElement;
    if (!host || !cam) return;

    const layout = () => {
      const cw = cam.clientWidth;
      const ch = cam.clientHeight;
      if (!cw || !ch) return;
      const img = cam.querySelector<HTMLImageElement>(`.pk-pov-img.is-frame-${phase}`);
      const cs = img ? getComputedStyle(img) : null;
      const pos = (cs?.objectPosition ?? "44% 46%").split(" ").map((v) => parseFloat(v) / 100);
      const px = Number.isFinite(pos[0]) ? pos[0] : 0.44;
      const py = Number.isFinite(pos[1]) ? pos[1] : 0.46;
      const s = Math.max(cw / IMG_W, ch / IMG_H);
      const ox = (cw - IMG_W * s) * px;
      const oy = (ch - IMG_H * s) * py;
      const map = ([x, y]: Pt): Pt => [ox + x * s, oy + y * s];
      let q = QUADS[phase].map(map) as [Pt, Pt, Pt, Pt];

      if (phase === "handoff") {
        // Vo finálnej polohe sa lístok narovná a mierne priblíži ku kamere, aby bol čitateľný.
        const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4;
        const cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
        const w = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2;
        const h = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;
        const stage = cam.parentElement ?? cam;
        const portrait = stage.clientHeight > stage.clientWidth * (10 / 11);
        const narrow = stage.clientWidth < 520;
        const targetW = portrait ? (narrow ? 262 : 320) : stage.clientHeight < 460 ? 196 : 262;
        const k = Math.min(1.6, Math.max(1.06, targetW / Math.max(1, w)));
        const W = w * k;
        const H = h * k;
        let ncx = cx;
        let ncy = cy;
        if (portrait) {
          // zostaň na lístku v kresbe; posuň len ak by pretiekol mimo obrazovky
          ncx = cx;
          const margin = 10;
          if (ncx - W / 2 < margin) ncx = W / 2 + margin;
          if (ncx + W / 2 > cw - margin) ncx = cw - margin - W / 2;
          // nechaj dole miesto na tlačidlo PRIJÍMAM POKUTU
          const maxBottom = ch - Math.max(78, ch * 0.11);
          ncy = Math.min(cy - h * 0.04, maxBottom - H / 2);
          ncy = Math.max(ncy, H / 2 + 8);
        } else {
          ncx = cx - W * 0.02;
          ncy = cy - H * 0.02;
        }
        q = [
          [ncx - W / 2, ncy - H / 2],
          [ncx + W / 2, ncy - H / 2],
          [ncx + W / 2, ncy + H / 2],
          [ncx - W / 2, ncy + H / 2],
        ];
      }
      setMatrix(quadMatrix(q));
      setReady(true);

      // Obsah sa zmestí: ak je priveľa riadkov, zmenši písmo lístka.
      const body = bodyRef.current;
      if (body) {
        body.style.setProperty("--tk-fit", "1");
        let fit = 1;
        for (let i = 0; i < 4 && body.scrollHeight > body.clientHeight + 1; i++) {
          fit *= Math.max(0.8, body.clientHeight / body.scrollHeight);
          body.style.setProperty("--tk-fit", fit.toFixed(3));
        }
      }
    };

    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(cam);
    return () => ro.disconnect();
  }, [phase, cash, packFound, kontraDrop, bonusKontraDrop, cmCount]);


  return (
    <div ref={hostRef} className={`pk-tk-layer is-${phase}${ready ? " is-ready" : ""}`} aria-hidden={!final}>
      <div
        className={`pk-tk is-${severity}${final ? " is-final" : " is-early"}`}
        style={{ width: BASE_W, height: BASE_H, transform: matrix }}
        data-severity={severity}
      >
        <div className="pk-tk-paper" />
        <div ref={bodyRef} className="pk-tk-body">
          <div className="pk-tk-head">
            <span className="pk-tk-logo">PAAS</span>
            <span className="pk-tk-org">Parkovací asistent<br />Bratislava</span>
            <span className="pk-tk-no">č. {String(2400 + picks * 137).slice(-4)}</span>
          </div>
          <div className="pk-tk-title">ZAPARKOVALI STE NESPRÁVNE</div>
          <div className="pk-tk-rule" />
          {severity === "odtah" ? (
            <>
              <div className="pk-tk-kind">KONTROLA</div>
              <div className="pk-tk-warn">tentoraz len<br />varovanie</div>
            </>
          ) : (
            <>
              <div className="pk-tk-kind">POKUTA</div>
              <div className="pk-tk-amount">
                {eur(cash)}<small>€</small>
              </div>
            </>
          )}
          <div className="pk-tk-meta">
            <span>{picks} státí</span>
            <span className="pk-tk-dot">·</span>
            <span>odťah</span>
          </div>
          {cmCount > 0 ? (
            <div className="pk-tk-extra is-cm">
              <CustomPickExtra />
            </div>
          ) : null}
          {packFound ? (
            <div className="pk-tk-extra is-pack">
              <strong>ZLATÝ BALÍK</strong>
              <small>{packName ?? "Balík tvojho tieru"}</small>
            </div>
          ) : null}
          {kontraDrop?.label ? (
            <div className="pk-tk-extra is-kontra">
              <strong>KONTRABAND NA POKUTE</strong>
              <KontraIcons drop={kontraDrop} size={22} showNames plusPrefix className="pk-kx" />
              <small>{kontraDrop.label}</small>
            </div>
          ) : null}
          {bonusKontraDrop?.label ? (
            <div className="pk-tk-extra is-bonus-kontra">
              <strong>+ EXTRA KONTRABAND Z POLÍČOK</strong>
              <KontraIcons drop={bonusKontraDrop} size={20} showNames plusPrefix className="pk-kx" />
              <small>{bonusKontraDrop.label}</small>
            </div>
          ) : null}
        </div>
        {final ? (
          severity === "odtah" ? (
            <div className="pk-tk-stamp is-odtah">ODŤAH</div>
          ) : severity === "big" ? (
            <div className="pk-tk-stamp is-big">VYSOKÁ<br />POKUTA</div>
          ) : (
            <div className="pk-tk-stamp is-small">POKUTA</div>
          )
        ) : null}
        <div className="pk-tk-perf" aria-hidden="true" />
      </div>
    </div>
  );
}
