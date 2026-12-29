/**
 * ULT-122 · VIANOČNÉ DARČEKY (náhľad, ?vianoce=1). Zadarmo ako vianočný darček.
 * Čistá logika bez siete a bez DB: nároky sa ukladajú len do localStorage hráča (parkizmus.vianoce.v1).
 * Všetky odmeny sa riadia tierom hráča v okamihu prevzatia (Martin 24. 12. 2026: „Reward podla tieru“).
 */
import { plannedTier } from "./tier-plan.ts";
import { serverNow } from "./server-day.ts";
import { cfgFlag, gameConfig } from "./game-config.ts";
import { DECK_TIERS, PART_IDS, emptyParts, type PartBag, type PartId } from "./deck.ts";

export const VIANOCE_KEY = "parkizmus.vianoce.v1";
/** Sezóna: od Štedrého dňa 24. 12. 2026 do 29. 12. 2026 (vrátane), dni podľa Europe/Bratislava. */
export const VIANOCE_FROM = "2026-12-24";
export const VIANOCE_TO = "2026-12-29";
/** Martin 29. 12. 2026: darčeky, stieracie žreby aj advent končia 30. 12. 2026 o 00:00 Europe/Bratislava. */
export const VIANOCE_END_MS = Date.parse("2026-12-29T23:00:00Z");

/**
 * Základ odmeny = maximálna stávka tieru, ale len po SMART vrátane (Martin 24. 12. 2026: „Staci po smart vratane“):
 * KREDIT 1, SLOBODA 5, SMART 40; od 4KA TV vyššie ostáva základ SMART = 40.
 */
