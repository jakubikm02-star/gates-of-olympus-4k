/**
 * 4KA TV bonus background, remake: "hodvabna aurora" (silk aurora) + spectral silk hem.
 * Pure geometry + painting on a 2D context (fog canvas px). No audio, no DOM layout.
 *
 * Look: deep jewel-coloured silk ribbons that flow AROUND the reel frame (never over it), each a
 * tapered band with a satin fold, over a slow dark colour field. Around the frame runs a thin silk
 * hem whose distance from the frame follows the bed spectrum (bass at the bottom, highs at the top,
 * mirrored left/right), so the bands of "Podklad 4KA TV" stay readable.
 *
 * Motion: ribbon travel, waves and sheen run on the flow clock, which the bass speeds up (bass drives
 * MOTION, not size). The kick only sends a short light running along the hem.
 *
 * Colour safety: everything is painted with source-over at bounded alpha over a dark field, never
 * "lighter", so overlapping ribbons mix into a colour instead of clipping to white.
 */

export type Outline = {
  /** n points, stride 5: x, y (relative to frame centre), outward dir x, y, room outward (CSS px). */
  pts: Float32Array;
  n: number;
};

export type SilkQuality = {
  ribbons: number;
  samples: number;
  halo: boolean;
  sheen: boolean;
  hem: boolean;
  field: boolean;
};

export const SILK_HIGH: SilkQuality = { ribbons: 7, samples: 56, halo: true, sheen: true, hem: true, field: true };
export const SILK_MEDIUM: SilkQuality = { ribbons: 5, samples: 36, halo: false, sheen: true, hem: true, field: true };
export const SILK_LOW: SilkQuality = { ribbons: 4, samples: 28, halo: false, sheen: false, hem: true, field: true };

type RGB = [number, number, number];

type Ribbon = {
  u0: number;
  /** Loops per flow second, sign = direction. */
  speed: number;
  /** Arc length as a share of the loop. */
  span: number;
  /** Base outward offset as a share of the room. */
  off: number;
  amp: number;
  waves: number;
  waveSpeed: number;
  phase: number;
  width: number;
  rgb: RGB;
  rgb2: RGB;
  alpha: number;
};

/** Jewel palette: saturated, mid luminance, never pastel. */
const RIBBONS: Ribbon[] = [
  { u0: 0.02, speed: 0.031, span: 0.46, off: 0.3, amp: 0.2, waves: 1.6, waveSpeed: 0.55, phase: 0.0, width: 87, rgb: [28, 78, 214], rgb2: [64, 150, 236], alpha: 0.62 },
  { u0: 0.2, speed: -0.024, span: 0.4, off: 0.52, amp: 0.22, waves: 2.1, waveSpeed: 0.42, phase: 1.7, width: 75, rgb: [122, 46, 196], rgb2: [176, 72, 214], alpha: 0.58 },
  { u0: 0.37, speed: 0.027, span: 0.5, off: 0.2, amp: 0.14, waves: 2.6, waveSpeed: 0.7, phase: 3.1, width: 57, rgb: [0, 150, 160], rgb2: [36, 196, 184], alpha: 0.6 },
  { u0: 0.55, speed: -0.034, span: 0.42, off: 0.42, amp: 0.24, waves: 1.8, waveSpeed: 0.5, phase: 4.4, width: 80, rgb: [196, 38, 120], rgb2: [226, 84, 150], alpha: 0.56 },
  { u0: 0.7, speed: 0.021, span: 0.52, off: 0.64, amp: 0.2, waves: 1.3, waveSpeed: 0.36, phase: 2.2, width: 95, rgb: [22, 52, 150], rgb2: [40, 110, 200], alpha: 0.55 },
  { u0: 0.84, speed: -0.028, span: 0.38, off: 0.26, amp: 0.16, waves: 2.3, waveSpeed: 0.62, phase: 5.3, width: 50, rgb: [196, 132, 28], rgb2: [232, 176, 64], alpha: 0.5 },
  { u0: 0.93, speed: 0.038, span: 0.34, off: 0.46, amp: 0.18, waves: 2.8, waveSpeed: 0.78, phase: 0.9, width: 45, rgb: [16, 140, 96], rgb2: [52, 190, 130], alpha: 0.52 },
];

