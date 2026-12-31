/** Rozhranie medzi editorom a spracovaním zvuku. V APK beží natívne a streamovo, inde v pamäti prehliadača. */
import { buildPeaks, len, loudness, silenceBounds, snapZero, type Peaks, type Pcm } from "./dsp.ts";
import type { Clip } from "./edl.ts";
import { inspectTracks, isVideoFile } from "./video.ts";
import { encodeMp3, encodeWav, fin, kbpsFor, renderDoc, type Mp3Ctor, type Rendered, type Stage } from "./render.ts";

export interface Info { rate: number; ch: number; frames: number; kbps: number }
export interface Backend {
  readonly native: boolean;
  /** Vstup je video; editor a ukladanie používajú iba jeho zvukovú stopu. */
  readonly video?: boolean;
  loadStage?(): string;
  readonly format: string;
  readonly name: string;
  readonly size: number;
  open(short: boolean): Promise<Info>;
  render(clips: Clip[]): Promise<Rendered>;
  progress(): number;
  cancel(): void;
  /** n dvojíc [špička, rms] v rozsahu 0..1. */
  peaks(orig: boolean, a: number, b: number, n: number): Float32Array;
  snap(at: number): number;
  silence(r: [number, number][]): Promise<[number, number][]>;
  play(orig: boolean, from: number, to: number, loop: boolean, start: number): void;
  stop(): void;
  /** Aktuálna pozícia alebo -1, keď nehrá. */
  pos(): number;
  exportClip(i: number, wav: boolean, base: string): Promise<File>;
  original(): Promise<File>;
  measure(bytes: ArrayBuffer, short: boolean): Promise<number | null>;
  close(): void;
}

/* ---------- Natívne (admin-android AudioBridge) ---------- */
interface ParkAudio {
  call(id: number, m: string, json: string): void;
  progress(): number; cancel(): void; pos(): number; stop(): void;
  play(o: boolean, a: number, b: number, loop: boolean, s: number): void;
  peaks(o: boolean, a: number, b: number, n: number): string;
  snap(at: number): number;
}
const W = (typeof window !== "undefined" ? window : {}) as unknown as { ParkAudio?: ParkAudio; __parkAudio?: (id: number, ok: boolean, j: string) => void };
const waiting = new Map<number, { ok: (v: unknown) => void; no: (e: Error) => void }>();
let seq = 0;
W.__parkAudio = (id, ok, j) => { const w = waiting.get(id); if (!w) return; waiting.delete(id); const v = JSON.parse(j); if (ok) w.ok(v); else w.no(new Error(String(v))); };
function call<T>(m: string, body: object = {}): Promise<T> {
  return new Promise<T>((ok, no) => { const id = ++seq; waiting.set(id, { ok: ok as (v: unknown) => void, no }); W.ParkAudio!.call(id, m, JSON.stringify(body)); });
}
export const hasNative = () => Boolean(W.ParkAudio);
const LUT = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2);
async function grab(url: string, name: string, type: string) {
  const r = await fetch(url); if (!r.ok) throw new Error("read");
  return new File([await r.blob()], name, { type });
}
let measuring: Promise<unknown> = Promise.resolve();

export async function pickNative(): Promise<Backend | null> {
  const f = await call<{ name: string; size: number; video?: boolean } | null>("pick");
  if (!f) return null;
  const N = W.ParkAudio!;
  return {
    native: true, format: "AAC", name: f.name, size: f.size, video: Boolean(f.video ?? isVideoFile({ name: f.name, type: "" })),
    open: (short) => call("open", { short }),
    render: (clips) => call("render", { clips }),
    progress: () => N.progress(), cancel: () => N.cancel(),
    peaks(o, a, b, n) {
      const s = atob(N.peaks(o, Math.floor(a), Math.ceil(b), n)), out = new Float32Array(n * 2);
      for (let i = 0; i < s.length && i < out.length; i++) out[i] = LUT[s.charCodeAt(i)];
      return out;
    },
    snap: (at) => N.snap(Math.round(at)),
    silence: async (r) => (await call<{ r: [number, number][] }>("silence", { r })).r,
    play: (o, a, b, l, s) => N.play(o, a, b, l, s), stop: () => N.stop(), pos: () => N.pos(),
    async exportClip(i, wav, base) { const r = await call<{ url: string; mime: string; ext: string }>("export", { i, wav }); return grab(r.url, base + "." + r.ext, r.mime); },
    async original() { const r = await call<{ url: string; name: string; mime: string }>("original"); return grab(r.url, r.name, r.mime); },
    measure(bytes, short) {
      const job = measuring.then(async () => {
        await call("upBegin");
        const u = new Uint8Array(bytes);
        for (let i = 0; i < u.length; i += 393216) {
          const part = u.subarray(i, i + 393216); let s = "";
          for (let k = 0; k < part.length; k += 8192) s += String.fromCharCode(...part.subarray(k, k + 8192));
          await call("upChunk", { d: btoa(s) });
        }
        return (await call<{ lufs: number | null }>("measure", { short })).lufs;
      });
      measuring = job.catch(() => null);
      return job;
    },
    close() { N.stop(); N.cancel(); void call("close").catch(() => {}); },
  };
}

