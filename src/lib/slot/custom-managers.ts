/**
 * Vlastní manažéri vytvorení v Ovládači (ULT-204). Spoločné pravidlá pre hru aj Ovládač.
 * Súbor nič neimportuje, aby Ovládač nepribaľoval art vstavaných manažérov.
 * Limity zrkadlí migrácia supabase/migrations/20261229_ult204_custom_managers.sql.
 */

export type CustomStatus = "draft" | "on" | "off";
export type CustomRole = "peniaze" | "kontraband" | "pro_zber" | "tikety" | "bonusy" | "zasah";
export type TemplateId = "odtah" | "spektrum" | "zasah" | "peniaze" | "bonus" | "kontraband" | "pro" | "tiket";
export type CurrencyId = "predpis" | "cip" | "gastrace" | "paas" | "pokuta" | "zlaty_rj45" | "pervitin";
export type ArtSlot = "card" | "portrait" | "face" | "t1" | "t2" | "t3" | "t4" | "t5" | "t6" | "t7" | "t8" | "t9";

export interface CustomManager {
  id: string;
  status: CustomStatus;
  /** Pripravený tímom (mechanika a texty hotové), Martin dodáva dizajn. */
  prepared: boolean;
  /** Zadanie pre dizajnéra. Hráči ho nevidia. */
  brief: string;
  name: string;
  desc: string;
  headline: string;
  quips: string[];
  template: TemplateId;
  /** Percentá: na KREDITE, prírastok za tier, strop vrátane ULTRA. */
  base: number;
  step: number;
  cap: number;
  /** Najviac zásahov v jednom kole (Kontrola, točenie, ZÁSAH). */
  maxUses: number;
  currency: CurrencyId;
  amount: number;
  versus: boolean;
  vsHp: number;
  vsDmg: number;
  /** slot → md5 obrázka. */
  art: Partial<Record<ArtSlot, string>>;
  updatedAt?: string;
}

export const LIMITS = { chance: 50, versus: 20, name: 28, desc: 160, headline: 40, quip: 90, quips: 8, brief: 400, amount: 3, total: 40, rtpWarn: 0.5, artBytes: 600_000 };
export const CUSTOM_ID = /^cm[a-z0-9]{8,16}$/;
export const CUSTOM_VERSION = /^mgr-(cm[a-z0-9]{8,16})-t([1-9])$/;
export const isCustomId = (id: unknown): id is string => typeof id === "string" && CUSTOM_ID.test(id);

export function newCustomId(): string {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return "cm" + Array.from(b, (x) => (x % 36).toString(36)).join("");
}

/** Kópia farieb z components/slot/managers/catalog.ts (zhodu stráži test). */
export const TIERS: readonly { name: string; color: string; ink: string }[] = [
  ["KREDIT", "#8d939b", "#e8eaee"], ["SLOBODA", "#c47a3a", "#ffe1c0"], ["SMART", "#b7c2ce", "#f4f7fb"], ["4KA TV", "#e2b01a", "#fff4c4"], ["OPTIKA", "#3ec6e0", "#d9f7ff"],
  ["DUO", "#6ea8ff", "#e7f0ff"], ["5G NA DOMA", "#c86bff", "#f6e5ff"], ["NEKONEČNO", "#ff3b4e", "#ffe3b0"], ["4-FTTB", "#ff9f1c", "#fff0c8"],
].map(([name, color, ink]) => ({ name: name!, color: color!, ink: ink! }));
export const ROLES: Readonly<Record<CustomRole, { label: string; part: string; color: string }>> = {
  peniaze: { label: "PENIAZE", part: "výhry v eurách", color: "#f0c419" },
  kontraband: { label: "KONTRABAND", part: "plechovky a kontraband", color: "#ff7a3d" },
  pro_zber: { label: "PRO ZBER", part: "PRO ZBER", color: "#3ec6e0" },
  tikety: { label: "TIKETY", part: "tikety a ich výplaty", color: "#e8e2cf" },
  bonusy: { label: "BONUSY", part: "bonusové hry", color: "#c86bff" },
  zasah: { label: "ZÁSAH", part: "zásah", color: "#7ddea0" },
};
export const RANKS = ["BASE", "PRO", "PRO PLUS", "PRO MAX", "ULTRA"];

