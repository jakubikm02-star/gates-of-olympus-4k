/** Vykreslenie zoznamu úprav v pamäti (záložná cesta mimo APK). Rovnaké poradie krokov ako Engine.java. */
import { applyFades, applyGain, crossfadeLoop, dbToLin, len, loudness, timePitch, type Pcm } from "./dsp.ts";
import { bodyLen, type Clip, type Seg } from "./edl.ts";

export interface ClipInfo { start: number; len: number; raw: number | null; lufs: number | null; gainDb: number; limited: number }
export interface Rendered { frames: number; clips: ClipInfo[] }
export const fin = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function assemble(src: Pcm, segs: Seg[]): Pcm {
  const total = len(src), n = segs.reduce((s, x) => s + x.b - x.a, 0);
  return { rate: src.rate, ch: src.ch.map((c) => {
    const d = new Float32Array(n); let o = 0;
    for (const s of segs) {
      const k = s.b - s.a, edge = Math.min(Math.floor(k / 4), Math.round(src.rate * 0.002));
      const fi = s.rev ? s.b < total : s.a > 0, fo = s.rev ? s.a > 0 : s.b < total;
      for (let i = 0; i < k; i++) {
        let v = c[s.rev ? s.b - 1 - i : s.a + i];
        if (fi && i < edge) v *= i / edge;
        if (fo && k - 1 - i < edge) v *= (k - 1 - i) / edge;
        d[o + i] = v;
      }
      o += k;
    }
    return d;
  }) };
}

export function fit(p: Pcm, n: number): Pcm {
  if (len(p) === n) return p;
  return { rate: p.rate, ch: p.ch.map((c) => { const d = new Float32Array(n); d.set(c.subarray(0, n)); return d; }) };
}

export interface Stage { pcm: Pcm; lufs: number }
export const stageKey = (c: Clip) => JSON.stringify([c.segs, c.fx.stretch, c.fx.speed, c.fx.semis]);
export function stage(src: Pcm, c: Clip, mode: "long" | "short"): Stage {
  const pcm = fit(timePitch(assemble(src, c.segs), c.fx.stretch, c.fx.speed, c.fx.semis), bodyLen(c));
  return { pcm, lufs: loudness(pcm, mode) };
}

export function finish(st: Stage, c: Clip, mode: "long" | "short"): { pcm: Pcm; info: ClipInfo } {
  const f = c.fx;
  let p = crossfadeLoop(st.pcm, f.xfade);
  if (p === st.pcm) p = { rate: p.rate, ch: p.ch.map((x) => x.slice()) };
  applyFades(p, f.fadeIn, f.fadeOut, f.curve);
  let g = f.gainDb;
  if (f.norm !== null && Number.isFinite(st.lufs)) g += Math.max(-30, Math.min(30, f.norm - st.lufs));
  const limited = applyGain(p, dbToLin(g));
  return { pcm: p, info: { start: 0, len: len(p), raw: fin(st.lufs), lufs: fin(loudness(p, mode)), gainDb: g, limited } };
}

export function renderDoc(src: Pcm, clips: Clip[], mode: "long" | "short", cache = new Map<string, Stage>()): { pcm: Pcm; info: Rendered } {
  const used = new Set<string>();
  const parts = clips.map((c) => {
    const k = stageKey(c); used.add(k);
    let s = cache.get(k); if (!s) { s = stage(src, c, mode); cache.set(k, s); }
    return finish(s, c, mode);
  });
  for (const k of [...cache.keys()]) if (!used.has(k)) cache.delete(k);
  let at = 0;
  for (const p of parts) { p.info.start = at; at += p.info.len; }
  const pcm = parts.length === 1 ? parts[0].pcm : { rate: src.rate, ch: src.ch.map((_, i) => { const d = new Float32Array(at); for (const p of parts) d.set(p.pcm.ch[i], p.info.start); return d; }) };
  return { pcm, info: { frames: at, clips: parts.map((p) => p.info) } };
}

export const toI16 = (c: Float32Array) => { const o = new Int16Array(c.length); for (let i = 0; i < c.length; i++) o[i] = Math.max(-32768, Math.min(32767, Math.round(c[i] * 32768))); return o; };

export function encodeWav(p: Pcm): Uint8Array {
  const n = len(p), ch = p.ch.length, b = new ArrayBuffer(44 + n * ch * 2), v = new DataView(b);
  const s = (o: number, t: string) => { for (let i = 0; i < 4; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  s(0, "RIFF"); v.setUint32(4, 36 + n * ch * 2, true); s(8, "WAVE"); s(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
  v.setUint32(24, p.rate, true); v.setUint32(28, p.rate * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); s(36, "data"); v.setUint32(40, n * ch * 2, true);
  const d = p.ch.map(toI16);
  for (let i = 0; i < n; i++) for (let k = 0; k < ch; k++) v.setInt16(44 + (i * ch + k) * 2, d[k][i], true);
  return new Uint8Array(b);
}

export type Mp3Ctor = new (ch: number, rate: number, kbps: number) => { encodeBuffer(l: Int16Array, r?: Int16Array): Uint8Array | Int8Array; flush(): Uint8Array | Int8Array };
export const kbpsFor = (ch: number) => (ch === 1 ? 96 : 160);
export function encodeMp3(p: Pcm, Enc: Mp3Ctor): Uint8Array {
  const ch = p.ch.map(toI16), enc = new Enc(ch.length, p.rate, kbpsFor(ch.length)), parts: Uint8Array[] = [];
  const add = (x: Uint8Array | Int8Array) => { if (x.length) parts.push(new Uint8Array(x.buffer.slice(x.byteOffset, x.byteOffset + x.length) as ArrayBuffer)); };
  for (let i = 0; i < ch[0].length; i += 1152) add(ch.length > 1 ? enc.encodeBuffer(ch[0].subarray(i, i + 1152), ch[1].subarray(i, i + 1152)) : enc.encodeBuffer(ch[0].subarray(i, i + 1152)));
  add(enc.flush());
  const out = new Uint8Array(parts.reduce((s, x) => s + x.length, 0)); let o = 0;
  for (const x of parts) { out.set(x, o); o += x.length; }
  return out;
}