/* ---------- Prehliadač ---------- */
const RATE = 44100;
/** Len záložná cesta v prehliadači drží zvuk v pamäti. */
export const WEB_MAX_S = 600;
const tick = () => new Promise<void>((r) => setTimeout(r, 0));
export const fromBuffer = (b: AudioBuffer): Pcm => ({ rate: b.sampleRate, ch: Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, i) => b.getChannelData(i)) });
const decode = async (bytes: ArrayBuffer) => fromBuffer(await new OfflineAudioContext(2, 1, RATE).decodeAudioData(bytes.slice(0)));
function probe(f: Blob): Promise<number> {
  return new Promise((res) => {
    const u = URL.createObjectURL(f), el = new Audio();
    const end = () => { const d = el.duration; el.onloadedmetadata = el.onerror = null; URL.revokeObjectURL(u); res(Number.isFinite(d) ? d : 0); };
    el.preload = "metadata"; el.onloadedmetadata = el.onerror = end; setTimeout(end, 6000); el.src = u;
  });
}

/** Celý pôvodný zvuk videa bez obrazu, v rovnakom formáte ako ostatné exporty editora. */
async function audioOnly(p: Pcm, name: string): Promise<File> {
  const base = name.replace(/\.[a-z0-9]{2,5}$/i, "").slice(0, 70) || "Zvuk";
  const frames = len(p);
  if (frames / RATE <= 30 && 44 + frames * p.ch.length * 2 <= 50 * 1024 * 1024)
    return new File([encodeWav(p) as BlobPart], base + ".wav", { type: "audio/wav" });
  const { Mp3Encoder } = await import("../../../admin-android/third_party/lamejs/lamejs.js");
  return new File([encodeMp3(p, Mp3Encoder as Mp3Ctor) as BlobPart], base + ".mp3", { type: "audio/mpeg" });
}