/* ───────── Dizajnové sloty ───────── */
export interface ArtSpec { slot: ArtSlot; name: string; w: number; h: number; ratio: string; min: number; alpha: "yes" | "any"; use: string; hint: string }
export const ART_MAIN: readonly ArtSpec[] = [
  { slot: "card", name: "Obrázok karty", w: 512, h: 512, ratio: "1:1", min: 512, alpha: "yes", use: "Karta v zbierke a pás tierov", hint: "Postavu postav na spodný okraj a nechaj okolo nej asi 5 % voľného miesta. Spodnú tretinu karta stmavuje." },
  { slot: "portrait", name: "Portrét", w: 480, h: 640, ratio: "3:4", min: 480, alpha: "yes", use: "Detail manažéra a otváranie balíčka", hint: "Postava od pása nahor. Hlavu drž v hornej tretine, spodok môže končiť na okraji." },
  { slot: "face", name: "Výrez tváre", w: 256, h: 256, ratio: "1:1", min: 192, alpha: "any", use: "Oznam pri zásahu a lišta aktívnych manažérov", hint: "Tvár do stredu kruhu. Rohy štvorca oznam oreže." },
];
export const REQUIRED_ART: readonly ArtSlot[] = ["card", "portrait", "face"];
export const TIER_SLOTS: readonly ArtSlot[] = ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8", "t9"];
export const ALL_SLOTS: readonly ArtSlot[] = [...REQUIRED_ART, ...TIER_SLOTS];
export function artSpec(slot: ArtSlot): ArtSpec {
  return ART_MAIN.find((s) => s.slot === slot) ?? { slot, name: "Scéna tieru", w: 512, h: 512, ratio: "1:1", min: 512, alpha: "any", use: "Nahradí kartu aj portrét v tomto tieri", hint: "Rovnaká kompozícia ako pri obrázku karty." };
}
export const missingArt = (m: Pick<CustomManager, "art">): ArtSlot[] => REQUIRED_ART.filter((s) => !m.art[s]);
export const awaitingDesign = (m: CustomManager) => m.status !== "on" && missingArt(m).length > 0;

/* ───────── Meny ───────── */
export const CURRENCIES: Readonly<Record<CurrencyId, { name: string; short: string; src: string; value: number }>> = {
  predpis: { name: "Predpis", short: "PREDPIS", src: "/deck/token-predpis.webp", value: 16.89 },
  cip: { name: "Čip od vchodu", short: "ČIP", src: "/deck/part-cip.webp", value: 1 },
  gastrace: { name: "Gastráče", short: "GASTRÁČE", src: "/deck/part-gastrace.webp", value: 40 / 26 },
  paas: { name: "PAAS lístok", short: "PAAS", src: "/deck/part-paas.webp", value: 40 / 15 },
  pokuta: { name: "Blok na pokutu", short: "BLOK", src: "/deck/part-pokuta.webp", value: 40 / 11 },
  zlaty_rj45: { name: "Zlatý RJ45", short: "RJ45", src: "/deck/part-zlaty-rj45.webp", value: 8 },
  pervitin: { name: "OTNS Pervitin", short: "OTNS", src: "/deck/part-pervitin.webp", value: 40 / 3 },
};
export function currencyText(c: CurrencyId, n: number): string {
  if (c === "predpis") return n + " " + (n === 1 ? "Predpis" : n >= 2 && n <= 4 ? "Predpisy" : "Predpisov");
  return n + "× " + CURRENCIES[c].name;
}

