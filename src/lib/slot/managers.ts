/**
 * PARKIZMUS MANAŽÉRI (ULT-150, náhľad pravidiel): 14 postáv z obsahu Nočnej smeny ako trvalí
 * manažéri / support, plus Separ (časť ZÁSAH, Martin 25. 12. 2026). Každá postava má verziu
 * v každom z 9 tierov = 15 × 9 = 135 verzií.
 *
 * Čistá vrstva pravidiel: nič tu nie je zapojené do živého dropu ani do výplat hry.
 * Vlastníctvo je v samostatnom kľúči localStorage "parkizmus.managers.v1", mimo parkizmus.deck.v1,
 * takže staré uloženia ZOSTAVY ostávajú platné. Režim Nočná smena sa nemení, art sa len odkazuje.
 */
import {
  DECK_PACKS,
  DECK_PARTS,
  DECK_TIERS,
  DROP_RULES,
  TIER_COUNT,
  GAME_TIER_MAX,
  TOKEN,
  emptyParts,
  rollTicketPart,
  type PartBag,
  type PartId,
  type SubTier,
  type TierDropEntry,
} from "./deck.ts";
import { clampPlannedTierIndex, plannedTierBet, PLANNED_TIER_MAX_INDEX } from "./tier-plan.ts";
import { CUSTOM_VERSION, customArt, customBonusText, customOf, customPercent, customVersus, templateOf, type CustomManager, type LiveCustom, type TemplateId } from "./custom-managers.ts";

/* ───────────────────────── Oblasti a postavy ───────────────────────── */

/** Časť automatu, v ktorej má manažér výhodu (Martin 25. 12. 2026). */
export type ManagerRole = "peniaze" | "kontraband" | "pro_zber" | "tikety" | "bonusy" | "versus" | "zasah";

export const MANAGER_ROLES: readonly ManagerRole[] = ["peniaze", "kontraband", "pro_zber", "tikety", "bonusy", "versus", "zasah"];

export const MANAGER_ROLE_NAMES: Readonly<Record<ManagerRole, string>> = {
  peniaze: "Peniaze",
  kontraband: "Kontraband",
  pro_zber: "PRO zber",
  tikety: "Tikety",
  bonusy: "Bonusy",
  versus: "Versus",
  zasah: "Zásah",
};

export type ManagerCharacterId =
  | `cm${string}`
  | "magda"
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
  | "myto"
  | "separ";

export interface ManagerCharacterDef {
  id: ManagerCharacterId;
  name: string;
  role: ManagerRole;
  /** Pôvodný art z Nočnej smeny (iba odkaz, súbor sa nemení). Záloha, keď tierový art chýba. */
  sourceArt: string;
  /**
   * Jeden spoločný obrázok pre všetkých 9 tierov, keď tierové varianty neexistujú.
   * Nie je to tierový variant: ten istý súbor platí pre každý tier.
   */
  sharedArt?: string;
  /** Vlastný manažér z Ovládača: popis do zbierky. */
  trait?: string;
}

/**
 * NÁHĽADOVÝ PREDPOKLAD: rozdelenie 14 postáv do 6 oblastí Martin ešte nepotvrdil.
 * peniaze: Inkasák, Neplatič, Kontrolór diaľničnej
 * kontraband: Zlodej paragónov, Ožran z mriežky
 * pro zber: KrovinoŠejker, Generál podateľne
 * tikety: Pokutomat, Pekelný kuriér, Úradníčka za prepážkou
 * bonusy: Démon žiariviek, Prednosta
 * versus: Motorka smrti, Anjel exekúcie
 * Id a pôvodný art sú prevzaté zo src/lib/revier/enemies.ts.
 */
export const MANAGER_CHARACTERS: readonly ManagerCharacterDef[] = [
  { id: "inkasak", name: "Inkasák", role: "peniaze", sourceArt: "/nocna/enemies/enemy-inkasak.webp" },
  { id: "neplatic", name: "Neplatič", role: "peniaze", sourceArt: "/nocna/enemies/enemy-neplatic.webp" },
  { id: "myto", name: "Kontrolór diaľničnej", role: "peniaze", sourceArt: "/nocna/enemies/elite-vyberca-myta.webp" },
  { id: "zlodej", name: "Zlodej paragónov", role: "kontraband", sourceArt: "/nocna/enemies/enemy-zlodej-paragonov.webp" },
  { id: "ozran", name: "Ožran z mriežky", role: "kontraband", sourceArt: "/nocna/enemies/enemy-ozran.webp" },
  { id: "krovinorez", name: "KrovinoŠejker", role: "pro_zber", sourceArt: "/nocna/enemies/elite-krovinorez.webp" },
  { id: "general", name: "Generál podateľne", role: "pro_zber", sourceArt: "/nocna/bosses/boss-4-general-podatelne.webp" },
  { id: "pokutomat", name: "Pokutomat", role: "tikety", sourceArt: "/nocna/enemies/enemy-pokutomat.webp" },
  { id: "kurier", name: "Pekelný kuriér", role: "tikety", sourceArt: "/nocna/bosses/boss-1-pekelny-kurier.webp" },
  { id: "uradnicka", name: "Úradníčka za prepážkou", role: "tikety", sourceArt: "/nocna/enemies/enemy-uradnicka.webp" },
  { id: "demon", name: "Démon žiariviek", role: "bonusy", sourceArt: "/nocna/bosses/boss-2-demon-ziariviek.webp" },
  { id: "prednosta", name: "Prednosta", role: "bonusy", sourceArt: "/nocna/bosses/boss-5-prednosta.webp" },
  { id: "motorka", name: "Motorka smrti", role: "versus", sourceArt: "/nocna/enemies/elite-motorka-smrti.webp" },
  { id: "anjel", name: "Anjel exekúcie", role: "versus", sourceArt: "/nocna/bosses/boss-3-anjel-exekucie.webp" },
  // Separ (Martin 25. 12. 2026: chýba, zaradiť do ZÁSAH). Tierové varianty nemá, všetky tiery ukazujú tento PNG.
  // Efekt (Martin 25. 12. 2026): šanca zastaviť hit Finančnej správy a anulovať 1 hit. Percento je vyvážené podľa ostatných manažérov: 4 % na KREDITE, +1 za vyšší tier.
  {
    id: "separ",
    name: "Separ",
    role: "zasah",
    sourceArt: "/managers/separ.png",
    sharedArt: "/managers/separ.png",
  },
  // Magda od vedľa (Martin 29. 12. 2026): šanca zmeniť negatívnu Spektrum plechovku na kladnú.
  // Patrí do časti Kontraband („plechovky a kontraband“), ale do bonusu na drop kontrabandu sa nezapočítava.
  { id: "magda", name: "Magda od vedľa", role: "kontraband", sourceArt: "/managers/magda.webp" },
];

