/** Nedeštruktívny zoznam úprav. Zdrojové audio sa nikdy nemení, mení sa len tento popis. */
import type { Curve } from "./dsp.ts";

export interface Seg { a: number; b: number; rev?: boolean }
export interface Fx {
  /** Násobok dĺžky bez zmeny tónu. */
  stretch: number;
  /** Rýchlosť, tón ide s ňou. */
  speed: number;
  /** Posun tónu v poltónoch. */
  semis: number;
  fadeIn: number; fadeOut: number; curve: Curve;
  gainDb: number;
  /** Cieľová hlasitosť v LUFS alebo null. */
  norm: number | null;
  /** Prelínanie slučky v sekundách. */
  xfade: number;
}
export interface Clip { id: number; segs: Seg[]; fx: Fx; on: boolean }
export interface Doc { clips: Clip[]; next: number }

export const STRETCH_MIN = 0.5, STRETCH_MAX = 2, SPEED_MIN = 0.5, SPEED_MAX = 2, SEMIS = 12, GAIN_MIN = -24, GAIN_MAX = 24;
export const FX0: Fx = { stretch: 1, speed: 1, semis: 0, fadeIn: 0, fadeOut: 0, curve: "smooth", gainDb: 0, norm: null, xfade: 0 };

export const newDoc = (frames: number, fx: Partial<Fx> = {}): Doc => ({ clips: [{ id: 1, segs: [{ a: 0, b: frames }], fx: { ...FX0, ...fx }, on: true }], next: 2 });
export const segLen = (s: Seg[]) => s.reduce((n, x) => n + (x.b - x.a), 0);
export const ratio = (f: Fx) => f.stretch / f.speed;
export const bodyLen = (c: Clip) => Math.max(1, Math.round(segLen(c.segs) * ratio(c.fx)));
export function xfadeLen(f: Fx, body: number, rate: number): number {
  const x = Math.min(Math.round(f.xfade * rate), Math.floor(body / 2));
  return x < 8 ? 0 : x;
}
export const clipLen = (c: Clip, rate: number) => { const b = bodyLen(c); return b - xfadeLen(c.fx, b, rate); };

export interface Span { id: number; start: number; len: number; body: number; src: number }
export function layout(d: Doc, rate: number): Span[] {
  let at = 0;
  return d.clips.map((c) => { const s = { id: c.id, start: at, len: clipLen(c, rate), body: bodyLen(c), src: segLen(c.segs) }; at += s.len; return s; });
}
export const totalLen = (l: Span[]) => (l.length ? l[l.length - 1].start + l[l.length - 1].len : 0);
export function clipAt(l: Span[], t: number): number {
  for (let i = 0; i < l.length; i++) if (t < l[i].start + l[i].len) return i;
  return l.length - 1;
}
/** Pozícia vo výstupe → pozícia v strihu daného klipu. */
function toSrc(s: Span, t: number): number {
  const o = t - s.start;
  if (o <= 0) return 0;
  if (o >= s.len) return s.src;
  return Math.round((o * s.src) / s.body);
}

/** Výrez [a,b) zo zoznamu úsekov. */
export function sliceSegs(segs: Seg[], a: number, b: number): Seg[] {
  const out: Seg[] = []; let at = 0;
  for (const s of segs) {
    const n = s.b - s.a, x = Math.max(a, at) - at, y = Math.min(b, at + n) - at;
    if (y > x) out.push(s.rev ? { a: s.b - y, b: s.b - x, rev: true } : { a: s.a + x, b: s.a + y });
    at += n;
  }
  return out;
}
export function joinSegs(segs: Seg[]): Seg[] {
  const out: Seg[] = [];
  for (const s of segs) {
    const p = out[out.length - 1];
    if (p && !p.rev && !s.rev && p.b === s.a) out[out.length - 1] = { a: p.a, b: s.b };
    else if (p && p.rev && s.rev && p.a === s.b) out[out.length - 1] = { a: s.a, b: p.b, rev: true };
    else out.push(s);
  }
  return out;
}
const revSegs = (segs: Seg[]): Seg[] => segs.slice().reverse().map((s) => (s.rev ? { a: s.a, b: s.b } : { a: s.a, b: s.b, rev: true }));

