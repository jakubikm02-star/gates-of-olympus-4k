/**
 * Efekty a vrstvy zvukových slotov (migrácia 20261231_ult228_sound_fx.sql, zatiaľ nenasadená).
 * Slot -> Efekty (Efekt 1..N, hra vyberie jeden) -> Vrstvy (zvuky, ktoré zaznejú spolu).
 * Bez uloženého záznamu sa slot správa presne ako doteraz.
 */
import { DEFAULT_SET, slotHead, slotMembers, variantsOf, type SoundSetup } from "./sound-sets.ts";

export const MAX_EFFECTS = 12;
export const MAX_LAYERS = 8;
export const LAYER_GAIN_MAX = 2;
export const LAYER_OFFSET_MAX = 10000;
export const isLayerKey = (key: string): boolean => /^xl_[a-z0-9]{8,32}$/.test(key);

/** Čas vrstvy v milisekundách. Chýbajúce hodnoty v starších záznamoch = 0, pri dĺžke = do konca súboru. */
export interface LayerTiming {
  /** Od: miesto v zdrojovom súbore, kde vrstva začne. */
  trimStartMs?: number;
  /** Dĺžka prehranej časti súboru; null = do konca. */
  lengthMs?: number | null;
  fadeInMs?: number;
  fadeOutMs?: number;
}

export interface FxLayer extends LayerTiming {
  id: string;
  /** Kľúč zvuku: pôvodný zvuk slotu, pridaný xv_* alebo vrstva xl_*. */
  src: string;
  label: string;
  /** Hlasitosť vrstvy 0–2. */
  gain: number;
  /** Oneskorenie štartu vrstvy v ms. */
  offsetMs: number;
}
export interface FxEffect { id: string; label: string; weight: number; layers: FxLayer[] }
export interface FxMusic {
  loop: boolean;
  /** Náhodný štart v skladbe. */
  randomStart: boolean;
  /** Rozsah náhodného štartu v sekundách; null = od začiatku / do konca. */
  startMin: number | null;
  startMax: number | null;
  fadeInMs: number;
  fadeOutMs: number;
  /** Prekrytie konca a začiatku pri slučke. */
  crossfadeMs: number;
  /** Efekty slotu sa striedajú ako playlist. */
  shuffle: boolean;
}
export interface FxSlot { slot: string; set: number; effects: FxEffect[]; music: FxMusic | null }
export type FxMap = Record<string, FxSlot>;

export const fxId = (slot: string, set = DEFAULT_SET) => set + ":" + slotHead(slot);

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
const KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
const ID = /^[a-z0-9]{1,24}$/;
let seq = 0;
export const newFxId = () => (Date.now().toString(36) + (seq++).toString(36) + Math.floor(Math.random() * 1296).toString(36)).slice(-12);
export const newLayerKey = (rand: () => number = Math.random) => "xl_" + Array.from({ length: 16 }, () => Math.floor(rand() * 16).toString(16)).join("");

export function defaultMusic(slot: string, loopSlot: boolean): FxMusic {
  const bed = slot === "bed" || slot === "zasah";
  return { loop: loopSlot || bed, randomStart: bed, startMin: null, startMax: null, fadeInMs: 0, fadeOutMs: 0, crossfadeMs: 0, shuffle: false };
}

export function parseMusic(raw: unknown): FxMusic | null {
  if (!raw || typeof raw !== "object") return null;
  const m = obj(raw);
  const sec = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v * 10) / 10 : null);
  return {
    loop: m.loop !== false,
    randomStart: m.randomStart === true,
    startMin: sec(m.startMin), startMax: sec(m.startMax),
    fadeInMs: Math.round(num(m.fadeInMs, 0, 30000, 0)),
    fadeOutMs: Math.round(num(m.fadeOutMs, 0, 30000, 0)),
    crossfadeMs: Math.round(num(m.crossfadeMs, 0, 15000, 0)),
    shuffle: m.shuffle === true,
  };
}