export const MANAGER_CHARACTER_COUNT = MANAGER_CHARACTERS.length;

export function managerCharacter(id: string): ManagerCharacterDef | undefined {
  return MANAGER_CHARACTERS.find((c) => c.id === id);
}

export function managersForRole(role: ManagerRole): ManagerCharacterDef[] {
  return MANAGER_CHARACTERS.filter((c) => c.role === role);
}

/* ───────────────────────── Katalóg 15 × 9 ───────────────────────── */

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
  /** Tierový art manažéra (vytvára art worker). Pri sharedArt je to ten istý obrázok pre každý tier. */
  art: string;
  /** Pôvodný art z Nočnej smeny, použiť keď tierový art chýba. */
  fallbackArt: string;
}

export function managerVersionId(character: ManagerCharacterId, tierIndex: number): string {
  return "mgr-" + character + "-t" + (tierIndex + 1);
}

export function managerArtSrc(character: ManagerCharacterId, tierIndex: number): string {
  const shared = managerCharacter(character)?.sharedArt;
  if (shared) return shared;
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

/** 15 postáv × 9 tierov = 135 verzií, zoradené podľa postavy a tieru. */
export const MANAGER_VERSIONS: readonly ManagerVersionDef[] = buildCatalog();

const VERSION_BY_ID: Map<string, ManagerVersionDef> = new Map(MANAGER_VERSIONS.map((v) => [v.id, v]));
const BUILTIN_COUNT = MANAGER_CHARACTERS.length;

/** ULT-204: pripojí vlastných manažérov za vstavaných. Vstavané záznamy ani ich ID sa nemenia. */
export function attachCustomManagers(list: readonly LiveCustom[]): void {
  const chars = MANAGER_CHARACTERS as ManagerCharacterDef[];
  const vers = MANAGER_VERSIONS as ManagerVersionDef[];
  for (const c of chars.splice(BUILTIN_COUNT)) CHARACTER_IDS.delete(c.id);
  for (const v of vers.splice(BUILTIN_COUNT * TIER_COUNT)) VERSION_BY_ID.delete(v.id);
  for (const { def } of list) {
    const id = def.id as ManagerCharacterId;
    const role = templateOf(def.template).role;
    chars.push({ id, name: def.name, role, sourceArt: customArt(id, 0), trait: def.desc || templateOf(def.template).about });
    CHARACTER_IDS.add(id);
    for (let t = 0; t < TIER_COUNT; t++) {
      const art = customArt(id, t);
      const v: ManagerVersionDef = { id: managerVersionId(id, t), character: id, name: def.name, role, tierIndex: t, tier: t + 1, tierName: DECK_TIERS[t]!.name, art, fallbackArt: art };
      vers.push(v);
      VERSION_BY_ID.set(v.id, v);
    }
  }
}

/** Vlastníctvo vypnutého alebo ešte nenačítaného vlastného manažéra sa drží bokom a po zapnutí sa vráti. */
function dormantTier(id: string): number | null {
  if (VERSION_BY_ID.has(id)) return null;
  const m = CUSTOM_VERSION.exec(id);
  return m ? Number(m[2]) - 1 : null;
}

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
 * ULT-185: váhy tierov manažéra. Rovnaký tvar ako tabuľka symbolov z balíčka (vlastný tier [1, 1.08, 1.16]
 * podľa pod-tieru, nižšie tiery 1.25 + 0.1 × (own − ti) + 0.02 × n, vyšší chase [0.3, 0.4, 0.5]),
 * ale nad všetkými 9 tiermi manažérov. Symbolová tabuľka vynecháva tiery bez kariet symbolov
 * (5G NA DOMA, NEKONEČNO, 4-FTTB), manažéri však majú verzie vo všetkých 9 tieroch.
 * Vlastný tier = tier balíčka (KREDIT balíček → KREDIT manažér), vyšší tier balíčka posúva manažérov vyššie.
 */
export function managerTierDropTable(packTierIndex: number, subTier: SubTier = 0): TierDropEntry[] {
  const st: SubTier = subTier === 2 ? 2 : subTier === 1 ? 1 : 0;
  // ULT-185: tier balíčka až po tier 24; manažéri dnes existujú v tieroch 1–9, vyšší vylosovaný tier
  // sa pri výbere postavy zníži na najbližší tier s manažérmi (rollManagerDrop).
  const own = clampPlannedTierIndex(packTierIndex);
  const weights = new Map<number, number>();
  weights.set(own, [1, 1.08, 1.16][st]!);
  const n = own;
  for (let ti = 0; ti < own; ti++) weights.set(ti, 1.25 + 0.1 * (own - ti) + 0.02 * n);
  if (own + 1 <= PLANNED_TIER_MAX_INDEX) weights.set(own + 1, [0.3, 0.4, 0.5][st]!);
  // Tiery nad 9 zatiaľ nemajú verzie manažérov: ich váha prejde na najvyšší tier, ktorý manažérov má.
  const folded = new Map<number, number>();
  for (const [ti, w] of weights) {
    let t = ti;
    while (t > 0 && !managersInTier(t).length) t--;
    folded.set(t, (folded.get(t) ?? 0) + w);
  }
  const total = Array.from(folded.values()).reduce((a, b) => a + b, 0) || 1;
  return Array.from(folded.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([tierIndex, w]) => ({ tierIndex, weight: w / total, pct: Math.round((w / total) * 1000) / 10 }));
}

/**
 * Šanca, že balíček dá manažéra: rovnaká ako šanca balíčka na blueprint symbolu
 * (blueprintChance = round(0.2 + 0.04 × tier, 2), teda 20 % … 52 %). Nezávislý hod.
 */
export function managerDropChance(packTierIndex: number): number {
  const idx = clampPlannedTierIndex(packTierIndex);
  // Tiery 1–9: šanca balíčka na blueprint (20 % … 52 %). Tiery 10–24 pokračujú +4 p. b. za tier, najviac 100 %.
  if (idx < DECK_PACKS.length) return DECK_PACKS[idx]!.blueprintChance;
  return Math.min(1, Math.round((0.2 + 0.04 * idx) * 100) / 100);
}

/** Verzie manažérov daného tieru (vždy všetkých 15 postáv). */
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
 * rovnomerne medzi 15 postáv (rovnako ako rollPackBlueprint vyberá rovnomerne kartu z tieru).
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
 * ULT-185: zapojený do živého otvárania balíčkov cez grantManagerFromPack s vlastným rng,
 * aby sa nezmenilo poradie hodov symbolov.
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
  let pool = managersInTier(chosenTier);
  // Tier 10–24 zatiaľ nemá verzie manažérov: vezmi najbližší nižší tier, ktorý ich má.
  for (let t = chosenTier - 1; !pool.length && t >= 0; t--) pool = managersInTier(t);
  if (!pool.length) return null;
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))]?.id ?? null;
}