function mapClips(d: Doc, rate: number, min: number, f: (c: Clip, s: Span) => Seg[]): Doc {
  const l = layout(d, rate);
  const clips = d.clips.map((c, i) => ({ ...c, segs: joinSegs(f(c, l[i])) })).filter((c) => segLen(c.segs) >= min);
  return clips.length ? { ...d, clips } : d;
}
export const keep = (d: Doc, rate: number, a: number, b: number, min = 64) => mapClips(d, rate, min, (c, s) => sliceSegs(c.segs, toSrc(s, a), toSrc(s, b)));
export const cut = (d: Doc, rate: number, a: number, b: number, min = 64) => mapClips(d, rate, min, (c, s) => [...sliceSegs(c.segs, 0, toSrc(s, a)), ...sliceSegs(c.segs, toSrc(s, b), s.src)]);
export function reverse(d: Doc, rate: number, a?: number, b?: number): Doc {
  return mapClips(d, rate, 1, (c, s) => {
    if (a === undefined || b === undefined) return revSegs(c.segs);
    const x = toSrc(s, a), y = toSrc(s, b);
    return [...sliceSegs(c.segs, 0, x), ...revSegs(sliceSegs(c.segs, x, y)), ...sliceSegs(c.segs, y, s.src)];
  });
}
/** Ponechá v každom klipe len [a,b) (výstupné súradnice celej osi). */
export function keepEach(d: Doc, rate: number, r: [number, number][]): Doc {
  const l = layout(d, rate);
  let changed = false;
  const clips = d.clips.map((c, i) => {
    const g = r[i]; if (!g || g[1] <= g[0]) return c;
    const x = toSrc(l[i], g[0]), y = toSrc(l[i], g[1]);
    if (x <= 0 && y >= l[i].src) return c;
    const segs = sliceSegs(c.segs, x, y);
    if (!segs.length) return c;
    changed = true; return { ...c, segs };
  });
  return changed ? { ...d, clips } : d;
}
export function split(d: Doc, rate: number, t: number, min = 64): Doc {
  const l = layout(d, rate), i = clipAt(l, t), c = d.clips[i], x = toSrc(l[i], t);
  if (x < min || l[i].src - x < min) return d;
  const clips = d.clips.slice();
  clips.splice(i, 1, { ...c, segs: sliceSegs(c.segs, 0, x) }, { ...c, id: d.next, segs: sliceSegs(c.segs, x, l[i].src) });
  return { clips, next: d.next + 1 };
}
/** Spojí klip s nasledujúcim. */
export function merge(d: Doc, id: number): Doc {
  const i = d.clips.findIndex((c) => c.id === id);
  if (i < 0 || i >= d.clips.length - 1) return d;
  const clips = d.clips.slice();
  clips.splice(i, 2, { ...clips[i], segs: joinSegs([...clips[i].segs, ...clips[i + 1].segs]) });
  return { ...d, clips };
}
export const dropClip = (d: Doc, id: number): Doc => (d.clips.length > 1 ? { ...d, clips: d.clips.filter((c) => c.id !== id) } : d);
export const toggleClip = (d: Doc, id: number): Doc => ({ ...d, clips: d.clips.map((c) => (c.id === id ? { ...c, on: !c.on } : c)) });
export const setFx = (d: Doc, fx: Partial<Fx>, id?: number): Doc => ({ ...d, clips: d.clips.map((c) => (id === undefined || c.id === id ? { ...c, fx: { ...c.fx, ...fx } } : c)) });

