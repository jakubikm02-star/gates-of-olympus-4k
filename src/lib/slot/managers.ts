/**
 * PARKIZMUS MANAŽÉRI (ULT-150, náhľad pravidiel): 14 postáv z obsahu Nočnej smeny ako trvalí
 * manažéri / support. Každá postava má verziu v každom z 9 tierov = 126 verzií.
 *
 * Čistá vrstva pravidiel: nič tu nie je zapojené do živého dropu ani do výplat hry.
 * Vlastníctvo je v samostatnom kľúči localStorage "parkizmus.managers.v1", mimo parkizmus.deck.v1,
 * takže staré uloženia ZOSTAVY ostávajú platné. Režim Nočná smena sa nemení, art sa len odkazuje.
 */
import {
  DECK_PACKS,
  DECK_TIERS,
  TIER_COUNT,
  packTierDropTable,
  type SubTier,
  type TierDropEntry,
} from "./deck.ts";

/* ───────────────────────── Oblasti a postavy ───────────────────────── */

/** Časť automatu, v ktorej má manažér výhodu (Martin 25. 12. 2026). */
export type ManagerRole = "peniaze" | "kontraband" | "pro_zber" | "tikety" | "bonusy" | "versus";

export const MANAGER_ROLES: readonly ManagerRole[] = ["peniaze", "kontraband", "pro_zber", "tikety", "bonusy", "versus"];

export const MANAGER_ROLE_NAMES: Readonly<Record<ManagerRole, string>> = {
  peniaze: "Peniaze",
  kontraband: "Kontraband",
  pro_zber: "PRO zber",
  tikety: "Tikety",
  bonusy: "Bonusy",
  versus: "Versus",
};

export type ManagerCharacterId =
  | "neplatic"
  | "pokutomat"
  | "ozran"
  | "inkasak"
  | "zlodej"
  | "uradnicka"
  | "kurier"
  | "demon"
  | "anjel"
  | "general"
  | "prednosta"
  | "krovinorez"
  | "motorka"
  | "myto";

export interface ManagerCharacterDef {
  id: ManagerCharacterId;
  name: string;
  role: ManagerRole;
  /** Pôvodný art z Nočnej smeny (iba odkaz, súbor sa nemení). Záloha, keď tierový art chýba. */
  sourceArt: string;
}

/**
 * NÁHĽADOVÝ PREDPOKLAD: rozdelenie 14 postáv do 6 oblastí Martin ešte nepotvrdil.
 * peniaze: Inkasák, Neplatič, Výberča mýta
 * kontraband: Zlodej paragónov, Ožran z mriežky
 * pro zber: Krovinorez, Generál podateľne
 * tikety: Pokutomat, Pekelný kuriér, Úradníčka za prepážkou
 * bonusy: Démon žiariviek, Prednosta
 * versus: Motorka smrti, Anjel exekúcie
 * Id a pôvodný art sú prevzaté zo src/lib/revier/enemies.ts.
 */
export const MANAGER_CHARACTERS: readonly ManagerCharacterDef[] = [
  { id: "inkasak", name: "Inkasák", role: "peniaze", sourceArt: "/nocna/enemies/enemy-inkasak.webp" },
  { id: "neplatic", name: "Neplatič", role: "peniaze", sourceArt: "/nocna/enemies/enemy-neplatic.webp" },
  { id: "myto", name: "Výberča mýta", role: "peniaze", sourceArt: "/nocna/enemies/elite-vyberca-myta.webp" },
  { id: "zlodej", name: "Zlodej paragónov", role: "kontraband", sourceArt: "/nocna/enemies/enemy-zlodej-paragonov.webp" },
  { id: "ozran", name: "Ožran z mriežky", role: "kontraband", sourceArt: "/nocna/enemies/enemy-ozran.webp" },
  { id: "krovinorez", name: "Krovinorez", role: "pro_zber", sourceArt: "/nocna/enemies/elite-krovinorez.webp" },
  { id: "general", name: "Generál podateľne", role: "pro_zber", sourceArt: "/nocna/bosses/boss-4-general-podatelne.webp" },
  { id: "pokutomat", name: "Pokutomat", role: "tikety", sourceArt: "/nocna/enemies/enemy-pokutomat.webp" },
  { id: "kurier", name: "Pekelný kuriér", role: "tikety", sourceArt: "/nocna/bosses/boss-1-pekelny-kurier.webp" },
  { id: "uradnicka", name: "Úradníčka za prepážkou", role: "tikety", sourceArt: "/nocna/enemies/enemy-uradnicka.webp" },
  { id: "demon", name: "Démon žiariviek", role: "bonusy", sourceArt: "/nocna/bosses/boss-2-demon-ziariviek.webp" },
  { id: "prednosta", name: "Prednosta", role: "bonusy", sourceArt: "/nocna/bosses/boss-5-prednosta.webp" },
  { id: "motorka", name: "Motorka smrti", role: "versus", sourceArt: "/nocna/enemies/elite-motorka-smrti.webp" },
  { id: "anjel", name: "Anjel exekúcie", role: "versus", sourceArt: "/nocna/bosses/boss-3-anjel-exekucie.webp" },
];