export interface ManagerPackDrop {
  id: string;
  /** Hráč už túto verziu vlastnil, takže kus je duplikát. */
  duplicate: boolean;
}

/**
 * ULT-185: živý drop manažéra pri otvorení balíčka. Hodí manažéra podľa tieru balíčka a pod-tieru hráča,
 * uloží ho do parkizmus.managers.v1 a vráti ho na zobrazenie v otváraní balíčka (null = nič nepadlo).
 */
export function grantManagerFromPack(packTierIndex: number, subTier: SubTier = 0, rng: () => number = Math.random, s?: KV | null): ManagerPackDrop | null {
  const id = rollManagerDrop(packTierIndex, rng, subTier);
  if (!id) return null;
  const before = loadManagers(s);
  const duplicate = ownedCount(before, id) > 0;
  saveManagers(addManager(before, id, 1, rng), s);
  return { id, duplicate };
}

/** Pridá vytiahnutého manažéra na koniec položiek otvárania balíčka. */
export function withManagerReveal<T extends { kind: string }>(items: readonly T[], drop: ManagerPackDrop | null): (T | { kind: "manager"; id: string; duplicate: boolean })[] {
  return drop ? [...items, { kind: "manager", id: drop.id, duplicate: drop.duplicate }] : [...items];
}

/* ───────────────────────── Vlastníctvo ───────────────────────── */

export const MANAGERS_STORAGE_KEY = "parkizmus.managers.v1";

export interface ManagersState {
  v: 1;
  /**
   * Počet držaných kusov každej verzie (id → počet). Vlastnené = počet ≥ 1, natrvalo.
   * Prvý kus je vlastnená verzia, každý ďalší držaný kus je nevyužitý duplikát.
   * Vylepšenie aj rozobratie duplikát spotrebuje a počet zníži, nikdy pod 1.
   */
  owned: Record<string, number>;
  /** Postavy, ktoré hráč zvolil ako aktívne. Naraz najviac MANAGER_ACTIVE_MAX. */
  active: ManagerCharacterId[];
  /** Rozbehnutá výmena. Nový manažér nastúpi až po MANAGER_SWAP_MS. */
  pendingSwap: PendingManagerSwap | null;
  /** Stupeň vylepšenia verzie 0..4 (BASE, PRO, PRO PLUS, PRO MAX, ULTRA). Chýbajúci = 0. */
  ranks: Record<string, number>;
  /** Nevyužité duplikáty verzie. Každý má ponuku kontrabandu vygenerovanú pri jeho získaní. */
  duplicates: Record<string, ManagerDuplicate[]>;
  /** Skryté vlastníctvo nedostupných vlastných manažérov. */
  dormant?: { owned: Record<string, number>; ranks: Record<string, number>; duplicates: Record<string, ManagerDuplicate[]> };
}

/** Nevyužitý duplikát jednej verzie. Ponuka je uložená, aby ju hráč videl pred voľbou. */
export interface ManagerDuplicate {
  key: string;
  offer: ManagerContrabandOffer;
}

export interface ManagerContrabandOffer {
  parts: PartBag;
  tokens: number;
}

export interface PendingManagerSwap {
  from: ManagerCharacterId;
  to: ManagerCharacterId;
  /** Čas požiadania, ms od epochy. */
  startedAt: number;
}

export function emptyManagers(): ManagersState {
  return { v: 1, owned: {}, active: [], pendingSwap: null, ranks: {}, duplicates: {} };
}

function cleanCount(n: unknown): number {
  const x = typeof n === "number" ? n : typeof n === "string" ? Number(n) : NaN;
  if (!Number.isFinite(x)) return 0;
  return Math.min(1_000_000, Math.max(0, Math.floor(x)));
}


/* ───────────────────────── Duplikáty: ponuka kontrabandu ───────────────────────── */

/**
 * NÁVRH ponuky za rozobratie duplikátu manažéra.
 * Obsah je ako liekový balíček toho istého tieru: 4 + 2 × tierIndex kusov (KREDIT 4 … 4-FTTB 20),
 * každý kus podľa tiketových váh rollTicketPart (Čip 40, Gastráče 26, PAAS 15, Pokuta 11, Zlatý RJ45 5, Pervitin 3).
 * Navyše 18 % šanca na 1 Predpis, rovnako ako token pri drope z tiketu.
 * Porovnanie: rozobratie duplikátu symbolu (duplicateParts) dá 6 × (tier + 1) kusov, teda 6 … 54.
 * Ponuka manažéra je menšia, aby nerozbila ekonomiku. Čísla sú návrh.
 */
export function managerDuplicateOfferSize(tierIndex: number): number {
  const t = clampPlannedTierIndex(tierIndex);
  // Tiery 10–24: pokračovanie 4 + 2 × tier (dnešný vzorec počtu dielikov balíčka).
  if (t >= DECK_PACKS.length) return 4 + 2 * t;
  return DECK_PACKS[t]!.parts;
}