/* ───────── Šablóny ───────── */
export interface Template {
  id: TemplateId; name: string; like: string; role: CustomRole; kind: "chance" | "boost";
  about: string; base: number; step: number; cap: number;
  /** Strop počtu zásahov a názov kola. Bez neho efekt platí vždy. */
  uses?: { max: number; def: number; per: string };
  from?: string; to: string; headline: string;
}
export const TEMPLATES: readonly Template[] = [
  { id: "odtah", name: "Odvrátenie ODŤAHU", like: "PIKER PARKER", role: "bonusy", kind: "chance", about: "V Kontrole zmení trafený ODŤAH na zvolenú menu a hráč pokračuje.", base: 6, step: 1.5, cap: 36, uses: { max: 3, def: 1, per: "jednu Kontrolu" }, from: "ODŤAH", to: "", headline: "zachránil auto" },
  { id: "spektrum", name: "Otočenie plechovky Spektra", like: "Magda od vedľa", role: "kontraband", kind: "chance", about: "Zlú stranu farebnej plechovky Spektra v základnej hre otočí na dobrú.", base: 2, step: 0.5, cap: 12, uses: { max: 3, def: 1, per: "jedno točenie" }, from: "Zlá strana", to: "Dobrá strana", headline: "otočil plechovku" },
  { id: "zasah", name: "Zastavenie hitu v ZÁSAHU", like: "Separ", role: "zasah", kind: "chance", about: "Zastaví hit Finančnej správy a anuluje ho.", base: 4, step: 1, cap: 24, uses: { max: 3, def: 1, per: "jeden ZÁSAH" }, from: "Hit", to: "Anulovaný", headline: "zastavil hit" },
  { id: "tiket", name: "Krok tiketu navyše", like: "Pokutomat", role: "tikety", kind: "chance", about: "Keď tiket postúpi, pridá jeden krok navyše.", base: 6, step: 1.25, cap: 32, to: "+1 krok tiketu", headline: "posunul tiket" },
  { id: "pro", name: "Dvojitý zápis do PRO", like: "KrovinoŠejker", role: "pro_zber", kind: "chance", about: "Výhra symbolom sa do postupu na PRO započíta dvakrát.", base: 5, step: 1.25, cap: 30, to: "2× zápis do PRO", headline: "zdvojil zápis" },
  { id: "kontraband", name: "Viac kontrabandu", like: "Zlodej paragónov", role: "kontraband", kind: "boost", about: "Zvýši šancu na drop kontrabandu z tiketov, bonusov a ZÁSAHU.", base: 4, step: 1, cap: 24, to: "Vyššia šanca na kontraband", headline: "zohnal kontraband" },
  { id: "peniaze", name: "Prirážka k výhram", like: "Inkasák", role: "peniaze", kind: "boost", about: "Ku každej peňažnej výhre v základnej hre pridá percento navyše.", base: 1, step: 0.25, cap: 6, to: "k výhre", headline: "pridal k výhre" },
  { id: "bonus", name: "Prirážka k bonusom", like: "Prednosta", role: "bonusy", kind: "boost", about: "Pridá percento k výhre z bonusových hier a free spinov. Platí len ako aktívny manažér.", base: 2, step: 0.5, cap: 12, to: "k výhre z bonusu", headline: "navýšil bonus" },
];
export const templateOf = (id: TemplateId): Template => TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0]!;

export function blankManager(): CustomManager {
  const t = TEMPLATES[0]!;
  return { id: newCustomId(), status: "draft", prepared: false, brief: "", name: "", desc: "", headline: "", quips: [], template: t.id, base: t.base, step: t.step, cap: t.cap, maxUses: 1, currency: "predpis", amount: 1, versus: false, vsHp: 2, vsDmg: 1, art: {} };
}

const num = (v: unknown, lo: number, hi: number, d: number) => { const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN; return Number.isFinite(n) ? Math.round(Math.min(hi, Math.max(lo, n)) * 100) / 100 : d; };
const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Neznáma šablóna alebo zlé id = null (starší klient novú šablónu preskočí). */
export function sanitizeCustom(raw: unknown): CustomManager | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const t = TEMPLATES.find((x) => x.id === r.template);
  const name = str(r.name, LIMITS.name);
  if (!isCustomId(r.id) || !t || !name) return null;
  const art: CustomManager["art"] = {};
  const a = (r.art && typeof r.art === "object" ? r.art : {}) as Record<string, unknown>;
  for (const s of ALL_SLOTS) if (typeof a[s] === "string" && a[s]) art[s] = a[s] as string;
  const base = num(r.base, 0, LIMITS.chance, t.base);
  const versus = r.versus === true;
  return {
    id: r.id, name, template: t.id,
    status: r.status === "on" || r.status === "off" ? r.status : "draft",
    prepared: r.prepared === true,
    brief: typeof r.brief === "string" ? r.brief.trim().slice(0, LIMITS.brief) : "",
    desc: str(r.desc, LIMITS.desc),
    headline: str(r.headline, LIMITS.headline),
    quips: (Array.isArray(r.quips) ? r.quips : []).map((q) => str(q, LIMITS.quip)).filter(Boolean).slice(0, LIMITS.quips),
    base, step: num(r.step, 0, LIMITS.chance, t.step), cap: num(r.cap, 0, LIMITS.chance, t.cap),
    maxUses: t.uses ? Math.round(num(r.maxUses, 1, t.uses.max, t.uses.def)) : 1,
    currency: typeof r.currency === "string" && Object.prototype.hasOwnProperty.call(CURRENCIES, r.currency) ? (r.currency as CurrencyId) : "predpis",
    amount: Math.round(num(r.amount, 1, LIMITS.amount, 1)),
    versus, vsHp: num(r.vsHp, 0, LIMITS.versus, 0), vsDmg: num(r.vsDmg, 0, LIMITS.versus, 0),
    art,
    ...(typeof r.updatedAt === "string" ? { updatedAt: r.updatedAt } : {}),
  };
}
/** Dáta na uloženie (bez stavu a obrázkov). */
export function customPayload(m: CustomManager) {
  const { id: _i, status: _s, art: _a, updatedAt: _u, ...rest } = sanitizeCustom(m)!;
  return rest;
}

