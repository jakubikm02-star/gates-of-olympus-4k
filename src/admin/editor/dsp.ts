/** Čisté DSP pre editor zvuku. Bez DOM a Web Audio, beží vo workeri aj v testoch. */

export interface Pcm { rate: number; ch: Float32Array[] }
export const len = (p: Pcm) => p.ch[0]?.length ?? 0;
export const dbToLin = (db: number) => Math.pow(10, db / 20);
export const linToDb = (g: number) => (g > 0 ? 20 * Math.log10(g) : -Infinity);
const alloc = (p: Pcm, n: number): Pcm => ({ rate: p.rate, ch: p.ch.map(() => new Float32Array(Math.max(0, n))) });

export function peak(p: Pcm): number {
  let m = 0;
  for (const c of p.ch) for (let i = 0; i < c.length; i++) { const v = c[i] < 0 ? -c[i] : c[i]; if (v > m) m = v; }
  return m;
}

const mono = (p: Pcm, i: number) => (p.ch.length > 1 ? (p.ch[0][i] + p.ch[1][i]) * 0.5 : p.ch[0][i]);

/** Najbližší prechod nulou v okolí (predvolene 12 ms). Keď žiadny nie je, najtichšia vzorka. */
export function snapZero(p: Pcm, at: number, radius = Math.round(p.rate * 0.012)): number {
  const n = len(p);
  at = Math.max(0, Math.min(n, Math.round(at)));
  if (at === 0 || at === n) return at;
  let best = at, bestV = Infinity;
  for (let d = 0; d <= radius; d++) {
    for (const i of d ? [at + d, at - d] : [at]) {
      if (i <= 0 || i >= n) continue;
      const a = mono(p, i - 1), b = mono(p, i);
      if ((a <= 0 && b >= 0) || (a >= 0 && b <= 0)) return Math.abs(a) < Math.abs(b) ? i - 1 : i;
      if (Math.abs(b) < bestV) { bestV = Math.abs(b); best = i; }
    }
  }
  return best;
}

/** Hranice zvuku bez ticha na začiatku a konci. Prah je voči špičke, najnižšie -60 dBFS. */
export function silenceBounds(p: Pcm, from = 0, to = len(p), relDb = -45): [number, number] {
  let m = 0;
  for (const c of p.ch) for (let i = from; i < to; i++) { const v = Math.abs(c[i]); if (v > m) m = v; }
  if (m < 1e-4) return [from, to];
  const th = Math.max(m * dbToLin(relDb), dbToLin(-60));
  const loud = (i: number) => { for (const c of p.ch) if (Math.abs(c[i]) > th) return true; return false; };
  let a = from; while (a < to && !loud(a)) a++;
  let b = to - 1; while (b > a && !loud(b)) b--;
  return [Math.max(from, a - Math.round(p.rate * 0.003)), Math.min(to, b + 1 + Math.round(p.rate * 0.02))];
}

export type Curve = "linear" | "smooth" | "soft" | "fast";
/** t 0..1 → zosilnenie 0..1. */
export function curveAt(c: Curve, t: number): number {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  switch (c) {
    case "smooth": return 0.5 - 0.5 * Math.cos(Math.PI * t);
    case "soft": return t * t * t;
    case "fast": return Math.sin((t * Math.PI) / 2);
    default: return t;
  }
}

export function applyFades(p: Pcm, inS: number, outS: number, c: Curve): void {
  const n = len(p);
  let fi = Math.round(inS * p.rate), fo = Math.round(outS * p.rate);
  if (fi + fo > n) { const k = n / (fi + fo); fi = Math.floor(fi * k); fo = Math.floor(fo * k); }
  for (const d of p.ch) {
    for (let i = 0; i < fi; i++) d[i] *= curveAt(c, i / fi);
    for (let i = 0; i < fo; i++) d[n - 1 - i] *= curveAt(c, i / fo);
  }
}

/** Prevzorkovanie s Catmull-Rom interpoláciou; factor > 1 zrýchli a zvýši tón. */
export function resample(p: Pcm, factor: number, outLen = Math.max(1, Math.round(len(p) / factor))): Pcm {
  const n = len(p), o = alloc(p, outLen);
  const step = n / outLen;
  // Pri zrýchlení jednoduché priemerovanie proti aliasingu.
  const taps = step > 1.5 ? Math.min(4, Math.ceil(step)) : 1;
  p.ch.forEach((s, k) => {
    const d = o.ch[k];
    const g = (i: number) => s[i < 0 ? 0 : i >= n ? n - 1 : i];
    for (let i = 0; i < outLen; i++) {
      let acc = 0;
      for (let t = 0; t < taps; t++) {
        const x = i * step + (taps > 1 ? (t / taps - 0.5) * step : 0);
        const j = Math.floor(x), f = x - j;
        const inside = j >= 1 && j + 2 < n;
        const y0 = inside ? s[j - 1] : g(j - 1), y1 = inside ? s[j] : g(j), y2 = inside ? s[j + 1] : g(j + 1), y3 = inside ? s[j + 2] : g(j + 2);
        acc += y1 + 0.5 * f * (y2 - y0 + f * (2 * y0 - 5 * y1 + 4 * y2 - y3 + f * (3 * (y1 - y2) + y3 - y0)));
      }
      d[i] = acc / taps;
    }
  });
  return o;
}