export const MANAGER_DUPLICATE_TOKEN_CHANCE = DROP_RULES.ticket.tokenChance;

export function rollManagerDuplicateOffer(tierIndex: number, rng: () => number): ManagerContrabandOffer {
  const parts = emptyParts();
  const n = managerDuplicateOfferSize(tierIndex);
  for (let i = 0; i < n; i++) parts[rollTicketPart(rng)] += 1;
  const tokens = rng() < MANAGER_DUPLICATE_TOKEN_CHANCE ? 1 : 0;
  return { parts, tokens };
}

export function formatManagerOffer(offer: ManagerContrabandOffer): string {
  const bits: string[] = [];
  for (const id of Object.keys(offer.parts) as PartId[]) {
    const n = offer.parts[id] ?? 0;
    if (n > 0) bits.push(`${n}× ${DECK_PARTS[id].name}`);
  }
  if (offer.tokens > 0) bits.push(`${offer.tokens}× ${TOKEN.name}`);
  return bits.join(", ") || "prázdna ponuka";
}

function seededRng(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let dupSerial = 0;

function makeDuplicate(versionId: string, tierIndex: number, rng: () => number, key?: string): ManagerDuplicate {
  dupSerial += 1;
  return {
    key: key ?? `${versionId}#${Date.now().toString(36)}-${dupSerial}-${Math.floor(rng() * 1e9).toString(36)}`,
    offer: rollManagerDuplicateOffer(tierIndex, rng),
  };
}

/** Staré uloženie bez ponúk: duplikáty sa dopočítajú z počtu kusov a ponuka je stabilná pri ďalšom načítaní. */
function legacyDuplicates(versionId: string, count: number): ManagerDuplicate[] {
  const def = VERSION_BY_ID.get(versionId) ?? (dormantTier(versionId) !== null ? { tierIndex: dormantTier(versionId)! } : undefined);
  if (!def || count <= 1) return [];
  const out: ManagerDuplicate[] = [];
  for (let i = 0; i < count - 1; i++) {
    const rng = seededRng(`${versionId}:legacy:${i}`);
    out.push({ key: `${versionId}#legacy-${i}`, offer: rollManagerDuplicateOffer(def.tierIndex, rng) });
  }
  return out;
}

function cleanOffer(raw: unknown): ManagerContrabandOffer | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { parts?: unknown; tokens?: unknown };
  const parts = emptyParts();
  const rp = r.parts && typeof r.parts === "object" ? (r.parts as Record<string, unknown>) : {};
  for (const id of Object.keys(parts) as PartId[]) parts[id] = cleanCount(rp[id]);
  return { parts, tokens: cleanCount(r.tokens) };
}

function cleanDuplicates(raw: unknown, owned: Record<string, number>): Record<string, ManagerDuplicate[]> {
  const out: Record<string, ManagerDuplicate[]> = {};
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  for (const [id, count] of Object.entries(owned)) {
    const room = Math.max(0, count - 1);
    if (room <= 0) continue;
    if (!src || !(id in src)) {
      const legacy = legacyDuplicates(id, count);
      if (legacy.length) out[id] = legacy;
      continue;
    }
    const list = Array.isArray(src[id]) ? (src[id] as unknown[]) : [];
    const cleaned: ManagerDuplicate[] = [];
    const seen = new Set<string>();
    for (const item of list) {
      if (cleaned.length >= room) break;
      if (!item || typeof item !== "object") continue;
      const rec = item as { key?: unknown; offer?: unknown };
      const offer = cleanOffer(rec.offer);
      if (!offer) continue;
      let key = typeof rec.key === "string" && rec.key ? rec.key : `${id}#${cleaned.length}`;
      if (seen.has(key)) key = `${key}-${cleaned.length}`;
      seen.add(key);
      cleaned.push({ key, offer });
    }
    // Ak uložený zoznam chýba kusy, doplň stabilné legacy ponuky, aby počet sedel s owned - 1.
    while (cleaned.length < room) {
      const i = cleaned.length;
      const def = VERSION_BY_ID.get(id) ?? { tierIndex: dormantTier(id) ?? 0 };
      const rng = seededRng(`${id}:fill:${i}`);
      cleaned.push({ key: `${id}#fill-${i}`, offer: rollManagerDuplicateOffer(def.tierIndex, rng) });
    }
    if (cleaned.length) out[id] = cleaned;
  }
  return out;
}

function cleanRanks(raw: unknown, owned: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, n] of Object.entries(raw as Record<string, unknown>)) {
    if ((!VERSION_BY_ID.has(id) && dormantTier(id) === null) || (owned[id] ?? 0) < 1) continue;
    const rank = Math.min(4, Math.max(0, Math.floor(typeof n === "number" ? n : Number(n))));
    if (rank > 0) out[id] = rank;
  }
  return out;
}

export function sanitizeManagersState(raw: unknown): ManagersState {
  if (!raw || typeof raw !== "object") return emptyManagers();
  const r = raw as { v?: unknown; owned?: unknown; dormant?: ManagersState["dormant"] };
  if (r.v !== 1) return emptyManagers();
  const owned: Record<string, number> = {};
  const hidden: Record<string, number> = {};
  const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
  const dorm = r.dormant && typeof r.dormant === "object" ? r.dormant : null;
  const ro = { ...(dorm ? obj(dorm.owned) : {}), ...obj(r.owned) };
  for (const [id, n] of Object.entries(ro)) {
    const c = cleanCount(n);
    if (VERSION_BY_ID.has(id) && c > 0) owned[id] = c;
    else if (c > 0 && dormantTier(id) !== null) hidden[id] = c;
  }
  const active = cleanActive((raw as { active?: unknown }).active, owned);
  const pendingSwap = cleanPending((raw as { pendingSwap?: unknown }).pendingSwap, owned, active);
  const rawRanks = dorm ? { ...obj(dorm.ranks), ...obj((raw as { ranks?: unknown }).ranks) } : (raw as { ranks?: unknown }).ranks;
  const rawDups = dorm ? { ...obj(dorm.duplicates), ...obj((raw as { duplicates?: unknown }).duplicates) } : (raw as { duplicates?: unknown }).duplicates;
  const ranks = cleanRanks(rawRanks, owned);
  const duplicates = cleanDuplicates(rawDups, owned);
  if (Object.keys(hidden).length) return { v: 1, owned, active, pendingSwap, ranks, duplicates, dormant: { owned: hidden, ranks: cleanRanks(rawRanks, hidden), duplicates: cleanDuplicates(rawDups, hidden) } };
  return { v: 1, owned, active, pendingSwap, ranks, duplicates };
}