/** Slow dark colour field behind the ribbons (keeps the ground deep, never grey-white). */
const FIELD: { x: number; y: number; r: number; rgb: RGB; a: number; sx: number; sy: number; ph: number }[] = [
  { x: 0.18, y: 0.22, r: 0.62, rgb: [36, 28, 110], a: 0.55, sx: 0.05, sy: 0.04, ph: 0.3 },
  { x: 0.84, y: 0.3, r: 0.58, rgb: [10, 70, 96], a: 0.5, sx: -0.04, sy: 0.05, ph: 2.4 },
  { x: 0.5, y: 0.86, r: 0.66, rgb: [70, 18, 84], a: 0.48, sx: 0.045, sy: -0.035, ph: 4.1 },
  { x: 0.12, y: 0.8, r: 0.5, rgb: [8, 60, 70], a: 0.42, sx: -0.035, sy: -0.04, ph: 5.5 },
];

const TAU = Math.PI * 2;

const smp = new Float32Array(5);

/** Sample the outline loop at u (0..1): writes x, y, dx, dy, room into out. */
export function sampleOutline(o: Outline, u: number, out: Float32Array): void {
  const { pts, n } = o;
  const p = (((u % 1) + 1) % 1) * n;
  const i0 = Math.floor(p) % n;
  const i1 = (i0 + 1) % n;
  const f = p - Math.floor(p);
  const a = i0 * 5;
  const b = i1 * 5;
  for (let k = 0; k < 5; k++) out[k] = pts[a + k] + (pts[b + k] - pts[a + k]) * f;
}

const rgba = (c: RGB, a: number) =>
  `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a)).toFixed(3)})`;

const mix = (a: RGB, b: RGB, t: number): RGB => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];

/** Slow hue drift that keeps saturation (partial cyclic channel rotation), never toward white. */
function drift(c: RGB, turns: number): RGB {
  const t = (((turns % 1) + 1) % 1) * 3;
  const k = Math.floor(t);
  const f = t - k;
  const rot = (v: RGB, s: number): RGB => (s === 0 ? v : s === 1 ? [v[2], v[0], v[1]] : [v[1], v[2], v[0]]);
  return mix(rot(c, k), rot(c, (k + 1) % 3), f * 0.5);
}

export type SilkFrame = {
  ft: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
  cw: number;
  ch: number;
  fs: number;
  scale: number;
  small: boolean;
  outline: Outline;
  /** Ribbon alpha scale (idle floor + small gated brightness lift). */
  alpha: number;
  /** Kick light along the hem, 0..1 (rate limited by the beat detector). */
  kick: number;
  bass: number;
  warm: number;
  spectrum: Float32Array | null;
  hue: number;
  quality: SilkQuality;
};

let cxBuf = new Float32Array(0);
let cyBuf = new Float32Array(0);
let nxBuf = new Float32Array(0);
let nyBuf = new Float32Array(0);
let tpBuf = new Float32Array(0);

function ensure(n: number) {
  if (cxBuf.length < n) {
    cxBuf = new Float32Array(n);
    cyBuf = new Float32Array(n);
    nxBuf = new Float32Array(n);
    nyBuf = new Float32Array(n);
    tpBuf = new Float32Array(n);
  }
}

/** Taper: 0 at both ends, 1 in the middle, smooth. */
const taper = (s: number) => {
  const v = Math.sin(Math.PI * Math.max(0, Math.min(1, s)));
  return Math.pow(v, 0.8);
};

/** Soft round brush: white core fading to transparent, tinted per colour on demand. */
let brushBase: HTMLCanvasElement | null = null;
const tinted = new Map<string, HTMLCanvasElement>();
const BRUSH = 64;

function brush(c: RGB): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  if (!brushBase) {
    const b = document.createElement("canvas");
    b.width = b.height = BRUSH;
    const m = b.getContext("2d");
    if (!m) return null;
    const grd = m.createRadialGradient(BRUSH / 2, BRUSH / 2, 0, BRUSH / 2, BRUSH / 2, BRUSH / 2);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.35, "rgba(255,255,255,0.82)");
    grd.addColorStop(0.7, "rgba(255,255,255,0.28)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    m.fillStyle = grd;
    m.fillRect(0, 0, BRUSH, BRUSH);
    brushBase = b;
  }
  const key = c[0] + "," + c[1] + "," + c[2];
  let t = tinted.get(key);
  if (!t) {
    t = document.createElement("canvas");
    t.width = t.height = BRUSH;
    const m = t.getContext("2d");
    if (!m) return null;
    m.drawImage(brushBase, 0, 0);
    m.globalCompositeOperation = "source-in";
    m.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
    m.fillRect(0, 0, BRUSH, BRUSH);
    if (tinted.size > 96) tinted.clear();
    tinted.set(key, t);
  }
  return t;
}

