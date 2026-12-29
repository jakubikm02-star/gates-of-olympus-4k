/**
 * ULT-187: 2D svetelné efekty živého pozadia tieru. Všetko kreslia vopred pripravené mäkké sprity
 * (žiadny shadowBlur ani filter za behu). Pohyb je spojitý v čase, jas sa mení len plynulo.
 */
import { coverBox, type LiveAnchors, type LiveOrient, type LiveScene, type Pt } from "./tier-live.ts";

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

function cv(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

function orb(rgb: string, core = 0.9): HTMLCanvasElement {
  const [c, g] = cv(128, 128);
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(" + rgb + "," + core + ")");
  r.addColorStop(0.18, "rgba(" + rgb + "," + core * 0.55 + ")");
  r.addColorStop(0.45, "rgba(" + rgb + "," + core * 0.2 + ")");
  r.addColorStop(0.75, "rgba(" + rgb + "," + core * 0.05 + ")");
  r.addColorStop(1, "rgba(" + rgb + ",0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return c;
}

/** Lúč smerom nahor: zdroj dole v strede. spread = šírka na konci (0..1). */
function beam(rgb: string, spread: number, laser: boolean): HTMLCanvasElement {
  const W = 64, H = 256;
  const [c, g] = cv(W, H);
  const im = g.createImageData(W, H);
  const [r, gg, b] = rgb.split(",").map(Number);
  for (let y = 0; y < H; y++) {
    const u = 1 - y / (H - 1);
    const half = (laser ? 0.5 : 0.06 + spread * u) * (W / 2);
    const along = laser ? Math.min(1, u * 12) * Math.pow(1 - u, 0.8) : Math.min(1, u * 8) * Math.pow(1 - u, 1.3);
    for (let x = 0; x < W; x++) {
      const d = Math.abs(x + 0.5 - W / 2) / half;
      let a: number, white = 0;
      if (laser) {
        white = Math.exp(-d * d * 60);
        a = Math.min(1, white + 0.45 * Math.exp(-d * d * 6)) * along;
      } else a = Math.max(0, 1 - d * d) ** 2 * along * 0.8;
      const i = (y * W + x) * 4;
      im.data[i] = r + (255 - r) * white * 0.7;
      im.data[i + 1] = gg + (255 - gg) * white * 0.7;
      im.data[i + 2] = b + (255 - b) * white * 0.7;
      im.data[i + 3] = a * 255;
    }
  }
  g.putImageData(im, 0, 0);
  return c;
}

function ring(rgb: string): HTMLCanvasElement {
  const [c, g] = cv(256, 256);
  const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  r.addColorStop(0.7, "rgba(" + rgb + ",0)");
  r.addColorStop(0.9, "rgba(" + rgb + ",0.3)");
  r.addColorStop(0.95, "rgba(" + rgb + ",0.8)");
  r.addColorStop(1, "rgba(" + rgb + ",0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 256, 256);
  return c;
}

function tinted(img: HTMLImageElement, rgb: string): HTMLCanvasElement {
  const [c, g] = cv(img.naturalWidth, img.naturalHeight);
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = "multiply";
  g.fillStyle = "rgb(" + rgb + ")";
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = "destination-in";
  g.drawImage(img, 0, 0);
  return c;
}

export interface LiveFx {
  resize(w: number, h: number, scale: number): void;
  setShard(img: HTMLImageElement): void;
  /** t = čas toku (s), e = vyhladená energia hudby 0..1. */
  draw(t: number, e: number): void;
}

export function makeLiveFx(g: Ctx, s: LiveScene, o: LiveOrient, density: number): LiveFx {
  const A: LiveAnchors = s[o];
  const orbA = orb(s.a), orbB = orb(s.b), orbW = orb("255,250,240", 1);
  const softA = orb(s.a, 0.5), softB = orb(s.b, 0.5), fog = orb("200,210,225", 0.35);
  const red = orb("255,50,60"), blue = orb("60,110,255");
  const lasA = beam(s.a, 0, true), lasB = beam(s.b, 0, true);
  const coneA = beam(s.a, 1, false), coneB = beam(s.b, 1, false);
  const ringA = ring(s.a), ringB = ring(s.b);
  let shard: HTMLCanvasElement | null = null;
  let W = 1, H = 1, S = 1, U = 1;
  let box = coverBox(1, 1, o);

  let seed = 187 + s.kind.length * 31;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const P = Array.from({ length: 120 }, () => ({ x: rnd(), y: rnd(), z: rnd(), p: rnd() * TAU, v: 0.5 + rnd() }));
  const n = (k: number) => Math.max(3, Math.round(k * density));

  const X = (p: Pt) => box.x + p[0] * box.w;
  const Y = (p: Pt) => box.y + p[1] * box.h;
  const put = (img: HTMLCanvasElement, x: number, y: number, r: number, a: number, ry = r) => {
    if (a <= 0.004) return;
    g.globalAlpha = Math.min(1, a);
    g.drawImage(img, x - r, y - ry, r * 2, ry * 2);
  };
  /** Lúč zo zdroja; ang 0 = nahor, kladný v smere hodinových ručičiek. */
  const ray = (img: HTMLCanvasElement, x: number, y: number, ang: number, len: number, wid: number, a: number) => {
    if (a <= 0.004) return;
    const c = Math.cos(ang) * S, sn = Math.sin(ang) * S;
    g.setTransform(c, sn, -sn, c, x * S, y * S);
    g.globalAlpha = Math.min(1, a);
    g.drawImage(img, -wid / 2, -len, wid, len);
    g.setTransform(S, 0, 0, S, 0, 0);
  };
  const breathe = (t: number, i: number, sp = 0.9) => 0.5 + 0.5 * Math.sin(t * sp + i * 1.7);
  const glows = (list: readonly Pt[] | undefined, img: HTMLCanvasElement, t: number, e: number, r: number, a: number) =>
    list?.forEach((p, i) => put(img, X(p), Y(p), r * U * (0.9 + 0.15 * e), a * (0.45 + 0.4 * breathe(t, i) + 0.45 * e)));
  const wrap = (v: number) => v - Math.floor(v);
  const edge = (u: number) => Math.min(1, u * 6, (1 - u) * 6);

  const motes = (img: HTMLCanvasElement, k: number, t: number, e: number, rise: number, size: number, a: number, off = 0) => {
    for (let i = 0; i < n(k); i++) {
      const q = P[(i + off) % 120];
      const u = wrap(q.y - t * rise * q.v);
      const x = (q.x + 0.03 * Math.sin(t * 0.5 * q.v + q.p)) * W;
      const tw = 0.55 + 0.45 * Math.sin(t * 1.3 * q.v + q.p);
      const al = a * tw * edge(u) * (0.75 + 0.5 * e);
      const rr = size * U * (0.8 + 1.2 * q.z);
      put(img, x, u * H, rr, al);
      if (img !== softA) put(orbW, x, u * H, rr * 0.3, al * 0.8);
    }
  };
  const mist = (img: HTMLCanvasElement, k: number, t: number, y0: number, y1: number, a: number) => {
    for (let i = 0; i < k; i++) {
      const q = P[100 + i];
      const u = wrap(q.x + t * 0.012 * q.v);
      const r = Math.max(W, H) * (0.22 + 0.14 * q.z);
      put(img, -r + u * (W + 2 * r), (y0 + (y1 - y0) * q.y) * H, r, a, r * 0.45);
    }
  };
  const shards = (k: number, t: number, e: number) => {
    if (!shard) return;
    g.globalCompositeOperation = "source-over";
    for (let i = 0; i < n(k); i++) {
      const q = P[60 + i];
      // Držia sa pri okrajoch, kde ich automat nezakrýva.
      const side = i % 2 ? 0.78 + q.x * 0.22 : q.x * 0.22;
      const u = wrap(q.y - t * 0.018 * q.v);
      const x = (o === "land" ? side : q.x) * W + Math.sin(t * 0.4 + q.p) * 12;
      const y = u * H;
      const r = U * (0.025 + 0.04 * q.z);
      const f = Math.floor(t * 10 * q.v + q.p * 3) % 16;
      g.globalAlpha = (0.3 + 0.35 * q.z + 0.2 * e) * edge(u);
      g.drawImage(shard, (f % 8) * 128, (f >> 3) * 128, 128, 128, x - r, y - r, r * 2, r * 2);
    }
    g.globalCompositeOperation = "lighter";
  };
  const floorY = () => box.y + A.floor * box.h;
  const shimmer = (img: HTMLCanvasElement, k: number, t: number, e: number) => {
    const fy = floorY();
    for (let i = 0; i < n(k); i++) {
      const q = P[30 + i];
      const y = fy + q.y * Math.max(20, H - fy);
      put(img, q.x * W + Math.sin(t * 0.6 + q.p) * 10, y, U * 0.06 * (0.5 + q.z), (0.12 + 0.2 * breathe(t, i, 1.6) + 0.15 * e), U * 0.008);
    }
  };

  const scenes: Record<LiveScene["kind"], (t: number, e: number) => void> = {
    crystal(t, e) {
      glows(A.glow, softA, t, e, 0.26, 0.55);
      glows(A.glow2, softB, t, e, 0.25, 0.5);
      const c = A.emit[0];
      for (let i = 0; i < 7; i++) {
        const ang = (i / 7) * TAU + t * 0.05;
        ray(coneA, X(c), Y(c), ang, Math.max(W, H) * 0.8, U * 0.3, 0.07 + 0.06 * breathe(t, i, 0.7) + 0.08 * e);
      }
      mist(softA, 5, t, 0.6, 1, 0.22);
      motes(orbA, 40, t, e, 0.03, 0.018, 0.8);
      shards(9, t, e);
    },
    garage(t, e) {
      glows(A.glow, softA, t, e, 0.28, 0.7);
      A.glow2?.forEach((p, i) => put(orbB, X(p), Y(p), U * 0.12, 0.3 + 0.5 * breathe(t, -i * 0.8, 2.2) + 0.2 * e));
      // Pás svetla prechádzajúci garážou.
      const u = wrap(t * 0.09);
      const fy = floorY();
      put(softA, -U * 0.4 + u * (W + U * 0.8), fy + (H - fy) * 0.45, U * 0.4, 0.5 + 0.3 * e, (H - fy) * 0.5);
      put(softB, W + U * 0.4 - wrap(u + 0.5) * (W + U * 0.8), H * 0.12, U * 0.35, 0.3 + 0.2 * e, U * 0.15);
      mist(fog, 7, t * 1.6, 0.25, 0.95, 0.35);
      shimmer(orbA, 14, t, e);
      motes(orbW, 24, t, e, 0.012, 0.01, 0.45);
    },
    storm(t, e) {
      // Polárna žiara: prekrývajúce sa mäkké závesy.
      const top = o === "land" ? 0.2 : 0.3;
      for (let i = 0; i < 14; i++) {
        const u = i / 13;
        const y = box.y + box.h * (top * (0.55 + 0.35 * Math.sin(u * 5 + t * 0.35)));
        put(softA, u * W, y, W * 0.09, 0.24 + 0.2 * breathe(t, i * 0.4, 0.8) + 0.15 * e, U * (0.16 + 0.08 * Math.sin(u * 7 - t * 0.5)));
      }
      glows(A.glow, softA, t, e, 0.22, 0.6);
      // Vzdialené blýskanie: pomalé rozsvietenie raz za ~9 s.
      const ph = wrap(t / 9);
      const fl = ph < 0.25 ? Math.sin((ph / 0.25) * Math.PI) ** 2 : 0;
      put(softB, X(A.emit[0]), Y(A.emit[0]), U * 0.6, 0.15 + 0.6 * fl);
      mist(fog, 5, t, 0.7, 1, 0.3);
      const fy = floorY();
      for (let i = 0; i < n(10); i++) {
        const q = P[40 + i];
        const u = wrap(t * 0.45 * q.v + q.p);
        const r = U * (0.01 + 0.06 * u);
        put(ringB, q.x * W, fy + q.y * (H - fy), r, 0.35 * (1 - u) * Math.min(1, u * 8), r * 0.3);
      }
      g.strokeStyle = "rgb(170,210,230)";
      g.lineWidth = 1;
      for (let pass = 0; pass < 2; pass++) {
        g.globalAlpha = pass ? 0.32 : 0.18;
        g.beginPath();
        for (let i = pass; i < n(110); i += 2) {
          const q = P[i];
          const u = wrap(q.y + t * (0.9 + pass * 0.4) * (0.8 + q.z * 0.4));
          const len = U * (0.03 + pass * 0.025);
          const x = q.x * (W + 100) - u * 80, y = u * (H + len) - len;
          g.moveTo(x, y);
          g.lineTo(x - len * 0.12, y + len);
        }
        g.stroke();
      }
    },
    laser(t, e) {
      const L = Math.hypot(W, H);
      // Choreografia: pomalé prelínanie medzi vejárom a krížením.
      const open = 0.35 + 0.3 * Math.sin(t * 0.45) + 0.15 * e;
      const mix = 0.5 + 0.5 * Math.sin(t * 0.22);
      A.emit.forEach((p, k) => {
        const x = X(p), y = Y(p);
        const sweep = Math.sin(t * 0.7 + k * 2.1) * 0.55;
        const cnt = density < 1 ? 5 : 7;
        for (let i = 0; i < cnt; i++) {
          const f = i / (cnt - 1) - 0.5;
          const img = (k + i) % 3 === 0 ? lasB : lasA;
          const a = (0.55 + 0.25 * breathe(t, i + k, 1.8) + 0.3 * e) * (k === 1 ? 1 : 0.6 + 0.4 * (k ? mix : 1 - mix));
          ray(img, x, y, sweep + f * open * 2.4, L * 0.9, U * 0.035, a);
        }
        put(orbA, x, y, U * 0.12, 0.7 + 0.3 * e);
        put(orbW, x, y, U * 0.025, 0.9);
        ray(k % 2 ? coneA : coneB, x, y + U * 0.08, Math.PI + Math.sin(t * 0.55 + k * 1.3) * 0.6, U * 0.9, U * 0.4, 0.22 + 0.15 * e);
      });
      // Dva spodné reflektory z rohov, viditeľné aj vedľa automatu.
      ray(coneA, -U * 0.05, H + 10, 0.35 + Math.sin(t * 0.5) * 0.25, L * 0.8, U * 0.45, 0.25 + 0.15 * e);
      ray(coneB, W + U * 0.05, H + 10, -0.35 - Math.sin(t * 0.5 + 1) * 0.25, L * 0.8, U * 0.45, 0.22 + 0.15 * e);
      const bc = 0.5 + 0.5 * Math.sin(t * 3);
      put(red, X(A.glow[0]), Y(A.glow[0]), U * 0.16, 0.25 + 0.55 * bc);
      put(blue, X(A.glow2![0]), Y(A.glow2![0]), U * 0.16, 0.25 + 0.55 * (1 - bc));
      shimmer(orbA, 12, t, e);
      motes(orbW, 16, t, e, 0.01, 0.01, 0.35);
    },
    garden(t, e) {
      glows(A.glow, softA, t, e, 0.3, 0.65);
      glows(A.glow2, softB, t, e, 0.18, 0.5);
      // Svetelné vlákna: oblúky zo stredu s bežiacimi impulzmi.
      const cx = X(A.emit[0]), cy = Y(A.emit[0]);
      const R = Math.max(W, H) * 0.75;
      const cnt = n(8);
      for (let i = 0; i < cnt; i++) {
        const dir = i % 2 ? 1 : -1;
        const k = Math.floor(i / 2) / Math.max(1, cnt / 2 - 1);
        const ex = cx + dir * R, ey = cy - R * (0.75 - k * 1.1);
        const qx = cx + dir * R * 0.45, qy = cy - R * (0.5 - k * 0.4) + Math.sin(t * 0.5 + i) * U * 0.08;
        const at = (u: number): [number, number] => {
          const v = 1 - u;
          return [v * v * cx + 2 * v * u * qx + u * u * ex, v * v * cy + 2 * v * u * qy + u * u * ey];
        };
        g.strokeStyle = "rgb(" + (i % 4 < 2 ? s.a : s.b) + ")";
        g.lineWidth = 1.2;
        g.globalAlpha = 0.14 + 0.12 * e;
        g.beginPath();
        g.moveTo(cx, cy);
        g.quadraticCurveTo(qx, qy, ex, ey);
        g.stroke();
        const img = i % 4 < 2 ? orbA : orbB;
        for (let j = 0; j < 2; j++) {
          const u = wrap(t * 0.16 + i * 0.37 + j * 0.5);
          for (let m = 0; m < 5; m++) {
            const [x, y] = at(Math.max(0, u - m * 0.012));
            put(img, x, y, U * (0.03 - m * 0.004), (0.8 - m * 0.15) * edge(u));
          }
        }
      }
      motes(orbB, 30, t, e, 0.012, 0.016, 0.85);
      motes(orbA, 14, t, e, 0.016, 0.016, 0.7, 50);
      shimmer(orbA, 10, t, e);
    },
    bar(t, e) {
      glows(A.glow, softA, t, e, 0.14, 0.75);
      glows(A.glow2, softB, t, e, 0.2, 0.6);
      const cx = X(A.emit[0]), cy = Y(A.emit[0]);
      for (let i = 0; i < n(14); i++) {
        const q = P[i];
        const u = wrap(t * 0.12 + i / 14);
        const x = cx + (q.x - 0.5) * U * 0.18 + Math.sin(u * 5 + q.p + t * 0.4) * U * 0.06 * u;
        put(fog, x, cy - u * U * 0.45, U * (0.05 + 0.1 * u), 0.5 * Math.sin(u * Math.PI));
      }
      for (let i = 0; i < n(22); i++) {
        const q = P[20 + i];
        const u = wrap(q.y - t * 0.015 * q.v);
        const x = q.x * W + Math.sin(t * 0.3 + q.p) * U * 0.04;
        put(i % 4 ? orbA : orbB, x, u * H, U * (0.03 + 0.07 * q.z), (0.18 + 0.2 * breathe(t, i) + 0.2 * e) * edge(u));
      }
      // Teplý závoj svetla zhora.
      ray(coneA, W * 0.15, -20, Math.PI - 0.3 + Math.sin(t * 0.3) * 0.12, H, U * 0.6, 0.14 + 0.1 * e);
      ray(coneA, W * 0.85, -20, Math.PI + 0.3 + Math.sin(t * 0.3 + 2) * 0.12, H, U * 0.6, 0.14 + 0.1 * e);
      motes(orbA, 24, t, e, 0.025, 0.012, 0.7, 70);
    },
    signal(t, e) {
      A.emit.forEach((p, k) => {
        for (let i = 0; i < 3; i++) {
          const u = wrap(t * 0.2 + i / 3 + k * 0.13);
          put(k % 2 ? ringB : ringA, X(p), Y(p), U * (0.05 + 0.6 * u), (0.24 + 0.18 * e) * (1 - u) ** 1.5 * Math.min(1, u * 6));
        }
        put(orbA, X(p), Y(p), U * 0.14, 0.6 + 0.3 * e);
        ray(k % 2 ? coneB : coneA, X(p), Y(p), Math.sin(t * 0.5 + k * 2) * 0.6, Math.hypot(W, H) * 0.7, U * 0.35, 0.2 + 0.12 * e);
      });
      mist(softB, 4, t, 0.5, 1, 0.25);
      shimmer(orbA, 12, t, e);
      motes(orbA, 24, t, e, 0.03, 0.012, 0.6);
    },
    infinity(t, e) {
      glows(A.glow, softA, t, e, 0.26, 0.55);
      glows(A.glow2, softB, t, e, 0.25, 0.5);
      const cx = W / 2, cy = H / 2, rx = W * 0.47, ry = H * 0.9;
      for (let c = 0; c < 3; c++) {
        const M = n(40);
        for (let m = 0; m < M; m++) {
          const a = t * 0.45 + (c * TAU) / 3 - (m * 0.7) / M;
          const d = 1 + Math.sin(a) ** 2;
          const f = 1 - m / M;
          put(c === 1 ? orbB : orbA, cx + (rx * Math.cos(a)) / d, cy + (ry * Math.sin(a) * Math.cos(a)) / d, U * (0.012 + 0.03 * f) * (1 + 0.3 * e), (14 / M) * f * f);
        }
      }
      mist(softA, 4, t, 0.6, 1, 0.22);
      motes(orbB, 36, t, e, 0.04, 0.016, 0.8);
      shards(10, t, e);
    },
    gold(t, e) {
      glows(A.glow, softB, t, e, 0.28, 0.6);
      glows(A.glow2, softA, t, e, 0.2, 0.6);
      const c = A.emit[0];
      for (let i = 0; i < 9; i++) ray(coneA, X(c), Y(c), (i / 9) * TAU - t * 0.04, Math.max(W, H) * 0.85, U * 0.28, 0.1 + 0.07 * breathe(t, i, 0.7) + 0.1 * e);
      motes(orbA, 60, t, e, 0.03, 0.018, 0.85);
      motes(softA, 10, t, e, 0.015, 0.1, 0.5, 70);
      shimmer(orbA, 10, t, e);
    },
  };

  return {
    resize(w, h, scale) {
      W = w; H = h; S = scale; U = Math.min(w, h) * (o === "port" ? 1.25 : 1);
      box = coverBox(w, h, o);
    },
    setShard(img) { shard = tinted(img, s.a); },
    draw(t, e) {
      g.setTransform(S, 0, 0, S, 0, 0);
      g.globalCompositeOperation = "source-over";
      g.clearRect(0, 0, W, H);
      g.globalCompositeOperation = "lighter";
      scenes[s.kind](t, e);
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
    },
  };
}