export const REWARD_TIER_CAP = 2; // SMART
export function rewardTier(tierIndex: number): number {
  const i = Math.min(DECK_TIERS.length - 1, Math.max(0, Math.floor(Number.isFinite(tierIndex) ? tierIndex : 0)));
  return Math.min(i, REWARD_TIER_CAP);
}
export function tierBase(tierIndex: number): number {
  return DECK_TIERS[rewardTier(tierIndex)]!.bet;
}
export function tierName(tierIndex: number): string {
  // ULT-185: tiery 1–9 majú dnešné názvy, tiery 10–24 zatiaľ zástupný názov „TIER n“.
  return plannedTier(tierIndex).name;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Darček v krabici: 25 × základ tieru. */
export const GIFT_X = 10;
export function giftAmount(tierIndex: number): number {
  return r2(GIFT_X * tierBase(tierIndex));
}

/** Adventné dvierka: násobok základu tieru. Nedele 6, 13, 20 = 3×, Štedrý deň 24 = 6×, ostatné 1×. Spolu 35×. */
export const ADVENT_DAYS = 24;
export function adventX(day: number): number {
  if (day === 24) return 6;
  if (day === 6 || day === 13 || day === 20) return 3;
  return 1;
}
export function adventAmount(day: number, tierIndex: number): number {
  return r2(adventX(day) * tierBase(tierIndex));
}

/** Stieracie žreby: 3 v darčeku + 1 každý deň od 25. 12. do 29. 12. (najviac 8 žrebov). */
export const TICKETS_IN_GIFT = 3;
export const TICKET_FROM = "2026-12-25";
/** 6 stieracích polí; výhra = súčet súm na poliach, kde sú 3 rovnaké symboly. */
export const SCRATCH_PANELS = 6;


/* ───────────── KONTRABAND vo vianočných darčekoch (Martin 24. 12. 2026: „Musia tam byt kontraband“) ─────────────
 * Existujúce dieliky Zostavy (Čip, Gastráče, PAAS, Pokuta, Zlatý RJ45, Pervitin) a token Predpis.
 * Množstvá podľa tieru len po SMART vrátane; pevné (nie náhodné), aby sa dali vopred ukázať.
 * Sezónne súčty (krabica + 24 dvierok + žreby s kontrabandom) sú v prehľade „Kontraband podľa tieru“.
 */
export interface KontraGift {
  parts: PartBag;
  tokens: number;
}
export function emptyKontra(): KontraGift {
  return { parts: emptyParts(), tokens: 0 };
}
function kg(tierIndex: number, rows: [Partial<Record<PartId, number>>, Partial<Record<PartId, number>>, Partial<Record<PartId, number>>], tokens: [number, number, number] = [0, 0, 0]): KontraGift {
  const r = rewardTier(tierIndex);
  const parts = emptyParts();
  for (const [k, v] of Object.entries(rows[r]!)) parts[k as PartId] = v ?? 0;
  return { parts, tokens: tokens[r]! };
}
export function kontraCount(k: KontraGift | null | undefined): number {
  if (!k) return 0;
  return PART_IDS.reduce((a, id) => a + (k.parts[id] ?? 0), 0) + (k.tokens ?? 0);
}
export function addKontra(a: KontraGift, b: KontraGift | null | undefined): KontraGift {
  if (!b) return a;
  const parts = { ...a.parts };
  for (const id of PART_IDS) parts[id] += b.parts[id] ?? 0;
  return { parts, tokens: a.tokens + (b.tokens ?? 0) };
}
/** Krabica s darčekom. */
export function giftKontra(t: number): KontraGift {
  return kg(t, [{ cip: 2, gastrace: 1 }, { cip: 3, gastrace: 2, paas: 1 }, { cip: 4, gastrace: 3, paas: 1, pokuta: 1 }]);
}
/** Adventné dvierka s kontrabandom: každé dvierka 1–24 (Martin 24. 12. 2026: „Chcem v každom okienku oontraband“).
 * Bežné dvierka dávajú 1 dielik, nedele 6, 13, 20 a Štedrý deň 24 sú bohatšie (2 dieliky, 24 od SLOBODY aj 1 Predpis). */
export const KONTRA_DOORS = Array.from({ length: 24 }, (_, i) => i + 1);
type KRow = [Partial<Record<PartId, number>>, Partial<Record<PartId, number>>, Partial<Record<PartId, number>>];
const NORMAL_DOOR_KONTRA: KRow[] = [
  [{ cip: 1 }, { cip: 1 }, { cip: 1 }],
  [{ gastrace: 1 }, { gastrace: 1 }, { gastrace: 1 }],
  [{ cip: 1 }, { cip: 1 }, { paas: 1 }],
];
export function doorKontra(day: number, t: number): KontraGift {
  if (day < 1 || day > ADVENT_DAYS) return emptyKontra();
  if (day === 6) return kg(t, [{ gastrace: 1, cip: 1 }, { paas: 1, cip: 1 }, { paas: 1, gastrace: 1 }]);
  if (day === 13) return kg(t, [{ paas: 1, cip: 1 }, { paas: 1, gastrace: 1 }, { pokuta: 1, paas: 1 }]);
  if (day === 20) return kg(t, [{ pokuta: 1, gastrace: 1 }, { pokuta: 1, gastrace: 1 }, { pokuta: 1, zlaty_rj45: 1 }]);
  if (day === 24) return kg(t, [{ zlaty_rj45: 1, cip: 1 }, { zlaty_rj45: 1, cip: 1 }, { zlaty_rj45: 1, pervitin: 1 }], [0, 1, 1]);
  return kg(t, NORMAL_DOOR_KONTRA[(day - 1) % 3]!);
}
/** Stieracie žreby s kontrabandom: Žreb 2 z darčeka a denné žreby 28. 12., 31. 12. a 6. 1. */
export const KONTRA_TICKETS = ["gift-2", "day-2026-12-28", "day-2026-12-31", "day-2027-01-06"] as const;
export function ticketKontra(id: string, t: number): KontraGift {
  if (id === "gift-2") return kg(t, [{ cip: 1, gastrace: 1 }, { gastrace: 2 }, { gastrace: 2, paas: 1 }]);
  if (id === "day-2026-12-28") return kg(t, [{ cip: 2 }, { cip: 2, gastrace: 1 }, { gastrace: 2, pokuta: 1 }]);
  if (id === "day-2026-12-31") return kg(t, [{ paas: 1 }, { pokuta: 1 }, { pokuta: 1, zlaty_rj45: 1 }]);
  if (id === "day-2027-01-06") return kg(t, [{ pokuta: 1 }, { zlaty_rj45: 1 }, { zlaty_rj45: 1, pervitin: 1 }]);
  return emptyKontra();
}

export interface ScratchPanel {
  sym: string;
  amount: number;
}
export interface ScratchTicket {
  id: string;
  panels: ScratchPanel[];
  prize: number;
  tier: number;
  scratched: boolean;
  /** Kontraband zo žrebu (pri odkrytí). */
  kontra?: KontraGift;
}

const SYMS = ["❄", "★", "🔔", "🎄", "🎁", "🧦", "⭐", "🕯"] as const;
/** Sumy na poli ako násobok základu tieru. */
const PANEL_X = [0.25, 0.5, 0.5, 1, 1, 1.5, 2] as const;

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Vygeneruje žreb pre daný tier. ~72 % žrebov vyhráva (1 až 2 trojice), priemer ≈ 2,5 × základ tieru.
 * seed určuje obsah, takže žreb je po uložení nemenný.
 */
export function makeTicket(id: string, tierIndex: number, seed: number): ScratchTicket {
  const rnd = mulberry(seed);
  const base = tierBase(tierIndex);
  const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rnd() * arr.length)]!;
  const panels: ScratchPanel[] = [];
  const roll = rnd();
  const wins = roll < 0.28 ? 0 : roll < 0.86 ? 1 : 2;
  const used = new Set<string>();
  const takeSym = () => {
    let s = pick(SYMS);
    while (used.has(s)) s = pick(SYMS);
    used.add(s);
    return s;
  };
  for (let w = 0; w < wins; w++) {
    const s = takeSym();
    for (let k = 0; k < 3; k++) panels.push({ sym: s, amount: r2(pick(PANEL_X) * base) });
  }
  // Zvyšné polia: žiadny symbol sa nesmie objaviť 3×.
  const counts = new Map<string, number>();
  while (panels.length < SCRATCH_PANELS) {
    const s = takeSym();
    const c = (counts.get(s) ?? 0) + 1;
    if (c >= 3) continue;
    counts.set(s, c);
    panels.push({ sym: s, amount: r2(pick(PANEL_X) * base) });
  }
  // Zamiešať poradie polí.
  for (let i = panels.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [panels[i], panels[j]] = [panels[j]!, panels[i]!];
  }
  return { id, panels, prize: ticketPrize(panels), tier: tierIndex, scratched: false };
}