export function paintSilk(g: CanvasRenderingContext2D, f: SilkFrame): void {
  const { fs, cx, cy, quality: q } = f;
  g.globalCompositeOperation = "source-over";

  if (q.field) {
    const diag = Math.hypot(f.cw, f.ch);
    for (const p of FIELD) {
      const px = (p.x + Math.sin(f.ft * p.sx * TAU + p.ph) * 0.06) * f.cw;
      const py = (p.y + Math.cos(f.ft * p.sy * TAU + p.ph) * 0.06) * f.ch;
      const r = p.r * diag * 0.5;
      const grd = g.createRadialGradient(px * fs, py * fs, 0, px * fs, py * fs, r * fs);
      const c = drift(p.rgb, f.hue * 0.5);
      grd.addColorStop(0, rgba(c, p.a));
      grd.addColorStop(0.55, rgba(c, p.a * 0.45));
      grd.addColorStop(1, rgba(c, 0));
      g.fillStyle = grd;
      g.fillRect(0, 0, f.cw * fs, f.ch * fs);
    }
  }

  const sizeK = f.small
    ? Math.max(0.7, Math.min(1.05, f.w / 360))
    : Math.max(0.85, Math.min(1.4, f.w / 760));
  const count = Math.min(q.ribbons, RIBBONS.length);
  // Dense dabs of a soft brush: continuous soft silk, no polygon edges, tapered ends.
  const S = q.samples * 2;
  ensure(S + 1);
  for (let ri = 0; ri < count; ri++) {
    const R = RIBBONS[ri];
    const head = R.u0 + R.speed * f.ft;
    for (let k = 0; k <= S; k++) {
      const s = k / S;
      const u = head + (s - 0.5) * R.span;
      sampleOutline(f.outline, u, smp);
      const wave =
        Math.sin(TAU * R.waves * s + f.ft * R.waveSpeed + R.phase) * 0.7 +
        Math.sin(TAU * R.waves * 2.3 * s - f.ft * R.waveSpeed * 0.6 + R.phase * 1.7) * 0.3;
      // Phones: the top margin is mostly behind the HUD, so the silk hugs the frame and stays in the
      // visible band just above and below the reels.
      const hug = f.small ? 0.5 : 1;
      const d = smp[4] * (R.off + R.amp * wave) * hug;
      const dd = Math.max(d, R.width * sizeK * 0.25);
      cxBuf[k] = cx + smp[0] * f.scale + smp[2] * dd;
      cyBuf[k] = cy + smp[1] * f.scale + smp[3] * dd;
      nxBuf[k] = smp[2];
      nyBuf[k] = smp[3];
      tpBuf[k] = taper(s);
    }
    const base = drift(R.rgb, f.hue);
    const lite = drift(R.rgb2, f.hue);
    const bBase = brush(base);
    const bLite = brush(lite);
    if (!bBase || !bLite) continue;
    const width = R.width * sizeK;
    const alpha = R.alpha * f.alpha;
    const step = 1;
    for (let k = 0; k <= S; k += step) {
      const tp = tpBuf[k];
      if (tp < 0.03) continue;
      const dia = width * (0.35 + 0.65 * tp);
      // Body
      g.globalAlpha = Math.min(1, alpha * 0.85 * tp * step);
      g.drawImage(bBase, (cxBuf[k] - dia / 2) * fs, (cyBuf[k] - dia / 2) * fs, dia * fs, dia * fs);
      if (q.halo) {
        const hd = dia * 1.7;
        g.globalAlpha = alpha * 0.2 * tp;
        g.drawImage(bBase, (cxBuf[k] - hd / 2) * fs, (cyBuf[k] - hd / 2) * fs, hd * fs, hd * fs);
      }
      // Satin fold: lighter, narrower, offset toward the outside and sliding along the ribbon with the flow.
      const slide = 0.1 + 0.08 * Math.sin(f.ft * 0.7 + R.phase + (k / S) * TAU);
      const fd = dia * 0.42;
      const fx = cxBuf[k] + nxBuf[k] * width * slide;
      const fy = cyBuf[k] + nyBuf[k] * width * slide;
      g.globalAlpha = Math.min(1, alpha * (q.sheen ? 0.62 : 0.46) * tp * step);
      g.drawImage(bLite, (fx - fd / 2) * fs, (fy - fd / 2) * fs, fd * fs, fd * fs);
    }
    g.globalAlpha = 1;
  }

  if (q.hem) paintHem(g, f, sizeK);
}