export function parseFxSlot(raw: unknown): FxSlot | null {
  const r = obj(raw);
  const slot = str(r.slot, 40), set = Number(r.set ?? 1);
  if (!KEY.test(slot) || !Number.isInteger(set) || set < 1 || set > 99 || !Array.isArray(r.effects)) return null;
  const effects: FxEffect[] = [];
  for (const e of r.effects.map(obj).slice(0, MAX_EFFECTS)) {
    if (!Array.isArray(e.layers)) continue;
    const layers: FxLayer[] = [];
    for (const l of e.layers.map(obj).slice(0, MAX_LAYERS)) {
      const src = str(l.src, 40);
      if (!KEY.test(src)) continue;
      const id = str(l.id, 24);
      layers.push({ id: ID.test(id) ? id : newFxId(), src, label: str(l.label, 80), gain: Math.round(num(l.gain, 0, LAYER_GAIN_MAX, 1) * 100) / 100, offsetMs: Math.round(num(l.offsetMs, 0, 10000, 0)),
        ...(hasLayerTiming(l) ? parseLayerTiming(l) : {}) });
    }
    const id = str(e.id, 24);
    effects.push({ id: ID.test(id) ? id : newFxId(), label: str(e.label, 60), weight: Math.round(num(e.weight, 0, 100, 1) * 100) / 100, layers });
  }
  return { slot: slotHead(slot), set, effects, music: parseMusic(r.music) };
}

/** Odpoveď sfx_fx(): mapa "set:slot" -> nastavenie. */
export function parseFxMap(raw: unknown): FxMap {
  const out: FxMap = {};
  for (const x of Array.isArray(raw) ? raw : []) {
    const s = parseFxSlot(x);
    if (s) out[fxId(s.slot, s.set)] = s;
  }
  return out;
}

export interface PoolItem { src: string; label: string }

/**
 * Dnešný stav slotu ako efekty: každý zvuk, ktorý dnes slot náhodne strieda, je jeden efekt s jednou vrstvou.
 * Rovnaké poradie ako zoznam v Ovládači.
 */
export function deriveEffects(setup: SoundSetup, slot: string, set: number, pool: PoolItem[]): FxEffect[] {
  void setup;
  return pool.slice(0, MAX_EFFECTS).map((p, i) => ({
    id: "d" + i + "_" + p.src.replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 18),
    label: "",
    weight: 1,
    layers: [{ id: "l" + i, src: p.src, label: p.label, gain: 1, offsetMs: 0 }],
  }));
}

/** Efekty slotu: uložené, inak odvodené z dnešného stavu. */
export function effectsOf(map: FxMap, setup: SoundSetup, slot: string, set: number, pool: PoolItem[]): { effects: FxEffect[]; stored: boolean } {
  const s = map[fxId(slot, set)];
  if (s) return { effects: s.effects, stored: true };
  return { effects: deriveEffects(setup, slot, set, pool), stored: false };
}

/** Vážený náhodný výber efektu; pri viacerých neopakuje posledný, ak má iný efekt nenulovú váhu. */
export function pickEffect(effects: readonly FxEffect[], last: string | undefined, rand: () => number = Math.random): FxEffect | null {
  const usable = effects.filter((e) => e.layers.length > 0);
  if (!usable.length) return null;
  if (usable.length === 1) return usable[0];
  let from = usable;
  if (last) {
    const rest = usable.filter((e) => e.id !== last);
    if (rest.some((e) => e.weight > 0)) from = rest;
  }
  const total = from.reduce((s, e) => s + Math.max(0, e.weight), 0);
  if (total <= 0) return from[Math.min(from.length - 1, Math.floor(rand() * from.length))];
  let x = rand() * total;
  for (const e of from) {
    x -= Math.max(0, e.weight);
    if (x < 0) return e;
  }
  return from[from.length - 1];
}

/** Štart v skladbe podľa nastavenia hudby (sekundy). */
export function musicStart(m: FxMusic, duration: number, rand: () => number = Math.random): number {
  if (!m.randomStart || !(duration > 0)) return 0;
  const lo = Math.max(0, Math.min(duration, m.startMin ?? 0));
  const hi = Math.max(lo, Math.min(m.startMax ?? duration, duration));
  // Bez rozsahu nechaj pri konci rezervu ako doteraz.
  const top = m.startMax === null ? Math.max(lo, hi - 0.4) : hi;
  return lo + rand() * Math.max(0, top - lo);
}

/** Všetky kľúče zvukov, ktoré efekty používajú. */
export function fxSources(map: FxMap): Set<string> {
  const out = new Set<string>();
  for (const s of Object.values(map)) for (const e of s.effects) for (const l of e.layers) out.add(l.src);
  return out;
}

export const familyMembers = slotMembers;
export const variantsIn = variantsOf;

