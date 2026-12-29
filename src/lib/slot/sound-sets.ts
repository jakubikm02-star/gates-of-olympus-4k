/**
 * Viac zvukov v jednom slote a bonusové hudobné sety (migrácia 20261229_ult195_sound_sets.sql).
 * Čistá logika bez Web Audio. Prázdne nastavenie = hra znie presne ako doteraz.
 */

export const SET_SLOTS = ["bed", "anticipate", "anticipation2", "anticipation3"] as const;
export type SetSlot = (typeof SET_SLOTS)[number];
export const DEFAULT_SET = 1;
export const MAX_VARIANTS = 12;
export const MAX_SETS = 12;

/** Sloty, ktoré už dnes striedajú viac nahrávok. Ďalšie zvuky sa ukladajú pod prvý kľúč. */
export const FAMILIES: readonly (readonly string[])[] = [
  ["land", "land2", "land3"],
  ["tableA", "tableB"],
  ["zbox_scan", "zbox_scan2", "zbox_scan3"],
  ["taxDebuff", "taxDebuff2"],
  ["taxBuff", "taxBuff2"],
  ["koleso_vo_courier", "koleso_vo_courier_vola"],
];
const familyOf = new Map<string, readonly string[]>();
for (const f of FAMILIES) for (const k of f) familyOf.set(k, f);
export const slotMembers = (key: string): readonly string[] => familyOf.get(key) ?? [key];
export const slotHead = (key: string): string => familyOf.get(key)?.[0] ?? key;
export const isSetSlot = (key: string): key is SetSlot => (SET_SLOTS as readonly string[]).includes(key);
export const isVariantKey = (key: string): boolean => /^xv_[a-z0-9]{8,32}$/.test(key);

export const SET_GAIN_MAX = 1.5;
export const FILE_GAIN_MAX = 2;
/** Strop súčinu hlasitosti slotu × setu × súboru (rovnaký ako najvyššia hlasitosť slotu). */
export const TRIM_CEILING = 2;
export function clampGain(v: unknown, max: number): number {
  const n = typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? Math.max(0, Math.min(max, Math.round(n * 100) / 100)) : 1;
}
/** Násobok pre jeden hlas: set × súbor. Zosilnenie neprekročí strop spolu s hlasitosťou slotu. */
export function trimGain(cue: number, set: number, file: number): number {
  const t = clampGain(set, SET_GAIN_MAX) * clampGain(file, FILE_GAIN_MAX);
  if (t <= 1) return t;
  return Math.min(t, Math.max(1, TRIM_CEILING / Math.max(cue, 0.01)));
}

export interface SoundSet { id: number; name: string; active: boolean; gain: number }
export interface Variant { key: string; slot: string; set: number; label: string; dur: number | null; gain: number }
export interface SlotState { off: boolean; label: string; dur: number | null; gain: number }
export interface SoundSetup { sets: SoundSet[]; variants: Variant[]; slots: Record<string, SlotState> }

export const emptySetup = (): SoundSetup => ({ sets: [{ id: DEFAULT_SET, name: "Set 1", active: true, gain: 1 }], variants: [], slots: {} });

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const dur = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
const KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;

/** Odpoveď sfx_setup() alebo null, keď to nie je platné nastavenie. */
export function parseSetup(raw: unknown): SoundSetup | null {
  const r = obj(raw);
  if (!Array.isArray(r.sets) || !Array.isArray(r.variants)) return null;
  const sets: SoundSet[] = [];
  for (const x of r.sets.map(obj)) {
    const id = Number(x.id);
    if (!Number.isInteger(id) || id < 1 || id > 99 || sets.some((s) => s.id === id)) continue;
    sets.push({ id, name: str(x.name, 40) || "Set " + id, active: x.active === true, gain: clampGain(x.gain, SET_GAIN_MAX) });
  }
  if (!sets.some((s) => s.id === DEFAULT_SET)) sets.push({ id: DEFAULT_SET, name: "Set 1", active: true, gain: 1 });
  sets.sort((a, b) => a.id - b.id);
  const variants: Variant[] = [];
  for (const x of r.variants.map(obj)) {
    const key = str(x.key, 40), slot = str(x.slot, 40), set = Number(x.set ?? 1);
    if (!isVariantKey(key) || !KEY.test(slot) || !sets.some((s) => s.id === set)) continue;
    if (set !== DEFAULT_SET && !isSetSlot(slot)) continue;
    variants.push({ key, slot: slotHead(slot), set, label: str(x.label, 80), dur: dur(x.dur), gain: clampGain(x.gain, FILE_GAIN_MAX) });
  }
  const slots: Record<string, SlotState> = {};
  const rows = Array.isArray(r.slots) ? r.slots.map(obj) : Object.entries(obj(r.slots)).map(([key, v]) => ({ key, ...obj(v) }));
  for (const x of rows as Record<string, unknown>[]) {
    const key = str(x.key, 40);
    if (KEY.test(key)) slots[key] = { off: x.off === true, label: str(x.label, 80), dur: dur(x.dur), gain: clampGain(x.gain, FILE_GAIN_MAX) };
  }
  return { sets, variants, slots };
}