export function webBackend(input: File): Backend {
  let file: File | null = input;
  let video = isVideoFile(input), extracted: File | null = null, loadProg = -1, stageText = "", closed = false;
  let src: Pcm, out: Pcm, info: Rendered, mode: "long" | "short" = "long", gen = 0;
  const cache = new Map<string, Stage>(), pk = new Map<Pcm, Peaks>();
  let ctx: AudioContext | null = null, node: AudioBufferSourceNode | null = null;
  const bufs = new Map<Pcm, AudioBuffer>();
  let pl = { t0: 0, a: 0, b: 0, s: 0, loop: false };
  const stop = () => { if (node) { node.onended = null; try { node.stop(); } catch { /* už stojí */ } node.disconnect(); node = null; } };
  return {
    native: false, format: "MP3", name: input.name, size: input.size,
    get video() { return video; },
    loadStage: () => stageText,
    async open(short) {
      mode = short ? "short" : "long";
      const f = input;
      if (video) {
        loadProg = 0.08; stageText = "Kontrolujem zvukovú stopu videa";
        await tick();
        const tracks = await inspectTracks(f);
        if (closed) throw new Error("cancel");
        // Staršie zvukové .webm bez obrazu zostávajú bežným zvukovým súborom.
        if (tracks && !tracks.video && tracks.audio && (f.name.toLowerCase().endsWith(".webm") || f.type === "video/webm")) video = false;
        if (video && tracks && !tracks.audio) throw new Error("video-noaudio");
      }
      if (video) { loadProg = 0.18; stageText = "Zisťujem dĺžku videa"; }
      if ((await probe(f)) > WEB_MAX_S) throw new Error("long");
      if (closed) throw new Error("cancel");
      if (video) {
        try {
          const size = f.size;
          const data = new Uint8Array(size);
          const chunk = 8 * 1024 * 1024;
          for (let p = 0; p < size; p += chunk) {
            data.set(new Uint8Array(await f.slice(p, Math.min(size, p + chunk)).arrayBuffer()), p);
            if (closed) throw new Error("cancel");
            loadProg = 0.25 + 0.3 * Math.min(1, (p + chunk) / Math.max(1, size));
            stageText = "Načítavam video";
          }
          loadProg = 0.6; stageText = "Oddeľujem zvuk od videa";
          await tick();
          // OfflineAudioContext dekóduje iba zvukovú stopu.
          src = fromBuffer(await new OfflineAudioContext(2, 1, RATE).decodeAudioData(data.buffer));
        } catch (e) {
          if (closed || (e as Error).message === "cancel") throw new Error("cancel");
          throw new Error("video-decode");
        }
        if (len(src) < 64) throw new Error("video-noaudio");
        loadProg = 0.85; stageText = "Pripravujem zvuk na úpravu";
        await tick();
        out = src;
        file = null;
        loadProg = 1;
      } else {
        src = out = await decode(await f.arrayBuffer());
        if (len(src) < 64) throw new Error("noaudio");
      }
      return { rate: RATE, ch: src.ch.length, frames: len(src), kbps: kbpsFor(src.ch.length) };
    },
    async render(clips) {
      const g = ++gen; await tick();
      if (g !== gen) throw new Error("cancel");
      const r = renderDoc(src, clips, mode, cache);
      pk.delete(out); bufs.delete(out);
      out = r.pcm; info = r.info; return info;
    },
    progress: () => video && loadProg < 1 ? loadProg : -1, cancel: () => { gen++; },
    peaks(o, a, b, n) {
      const p = o ? src : out, res = new Float32Array(n * 2), per = (b - a) / n, L = len(p);
      let P = pk.get(p); if (!P) { P = buildPeaks(p); pk.set(p, P); }
      for (let i = 0; i < n; i++) {
        let m = 0, e = 0, k = 0;
        if (per >= P.block) {
          const x = Math.floor((a + i * per) / P.block), y = Math.min(P.max.length, Math.max(x + 1, Math.floor((a + (i + 1) * per) / P.block)));
          for (let j = x; j < y; j++) { if (P.max[j] > m) m = P.max[j]; e += P.rms[j] ** 2; k++; }
        } else {
          const x = Math.floor(a + i * per), y = Math.min(L, Math.max(x + 1, Math.floor(a + (i + 1) * per)));
          for (let j = x; j < y; j++) for (const c of p.ch) { const v = Math.abs(c[j]); if (v > m) m = v; e += v * v; k++; }
        }
        res[i * 2] = Math.min(1, m); res[i * 2 + 1] = Math.sqrt(e / Math.max(1, k));
      }
      return res;
    },
    snap: (at) => snapZero(out, at),
    silence: async (r) => r.map(([a, b]) => silenceBounds(out, a, b)),
    play(o, a, b, loop, s) {
      stop();
      const p = o ? src : out;
      ctx ??= new AudioContext(); void ctx.resume();
      let buf = bufs.get(p);
      if (!buf) { buf = ctx.createBuffer(p.ch.length, len(p), p.rate); p.ch.forEach((c, i) => buf!.getChannelData(i).set(c)); bufs.set(p, buf); }
      const n = ctx.createBufferSource(); n.buffer = buf; n.connect(ctx.destination);
      pl = { t0: ctx.currentTime, a, b, s, loop };
      if (loop) { n.loop = true; n.loopStart = a / RATE; n.loopEnd = b / RATE; n.start(0, s / RATE); }
      else n.start(0, s / RATE, (b - s) / RATE);
      n.onended = () => { if (node === n) node = null; };
      node = n;
    },
    stop,
    pos() {
      if (!node || !ctx) return -1;
      const t = pl.s + (ctx.currentTime - pl.t0) * RATE;
      return pl.loop ? pl.a + ((t - pl.a) % (pl.b - pl.a)) : Math.min(t, pl.b);
    },
    async exportClip(i, wav, base) {
      await tick();
      const c = info.clips[i], p = { rate: RATE, ch: out.ch.map((x) => x.subarray(c.start, c.start + c.len)) };
      if (wav) return new File([encodeWav(p) as BlobPart], base + ".wav", { type: "audio/wav" });
      const { Mp3Encoder } = await import("../../../admin-android/third_party/lamejs/lamejs.js");
      return new File([encodeMp3(p, Mp3Encoder as Mp3Ctor) as BlobPart], base + ".mp3", { type: "audio/mpeg" });
    },
    original: async () => {
      if (video) {
        if (closed || !src) throw new Error("video-decode");
        const duration = len(src) / RATE;
        if (duration > 30 && duration * kbpsFor(src.ch.length) * 125 > 50 * 1024 * 1024) throw new Error("size");
        await tick();
        extracted ??= await audioOnly(src, input.name);
        if (extracted.size > 50 * 1024 * 1024) throw new Error("size");
        return extracted;
      }
      if (!file) throw new Error("read");
      return file;
    },
    measure: async (bytes, short) => fin(loudness(await decode(bytes), short ? "short" : "long")),
    close() { closed = true; gen++; stop(); void ctx?.close(); cache.clear(); pk.clear(); bufs.clear(); extracted = null; file = null; },
  };
}