export class History<T> {
  private past: T[] = []; private future: T[] = []; private tag = ""; private at = 0;
  now: T;
  constructor(v: T) { this.now = v; }
  /** Zmeny s rovnakým tagom krátko po sebe sú jeden krok (ťahanie posuvníka). */
  push(v: T, tag = "", t = Date.now()): boolean {
    if (v === this.now) return false;
    if (!(tag && tag === this.tag && t - this.at < 1200 && this.past.length)) { this.past.push(this.now); if (this.past.length > 100) this.past.shift(); }
    this.now = v; this.future = []; this.tag = tag; this.at = t;
    return true;
  }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
  undo() { if (this.past.length) { this.future.push(this.now); this.now = this.past.pop()!; this.tag = ""; } return this.now; }
  redo() { if (this.future.length) { this.past.push(this.now); this.now = this.future.pop()!; this.tag = ""; } return this.now; }
}

/** Upozornenie, keď sa dĺžka výrazne líši od toho, čo slot čaká. */
export function lengthWarning(sec: number, lo: number | null, hi: number | null, o: { music?: boolean; loop?: boolean; maxS?: number | null } = {}): { level: "block" | "warn"; text: string } | null {
  if (o.music && sec < 0.5) return { level: "block", text: "Hudba musí mať aspoň pol sekundy." };
  if (sec < 0.02) return { level: "block", text: "Výsledok je príliš krátky." };
  if (o.maxS && sec > o.maxS + 0.05) return { level: "warn", text: `Slot má nastavenú max. dĺžku ${fmt(o.maxS)}, zvyšok hra odstrihne.` };
  if (o.music) return sec < 15 ? { level: "warn", text: "Krátka skladba. Hra ju spúšťa na náhodnom mieste a bude sa často opakovať." } : null;
  if (!lo || !hi) return null;
  const up = o.loop ? 3 : 1.8, down = o.loop ? 3 : 2.2;
  if (sec > hi * up && sec - hi > 0.4) return { level: "warn", text: `Výsledok je ${times(sec / hi)} dlhší než pôvodný zvuk slotu.` };
  if (sec * down < lo && lo - sec > 0.3) return { level: "warn", text: `Výsledok je ${times(lo / sec)} kratší než pôvodný zvuk slotu.` };
  return null;
}
const times = (k: number) => (k >= 10 ? String(Math.round(k)) : k.toFixed(1).replace(".", ",").replace(",0", "")) + "×";
export function fmt(s: number): string {
  if (!Number.isFinite(s)) return "—";
  if (s < 10) return s.toFixed(2).replace(".", ",") + " s";
  if (s < 60) return s.toFixed(1).replace(".", ",") + " s";
  const t = Math.round(s * 10) / 10, m = Math.floor(t / 60);
  return `${m}:${(t - m * 60).toFixed(1).padStart(4, "0").replace(".", ",")}`;
}
export function clock(s: number): string {
  const cs = Math.max(0, Math.round(s * 100)), m = Math.floor(cs / 6000), r = (cs % 6000) / 100;
  return `${m}:${r.toFixed(2).padStart(5, "0").replace(".", ",")}`;
}

export interface Ref { lufs: number; cue: number; file: number }
const db = (g: number) => 20 * Math.log10(g);
const median = (a: number[]) => { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
/**
 * Cieľová hlasitosť nového súboru tak, aby v hre znel ako vzory.
 * Zohľadňuje hlasitosť slotu aj súboru vzoru a hlasitosť slotu, cez ktorý pôjde nový súbor.
 */
export function targetLufs(refs: Ref[], destCue: number): number | null {
  const ok = refs.filter((r) => Number.isFinite(r.lufs) && r.lufs > -70);
  if (!ok.length) return null;
  const live = ok.filter((r) => r.cue > 0.005 && r.file > 0.005);
  const t = destCue > 0.005 && live.length ? median(live.map((r) => r.lufs + db(r.cue * r.file))) - db(destCue) : median(ok.map((r) => r.lufs));
  return Math.round(Math.max(-45, Math.min(-4, t)) * 10) / 10;
}