/**
 * WSOLA: zmení dĺžku bez zmeny výšky tónu. ratio > 1 predĺži.
 * Hľadanie zarovnania beží na zmiešanom kanáli, takže stereo obraz ostáva.
 */
export function wsola(p: Pcm, ratio: number): Pcm {
  const n = len(p), outLen = Math.max(1, Math.round(n * ratio));
  if (Math.abs(ratio - 1) < 1e-4 || n < 64) return p;
  const hop = Math.max(32, Math.min(Math.round(p.rate * 0.02), Math.floor(n / 6)));
  const win = hop * 2, seek = Math.round(hop * 0.6);
  const w = new Float32Array(win);
  for (let i = 0; i < win; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / win);
  const mix = new Float32Array(n + win * 2 + seek);
  if (p.ch.length > 1) for (let i = 0; i < n; i++) mix[i] = (p.ch[0][i] + p.ch[1][i]) * 0.5; else mix.set(p.ch[0]);
  const total = outLen + win;
  const acc = p.ch.map(() => new Float32Array(total));
  const norm = new Float32Array(total);
  const maxStart = Math.max(0, n - win);
  const dec = 4;
  const score = (a: number, b: number, st: number) => {
    let xy = 0, yy = 1e-9;
    for (let i = 0; i < hop; i += st) { const y = mix[b + i]; xy += mix[a + i] * y; yy += y * y; }
    return xy / Math.sqrt(yy);
  };
  let prev = 0;
  for (let o = 0, k = 0; o < outLen; o += hop, k++) {
    let s = 0;
    if (k > 0) {
      const ideal = Math.min(maxStart, Math.round(o / ratio));
      const nat = prev + hop;
      const lo = Math.max(0, ideal - seek), hi = Math.min(maxStart, ideal + seek);
      s = ideal;
      if (nat + hop <= mix.length && hi > lo) {
        let best = -Infinity;
        for (let c = lo; c <= hi; c += dec * 2) { const v = score(nat, c, dec * 2); if (v > best) { best = v; s = c; } }
        const c0 = s; best = -Infinity;
        for (let c = Math.max(lo, c0 - dec * 2); c <= Math.min(hi, c0 + dec * 2); c++) { const v = score(nat, c, 2); if (v > best) { best = v; s = c; } }
      }
    }
    for (let i = 0; i < win; i++) {
      const g = k === 0 && i < hop ? 1 : w[i];
      norm[o + i] += g;
      const si = s + i;
      if (si < n) for (let c = 0; c < acc.length; c++) acc[c][o + i] += p.ch[c][si] * g;
    }
    prev = s;
  }
  const out: Pcm = { rate: p.rate, ch: acc.map((a) => a.subarray(0, outLen)) };
  for (const d of out.ch) for (let i = 0; i < outLen; i++) if (norm[i] > 1e-3) d[i] /= norm[i];
  return out;
}

/** stretch: násobok dĺžky bez zmeny tónu; speed: rýchlosť s tónom; semis: posun tónu bez zmeny dĺžky. */
export function timePitch(p: Pcm, stretch: number, speed: number, semis: number): Pcm {
  const n = len(p);
  const target = Math.max(1, Math.round((n * stretch) / speed));
  const shift = speed * Math.pow(2, semis / 12);
  if (Math.abs(shift - 1) < 1e-4) return wsola(p, stretch / speed);
  const mid = wsola(p, (stretch / speed) * shift);
  return resample(mid, shift, target);
}

/** Plynulá slučka: koniec sa prelína do začiatku (rovnaký výkon). Výsledok je kratší o prelínanie. */
export function crossfadeLoop(p: Pcm, sec: number): Pcm {
  const n = len(p);
  const x = Math.min(Math.round(sec * p.rate), Math.floor(n / 2));
  if (x < 8) return p;
  const m = n - x;
  return { rate: p.rate, ch: p.ch.map((s) => {
    const d = s.slice(0, m);
    for (let i = 0; i < x; i++) { const t = (i / x) * Math.PI * 0.5; d[i] = s[i] * Math.sin(t) + s[m + i] * Math.cos(t); }
    return d;
  }) };
}

