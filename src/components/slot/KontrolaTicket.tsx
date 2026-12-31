import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { KontraIcons } from "./KontraIcons";
import { CustomPickExtra, useCustomPick } from "./managers/CustomManagerLive";
import type { KontraDropSummary } from "@/lib/slot/deck";
import type { KontrolaPovPhase } from "./KontrolaPovScene";
import { nextRoundSpz } from "@/lib/slot/spz";
import { formatParkingHours } from "@/lib/slot/parking-hours";

type Pt = [number, number];

/** Rohy lístka v kresbe (TL, TR, BR, BL) v pixeloch obrázka 1280×720. */
const QUADS: Record<KontrolaPovPhase, [Pt, Pt, Pt, Pt]> = {
  approach: [[494.5, 295.8], [552.3, 325.8], [494.7, 428.3], [440.2, 397.8]],
  windup: [[404, 89.7], [452, 134.5], [408, 167], [376, 111]],
  slam: [[593.8, 352.6], [680.4, 313.5], [711.2, 379.6], [615.8, 415]],
  handoff: [[399.5, 271.7], [649.3, 279.1], [632.2, 553.2], [395.9, 544.1]],
};

/** Výrezy z pôvodnej kresby: prsty a palce ležia nad živým lístkom. */
const GRIPS: Record<KontrolaPovPhase, { src: string; box: [number, number, number, number] }> = {
  approach: { src: "/kontrola-pov/01-grip.webp", box: [436, 354, 503, 428] },
  windup: { src: "/kontrola-pov/02-grip.webp", box: [372, 106, 415, 171] },
  slam: { src: "/kontrola-pov/03-grip.webp", box: [590, 348, 610, 392] },
  handoff: { src: "/kontrola-pov/04-grip.webp", box: [393, 350, 653, 506] },
};

const IMG_W = 1280;
const IMG_H = 720;
/** Návrhová veľkosť lístka v CSS px; matica ho premietne na štvoruholník v kresbe. */
const BASE_W = 360;
const BASE_H = 424;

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

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const two = (n: number) => String(n).padStart(2, "0");

function Ink({ children, order = 0, className = "" }: { children: ReactNode; order?: number; className?: string }) {
  return (
    <span
      className={"pk-tk-ink " + className}
      style={{ "--ink-i": order, "--ink-r": ["-1.1deg", "0.7deg", "-0.5deg", "1deg", "-0.8deg", "0.4deg"][order % 6] } as CSSProperties}
    >
      {children}
    </span>
  );
}

function Crossed({ order }: { order: number }) {
  return (
    <span className="pk-tk-cross" aria-label="Neuplatňuje sa">
      <span className="pk-tk-ink" style={{ "--ink-i": order, "--ink-r": "-1deg" } as CSSProperties}>
        <svg viewBox="0 0 100 16" width="86" height="14" aria-hidden="true">
          <path d="M3 11 C 24 9, 48 7, 96 4" fill="none" stroke="#234b9e" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M8 12 C 32 8, 65 8, 92 8" fill="none" stroke="#234b9e" strokeWidth="1.7" strokeLinecap="round" opacity=".65" />
        </svg>
      </span>
    </span>
  );
}

function Barcode({ seed }: { seed: number }) {
  const bars: { x: number; w: number }[] = [];
  let x = 0;
  for (let i = 0; i < 38; i++) {
    const w = 1 + ((seed + i * 7 + i * i * 3) % 3);
    bars.push({ x, w });
    x += w + 1 + ((i + seed) % 2);
  }
  return (
    <svg className="pk-tk-barcode" viewBox={"0 0 " + x + " 20"} preserveAspectRatio="none" aria-hidden="true">
      {bars.map((b, i) => <rect key={i} x={b.x} y="0" width={b.w} height="20" fill="currentColor" />)}
    </svg>
  );
}