const CHARACTER_IDS = new Set<string>(MANAGER_CHARACTERS.map((c) => c.id));

function ownsCharacter(owned: Record<string, number>, character: string): boolean {
  return versionsOfCharacter(character as ManagerCharacterId).some((v) => (owned[v.id] ?? 0) > 0);
}

function cleanActive(raw: unknown, owned: Record<string, number>): ManagerCharacterId[] {
  if (!Array.isArray(raw)) return [];
  const out: ManagerCharacterId[] = [];
  for (const id of raw) {
    if (typeof id !== "string" || !CHARACTER_IDS.has(id) || out.includes(id as ManagerCharacterId)) continue;
    if (!ownsCharacter(owned, id)) continue;
    out.push(id as ManagerCharacterId);
    if (out.length >= MANAGER_ACTIVE_MAX) break;
  }
  return out;
}

function cleanPending(raw: unknown, owned: Record<string, number>, active: ManagerCharacterId[]): PendingManagerSwap | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { from?: unknown; to?: unknown; startedAt?: unknown };
  if (typeof r.from !== "string" || typeof r.to !== "string") return null;
  if (!CHARACTER_IDS.has(r.from) || !CHARACTER_IDS.has(r.to) || r.from === r.to) return null;
  if (!active.includes(r.from as ManagerCharacterId)) return null;
  if (!ownsCharacter(owned, r.to) || active.includes(r.to as ManagerCharacterId)) return null;
  const startedAt = typeof r.startedAt === "number" && Number.isFinite(r.startedAt) ? r.startedAt : NaN;
  if (!Number.isFinite(startedAt)) return null;
  return { from: r.from as ManagerCharacterId, to: r.to as ManagerCharacterId, startedAt };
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

/**
 * Pridá získanú verziu. Prvý kus odomkne verziu. Každý ďalší kus je duplikát tej istej verzie
 * a hneď dostane vlastnú RNG ponuku kontrabandu, ktorá sa uloží k nemu.
 * Duplikát sám bonus nezvýši, kým ho hráč nepoužije na vylepšenie. Neznáme id nič nemení.
 */