function paintHem(g: CanvasRenderingContext2D, f: SilkFrame, sizeK: number): void {
  const { fs, cx, cy } = f;
  const N = 120;
  ensure(N + 1);
  const spec = f.spectrum;
  const bins = spec ? spec.length : 0;
  const reach = (f.small ? 30 : 54) * sizeK;
  const gap = (f.small ? 6 : 10) * sizeK;
  for (let k = 0; k <= N; k++) {
    const u = k / N;
    sampleOutline(f.outline, u, smp);
    let lvl = 0;
    if (bins && spec) {
      // u = 0 at top centre. m: 0 at the top, 1 at the bottom.
      const m = u < 0.5 ? u * 2 : (1 - u) * 2;
      // ring bins run low → high, so the bottom (m = 1) gets the bass and the top the highs.
      const bi = Math.min(bins - 1, Math.round((1 - m) * (bins - 1)));
      lvl = spec[bi];
    }
    tpBuf[k] = lvl;
    const ripple = 0.5 + 0.5 * Math.sin(TAU * 5 * u + f.ft * 0.9);
    const d = gap + reach * (0.1 + 0.9 * lvl) * (0.85 + 0.15 * ripple);
    // store edge point and hem point: edge in nx/ny buffers
    nxBuf[k] = cx + smp[0] * f.scale + smp[2] * gap;
    nyBuf[k] = cy + smp[1] * f.scale + smp[3] * gap;
    cxBuf[k] = cx + smp[0] * f.scale + smp[2] * d;
    cyBuf[k] = cy + smp[1] * f.scale + smp[3] * d;
  }
  const col = drift(mix([70, 170, 235], [230, 180, 80], f.warm * 0.5), f.hue);
  // Soft corona between the frame edge and the spectrum hem: dense soft brush dabs along each
  // radial, so its reach reads the band level without a ribbed / dashed texture.
  const cb = brush(col);
  if (cb) {
    const M = N * 2;
    for (let k = 0; k < M; k++) {
      const i0 = Math.floor(k / 2) % N;
      const i1 = (i0 + 1) % (N + 1);
      const fr = (k % 2) / 2;
      const lvl = tpBuf[i0] + (tpBuf[i1] - tpBuf[i0]) * fr;
      const ex = nxBuf[i0] + (nxBuf[i1] - nxBuf[i0]) * fr;
      const ey = nyBuf[i0] + (nyBuf[i1] - nyBuf[i0]) * fr;
      const hx = cxBuf[i0] + (cxBuf[i1] - cxBuf[i0]) * fr;
      const hy = cyBuf[i0] + (cyBuf[i1] - cyBuf[i0]) * fr;
      const len = Math.hypot(hx - ex, hy - ey);
      const beads = 4;
      for (let j = 0; j < beads; j++) {
        const t = (j + 0.5) / beads;
        const x = ex + (hx - ex) * t;
        const y = ey + (hy - ey) * t;
        const dia = Math.max(10, (len / beads) * 3.2);
        g.globalAlpha = (0.07 + 0.1 * lvl) * (1 - t * 0.5) * f.alpha;
        g.drawImage(cb, (x - dia / 2) * fs, (y - dia / 2) * fs, dia * fs, dia * fs);
      }
    }
    g.globalAlpha = 1;
  }
  // Hem line itself, brighter where the band is strong.
  const lite = mix(col, [235, 245, 255], 0.35);
  g.lineJoin = "round";
  for (let k = 0; k < N; k++) {
    const k1 = k + 1;
    const lvl = (tpBuf[k] + tpBuf[k1]) / 2;
    g.beginPath();
    g.moveTo(cxBuf[k] * fs, cyBuf[k] * fs);
    g.lineTo(cxBuf[k1] * fs, cyBuf[k1] * fs);
    g.strokeStyle = rgba(lite, (0.16 + 0.34 * lvl) * Math.min(1.1, f.alpha));
    g.lineWidth = (f.small ? 1.4 : 2.2) * sizeK * (0.8 + 0.6 * lvl) * fs;
    g.stroke();
  }
  // Kick: a short light runs along the hem once per kick (position follows the flow clock).
  if (f.kick > 0.02) {
    g.lineCap = "round";
    const pos = (f.ft * 0.35) % 1;
    for (let k = 0; k < N; k++) {
      const u = (k + 0.5) / N;
      let du = Math.abs(u - pos);
      du = Math.min(du, 1 - du);
      if (du > 0.12) continue;
      const wgt = 1 - du / 0.12;
      g.beginPath();
      g.moveTo(cxBuf[k] * fs, cyBuf[k] * fs);
      g.lineTo(cxBuf[k + 1] * fs, cyBuf[k + 1] * fs);
      g.strokeStyle = rgba([255, 232, 184], 0.8 * wgt * Math.min(1, f.kick));
      g.lineWidth = (f.small ? 3 : 5) * sizeK * (0.6 + 0.4 * wgt) * fs;
      g.stroke();
    }
  }
  g.globalAlpha = 1;
}