export const MANAGER_CHARACTER_COUNT = MANAGER_CHARACTERS.length;

export function managerCharacter(id: string): ManagerCharacterDef | undefined {
  return MANAGER_CHARACTERS.find((c) => c.id === id);
}

export function managersForRole(role: ManagerRole): ManagerCharacterDef[] {
  return MANAGER_CHARACTERS.filter((c) => c.role === role);
}

/* ───────────────────────── Katalóg 14 × 9 ───────────────────────── */

export interface ManagerVersionDef {
  /** Stabilné id "mgr-<postava>-t<tier 1..9>". */
  id: string;
  character: ManagerCharacterId;
  name: string;
  role: ManagerRole;
  /** 0..8, rovnaké indexovanie ako DECK_TIERS / SymbolDef.tierIndex. */
  tierIndex: number;
  /** 1..9 = tierIndex + 1, číslo v id aj v názve art súboru. */
  tier: number;
  tierName: string;
  /** Tierový art manažéra (vytvára art worker). */
  art: string;
  /** Pôvodný art z Nočnej smeny, použiť keď tierový art chýba. */
  fallbackArt: string;
}

export function managerVersionId(character: ManagerCharacterId, tierIndex: number): string {
  return "mgr-" + character + "-t" + (tierIndex + 1);
}

export function managerArtSrc(character: ManagerCharacterId, tierIndex: number): string {
  return "/managers/" + character + "-t" + (tierIndex + 1) + ".webp";
}

function buildCatalog(): ManagerVersionDef[] {
  const out: ManagerVersionDef[] = [];
  for (const c of MANAGER_CHARACTERS) {
    for (let t = 0; t < TIER_COUNT; t++) {
      const tier = DECK_TIERS[t]!;
      out.push({
        id: managerVersionId(c.id, t),
        character: c.id,
        name: c.name,
        role: c.role,
        tierIndex: t,
        tier: t + 1,
        tierName: tier.name,
        art: managerArtSrc(c.id, t),
        fallbackArt: c.sourceArt,
      });
    }
  }
  return out;
}

/** 14 postáv × 9 tierov = 126 verzií, zoradené podľa postavy a tieru. */
export const MANAGER_VERSIONS: readonly ManagerVersionDef[] = buildCatalog();

const VERSION_BY_ID: ReadonlyMap<string, ManagerVersionDef> = new Map(MANAGER_VERSIONS.map((v) => [v.id, v]));

export function managerVersion(id: string): ManagerVersionDef | undefined {
  return VERSION_BY_ID.get(id);
}

export function versionsOfCharacter(character: ManagerCharacterId): ManagerVersionDef[] {
  return MANAGER_VERSIONS.filter((v) => v.character === character);
}

/** Art na zobrazenie: tierový /managers art, alebo pôvodný /nocna art, keď tierový súbor chýba. */
export function managerArt(def: ManagerVersionDef, tierArtExists = true): string {
  return tierArtExists ? def.art : def.fallbackArt;
}

/* ───────────────────────── Drop ───────────────────────── */

/**
 * Váhy tierov manažéra = presne váhy tierov symbolov z balíčka.
 * Zdroj: src/lib/slot/deck.ts
 * - packTierDropTable, riadky 1525–1552 (vzorec váh: vlastný tier [1, 1.08, 1.16] podľa pod-tieru,
 *   nižšie tiery 1.25 + 0.1 × (ownTi − ti) + 0.02 × n, vyšší chase [0.3, 0.4, 0.5]; normalizácia na súčet 1),
 * - rollPackBlueprint, riadky 1567–1582 (výber tieru podľa váh, potom rovnomerne jedna karta z tieru).
 * packTierDropTable je exportovaná, preto sa volá priamo a vzorec sa nekopíruje.
 * Dôsledok: tiery bez kariet symbolov (dnes 5G NA DOMA, NEKONEČNO, 4-FTTB) majú váhu 0 aj pre manažérov,
 * rovnako ako pre symboly. Existujúce šance symbolov sa nemenia.
 */
export function managerTierDropTable(packTierIndex: number, subTier: SubTier = 0): TierDropEntry[] {
  return packTierDropTable(packTierIndex, subTier).map((e) => ({ ...e }));
}

/**
 * NÁHĽADOVÝ PREDPOKLAD: šanca, že nezávislý hod manažéra vôbec niečo dá, je rovnaká ako šanca balíčka
 * na blueprint symbolu (deck.ts riadok 1492: blueprintChance = round(0.2 + 0.04 × tier, 2), teda 20 % … 52 %).
 */