export function addManager(state: ManagersState, id: string, count = 1, rng: () => number = Math.random): ManagersState {
  const def = VERSION_BY_ID.get(id);
  if (!def) return state;
  const add = cleanCount(count);
  if (add <= 0) return state;
  const before = ownedCount(state, id);
  const after = Math.min(1_000_000, before + add);
  const gained = after - before;
  const newDupes = before === 0 ? Math.max(0, gained - 1) : gained;
  const list = [...(state.duplicates?.[id] ?? [])];
  for (let i = 0; i < newDupes; i++) list.push(makeDuplicate(id, def.tierIndex, rng));
  const duplicates = { ...(state.duplicates ?? {}) };
  if (list.length) duplicates[id] = list;
  return {
    ...state,
    ranks: state.ranks ?? {},
    duplicates,
    owned: { ...state.owned, [id]: after },
  };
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

/** Naraz môžu byť aktívni najviac 2 manažéri. */
export const MANAGER_ACTIVE_MAX = 2;
/** Výmena aktívneho manažéra trvá 60 minút, keď má hráč viac manažérov, než môže mať aktívnych. */
export const MANAGER_SWAP_MS = 60 * 60 * 1000;

/** Rôzne vlastnené postavy. Viac tierov tej istej postavy je jeden manažér. */
export function ownedCharacters(state: ManagersState): ManagerCharacterId[] {
  return MANAGER_CHARACTERS.filter((c) => highestOwnedVersion(state, c.id)).map((c) => c.id);
}

function settledActive(state: ManagersState, now: number): ManagerCharacterId[] {
  const chosen = state.active.filter((id) => highestOwnedVersion(state, id));
  const pending = state.pendingSwap;
  if (pending && now >= pending.startedAt + MANAGER_SWAP_MS && chosen.includes(pending.from) && highestOwnedVersion(state, pending.to)) {
    return chosen.map((id) => (id === pending.from ? pending.to : id)).slice(0, MANAGER_ACTIVE_MAX);
  }
  if (chosen.length > 0) return chosen.slice(0, MANAGER_ACTIVE_MAX);
  // Kým hráč nič nezvolil, aktívni sú prví vlastní podľa katalógu, najviac 2.
  return ownedCharacters(state).slice(0, MANAGER_ACTIVE_MAX);
}

/** Dokončí výmenu, ktorej 60 minút už uplynulo. Inak vráti stav bez zmeny. */
export function settleManagerSwap(state: ManagersState, now: number): ManagersState {
  const pending = state.pendingSwap;
  if (!pending || now < pending.startedAt + MANAGER_SWAP_MS) return state;
  const active = settledActive(state, now);
  return { ...state, active, pendingSwap: null };
}

export type ManagerSwapResult =
  | { ok: true; state: ManagersState; delayed: boolean; readyAt: number | null }
  | { ok: false; reason: "not-owned" | "already-active" | "swap-pending" | "not-active" | "full" };

/**
 * Nasadí vlastnenú postavu.
 * Voľné miesto (menej ako 2 aktívni) sa obsadí hneď.
 * Výmena už aktívneho manažéra je hneď len vtedy, keď hráč nemá viac manažérov ako 2.
 * Keď má viac, výmena sa dokončí až o 60 minút a dovtedy ostáva pôvodný manažér.
 */
export function requestManagerSwap(
  state: ManagersState,
  to: ManagerCharacterId,
  now: number,
  from?: ManagerCharacterId,
): ManagerSwapResult {
  const base = settleManagerSwap(state, now);
  if (!highestOwnedVersion(base, to)) return { ok: false, reason: "not-owned" };
  const active = settledActive(base, now);
  if (active.includes(to)) return { ok: false, reason: "already-active" };
  if (base.pendingSwap) return { ok: false, reason: "swap-pending" };

  if (active.length < MANAGER_ACTIVE_MAX) {
    return { ok: true, state: { ...base, active: [...active, to], pendingSwap: null }, delayed: false, readyAt: null };
  }

  const leaving = from ?? active[0];
  if (!leaving || !active.includes(leaving)) return { ok: false, reason: "not-active" };

  const many = ownedCharacters(base).length > MANAGER_ACTIVE_MAX;
  if (!many) {
    return {
      ok: true,
      state: { ...base, active: active.map((id) => (id === leaving ? to : id)), pendingSwap: null },
      delayed: false,
      readyAt: null,
    };
  }
  return {
    ok: true,
    state: { ...base, active, pendingSwap: { from: leaving, to, startedAt: now } },
    delayed: true,
    readyAt: now + MANAGER_SWAP_MS,
  };
}

/** Koľko ms ostáva do dokončenia výmeny. 0 = nič nečaká. */
export function managerSwapRemainingMs(state: ManagersState, now: number): number {
  const pending = state.pendingSwap;
  if (!pending) return 0;
  return Math.max(0, pending.startedAt + MANAGER_SWAP_MS - now);
}

/** Aktívni manažéri: najviac 2, a z každej postavy len najvyššia vlastnená verzia. */
export function activeManagers(state: ManagersState, now = Date.now()): ManagerVersionDef[] {
  const out: ManagerVersionDef[] = [];
  for (const id of settledActive(state, now)) {
    const v = highestOwnedVersion(state, id);
    if (v) out.push(v);
  }
  return out;
}

/* ───────────────────────── Percentá postáv (NÁVRH, Martin čísla neschválil) ───────────────────────── */

export interface ManagerPercentDef {
  base: number;
  step: number;
  damageBase?: number;
  damageStep?: number;
}

/**
 * Každá postava má vlastné percento. Hodnoty sú NÁVRH v percentuálnych bodoch:
 * base na KREDITE, step za každý vyšší tier. Pri versus je base/step HP.
 */
/** Separ: 4 % na KREDITE, +1 percentuálny bod za vyšší tier. Priemer ostatných 14 manažérov je 4,0 % a +1,07. */
export const MANAGER_PERCENTS: Readonly<Partial<Record<ManagerCharacterId, ManagerPercentDef>>> = {
  inkasak: { base: 3, step: 1 },
  neplatic: { base: 2, step: 0.75 },
  myto: { base: 1.5, step: 0.5 },
  zlodej: { base: 5, step: 1.5 },
  ozran: { base: 3, step: 1 },
  krovinorez: { base: 6, step: 1.5 },
  general: { base: 4, step: 1 },
  pokutomat: { base: 8, step: 1.5 },
  kurier: { base: 6, step: 1.25 },
  uradnicka: { base: 4.5, step: 1 },
  demon: { base: 3, step: 1 },
  prednosta: { base: 4, step: 1.5 },
  motorka: { base: 4, step: 1, damageBase: 2, damageStep: 0.5 },
  anjel: { base: 2, step: 0.5, damageBase: 5, damageStep: 1.25 },
  separ: { base: 4, step: 1 },
  // Magda: 8 % na KREDITE, +2 za tier (24 % na 4-FTTB). Kalibrované v scripts/feature-sim/magda-sim.ts
  // (2 M spinov): +2,4 % až +7,1 % k výplate základnej hry, teda v rozpätí peňažných manažérov (1,5–3 % → 5,5–11 %).
  magda: { base: 8, step: 2 },
};

export const MANAGER_BONUS_BASE = 0.02;
export const MANAGER_BONUS_PER_TIER = 0.01;
export const MANAGER_TIER_MAX = GAME_TIER_MAX;

function round4(x: number): number {
  return Math.round(x * 10000) / 10000;
}

function clampTierIndex(tierIndex: number): number {
  return Math.min(MANAGER_TIER_MAX - 1, Math.max(0, Math.floor(Number.isFinite(tierIndex) ? tierIndex : 0)));
}

/**
 * NÁVRH stupňov manažéra, podobne ako PRO pri symboloch, bez požiadavky na 100 výhier.
 * Manažér nemá levely. Každý stupeň stojí 1 duplikát tej istej verzie a zvýši percento o 25 % hodnoty tieru.
 * BASE 100 %, PRO 125 %, PRO PLUS 150 %, PRO MAX 175 %, ULTRA 200 %.
 */
export type ManagerRank = 0 | 1 | 2 | 3 | 4;
export const MANAGER_MAX_RANK: ManagerRank = 4;
export const MANAGER_RANK_NAMES: Readonly<Record<ManagerRank, string>> = {
  0: "BASE",
  1: "PRO",
  2: "PRO PLUS",
  3: "PRO MAX",
  4: "ULTRA",
};
export const MANAGER_RANK_BONUS_STEP = 0.25;

export function clampManagerRank(n: unknown): ManagerRank {
  const x = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(x)) return 0;
  return Math.min(4, Math.max(0, Math.floor(x))) as ManagerRank;
}

export function managerRankMultiplier(rank: number): number {
  return round4(1 + MANAGER_RANK_BONUS_STEP * clampManagerRank(rank));
}

export function managerRankOf(state: ManagersState, versionId: string): ManagerRank {
  return clampManagerRank(state.ranks?.[versionId] ?? 0);
}

function pctPoints(base: number, step: number, tierIndex: number, rank: number): number {
  const raw = base + step * clampTierIndex(tierIndex);
  return round4((raw / 100) * managerRankMultiplier(rank));
}

export interface ManagerVersionPower {
  character: ManagerCharacterId;
  role: ManagerRole;
  tierIndex: number;
  rank: ManagerRank;
  percent: number;
  damage?: number;
}