/**
 * Portrét (mobil na výšku): hodvábne stuhy cez celú šírku obrazovky.
 * Na výšku je okolo valcov len úzky pás hore a dole, takže stuhy vedené okolo rámu sa tam
 * rozpadnú na oddelené fľaky. Tu je každá stuha vyplnený pás od ľavého po pravý okraj
 * s mäkkým priečnym prechodom (tmavší okraj, sýte telo, svetelný saténový záhyb) a vlní sa.
 * Pásy sú rozložené po celej výške nad tmavým farebným podkladom, takže pozadie je súvislé
 * aj pod ovládaním dole. Pohyb beží na flow hodinách (basa zrýchľuje pohyb, nie veľkosť).
 */
const PORTRAIT: { y: number; amp: number; waves: number; speed: number; drift: number; phase: number; width: number; rgb: RGB; rgb2: RGB; alpha: number }[] = [
  { y: 0.06, amp: 0.028, waves: 1.1, speed: 0.05, drift: 0.018, phase: 0.4, width: 0.11, rgb: [34, 70, 200], rgb2: [96, 160, 240], alpha: 0.9 },
  { y: 0.19, amp: 0.036, waves: 1.35, speed: -0.04, drift: 0.014, phase: 2.1, width: 0.1, rgb: [124, 44, 196], rgb2: [190, 96, 228], alpha: 0.88 },
  { y: 0.32, amp: 0.032, waves: 1.2, speed: 0.045, drift: 0.02, phase: 3.6, width: 0.1, rgb: [0, 146, 158], rgb2: [56, 206, 192], alpha: 0.86 },
  { y: 0.46, amp: 0.04, waves: 1.55, speed: -0.05, drift: 0.016, phase: 5.0, width: 0.11, rgb: [190, 36, 118], rgb2: [236, 100, 160], alpha: 0.88 },
  { y: 0.6, amp: 0.032, waves: 1.25, speed: 0.038, drift: 0.015, phase: 1.2, width: 0.1, rgb: [22, 56, 156], rgb2: [60, 126, 212], alpha: 0.88 },
  { y: 0.74, amp: 0.038, waves: 1.45, speed: -0.042, drift: 0.019, phase: 4.3, width: 0.1, rgb: [150, 40, 180], rgb2: [214, 96, 204], alpha: 0.86 },
  { y: 0.89, amp: 0.028, waves: 1.05, speed: 0.048, drift: 0.013, phase: 0.8, width: 0.12, rgb: [16, 130, 110], rgb2: [60, 194, 146], alpha: 0.84 },
];

export type PortraitFrame = {
  ft: number;
  /** Canvas size in CSS px. */
  cw: number;
  ch: number;
  fs: number;
  alpha: number;
  hue: number;
  ribbons: number;
  sheen: boolean;
};

const pxBuf = new Float32Array(128);
const pyBuf = new Float32Array(128);
const phBuf = new Float32Array(128);