export function managerDropChance(packTierIndex: number): number {
  const idx = Math.max(0, Math.min(DECK_PACKS.length - 1, Math.floor(Number.isFinite(packTierIndex) ? packTierIndex : 0)));
  return DECK_PACKS[idx]!.blueprintChance;
}

/** Verzie manažérov daného tieru (vždy všetkých 14 postáv). */
export function managersInTier(tierIndex: number): ManagerVersionDef[] {
  return MANAGER_VERSIONS.filter((v) => v.tierIndex === tierIndex);
}

export interface ManagerDropEntry {
  id: string;
  tierIndex: number;
  /** Podmienená šanca tejto verzie, keď manažér padne (súčet cez všetky verzie = 1). */
  weight: number;
}

/**
 * Rozdelenie verzií pri padnutom manažérovi: váha tieru zo symbolovej tabuľky, v rámci tieru
 * rovnomerne medzi 14 postáv (rovnako ako rollPackBlueprint vyberá rovnomerne kartu z tieru).
 */
export function managerDropDistribution(packTierIndex: number, subTier: SubTier = 0): ManagerDropEntry[] {
  const out: ManagerDropEntry[] = [];
  for (const e of managerTierDropTable(packTierIndex, subTier)) {
    const pool = managersInTier(e.tierIndex);
    if (!pool.length) continue;
    for (const v of pool) out.push({ id: v.id, tierIndex: e.tierIndex, weight: e.weight / pool.length });
  }
  return out;
}

/**
 * Dodatočný nezávislý hod manažéra pri otvorení balíčka daného tieru. Vracia id verzie alebo null.
 * Rovnaký postup ako rollPackBlueprint (deck.ts 1567–1582), len pool sú manažéri tieru.
 * Nie je zapojený do živého dropu; volajúci mu má dať vlastný rng, aby nezmenil poradie hodov symbolov.
 */
export function rollManagerDrop(packTierIndex: number, rng: () => number, subTier: SubTier = 0): string | null {
  if (!(rng() < managerDropChance(packTierIndex))) return null;
  const table = managerTierDropTable(packTierIndex, subTier);
  if (!table.length) return null;
  let r = Math.min(Math.max(rng(), 0), 0.999999999);
  let chosenTier = table[table.length - 1]!.tierIndex;
  for (const e of table) {
    r -= e.weight;
    if (r < 0) {
      chosenTier = e.tierIndex;
      break;
    }
  }
  const pool = managersInTier(chosenTier);
  if (!pool.length) return null;
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))]?.id ?? null;
}

/* ───────────────────────── Vlastníctvo ───────────────────────── */

export const MANAGERS_STORAGE_KEY = "parkizmus.managers.v1";

export interface ManagersState {
  v: 1;
  /** Počet získaných kusov každej verzie (id → počet). Vlastnené = počet ≥ 1, natrvalo. */
  owned: Record<string, number>;
}

export function emptyManagers(): ManagersState {
  return { v: 1, owned: {} };
}

function cleanCount(n: unknown): number {
  const x = typeof n === "number" ? n : typeof n === "string" ? Number(n) : NaN;
  if (!Number.isFinite(x)) return 0;
  return Math.min(1_000_000, Math.max(0, Math.floor(x)));
}

export function sanitizeManagersState(raw: unknown): ManagersState {
  if (!raw || typeof raw !== "object") return emptyManagers();
  const r = raw as { v?: unknown; owned?: unknown };
  if (r.v !== 1) return emptyManagers();
  const owned: Record<string, number> = {};
  const ro = r.owned && typeof r.owned === "object" ? (r.owned as Record<string, unknown>) : {};
  for (const [id, n] of Object.entries(ro)) {
    const c = cleanCount(n);
    if (VERSION_BY_ID.has(id) && c > 0) owned[id] = c;
  }
  return { v: 1, owned };
}