/* ───────── Sila ───────── */
const rankMul = (rank: number) => 1 + 0.25 * Math.min(4, Math.max(0, Math.floor(rank || 0)));
const tierOf = (t: number) => Math.min(8, Math.max(0, Math.floor(t || 0)));
/** Percentá (0–50). */
export function customPercent(m: Pick<CustomManager, "base" | "step" | "cap">, tierIndex: number, rank = 0): number {
  return Math.round(Math.min(LIMITS.chance, m.cap, (m.base + m.step * tierOf(tierIndex)) * rankMul(rank)) * 100) / 100;
}
/** Versus bonus v percentách: zadaná hodnota platí na KREDITE a rastie o 25 % za tier, najviac LIMITS.versus. */
export function customVersus(m: Pick<CustomManager, "versus" | "vsHp" | "vsDmg">, tierIndex: number, rank = 0): { hp: number; dmg: number } {
  if (!m.versus) return { hp: 0, dmg: 0 };
  const f = (v: number) => Math.round(Math.min(LIMITS.versus, v * (1 + 0.25 * tierOf(tierIndex)) * rankMul(rank)) * 100) / 100;
  return { hp: f(m.vsHp), dmg: f(m.vsDmg) };
}
export const fmt = (n: number, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toLocaleString("sk-SK", { maximumFractionDigits: d });

export function effectText(m: CustomManager, pct: number): string {
  const p = fmt(pct) + " %";
  const times = m.maxUses === 1 ? "raz" : m.maxUses + "×";
  switch (m.template) {
    case "odtah": return `${p} šanca odvrátiť ODŤAH v KONTROLE a zmeniť ho na ${currencyText(m.currency, m.amount)} (najviac ${times})`;
    case "spektrum": return `${p} šanca zmeniť negatívnu plechovku na kladnú`;
    case "zasah": return `${p} šanca zastaviť hit Finančnej správy (najviac ${times} za ZÁSAH)`;
    case "tiket": return `${p} šanca, že pridá jeden krok tiketu`;
    case "pro": return `${p} šanca, že výhra symbolom sa do postupu na PRO započíta 2×`;
    case "kontraband": return `+${p} šanca na drop kontrabandu`;
    case "peniaze": return `+${p} k peňažným výhram`;
    case "bonus": return `+${p} k výhre z bonusovej hry`;
  }
}
export function customBonusText(m: CustomManager, tierIndex: number, rank = 0): string {
  const v = customVersus(m, tierIndex, rank);
  const extra = m.versus && (v.hp || v.dmg) ? ` · Versus +${fmt(v.hp)} % HP, +${fmt(v.dmg)} % Damage` : "";
  return effectText(m, customPercent(m, tierIndex, rank)) + extra;
}
export const headlineOf = (m: CustomManager) => m.headline || `${m.name || "Manažér"} ${templateOf(m.template).headline}`;
export function noticeLine(m: CustomManager, pct: number): { from?: string; to: string } {
  const t = templateOf(m.template);
  if (m.template === "odtah") return { from: t.from, to: "+" + currencyText(m.currency, m.amount) };
  if (m.template === "peniaze" || m.template === "bonus") return { to: `+${fmt(pct)} % ${t.to}` };
  if (m.template === "kontraband") return { to: `+${fmt(pct)} % šanca na kontraband` };
  return { from: t.from, to: t.to };
}
export function pickQuip(m: CustomManager, rng: () => number = Math.random): string {
  return m.quips.length ? m.quips[Math.min(m.quips.length - 1, Math.floor(rng() * m.quips.length))]! : "";
}

/* ───────── Dopad na RTP ───────── */
/** Kalibrácia: scripts/feature-sim/custom-manager-sim.ts a magda-sim.ts (2 mil. točení). */
export const RTP_MODEL = {
  spinsPerBonus: 53.5,
  spinsPerKontrola: 214,
  /** Výplata základných točení so Spektrom (× stávka). */
  baseRtp: 1.2365,
  /** 4KA TV + bonusy baru (× stávka). */
  bonusRtp: 0.283,
  /** p. b. RTP pri 100 % šanci otočiť plechovku. */
  spectrum: 36.5,
  kontraPerBonus: 8.63,
  zasahPart: 40 / 3,
  zasahRoom: 0.65,
  spinsPerZasah: 107,
};

const K_SAFES = 9, K_TOWS = 3, K_TOTAL = 12;
/** Presná očakávaná výplata Kontroly (× stávka) a počet záchran. */
export function kontrolaEv(p: number, maxUses: number): { x: number; rescues: number } {
  const memo = new Map<number, { x: number; rescues: number }>();
  const go = (s: number, u: number): { x: number; rescues: number } => {
    if (s === K_SAFES) return { x: 2 * K_TOTAL, rescues: u };
    const key = s * 10 + u;
    const hit = memo.get(key);
    if (hit) return hit;
    const left = K_SAFES - s + K_TOWS - u;
    const ps = (K_SAFES - s) / left;
    const a = go(s + 1, u);
    const stop = { x: (s * K_TOTAL) / K_SAFES, rescues: u };
    const q = u < maxUses ? p : 0;
    const b = q > 0 ? go(s, u + 1) : stop;
    const out = { x: ps * a.x + (1 - ps) * (q * b.x + (1 - q) * stop.x), rescues: ps * a.rescues + (1 - ps) * (q * b.rescues + (1 - q) * stop.rescues) };
    memo.set(key, out);
    return out;
  };
  return go(0, 0);
}

export interface Impact { /** p. b. RTP, null = efekt nemení peňažné výplaty alebo sa nedá spoľahlivo odhadnúť. */ rtp: number | null; /** Body kontrabandu na 100 točení. */ kontra: number | null; note: string }
export function customImpact(m: CustomManager, pct: number): Impact {
  const p = pct / 100;
  switch (m.template) {
    case "odtah": {
      const e = kontrolaEv(p, m.maxUses);
      const per100 = 100 / RTP_MODEL.spinsPerKontrola;
      return { rtp: (e.x - kontrolaEv(0, 0).x) * per100, kontra: e.rescues * m.amount * CURRENCIES[m.currency].value * per100, note: `${fmt(e.rescues * m.amount * per100 * 10, 2)} ks meny na 1 000 točení` };
    }
    case "spektrum": return { rtp: p * RTP_MODEL.spectrum, kontra: null, note: "Odhad zo simulácie 2 mil. točení" };
    case "peniaze": return { rtp: p * RTP_MODEL.baseRtp * 100, kontra: null, note: "Prirážka z výplat základných točení" };
    case "bonus": return { rtp: p * RTP_MODEL.bonusRtp * 100, kontra: null, note: "Prirážka z 4KA TV a bonusov baru" };
    case "kontraband": return { rtp: null, kontra: (p * RTP_MODEL.kontraPerBonus * 100) / RTP_MODEL.spinsPerBonus + (Math.min(p, RTP_MODEL.zasahRoom) * RTP_MODEL.zasahPart * 100) / RTP_MODEL.spinsPerZasah, note: "Peňažné výplaty nemení" };
    case "zasah": return { rtp: null, kontra: null, note: "Dopad v ZÁSAHU sa nedá spoľahlivo odhadnúť" };
    default: return { rtp: null, kontra: null, note: "Peňažné výplaty priamo nemení" };
  }
}

/* ───────── Register pre hru ───────── */
export interface LiveCustom { def: CustomManager; src: Partial<Record<ArtSlot, string>> }
let registry = new Map<string, LiveCustom>();
let version = 0;
const subs = new Set<() => void>();
export function setCustomRegistry(list: LiveCustom[]): void {
  registry = new Map(list.map((c) => [c.def.id, c]));
  version++;
  subs.forEach((f) => f());
}
export const customRegistryVersion = () => version;
export function onCustomRegistry(f: () => void): () => void { subs.add(f); return () => { subs.delete(f); }; }
export const customList = (): LiveCustom[] => [...registry.values()];
export const customOf = (id: string): LiveCustom | undefined => registry.get(id);
export function customArt(id: string, tierIndex: number, where: "card" | "portrait" | "face" = "card"): string {
  const s = registry.get(id)?.src;
  if (!s) return "";
  if (where === "face") return s.face ?? s.card ?? "";
  return s[TIER_SLOTS[tierOf(tierIndex)]!] ?? s[where] ?? s.card ?? "";
}