/* ---------- Hlasitosť podľa ITU-R BS.1770 ---------- */
function kEnergy(p: Pcm, hop: number): Float64Array {
  const fs = p.rate, n = len(p);
  let f0 = 1681.974450955533, Q = 0.7071752369554196, K = Math.tan((Math.PI * f0) / fs);
  const Vh = Math.pow(10, 3.999843853973347 / 20), Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const b0 = (Vh + (Vb * K) / Q + K * K) / a0, b1 = (2 * (K * K - Vh)) / a0, b2 = (Vh - (Vb * K) / Q + K * K) / a0, a1 = (2 * (K * K - 1)) / a0, a2 = (1 - K / Q + K * K) / a0;
  f0 = 38.13547087602444; Q = 0.5003270373238773; K = Math.tan((Math.PI * f0) / fs); a0 = 1 + K / Q + K * K;
  const c1 = (2 * (K * K - 1)) / a0, c2 = (1 - K / Q + K * K) / a0;
  const blocks = new Float64Array(Math.max(1, Math.ceil(n / hop)));
  const weight = p.ch.length === 1 ? 2 : 1; // mono hrá v hre z oboch strán
  for (const s of p.ch) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
    for (let b = 0; b < blocks.length; b++) {
      let e = 0;
      const end = Math.min(n, (b + 1) * hop);
      for (let i = b * hop; i < end; i++) {
        const x = s[i];
        const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        x2 = x1; x1 = x; y2 = y1; y1 = y;
        const z = y - c1 * z1 - c2 * z2;
        e += (z - 2 * z1 + z2) ** 2;
        z2 = z1; z1 = z;
      }
      blocks[b] += e * weight;
    }
  }
  return blocks;
}
const lufsOf = (e: number) => (e > 0 ? -0.691 + 10 * Math.log10(e) : -Infinity);

/**
 * Hlasitosť v LUFS. Integrovaná s hradlovaním (BS.1770-4).
 * mode "short" = najhlasnejšie 400 ms okno, vhodné na porovnanie krátkych efektov.
 */
export function loudness(p: Pcm, mode: "long" | "short" = "long"): number {
  const n = len(p);
  if (!n) return -Infinity;
  const hop = Math.round(p.rate * 0.1), win = hop * 4;
  const e = kEnergy(p, hop);
  if (n < win) { let s = 0; for (const v of e) s += v; return lufsOf(s / (mode === "short" ? win : n)); }
  const full = Math.floor(n / hop), w: number[] = [];
  for (let i = 0; i + 4 <= full; i++) w.push((e[i] + e[i + 1] + e[i + 2] + e[i + 3]) / win);
  if (mode === "short") {
    if (n % hop) { const i = e.length - 4; w.push((e[i] + e[i + 1] + e[i + 2] + e[i + 3]) / win); }
    let m = 0; for (const v of w) if (v > m) m = v;
    return lufsOf(m);
  }
  const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  const abs = w.filter((v) => lufsOf(v) > -70);
  if (!abs.length) return -Infinity;
  const rel = lufsOf(avg(abs)) - 10;
  return lufsOf(avg(abs.filter((v) => lufsOf(v) > rel)));
}

/** Zosilnenie s dopredným limiterom, aby špičky neprekročili strop. Vracia najväčšie stlačenie v dB. */
export function applyGain(p: Pcm, g: number, ceiling = dbToLin(-1)): number {
  const n = len(p);
  let m = 0;
  for (const c of p.ch) for (let i = 0; i < n; i++) { c[i] *= g; const v = Math.abs(c[i]); if (v > m) m = v; }
  if (m <= ceiling) return 0;
  // Limiter zasiahne, len keď by signál prekročil 0 dBFS.
  if (m <= 1) return 0;
  // Hlasný master nestláčame pod jeho pôvodnú špičku.
  ceiling = Math.max(ceiling, Math.min(0.999, m / g));
  const look = Math.max(1, Math.round(p.rate * 0.003));
  const rel = Math.exp(-1 / (p.rate * 0.08));
  const env = new Float32Array(n);
  let minG = 1;
  for (let i = 0; i < n; i++) {
    let v = Math.abs(p.ch[0][i]);
    if (p.ch.length > 1) v = Math.max(v, Math.abs(p.ch[1][i]));
    const r = v > ceiling ? ceiling / v : 1;
    env[i] = r; if (r < minG) minG = r;
  }
  const att = 1 / look;
  for (let i = n - 2; i >= 0; i--) { const lim = env[i + 1] + att; if (env[i] > lim) env[i] = lim; }
  let cur = 1;
  for (let i = 0; i < n; i++) {
    cur = env[i] < cur ? env[i] : env[i] + (cur - env[i]) * rel;
    for (const c of p.ch) c[i] *= cur;
  }
  return -linToDb(minG);
}

/** Prehľad pre kreslenie: min/max a RMS po blokoch. */
export interface Peaks { block: number; max: Float32Array; rms: Float32Array }
export function buildPeaks(p: Pcm, block = 128): Peaks {
  const n = len(p), k = Math.ceil(n / block);
  const max = new Float32Array(k), rms = new Float32Array(k);
  for (let b = 0; b < k; b++) {
    let m = 0, e = 0; const end = Math.min(n, (b + 1) * block);
    for (let i = b * block; i < end; i++) for (const c of p.ch) { const v = c[i]; const a = v < 0 ? -v : v; if (a > m) m = a; e += v * v; }
    max[b] = m; rms[b] = Math.sqrt(e / Math.max(1, (end - b * block) * p.ch.length));
  }
  return { block, max, rms };
}