export function managerVersionPower(character: ManagerCharacterId, tierIndex: number, rank = 0): ManagerVersionPower {
  const def = managerCharacter(character);
  const p = MANAGER_PERCENTS[character];
  const role = def?.role ?? "peniaze";
  const r = clampManagerRank(rank);
  const custom = customOf(character)?.def;
  if (custom) return { character, role, tierIndex: clampTierIndex(tierIndex), rank: r, percent: round4(customPercent(custom, tierIndex, r) / 100) };
  const power: ManagerVersionPower = {
    character,
    role,
    tierIndex: clampTierIndex(tierIndex),
    rank: r,
    percent: p ? pctPoints(p.base, p.step, tierIndex, r) : 0,
  };
  if (role === "versus") power.damage = pctPoints(p?.damageBase ?? 0, p?.damageStep ?? 0, tierIndex, r);
  return power;
}

/** Staré volanie bez postavy. Vracia percento Inkasáka. Nové UI ho nepoužíva. */
export function managerVersionBonus(tierIndex: number): number {
  return managerVersionPower("inkasak", tierIndex, 0).percent;
}

function skPct(fraction: number): string {
  return (Math.round(fraction * 1000) / 10).toLocaleString("sk-SK");
}

export function managerBonusText(character: ManagerCharacterId, tierIndex: number, rank = 0): string {
  const def = managerCharacter(character);
  const power = managerVersionPower(character, tierIndex, rank);
  const p = skPct(power.percent);
  const custom = customOf(character)?.def;
  if (custom) return customBonusText(custom, tierIndex, rank);
  switch (def?.role) {
    case "peniaze":
      return `+${p} % k peňažným výhram`;
    case "kontraband":
      if (character === "magda") return `${p} % šanca zmeniť negatívnu plechovku na kladnú`;
      return `+${p} % šanca na drop kontrabandu`;
    case "pro_zber":
      return `${p} % šanca, že výhra symbolom sa do postupu na PRO započíta 2×`;
    case "tikety":
      return `${p} % šanca, že pridá jeden krok tiketu`;
    case "bonusy":
      return character === "prednosta"
        ? `+${p} % k výhre z bonusovej hry · pasívne`
        : `+${p} % šanca na bonusovú hru · pasívne`;
    case "versus":
      return `+${p} % HP · +${skPct(power.damage ?? 0)} % Damage`;
    case "zasah":
      return `${p} % šanca zastaviť hit Finančnej správy a anulovať 1 hit`;
    default:
      return `+${p} %`;
  }
}

export interface ManagerContribution {
  version: ManagerVersionDef;
  bonus: number;
  damage?: number;
  rank: ManagerRank;
  passive: boolean;
}

function powerOfOwned(state: ManagersState, version: ManagerVersionDef): ManagerVersionPower {
  return managerVersionPower(version.character, version.tierIndex, managerRankOf(state, version.id));
}

/**
 * PREDPOKLAD: manažéri kategórie Bonusy dávajú svoje % pasívne, keď ich hráč vlastní,
 * aj keď nie sú medzi 2 aktívnymi. Aktívny výber najviac 2 ostáva pre ostatné kategórie.
 */
export function passiveBonusManagers(state: ManagersState): ManagerVersionDef[] {
  const out: ManagerVersionDef[] = [];
  for (const c of managersForRole("bonusy")) {
    if (customOf(c.id)) continue;
    const v = highestOwnedVersion(state, c.id);
    if (v) out.push(v);
  }
  return out;
}

export function roleContributions(state: ManagersState, role: ManagerRole, now = Date.now()): ManagerContribution[] {
  const source = role === "bonusy" ? passiveBonusManagers(state) : activeManagers(state, now).filter((v) => v.role === role);
  return source
    // Magda má vlastnú schopnosť (magdaFlipChance), do spoločného bonusu časti sa nesčítava.
    .filter((v) => v.role === role && v.character !== "magda" && !customOf(v.character))
    .map((version) => {
      const power = powerOfOwned(state, version);
      return { version, bonus: power.percent, damage: power.damage, rank: power.rank, passive: role === "bonusy" };
    });
}

export function roleBonus(state: ManagersState, role: ManagerRole, now = Date.now()): number {
  return round4(roleContributions(state, role, now).reduce((a, c) => a + c.bonus, 0));
}

export function moneyMultiplier(state: ManagersState, now = Date.now()): number {
  return round4(1 + roleBonus(state, "peniaze", now));
}

/** Šanca aktívnej Magdy od vedľa zmeniť negatívnu plechovku na kladnú. 0, keď nie je aktívna. */
export function magdaFlipChance(state: ManagersState, now = Date.now()): number {
  const v = activeManagers(state, now).find((m) => m.character === "magda");
  return v ? Math.min(1, powerOfOwned(state, v).percent) : 0;
}

export interface CustomPower { def: CustomManager; version: ManagerVersionDef; chance: number; hp: number; dmg: number }

/** Aktívni vlastní manažéri (voliteľne len jednej šablóny). Hodnoty sú zlomky 0–1. */
export function activeCustomManagers(state: ManagersState, template?: TemplateId, now = Date.now()): CustomPower[] {
  if (MANAGER_CHARACTERS.length === BUILTIN_COUNT) return [];
  const out: CustomPower[] = [];
  for (const version of activeManagers(state, now)) {
    const def = customOf(version.character)?.def;
    if (!def || (template && def.template !== template)) continue;
    const rank = managerRankOf(state, version.id);
    const vs = customVersus(def, version.tierIndex, rank);
    out.push({ def, version, chance: customPercent(def, version.tierIndex, rank) / 100, hp: vs.hp / 100, dmg: vs.dmg / 100 });
  }
  return out;
}

export function contrabandDropChanceBonus(state: ManagersState, now = Date.now()): number {
  return Math.min(1, roleBonus(state, "kontraband", now));
}

export function contrabandBonus(state: ManagersState, now = Date.now()): number {
  return contrabandDropChanceBonus(state, now);
}

export function boostedContrabandDropChance(baseChance: number, state: ManagersState, now = Date.now()): number {
  const base = Number.isFinite(baseChance) ? Math.max(0, baseChance) : 0;
  return round4(Math.min(1, base + contrabandDropChanceBonus(state, now)));
}