export function KontrolaTicket({ phase, cash, totalX, picks, packFound, packName, kontraDrop, bonusKontraDrop }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const gripRef = useRef<HTMLImageElement | null>(null);
  const [matrix, setMatrix] = useState<string>("none");
  const [ready, setReady] = useState(false);
  const [loadedPhase, setLoadedPhase] = useState<KontrolaPovPhase | null>(null);
  const [issued] = useState(() => new Date());
  const [plate] = useState(nextRoundSpz);
  const cmCount = useCustomPick().length;
  const severity = fineSeverity(cash, totalX);
  const final = phase === "handoff";
  const hasPack = packFound;
  const hasKontra = !!kontraDrop?.label;
  const hasBonus = !!bonusKontraDrop?.label;
  const extraCount = Number(hasPack) + Number(hasKontra) + Number(hasBonus) + Number(cmCount > 0);
  const dense = extraCount > 0;
  const serial = String(2400 + picks * 137).slice(-4);
  const date = two(issued.getDate()) + "." + two(issued.getMonth() + 1) + "." + issued.getFullYear();
  const time = two(issued.getHours()) + ":" + two(issued.getMinutes());

  useLayoutEffect(() => {
    const host = hostRef.current;
    const cam = host?.parentElement;
    const stage = cam?.parentElement;
    if (!host || !cam || !stage) return;

    const layout = () => {
      const cw = cam.clientWidth;
      const ch = cam.clientHeight;
      const sw = stage.clientWidth;
      const sh = stage.clientHeight;
      if (!cw || !ch || !sw || !sh) return;
      const img = cam.querySelector<HTMLImageElement>(".pk-pov-img.is-frame-" + phase);
      const left = cam.offsetLeft;
      const top = cam.offsetTop;

      const portrait = sw / sh <= 11 / 10;
      const px = portrait ? 0.42 : 0.44;
      const py = portrait ? (phase === "handoff" ? 0.24 : 0.36) : 0.46;
      const cover = Math.max(cw / IMG_W, ch / IMG_H);
      let s = cover;
      let ox = left + (cw - IMG_W * s) * px;
      let oy = top + (ch - IMG_H * s) * py;

      const src = QUADS[phase];
      const minX = Math.min(...src.map((p) => p[0]));
      const maxX = Math.max(...src.map((p) => p[0]));
      const minY = Math.min(...src.map((p) => p[1]));
      const maxY = Math.max(...src.map((p) => p[1]));
      const scx = (minX + maxX) / 2;
      const scy = (minY + maxY) / 2;
      const srcW = maxX - minX;
      const srcH = maxY - minY;

      if (phase === "handoff") {
        // Celá finálna kresba sa priblíži spolu s lístkom, takže ruky ostávajú na jeho okrajoch.
        const aspect = srcW / srcH;
        const rich = severity === "big" || dense;
        let H: number;
        let cy: number;
        const cx = sw / 2;

        if (portrait) {
          const fraction = sw < 600 ? (rich ? 0.76 : 0.70) : (rich ? 0.62 : 0.57);
          const W = Math.min(sw * fraction, sw - (sw < 600 ? 76 : 180), 760);
          H = Math.min(W / aspect, sh * 0.54, sh - 170);
          const bottom = sh - Math.max(88, sh * 0.12);
          cy = Math.min(sh * 0.56, bottom - H / 2);
          cy = Math.max(cy, H / 2 + Math.min(150, sh * 0.23));
        } else if (sh < 460) {
          H = sh * (rich ? 0.70 : 0.66);
          H = Math.min(H, (sw * 0.36) / aspect);
          cy = sh - H / 2 - 12;
        } else {
          const desired = rich ? 404 : 362;
          H = sh <= 720 ? desired * (sh / 720) : Math.min(desired * (1 + (sh - 720) / 1100), rich ? 620 : 560);
          H = Math.min(H, sh - 72, (sw * 0.43) / aspect);
          cy = sh - H / 2 - Math.max(16, sh * 0.035);
        }

        s = H / srcH;
        // Na širších obrazovkách nech kresba vždy vyplní celý rám.
        if (!portrait && s < cover) s = cover;

        ox = cx - scx * s;
        oy = cy - scy * s;

        if (IMG_W * s >= sw) ox = clamp(ox, sw - IMG_W * s, 0);
        else ox = (sw - IMG_W * s) / 2;
        if (IMG_H * s >= sh) oy = clamp(oy, sh - IMG_H * s, 0);
      } else {
        // Aj pri priblížení a údere nech je lístok aj ruka, ktorá ho drží, v zábere.
        if (portrait) {
          ox = clamp(sw * 0.5 - scx * s, Math.min(0, sw - IMG_W * s), 0);
        }
        const ticketTop = oy + minY * s;
        const safeTop = Math.max(12, sh * 0.05);
        if (ticketTop < safeTop) {
          // Posuň celú kresbu; odkryté okraje zakryje rozmazané pozadie.
          oy += safeTop - ticketTop;
        }
      }

      if (img) {
        img.style.left = (ox - left) + "px";
        img.style.top = (oy - top) + "px";
        img.style.right = "auto";
        img.style.bottom = "auto";
        img.style.width = IMG_W * s + "px";
        img.style.height = IMG_H * s + "px";
        img.classList.toggle("is-framed", oy > 0.5 || oy + IMG_H * s < sh - 0.5 || ox > 0.5 || ox + IMG_W * s < sw - 0.5);
      }


      const q = src.map(([x, y]) => [ox - left + x * s, oy - top + y * s] as Pt);
      setMatrix(quadMatrix(q));

      const grip = gripRef.current;
      if (grip) {
        const [x0, y0, x1, y1] = GRIPS[phase].box;
        grip.style.left = ox - left + x0 * s + "px";
        grip.style.top = oy - top + y0 * s + "px";
        grip.style.width = (x1 - x0) * s + "px";
        grip.style.height = (y1 - y0) * s + "px";
      }
      setReady(true);

      const body = bodyRef.current;
      if (body && phase === "handoff") {
        body.style.setProperty("--tk-fit", "1");
        let fit = 1;
        for (let i = 0; i < 12 && body.scrollHeight > body.clientHeight + 1 && fit > 0.65; i++) {
          fit = Math.max(0.65, fit - 0.035);
          body.style.setProperty("--tk-fit", fit.toFixed(3));
        }
        // Dlhé rukou písané hodnoty sa zmestia do svojho poľa bez zalomenia cez okraj.
        body.querySelectorAll<HTMLElement>(".pk-tk-ink").forEach((el) => {
          el.style.fontSize = "";
        });
        body.querySelectorAll<HTMLElement>(".pk-tk-ink").forEach((el) => {
          const parent = el.parentElement;
          if (!parent) return;
          const available = parent.clientWidth;
          const width = el.scrollWidth;
          if (available > 0 && width > available + 1) {
            const base = parseFloat(getComputedStyle(el).fontSize);
            el.style.fontSize = Math.max(12, base * (available / width)) + "px";
          }
        });
      }
    };

    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(cam);
    ro.observe(stage);
    let alive = true;
    document.fonts?.load('20px "PAAS Marker"').then(() => {
      if (alive) layout();
    }).catch(() => {});
    return () => {
      alive = false;
      ro.disconnect();
    };
  }, [phase, cash, picks, packFound, packName, kontraDrop, bonusKontraDrop, cmCount, severity, dense]);

  // Lístok sa zobrazí až spolu s kresbou a prstami, ktoré ho v danej fáze držia.
  useLayoutEffect(() => {
    const host = hostRef.current;
    const cam = host?.parentElement;
    const frame = cam?.querySelector<HTMLImageElement>(".pk-pov-img.is-frame-" + phase);
    const grip = gripRef.current;
    if (!frame || !grip) return;
    let alive = true;
    const images = [frame, grip];
    const valid = () => images.every((im) => im.complete && im.naturalWidth > 0);
    if (valid()) {
      setLoadedPhase(phase);
    } else {
      const load = (im: HTMLImageElement) => new Promise<void>((resolve) => {
        if (im.complete) { resolve(); return; }
        im.addEventListener("load", () => resolve(), { once: true });
        im.addEventListener("error", () => resolve(), { once: true });
      });
      void Promise.all(images.map(load))
        .then(() => Promise.all(images.map((im) => im.decode().catch(() => {}))))
        .then(() => {
          if (alive && valid()) setLoadedPhase(phase);
        });
    }
    return () => {
      alive = false;
      setLoadedPhase((p) => p === phase ? null : p);
    };
  }, [phase]);

  const stamp = severity === "odtah" ? (
    <div className="pk-tk-stamp is-odtah">ODŤAH</div>
  ) : severity === "big" ? (
    <div className="pk-tk-stamp is-big">VYSOKÁ<br />POKUTA</div>
  ) : (
    <div className="pk-tk-stamp is-small">POKUTA</div>
  );

  return (
    <div ref={hostRef} className={"pk-tk-layer is-" + phase + (ready && loadedPhase === phase ? " is-ready" : "")}>
      <div
        className={"pk-tk is-" + severity + (final ? " is-final " : " is-early ") + (dense ? "is-dense" : "is-simple")}
        style={{ width: BASE_W, height: BASE_H, transform: matrix }}
        data-severity={severity}
      >
        <div className="pk-tk-paper" />
        {final ? (
          <div ref={bodyRef} className="pk-tk-body">
            <div className="pk-tk-head">
              <span className="pk-tk-logo">PAAS</span>
              <span className="pk-tk-org">
                <b>BLOK NA POKUTU NA MIESTE</b>
                <span className="pk-tk-subtitle"><span>Parkovací asistent Bratislava</span><span className="pk-tk-serial">č. {serial}</span></span>
              </span>
            </div>

            <div className="pk-tk-form">
              <div className="pk-tk-sumrow">
                <div className="pk-tk-field pk-tk-sum">
                  <span className="pk-tk-label">{severity === "odtah" ? "KONTROLA" : "POKUTA · SUMA"}</span>
                  {severity === "odtah" ? (
                    <Ink order={0} className="pk-tk-warn">tentoraz len varovanie</Ink>
                  ) : (
                    <Ink order={0} className="pk-tk-amount">{eur(cash)} €</Ink>
                  )}
                </div>
                <div className="pk-tk-stampcell">{stamp}</div>
              </div>

              <div className="pk-tk-pair">
                <div className="pk-tk-field">
                  <span className="pk-tk-label">ŠPZ</span>
                  <Ink order={1} className="pk-tk-plate">{plate}</Ink>
                </div>
                <div className="pk-tk-field">
                  <span className="pk-tk-label">Dátum / čas</span>
                  <Ink order={2}>{date} {time}</Ink>
                </div>
                <div className="pk-tk-field">
                  <span className="pk-tk-label">Miesto</span>
                  <Ink order={3}>Bratislava</Ink>
                </div>
              </div>

              <div className="pk-tk-middle">
                <div className="pk-tk-field pk-tk-line pk-tk-offense">
                  <span className="pk-tk-label">Priestupok</span>
                  <Ink order={4}>{formatParkingHours(picks)} · odťah</Ink>
                </div>

                {cmCount > 0 ? (
                  <div className="pk-tk-extra is-cm pk-tk-field">
                    <CustomPickExtra />
                  </div>
                ) : null}

                {hasPack ? (
                  <div className="pk-tk-extra is-pack pk-tk-field pk-tk-line">
                    <strong className="pk-tk-label">ZLATÝ BALÍK</strong>
                    <Ink order={6}>{packName ?? "Balík tvojho tieru"}</Ink>
                  </div>
                ) : !dense ? (
                  <div className="pk-tk-field pk-tk-line is-empty">
                    <span className="pk-tk-label">ZLATÝ BALÍK</span>
                    <Crossed order={6} />
                  </div>
                ) : null}

                {hasKontra && kontraDrop ? (
                  <div className="pk-tk-extra is-kontra pk-tk-field pk-tk-line">
                    <strong className="pk-tk-label">KONTRABAND NA POKUTE</strong>
                    <KontraIcons drop={kontraDrop} size={20} animate={false} className="pk-kx" />
                    <Ink order={7} className="pk-tk-drop">{kontraDrop.label}</Ink>
                  </div>
                ) : !dense ? (
                  <div className="pk-tk-field pk-tk-line is-empty">
                    <span className="pk-tk-label">KONTRABAND</span>
                    <Crossed order={7} />
                  </div>
                ) : null}

                {hasBonus && bonusKontraDrop ? (
                  <div className="pk-tk-extra is-bonus-kontra pk-tk-field pk-tk-line">
                    <strong className="pk-tk-label">+ EXTRA KONTRABAND Z POLÍČOK</strong>
                    <KontraIcons drop={bonusKontraDrop} size={20} animate={false} className="pk-kx" />
                    <Ink order={8} className="pk-tk-drop">{bonusKontraDrop.label}</Ink>
                  </div>
                ) : !dense ? (
                  <div className="pk-tk-field pk-tk-line is-empty">
                    <span className="pk-tk-label">EXTRA KONTRABAND</span>
                    <Crossed order={8} />
                  </div>
                ) : null}
              </div>

              <div className="pk-tk-footer">
                <div className="pk-tk-code" aria-hidden="true">
                  <Barcode seed={2400 + picks * 137} />
                  <span>PAAS–{issued.getFullYear()}–{serial}</span>
                </div>
                <div className="pk-tk-signature">
                  <Ink order={9} className="pk-tk-sign">M. Kováč</Ink>
                  <span className="pk-tk-label">Podpis kontrolóra</span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div ref={bodyRef} className="pk-tk-body">
            <div className="pk-tk-head">
              <span className="pk-tk-logo">PAAS</span>
              <span className="pk-tk-org"><b>POKUTA</b></span>
            </div>
            <div className="pk-tk-form pk-tk-earlyform">
              <span className="pk-tk-label">{severity === "odtah" ? "KONTROLA" : "SUMA POKUTY"}</span>
              <span className="pk-tk-ink pk-tk-earlyamount">{severity === "odtah" ? "Odťah" : eur(cash) + " €"}</span>
            </div>
          </div>
        )}
      </div>
      <img
        ref={gripRef}
        key={phase}
        src={GRIPS[phase].src}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="pk-tk-grip"
        decoding="sync"
        data-grip-phase={phase}
      />
    </div>
  );
}