export function paintSilkPortrait(g: CanvasRenderingContext2D, f: PortraitFrame): void {
  const { fs, cw: W, ch: H } = f;
  // Identity transform: gradient coordinates stay in canvas px, geometry is scaled by fs by hand.
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "source-over";
  g.globalAlpha = 1;
  // Deep colour ground, slowly shifting, so no area falls back to flat black.
  const ground = g.createLinearGradient(0, 0, W * 0.6 * fs, H * fs);
  const g1 = drift([18, 14, 62], f.hue * 0.4);
  const g2 = drift([8, 26, 54], f.hue * 0.4);
  const g3 = drift([38, 12, 58], f.hue * 0.4);
  ground.addColorStop(0, rgba(g1, 1));
  ground.addColorStop(0.5, rgba(g2, 1));
  ground.addColorStop(1, rgba(g3, 1));
  g.fillStyle = ground;
  g.fillRect(0, 0, W * fs, H * fs);

  const count = Math.min(f.ribbons, PORTRAIT.length);
  const S = 40;
  // Ribbon thickness scales with screen height, but stays generous on short portrait tablets.
  const unit = Math.max(H * 0.9, W * 1.1);
  for (let ri = 0; ri < count; ri++) {
    const R = PORTRAIT[ri];
    const base = drift(R.rgb, f.hue);
    const lite = drift(R.rgb2, f.hue);
    const half = ((R.width * unit) / 2) * fs;
    const yBase = (R.y + Math.sin(f.ft * R.drift * TAU + R.phase) * 0.022) * H;
    const flow = f.ft * R.speed * TAU;
    for (let k = 0; k <= S; k++) {
      const s = k / S;
      const x = (-0.06 + 1.12 * s) * W;
      const wave =
        Math.sin(TAU * R.waves * s + flow + R.phase) * 0.72 +
        Math.sin(TAU * R.waves * 2.1 * s - flow * 0.6 + R.phase * 1.6) * 0.28;
      pxBuf[k] = x * fs;
      pyBuf[k] = (yBase + wave * R.amp * H) * fs;
      // Satin fold slides across the ribbon with the flow.
      phBuf[k] = 0.5 + 0.2 * Math.sin(TAU * s * 1.3 + flow * 0.8 + R.phase);
    }
    // Smooth centre line through the samples (quadratic curves via midpoints).
    const edge = (side: number, path: Path2D | CanvasRenderingContext2D, move: boolean) => {
      const yy = (k: number) => pyBuf[k] + side * half * (0.82 + 0.18 * Math.sin(Math.PI * (k / S)));
      if (move) path.moveTo(pxBuf[0], yy(0));
      else path.lineTo(pxBuf[0], yy(0));
      for (let k = 1; k < S; k++) {
        const mx = (pxBuf[k] + pxBuf[k + 1]) / 2;
        const my = (yy(k) + yy(k + 1)) / 2;
        path.quadraticCurveTo(pxBuf[k], yy(k), mx, my);
      }
      path.lineTo(pxBuf[S], yy(S));
    };
    const band = new Path2D();
    edge(-1, band, true);
    // lower edge, right to left
    const yyB = (k: number) => pyBuf[k] + half * (0.82 + 0.18 * Math.sin(Math.PI * (k / S)));
    band.lineTo(pxBuf[S], yyB(S));
    for (let k = S - 1; k > 0; k--) {
      const mx = (pxBuf[k] + pxBuf[k - 1]) / 2;
      const my = (yyB(k) + yyB(k - 1)) / 2;
      band.quadraticCurveTo(pxBuf[k], yyB(k), mx, my);
    }
    band.lineTo(pxBuf[0], yyB(0));
    band.closePath();

    // Cross-ribbon gradient follows the centre line tilt: build it along the average normal (vertical).
    const top = yBase * fs - half * 1.6;
    const bot = yBase * fs + half * 1.6;
    const grd = g.createLinearGradient(0, top, 0, bot);
    const a = Math.min(1, R.alpha * f.alpha);
    const fold = f.sheen ? 0.5 : 0.34;
    grd.addColorStop(0, rgba(base, 0));
    grd.addColorStop(0.18, rgba(base, a * 0.55));
    grd.addColorStop(0.36, rgba(mix(base, lite, 0.35), a * 0.9));
    grd.addColorStop(0.5, rgba(lite, Math.min(1, a * (0.75 + fold * 0.25))));
    grd.addColorStop(0.64, rgba(mix(base, lite, 0.3), a * 0.85));
    grd.addColorStop(0.82, rgba(base, a * 0.5));
    grd.addColorStop(1, rgba(base, 0));
    g.fillStyle = grd;
    g.fill(band);

    if (f.sheen) {
      // Thin satin highlight running along the fold.
      g.beginPath();
      for (let k = 0; k <= S; k++) {
        const y = pyBuf[k] + (phBuf[k] - 0.5) * half * 0.9;
        if (k === 0) g.moveTo(pxBuf[k], y);
        else g.lineTo(pxBuf[k], y);
      }
      g.strokeStyle = rgba(mix(lite, [255, 255, 255], 0.25), 0.22 * a);
      g.lineWidth = Math.max(1.2, half * 0.08);
      g.lineJoin = "round";
      g.stroke();
    }
  }
  g.globalAlpha = 1;
}