export function proDoubleChance(state: ManagersState, now = Date.now()): number {
  return Math.min(1, roleBonus(state, "pro_zber", now));
}

export function proCollectBonus(state: ManagersState, now = Date.now()): number {
  return proDoubleChance(state, now);
}

export function proWinCredit(state: ManagersState, rng: () => number, now = Date.now()): 1 | 2 {
  return rng() < proDoubleChance(state, now) ? 2 : 1;
}

export function ticketStepChance(state: ManagersState, now = Date.now()): number {
  return Math.min(1, roleBonus(state, "tikety", now));
}

export function ticketBonus(state: ManagersState, now = Date.now()): number {
  return ticketStepChance(state, now);
}

export function applyTicketExtraStep(have: number, need: number, extra: boolean): number {
  const h = Number.isFinite(have) ? have : 0;
  const n = Number.isFinite(need) ? need : 0;
  if (!extra) return Math.min(n, h);
  return Math.min(n, h + 1);
}

export function rollTicketExtraStep(state: ManagersState, rng: () => number, now = Date.now()): boolean {
  return rng() < ticketStepChance(state, now);
}

export function bonusGameBonus(state: ManagersState, now = Date.now()): number {
  return roleBonus(state, "bonusy", now);
}

export function versusHpBonus(state: ManagersState, now = Date.now()): number {
  return roleBonus(state, "versus", now);
}

export function versusDamageBonus(state: ManagersState, now = Date.now()): number {
  return round4(roleContributions(state, "versus", now).reduce((a, c) => a + (c.damage ?? 0), 0));
}

export function versusBonus(state: ManagersState, now = Date.now()): number {
  return versusHpBonus(state, now);
}

export function managerModifiers(state: ManagersState, now = Date.now()): {
  moneyMultiplier: number;
  contrabandBonus: number;
  proCollectBonus: number;
  ticketBonus: number;
  bonusGameBonus: number;
  versusBonus: number;
  versusHpBonus: number;
  versusDamageBonus: number;
} {
  return {
    moneyMultiplier: moneyMultiplier(state, now),
    contrabandBonus: contrabandBonus(state, now),
    proCollectBonus: proCollectBonus(state, now),
    ticketBonus: ticketBonus(state, now),
    bonusGameBonus: bonusGameBonus(state, now),
    versusBonus: versusBonus(state, now),
    versusHpBonus: versusHpBonus(state, now),
    versusDamageBonus: versusDamageBonus(state, now),
  };
}

export function pendingDuplicates(state: ManagersState, versionId: string): ManagerDuplicate[] {
  return [...(state.duplicates?.[versionId] ?? [])];
}

export interface ManagerUpgradeCheck {
  ok: boolean;
  reason?: string;
  currentRank: ManagerRank;
  nextRank?: ManagerRank;
  duplicatesHave: number;
}

export function canUpgradeManager(state: ManagersState, versionId: string): ManagerUpgradeCheck {
  const currentRank = managerRankOf(state, versionId);
  const duplicatesHave = pendingDuplicates(state, versionId).length;
  if (!VERSION_BY_ID.has(versionId)) return { ok: false, reason: "Neznámy manažér", currentRank, duplicatesHave };
  if (ownedCount(state, versionId) < 1) return { ok: false, reason: "Túto verziu nevlastníš", currentRank, duplicatesHave };
  if (currentRank >= MANAGER_MAX_RANK) return { ok: false, reason: "Maximálny stupeň ULTRA", currentRank, duplicatesHave };
  if (duplicatesHave < 1) return { ok: false, reason: "Na vylepšenie treba duplikát tejto verzie", currentRank, duplicatesHave };
  return { ok: true, currentRank, nextRank: (currentRank + 1) as ManagerRank, duplicatesHave };
}

function takeDuplicate(
  state: ManagersState,
  versionId: string,
  key?: string,
): { dup: ManagerDuplicate; rest: ManagerDuplicate[] } | null {
  const list = pendingDuplicates(state, versionId);
  if (!list.length) return null;
  const idx = key ? list.findIndex((d) => d.key === key) : 0;
  if (idx < 0) return null;
  const dup = list[idx]!;
  return { dup, rest: list.filter((_, i) => i !== idx) };
}

function withDuplicates(state: ManagersState, versionId: string, rest: ManagerDuplicate[]): ManagersState {
  const duplicates = { ...(state.duplicates ?? {}) };
  if (rest.length) duplicates[versionId] = rest;
  else delete duplicates[versionId];
  const owned = { ...state.owned, [versionId]: Math.max(1, ownedCount(state, versionId) - 1) };
  return { ...state, duplicates, owned, ranks: { ...(state.ranks ?? {}) } };
}

export type ManagerDupResult<X = object> = ({ ok: true; state: ManagersState } & X) | { ok: false; reason: string };

export function applyManagerUpgrade(
  state: ManagersState,
  versionId: string,
  duplicateKey?: string,
): ManagerDupResult<{ rank: ManagerRank }> {
  const check = canUpgradeManager(state, versionId);
  if (!check.ok || check.nextRank === undefined) return { ok: false, reason: check.reason ?? "Nedá sa vylepšiť" };
  const taken = takeDuplicate(state, versionId, duplicateKey);
  if (!taken) return { ok: false, reason: "Tento duplikát už nie je k dispozícii" };
  const next = withDuplicates(state, versionId, taken.rest);
  return { ok: true, state: { ...next, ranks: { ...next.ranks, [versionId]: check.nextRank } }, rank: check.nextRank };
}

export function applyManagerDismantle(
  state: ManagersState,
  versionId: string,
  duplicateKey?: string,
): ManagerDupResult<{ offer: ManagerContrabandOffer }> {
  if (!VERSION_BY_ID.has(versionId)) return { ok: false, reason: "Neznámy manažér" };
  if (ownedCount(state, versionId) < 1) return { ok: false, reason: "Túto verziu nevlastníš" };
  const taken = takeDuplicate(state, versionId, duplicateKey);
  if (!taken) return { ok: false, reason: "Nemáš duplikát tejto verzie" };
  return { ok: true, state: withDuplicates(state, versionId, taken.rest), offer: taken.dup.offer };
}