export const LAYER_TIME_MAX = 3_600_000;
export const LAYER_LENGTH_MIN = 10;
/** Krátky nábeh a dobeh pri strihu uprostred súboru, aby nebolo počuť kliknutie. */
export const LAYER_DECLICK_MS = 10;

function layerMs(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v.trim().replace(",", ".")) : NaN;
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(LAYER_TIME_MAX, Math.round(n)));
}

function hasLayerTiming(l: Record<string, unknown>): boolean {
  return ["trimStartMs", "lengthMs", "fadeInMs", "fadeOutMs"].some((k) => l[k] !== undefined && l[k] !== null);
}

export function parseLayerTiming(raw: Record<string, unknown> | LayerTiming): Required<LayerTiming> {
  const r = raw as Record<string, unknown>;
  const len = layerMs(r.lengthMs);
  return {
    trimStartMs: layerMs(r.trimStartMs) ?? 0,
    lengthMs: len === null ? null : Math.max(LAYER_LENGTH_MIN, len),
    fadeInMs: layerMs(r.fadeInMs) ?? 0,
    fadeOutMs: layerMs(r.fadeOutMs) ?? 0,
  };
}

export function layerEdited(l?: LayerTiming | null): boolean {
  if (!l) return false;
  const t = parseLayerTiming(l);
  return t.trimStartMs > 0 || t.lengthMs !== null || t.fadeInMs > 0 || t.fadeOutMs > 0;
}

export interface LayerEnvelope {
  /** Začiatok a koniec vo zdrojovom súbore (s). */
  start: number;
  end: number;
  /** Skutočný čas prehrávania (s). */
  duration: number;
  fadeIn: number;
  fadeOut: number;
}

/** Obálka jednej vrstvy. sourceDuration je dĺžka súboru v sekundách. */
export function layerEnvelope(l: LayerTiming, sourceDuration: number, rate = 1, loop = false): LayerEnvelope {
  const t = parseLayerTiming(l);
  const dur = Number.isFinite(sourceDuration) ? Math.max(0, sourceDuration) : 0;
  const r = Number.isFinite(rate) && rate > 0 ? rate : 1;
  const start = Math.min(t.trimStartMs / 1000, Math.max(0, dur - Math.min(0.01, dur)));
  const end = t.lengthMs === null ? dur : Math.min(dur, start + t.lengthMs / 1000);
  const duration = Math.max(0, end - start) / r;
  let fadeIn = t.fadeInMs / 1000;
  let fadeOut = loop ? 0 : t.fadeOutMs / 1000;
  const edge = Math.min(LAYER_DECLICK_MS / 1000, duration / 3);
  if (fadeIn <= 0 && start > 0) fadeIn = edge;
  if (!loop && fadeOut <= 0 && end < dur) fadeOut = edge;
  if (loop) return { start, end, duration, fadeIn, fadeOut: 0 };
  if (duration <= 0) return { start, end, duration, fadeIn: 0, fadeOut: 0 };
  if (fadeIn + fadeOut > duration) {
    const k = duration / (fadeIn + fadeOut);
    fadeIn *= k;
    fadeOut *= k;
  }
  return { start, end, duration, fadeIn, fadeOut };
}

/** Hlasitosť obálky (0 … 1) v čase elapsed od začiatku vrstvy. */
export function layerGainAt(e: LayerEnvelope, elapsed: number, loop = false): number {
  if (elapsed < 0) return 0;
  if (!loop && elapsed >= e.duration) return 0;
  const a = e.fadeIn > 0 ? Math.min(1, elapsed / e.fadeIn) : 1;
  const b = !loop && e.fadeOut > 0 ? Math.min(1, (e.duration - elapsed) / e.fadeOut) : 1;
  return Math.max(0, Math.min(a, b));
}

export function scheduleLayerEnvelope(
  param: { setValueAtTime(value: number, time: number): unknown; linearRampToValueAtTime(value: number, time: number): unknown },
  e: LayerEnvelope,
  at: number,
  loop = false,
): number {
  param.setValueAtTime(e.fadeIn > 0 ? 0 : 1, at);
  if (e.fadeIn > 0) param.linearRampToValueAtTime(1, at + e.fadeIn);
  if (!loop && e.fadeOut > 0) {
    param.setValueAtTime(1, at + Math.max(e.fadeIn, e.duration - e.fadeOut));
    param.linearRampToValueAtTime(0, at + e.duration);
  }
  return at + e.duration;
}