type KV = { getItem(k: string): string | null; setItem(k: string, v: string): void };
function storage(s?: KV | null): KV | null {
  if (s) return s;
  try {
    return (globalThis as { localStorage?: KV }).localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadManagers(s?: KV | null): ManagersState {
  const st = storage(s);
  if (!st) return emptyManagers();
  try {
    const txt = st.getItem(MANAGERS_STORAGE_KEY);
    return txt ? sanitizeManagersState(JSON.parse(txt)) : emptyManagers();
  } catch {
    return emptyManagers();
  }
}

export function saveManagers(state: ManagersState, s?: KV | null): void {
  const st = storage(s);
  if (!st) return;
  try {
    st.setItem(MANAGERS_STORAGE_KEY, JSON.stringify(sanitizeManagersState(state)));
  } catch {
    /* plné úložisko: stav ostane v pamäti */
  }
}

export function ownedCount(state: ManagersState, id: string): number {
  return state.owned[id] ?? 0;
}

/** Pridá získanú verziu. Duplikát len zvýši počet, bonus sa nesčítava. Neznáme id nič nemení. */
export function addManager(state: ManagersState, id: string, count = 1): ManagersState {
  if (!VERSION_BY_ID.has(id)) return state;
  const add = cleanCount(count);
  if (add <= 0) return state;
  return { v: 1, owned: { ...state.owned, [id]: Math.min(1_000_000, ownedCount(state, id) + add) } };
}

/**
 * Najvyššia vlastnená verzia postavy (null = žiadna). Nižšie tiery tej istej postavy sa nerátajú.
 */
export function highestOwnedVersion(state: ManagersState, character: ManagerCharacterId): ManagerVersionDef | null {
  let best: ManagerVersionDef | null = null;
  for (const v of versionsOfCharacter(character)) {
    if (ownedCount(state, v.id) > 0 && (!best || v.tierIndex > best.tierIndex)) best = v;
  }
  return best;
}

/** Aktívni manažéri: najviac jedna (najvyššia) verzia na postavu. */
export function activeManagers(state: ManagersState): ManagerVersionDef[] {
  const out: ManagerVersionDef[] = [];
  for (const c of MANAGER_CHARACTERS) {
    const v = highestOwnedVersion(state, c.id);
    if (v) out.push(v);
  }
  return out;
}

/* ───────────────────────── Trvalé modifikátory (náhľadové čísla) ───────────────────────── */

/** Bonus najvyššej verzie: tier KREDIT (index 0) = +2 %. */
export const MANAGER_BONUS_BASE = 0.02;
/** Každý vyšší tier +1 percentuálny bod: SLOBODA +3 % … 4-FTTB +10 %. */
export const MANAGER_BONUS_PER_TIER = 0.01;
/** Strop bonusu jednej postavy (+10 %, dosiahnutý na 4-FTTB). */
export const MANAGER_BONUS_PER_MANAGER_CAP = 0.1;
/** Strop súčtu manažérov jednej oblasti (+25 %). */
export const MANAGER_ROLE_CAP = 0.25;

function round4(x: number): number {
  return Math.round(x * 10000) / 10000;
}

/** Bonus jednej verzie podľa tieru (podiel, 0.02 = +2 %). */
export function managerVersionBonus(tierIndex: number): number {
  const t = Math.min(TIER_COUNT - 1, Math.max(0, Math.floor(Number.isFinite(tierIndex) ? tierIndex : 0)));
  return round4(Math.min(MANAGER_BONUS_PER_MANAGER_CAP, MANAGER_BONUS_BASE + MANAGER_BONUS_PER_TIER * t));
}

export interface ManagerContribution {
  version: ManagerVersionDef;
  bonus: number;
}

/** Príspevky aktívnych manažérov danej oblasti (pred stropom oblasti). */
export function roleContributions(state: ManagersState, role: ManagerRole): ManagerContribution[] {
  return activeManagers(state)
    .filter((v) => v.role === role)
    .map((version) => ({ version, bonus: managerVersionBonus(version.tierIndex) }));
}

/** Súčet bonusov oblasti, orezaný stropom MANAGER_ROLE_CAP (podiel, 0.05 = +5 %). */
export function roleBonus(state: ManagersState, role: ManagerRole): number {
  const sum = roleContributions(state, role).reduce((a, c) => a + c.bonus, 0);
  return round4(Math.min(MANAGER_ROLE_CAP, sum));
}

/** Násobič peňazí: 1 + bonus oblasti peniaze (1 = bez zmeny). */
export function moneyMultiplier(state: ManagersState): number {
  return round4(1 + roleBonus(state, "peniaze"));
}

export function contrabandBonus(state: ManagersState): number {
  return roleBonus(state, "kontraband");
}

export function proCollectBonus(state: ManagersState): number {
  return roleBonus(state, "pro_zber");
}

export function ticketBonus(state: ManagersState): number {
  return roleBonus(state, "tikety");
}

export function bonusGameBonus(state: ManagersState): number {
  return roleBonus(state, "bonusy");
}

export function versusBonus(state: ManagersState): number {
  return roleBonus(state, "versus");
}

/** Všetky modifikátory naraz (pre UI náhľad). */
export function managerModifiers(state: ManagersState): {
  moneyMultiplier: number;
  contrabandBonus: number;
  proCollectBonus: number;
  ticketBonus: number;
  bonusGameBonus: number;
  versusBonus: number;
} {
  return {
    moneyMultiplier: moneyMultiplier(state),
    contrabandBonus: contrabandBonus(state),
    proCollectBonus: proCollectBonus(state),
    ticketBonus: ticketBonus(state),
    bonusGameBonus: bonusGameBonus(state),
    versusBonus: versusBonus(state),
  };
}