export function ticketPrize(panels: readonly ScratchPanel[]): number {
  const by = new Map<string, ScratchPanel[]>();
  for (const p of panels) by.set(p.sym, [...(by.get(p.sym) ?? []), p]);
  let sum = 0;
  for (const list of by.values()) if (list.length >= 3) for (const p of list) sum += p.amount;
  return r2(sum);
}
export function winningSymbols(panels: readonly ScratchPanel[]): Set<string> {
  const c = new Map<string, number>();
  for (const p of panels) c.set(p.sym, (c.get(p.sym) ?? 0) + 1);
  return new Set([...c].filter(([, n]) => n >= 3).map(([s]) => s));
}

/** Deň v Bratislave ako YYYY-MM-DD. */
export function bratislavaDay(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Bratislava" }).format(now);
}
/** Správca môže udalosť ukončiť skôr, ale nie predĺžiť po pevnom konci. */
export function vianoceLastDay(): string {
  const admin = gameConfig().vianoceTo;
  return admin && admin < VIANOCE_TO ? admin : VIANOCE_TO;
}
export function vianoceEnded(now: number = serverNow()): boolean {
  return now >= VIANOCE_END_MS;
}
export function inSeason(day: string): boolean {
  return cfgFlag("vianoce", true) && day >= VIANOCE_FROM && day <= vianoceLastDay();
}
/** Aktuálna dostupnosť podľa času servera (bez spojenia podľa času zariadenia) a nastavení správcu. */
export function vianoceAvailable(preview = false, now: number = serverNow()): boolean {
  if (vianoceEnded(now) || !cfgFlag("vianoce", true)) return false;
  const day = bratislavaDay(new Date(now));
  return inSeason(day) || (preview && day < VIANOCE_FROM);
}
function addDay(day: string): string {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
/** Dni, za ktoré patrí denný žreb, do dnešného dňa vrátane (od 25. 12.). Zmeškané dni sa nestrácajú. */
export function dailyTicketDays(today: string): string[] {
  const out: string[] = [];
  const to = vianoceLastDay();
  const end = today < to ? today : to;
  for (let d = TICKET_FROM; d <= end; d = addDay(d)) out.push(d);
  return out;
}

/**
 * Adventné pravidlo: dvierka N patria 1.–24. 12. Keďže darček prichádza až 24. 12., všetky dvierka,
 * ktorých deň už nastal (na Štedrý deň všetkých 24), sa dajú otvoriť kedykoľvek ako súčasť darčeka.
 * Pred 24. 12. (len v náhľade) sú otvorené dvierka 1 až dnešný deň.
 */
export function adventUnlocked(day: number, today: string): boolean {
  if (today >= "2026-12-24" || today < "2026-12-01") return day >= 1 && day <= ADVENT_DAYS;
  const d = Number(today.slice(8, 10));
  return day >= 1 && day <= Math.min(ADVENT_DAYS, today.startsWith("2026-12") ? d : 0);
}

export interface VianoceState {
  v: 1;
  /** Tier pri otvorení darčeka (len informatívne). */
  openedTier: number | null;
  openedAt: string | null;
  /** Kredit z krabice: suma a tier pri prevzatí; null = neprevzaté. */
  gift: { amount: number; tier: number; kontra?: KontraGift } | null;
  /** Otvorené adventné dvierka: deň → suma a tier. */
  doors: Record<string, { amount: number; tier: number; kontra?: KontraGift }>;
  tickets: ScratchTicket[];
  /** Už pripísané do kreditu (id odmien), aby sa nič nepripísalo dvakrát. */
  paid: string[];
}

export function emptyState(): VianoceState {
  return { v: 1, openedTier: null, openedAt: null, gift: null, doors: {}, tickets: [], paid: [] };
}

function cleanKontra(raw: unknown): KontraGift {
  const k = emptyKontra();
  if (!raw || typeof raw !== "object") return k;
  const o = raw as Record<string, unknown>;
  const p = (o.parts ?? {}) as Record<string, unknown>;
  for (const id of PART_IDS) {
    const n = p[id];
    if (typeof n === "number" && Number.isFinite(n)) k.parts[id] = Math.max(0, Math.floor(n));
  }
  if (typeof o.tokens === "number" && Number.isFinite(o.tokens)) k.tokens = Math.max(0, Math.floor(o.tokens));
  return k;
}

export function sanitize(raw: unknown): VianoceState {
  const s = emptyState();
  if (!raw || typeof raw !== "object") return s;
  const o = raw as Record<string, unknown>;
  if (typeof o.openedTier === "number") s.openedTier = o.openedTier;
  if (typeof o.openedAt === "string") s.openedAt = o.openedAt;
  const g = o.gift as Record<string, unknown> | null;
  if (g && typeof g === "object" && typeof g.amount === "number" && typeof g.tier === "number") s.gift = { amount: g.amount, tier: g.tier, kontra: cleanKontra(g.kontra) };
  if (o.doors && typeof o.doors === "object") {
    for (const [k, v] of Object.entries(o.doors as Record<string, unknown>)) {
      const d = v as Record<string, unknown>;
      const n = Number(k);
      if (n >= 1 && n <= ADVENT_DAYS && d && typeof d.amount === "number" && typeof d.tier === "number") s.doors[k] = { amount: d.amount, tier: d.tier, kontra: cleanKontra(d.kontra) };
    }
  }
  if (Array.isArray(o.tickets)) {
    for (const t of o.tickets as Record<string, unknown>[]) {
      if (!t || typeof t.id !== "string" || !Array.isArray(t.panels)) continue;
      const panels = (t.panels as Record<string, unknown>[])
        .filter((p) => p && typeof p.sym === "string" && typeof p.amount === "number")
        .map((p) => ({ sym: p.sym as string, amount: p.amount as number }));
      if (panels.length !== SCRATCH_PANELS) continue;
      s.tickets.push({ id: t.id, panels, prize: ticketPrize(panels), tier: typeof t.tier === "number" ? t.tier : 0, scratched: t.scratched === true, kontra: cleanKontra(t.kontra) });
    }
  }
  if (Array.isArray(o.paid)) s.paid = (o.paid as unknown[]).filter((x): x is string => typeof x === "string");
  return s;
}

export function loadState(): VianoceState {
  try {
    return sanitize(JSON.parse(localStorage.getItem(VIANOCE_KEY) ?? "null"));
  } catch {
    return emptyState();
  }
}
export function saveState(s: VianoceState): void {
  try {
    localStorage.setItem(VIANOCE_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

/** Doplní denné žreby, ktoré hráčovi patria a ešte ich nemá. Žreb sa vygeneruje až pri odkrytí (podľa vtedajšieho tieru). */
export function ticketIdsFor(today: string): string[] {
  if (today > vianoceLastDay() || !cfgFlag("vianoce", true)) return [];
  return [...Array.from({ length: TICKETS_IN_GIFT }, (_, i) => "gift-" + (i + 1)), ...dailyTicketDays(today).map((d) => "day-" + d)];
}

export function totalClaimed(s: VianoceState): number {
  let t = s.gift?.amount ?? 0;
  for (const d of Object.values(s.doors)) t += d.amount;
  for (const k of s.tickets) if (k.scratched) t += k.prize;
  return r2(t);
}