export const setGain = (s: SoundSetup, id: number): number => s.sets.find((x) => x.id === id)?.gain ?? 1;
export const fileGain = (s: SoundSetup, key: string): number => (isVariantKey(key) ? s.variants.find((v) => v.key === key)?.gain : s.slots[key]?.gain) ?? 1;

export const variantsOf = (s: SoundSetup, slot: string, set = DEFAULT_SET): Variant[] => {
  const head = slotHead(slot);
  return s.variants.filter((v) => v.slot === head && v.set === set);
};

/** True, keď sa slot (aj jeho rodina) správa inak než doteraz. */
export function slotTouched(s: SoundSetup, key: string): boolean {
  return slotMembers(key).some((k) => s.slots[k]?.off) || variantsOf(s, key).length > 0;
}

export interface Pick { src: string; bus: string }

/**
 * Zvuky, z ktorých slot v danom sete vyberá. Pôvodné zvuky idú na vlastnú hlasitosť,
 * pridané na hlasitosť hlavného kľúča slotu.
 */
export function slotPool(s: SoundSetup, key: string, set = DEFAULT_SET): Pick[] {
  const head = slotHead(key);
  const out: Pick[] = [];
  if (set === DEFAULT_SET) for (const k of slotMembers(key)) if (!s.slots[k]?.off) out.push({ src: k, bus: k });
  for (const v of variantsOf(s, head, set)) out.push({ src: v.key, bus: head });
  return out;
}

/** Sety, ktoré môže hra vylosovať: aktívne a (okrem Setu 1) s vlastnou skladbou. Nikdy prázdne. */
export function playableSets(s: SoundSetup): number[] {
  const ids = s.sets.filter((x) => x.active && (x.id === DEFAULT_SET || variantsOf(s, "bed", x.id).length > 0)).map((x) => x.id);
  return ids.length ? ids : [DEFAULT_SET];
}

/** Rovnomerný náhodný výber. Pri jedinom sete nespotrebuje náhodné číslo. */
export function rollSet(ids: readonly number[], rand: () => number = Math.random): number {
  if (ids.length <= 1) return ids[0] ?? DEFAULT_SET;
  return ids[Math.min(ids.length - 1, Math.floor(rand() * ids.length))];
}

/** Rovnomerný výber zvuku; pri viacerých neopakuje posledný. */
export function pickFrom<T extends { src: string }>(pool: readonly T[], last: string | undefined, rand: () => number = Math.random): T | null {
  if (!pool.length) return null;
  if (pool.length === 1) return pool[0];
  const rest = last ? pool.filter((p) => p.src !== last) : pool;
  const from = rest.length ? rest : pool;
  return from[Math.min(from.length - 1, Math.floor(rand() * from.length))];
}

const CHAIN: SetSlot[] = ["anticipation3", "anticipation2", "anticipate"];
/**
 * Napätie v sete 2+: vlastný slot, inak nižší stupeň toho istého setu.
 * null = set nemá žiadne vlastné napätie, hrá Set 1.
 */
export function setAntiSlot(cue: SetSlot, has: (slot: SetSlot) => boolean): SetSlot | null {
  for (const k of CHAIN.slice(Math.max(0, CHAIN.indexOf(cue)))) if (has(k)) return k;
  return null;
}

/** Drží vylosovaný set medzi dvoma bonusmi. */
export function createSetRotation(deps: { load?: () => number | null; save?: (id: number) => void; rand?: () => number } = {}) {
  let ids: number[] = [DEFAULT_SET];
  let cur: number | null = deps.load?.() ?? null;
  const keep = (id: number) => {
    cur = id;
    if (ids.length > 1 || id !== DEFAULT_SET) deps.save?.(id);
    return id;
  };
  return {
    get current(): number { return cur !== null && ids.includes(cur) ? cur : ids[0]; },
    get ids(): readonly number[] { return ids; },
    /** Nový zoznam aktívnych setov: platný výber ostáva, inak sa losuje. */
    update(next: readonly number[]): number {
      ids = next.length ? [...next] : [DEFAULT_SET];
      return cur !== null && ids.includes(cur) ? cur : keep(rollSet(ids, deps.rand));
    },
    /** Koniec bonusu: nový los. */
    reroll(): number { return keep(rollSet(ids, deps.rand)); },
  };
}

export function newVariantKey(rand: () => number = Math.random): string {
  let s = "xv_";
  for (let i = 0; i < 16; i++) s += Math.floor(rand() * 16).toString(16);
  return s;
}
