import { legacyUpgradeCredits, upgradeCredits } from "./upgrade-curve.ts";
/**
 * PARKIZMUS DECK (Fáza 1): 9 pevných slotov, 6 dielikov, token Jebalgin 400, 9 tierov (WWE SuperCard štýl).
 * Pure: žiadna sieť, žiadna DB, žiadny Supabase. Funkcie nikdy nemutujú vstupný stav, takže sa dajú
 * neskôr 1:1 použiť na serverovú validáciu. Klasická matematika automatu (symbols.ts, engine.ts) sa tu nemení:
 * payMult je v Fáze 1 len náhľad, do výplat sa zapojí až vo Fáze 2.
 */
import { clampPlannedTierIndex, clampVisibleTierIndex, plannedProTierMult } from "./tier-plan.ts";
import { cfgHidden, onGameConfig } from "./game-config.ts";
import { CLASSIC_MAX_BET, PAY_SYMBOLS, payForCount, resolveSymbolText, type PayId } from "./symbols.ts";

/* ───────────────────────── Sloty ───────────────────────── */

export type SlotNo = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export const SLOT_COUNT = 9;
export const SLOTS: readonly SlotNo[] = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/** Slot → default symbol (aktuálne symboly automatu sú štartovacie karty slotov). */
export const SLOT_PAY_IDS: readonly PayId[] = ["rj45", "router", "hap", "roof", "arris", "case", "meter", "pdf", "dacia"];

export function isSlotNo(n: unknown): n is SlotNo {
  return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= SLOT_COUNT;
}

function paySymbol(id: PayId) {
  const s = PAY_SYMBOLS.find((p) => p.id === id);
  if (!s) throw new Error("deck: unknown pay symbol " + id);
  return s;
}

const round = (n: number, d = 0) => {
  const k = 10 ** d;
  return Math.round(n * k) / k;
};

/**
 * Váha slotu odvodená z hodnoty aktuálneho symbolu (súčet výplat 8+/10+/12+):
 * 1 + 0,75 × log2(výplata / výplata RJ45). RJ45 = 1,0 (najmenšie kroky), PDF = najväčšie.
 */
export const SLOT_SCALE: Readonly<Record<SlotNo, number>> = (() => {
  const sum = (id: PayId) => paySymbol(id).pays.reduce((a, b) => a + b, 0);
  const ref = sum("rj45");
  const out = {} as Record<SlotNo, number>;
  SLOTS.forEach((slot) => {
    out[slot] = round(1 + 0.75 * Math.log2(sum(SLOT_PAY_IDS[slot - 1]!) / ref), 1);
  });
  return out;
})();

/* ───────────────────────── Tiery ───────────────────────── */

/**
 * Stávková rebríčka po úrovniach 1..10. Úroveň 1 = 1 € (štart), úroveň 5 = dnešná max stávka
 * z BETS (1000 €), medzi nimi zaokrúhlená geometrická krivka (×≈5,6 → hodnoty z BETS), nad ňou pokojnejšie ×2.
 * Úroveň 10 je rezervovaná pre ďalší tier, ktorý Martin pridá.
 */
export const MAX_BET_NOW = CLASSIC_MAX_BET;
export const BET_ANCHOR_LEVEL = 5;
export const BET_LADDER: readonly number[] = [1, 5, 40, 200, MAX_BET_NOW, MAX_BET_NOW * 2, MAX_BET_NOW * 4, MAX_BET_NOW * 8, MAX_BET_NOW * 16, MAX_BET_NOW * 32];

export interface TierDef {
  index: number;
  id: string;
  name: string;
  color: string;
  ink: string;
  /** Sila 9-kartovej zostavy, od ktorej tier platí. */
  minPower: number;
  /** Úroveň stávkovej rebríčky (1..10). */
  betLevel: number;
  bet: number;
}

const TIER_ROWS: readonly [string, string, string, string, number][] = [
  ["kredit", "KREDIT", "#8d939b", "#e8eaee", 0],
  ["sloboda", "SLOBODA", "#c47a3a", "#ffe1c0", 15339],
  ["smart", "SMART", "#b7c2ce", "#f4f7fb", 18712],
  ["telka", "4KA TV", "#e2b01a", "#fff4c4", 22831],
  ["optika", "OPTIKA", "#3ec6e0", "#d9f7ff", 27853],
  ["duo", "DUO", "#6ea8ff", "#e7f0ff", 33980],
  ["fiveg", "5G NA DOMA", "#c86bff", "#f6e5ff", 41457],
  ["nekonecno", "NEKONEČNO", "#ff3b4e", "#ffe3b0", 50577],
  ["fttb4", "4-FTTB", "#ff9f1c", "#fff0c8", 61703],
];

/** 9 tierov: spoločné pre Tier automatu, tiery symbolov aj tiery balíčkov. */
export const DECK_TIERS: readonly TierDef[] = TIER_ROWS.map(([id, name, color, ink, minPower], index) => ({
  index,
  id,
  name,
  color,
  ink,
  minPower,
  betLevel: index + 1,
  bet: BET_LADDER[index]!,
}));
export const TIER_COUNT = DECK_TIERS.length;
/**
 * Strop pre celú hru, nie len pre manažérov: najviac 24 tierov.
 * Keď neskôr pribudne 25. tier, odoberie sa najstarší, aby ich ostalo najviac 24.
 * Teraz má hra 9 tierov a nič sa neodoberá.
 */
export const GAME_TIER_MAX = 24;

/* ───────────────────────── Dieliky a token ───────────────────────── */

export type PartId = "cip" | "gastrace" | "paas" | "pokuta" | "zlaty_rj45" | "pervitin";
export const PART_IDS: readonly PartId[] = ["cip", "gastrace", "paas", "pokuta", "zlaty_rj45", "pervitin"];

export interface PartDef {
  id: PartId;
  name: string;
  src: string;
  /** Bonusový zdroj (okrem tiketov, ktoré dávajú všetky dieliky). */
  source: string;
  sourceNote: string;
  rarity: "najčastejší" | "častý" | "stredný" | "vzácny" | "najvzácnejší";
  /** Váha v tiketoch (všetkých 6 padá, len nie rovnako často). */
  ticketWeight: number;
}

export const DECK_PARTS: Readonly<Record<PartId, PartDef>> = {
  cip: { id: "cip", name: "Čip od vchodu", src: "/deck/part-cip.webp", source: "Tikety", sourceNote: "Základ z každého tiketu", rarity: "najčastejší", ticketWeight: 40 },
  gastrace: { id: "gastrace", name: "Gastráče", src: "/deck/part-gastrace.webp", source: "Tikety / balíčky", sourceNote: "Tikety a liekové balíčky v DR. MAX BET", rarity: "častý", ticketWeight: 26 },
  paas: { id: "paas", name: "PAAS lístok", src: "/deck/part-paas.webp", source: "Kontrola", sourceNote: "Vždy skrytý v 1 lístku v Kontrole", rarity: "stredný", ticketWeight: 15 },
  pokuta: { id: "pokuta", name: "Blok na pokutu", src: "/deck/part-pokuta.webp", source: "Koleso nešťastia", sourceNote: "1 výsek na Kolese nešťastia", rarity: "stredný", ticketWeight: 11 },
  zlaty_rj45: { id: "zlaty_rj45", name: "Zlatý RJ45", src: "/deck/part-zlaty-rj45.webp", source: "Z-BOX", sourceNote: "Skrytý v 1 schránke Z-BOXu", rarity: "vzácny", ticketWeight: 5 },
  pervitin: { id: "pervitin", name: "OTNS Pervitin", src: "/deck/part-pervitin.webp", source: "Zásah", sourceNote: "Bonusová odmena pri Zásahu", rarity: "najvzácnejší", ticketWeight: 3 },
};

export const TOKEN = { id: "predpis", name: "Predpis", plural: "Predpisy", genitive: "Predpisov", src: "/deck/token-predpis.webp" } as const;

/** Slovenské skloňovanie meny Predpis (1 Predpis, 2–4 Predpisy, 0/5+ Predpisov). */
export function formatPredpis(n: number): string {
  const k = Math.floor(Math.abs(n));
  if (k === 1) return n + " Predpis";
  if (k >= 2 && k <= 4) return n + " Predpisy";
  return n + " Predpisov";
}

/** Dielik z tiketu: všetkých 6, s klesajúcou váhou. */
export function rollTicketPart(rng: () => number): PartId {
  const total = PART_IDS.reduce((a, id) => a + DECK_PARTS[id].ticketWeight, 0);
  let r = Math.min(Math.max(rng(), 0), 0.999999999) * total;
  for (const id of PART_IDS) {
    r -= DECK_PARTS[id].ticketWeight;
    if (r < 0) return id;
  }
  return PART_IDS[PART_IDS.length - 1]!;
}

/* ───────────────────────── Výplatné pásma ───────────────────────── */

export interface PayBand {
  id: 1 | 2 | 3;
  name: string;
  slots: readonly SlotNo[];
  parts: readonly [PartId, PartId, PartId];
}

export const PAY_BANDS: readonly PayBand[] = [
  { id: 1, name: "Nízke sloty", slots: [1, 2, 3], parts: ["cip", "gastrace", "paas"] },
  { id: 2, name: "Stredné sloty", slots: [4, 5, 6], parts: ["gastrace", "paas", "pokuta"] },
  { id: 3, name: "Vysoké sloty", slots: [7, 8, 9], parts: ["cip", "zlaty_rj45", "pervitin"] },
];

export function bandOfSlot(slot: SlotNo): PayBand {
  return PAY_BANDS.find((b) => b.slots.includes(slot))!;
}

/* ───────────────────────── Symboly (karty) ───────────────────────── */

export const MAX_LEVEL = 10;

export interface SymbolDef {
  id: string;
  slot: SlotNo;
  payId: PayId;
  tierIndex: number;
  name: string;
  src: string;
  quip: string;
  basePower: number;
  powerStep: number;
  /** Náhľad násobiča výplaty slotu (Fáza 2). Tier 1 / level 1 = 1,00 = dnešná výplata. */
  basePayMult: number;
  payStep: number;
  /** Voliteľný art pre 3 evolučné štádiá (I: Lv 1–4, II: Lv 5–8, III: Lv 9–10). Bez neho sa použije src. */
  stageSrcs?: readonly [string, string, string];
}

export type EvolutionStage = 1 | 2 | 3;
export const STAGE_NAMES: Readonly<Record<EvolutionStage, string>> = { 1: "Štádium I", 2: "Štádium II", 3: "Štádium III" };

/**
 * ULT-70: WWE SuperCard PRO / Fortified systém (nahrádza Štádium v UI).
 * 0 = BASE, 1 = PRO (zlúčenie duplikátu + výhry symbolom), 2 = PRO PLUS (F1, +5 %), 3 = PRO MAX (F2, +10 %), 4 = ULTRA (F3, +15 %).
 */
export type ProRank = 0 | 1 | 2 | 3 | 4;
export const MAX_PRO_RANK: ProRank = 4;
export const PRO_RANKS: readonly ProRank[] = [0, 1, 2, 3, 4];
export const PRO_RANK_NAMES: Readonly<Record<ProRank, string>> = {
  0: "BASE",
  1: "PRO",
  2: "PRO PLUS",
  3: "PRO MAX",
  4: "ULTRA",
};
export const PRO_RANK_SHORT: Readonly<Record<ProRank, string>> = {
  0: "BASE",
  1: "PRO",
  2: "PRO+",
  3: "PRO MAX",
  4: "ULTRA",
};
export const PRO_RANK_FORTIFY_BONUS: Readonly<Record<ProRank, number>> = {
  0: 0,
  1: 0,
  2: 0.05,
  3: 0.1,
  4: 0.15,
};
export const PRO_RANK_BG: Readonly<Record<ProRank, string>> = {
  0: "/deck/pro-bg/base.webp",
  1: "/deck/pro-bg/pro.webp",
  2: "/deck/pro-bg/pro-plus.webp",
  3: "/deck/pro-bg/pro-max.webp",
  4: "/deck/pro-bg/ultra.webp",
};
export function tierEmblemSrc(tierIndex: number, subTier: SubTier = 0): string {
  // ULT-185: emblémy existujú pre tiery 1–9; tier 10–24 zatiaľ použije emblém 4-FTTB (bez chýbajúceho obrázka).
  const n = clampVisibleTierIndex(tierIndex) + 1;
  // Query mení adresu, aby telefón so starou cache-first kópiou nestiahol znova staré logo tieru.
  // ULT-215: 4-FTTB má nový emblém Srdce stúpačky (originál, + strieborný, ++ zlatý), preto vlastná cache query.
  const v = n === 9 ? "?v=20261230h" : "?v=20261225p";
  if (subTier === 1) return "/deck/tiers/tier-" + n + "-plus.webp" + v;
  if (subTier === 2) return "/deck/tiers/tier-" + n + "-plusplus.webp" + v;
  return "/deck/tiers/tier-" + n + ".webp" + v;
}
/** ULT-215: vrstvy animácie tlkotu srdca pre emblém 4-FTTB (srdce + žiara žíl a hranového svetla). */
export function fttbHeartbeatSrc(subTier: SubTier = 0): { beat: string; glow: string } {
  const suffix = subTier === 1 ? "-plus" : subTier === 2 ? "-plusplus" : "";
  const v = "?v=20261230h";
  return {
    beat: "/deck/tiers/tier-9" + suffix + "-beat.webp" + v,
    glow: "/deck/tiers/tier-9" + suffix + "-glow.webp" + v,
  };
}
export function clampProRank(r: unknown): ProRank {
  if (typeof r !== "number" || !Number.isFinite(r)) return 0;
  return Math.min(MAX_PRO_RANK, Math.max(0, Math.floor(r))) as ProRank;
}
/**
 * Pevná podmienka: symbol musí vyhrať 100× (výherný payout daným symbolom v spine/tumble),
 * kým sa dá zlúčiť Base → PRO. Platí pre všetky tiery rovnako. Fortify kroky
 * (PRO → PRO PLUS → PRO MAX → ULTRA) už výhry nevyžadujú, iba duplikát.
 * Výhry sa počítajú až keď hráč vlastní duplikát (blueprint) symbolu; dovtedy "Vyžaduje duplikát pre postup".
 * Staré uložené decky bez počítadla majú wins = 0 (fallback vo winsOf).
 */
export const PRO_WINS_REQUIRED = 100;
/** Počet výhier symbolom potrebný na zlúčenie Base → PRO. */
export function proWinsRequired(_def?: SymbolDef): number {
  return PRO_WINS_REQUIRED;
}
/**
 * Kalibrovaný násobič PRO podľa WWE výskumu:
 * - Max PRO tieru N je vždy silnejší než Max Base tieru N+1.
 * - PRO PLUS (+5 %), PRO MAX (+10 %), ULTRA (+15 %) nad PRO.
 * - Max ULTRA tieru N ostáva tesne pod Max PRO tieru N+1.
 */
// SLOBODA 1.484 namiesto 1.48: s celým násobičom vo výplate by PRO SLOBODA v slote 1 (rj45-t2) bolo o 0,2 % slabšie než PRO KREDIT (rj45).
const PRO_TIER_BASE_MULT: readonly number[] = [1.68, 1.484, 1.42, 1.42, 1.42, 1.48, 1.56, 1.66, 1.78];
export function proPowerMultiplier(tierIndex: number, proRank: ProRank): number {
  if (proRank <= 0) return 1;
  // ULT-185: tiery 10–24 pokračujú vzorcom plánu (tier-plan.ts); tiery 1–9 sú nezmenené.
  const t = clampPlannedTierIndex(tierIndex);
  const basePro = t < PRO_TIER_BASE_MULT.length ? PRO_TIER_BASE_MULT[t]! : plannedProTierMult(t, PRO_TIER_BASE_MULT);
  return round(basePro * (1 + PRO_RANK_FORTIFY_BONUS[proRank]), 4);
}

/** 3 evolučné štádiá cez 10 levelov: Lv 1–4 → I, Lv 5–8 → II, Lv 9–10 → III (MAX / PRO). */
export function evolutionStageForLevel(level: number): EvolutionStage {
  const l = clampLevel(level);
  if (l >= 9) return 3;
  if (l >= 5) return 2;
  return 1;
}

/** Art karty pre daný level (stageSrcs, ak existuje, inak základný src). */
export function symbolArt(def: SymbolDef, level: number): string {
  return def.stageSrcs?.[evolutionStageForLevel(level) - 1] ?? def.src;
}

/** Vyšší tier = vyššia základná hodnota a silnejší krok; vyšší slot = väčšie kroky. */
export function tierStats(slot: SlotNo, tierIndex: number) {
  const s = SLOT_SCALE[slot];
  const t = Math.max(0, Math.floor(tierIndex));
  return {
    basePower: Math.round(10 * s * (1 + 0.6 * t)),
    powerStep: Math.max(1, Math.round(2 * s * (1 + 0.5 * t))),
    basePayMult: round(1 + 0.1 * s * t, 2),
    payStep: round(0.01 * s * (1 + 0.5 * t), 3),
  };
}

function makeSymbol(slot: SlotNo, tierIndex: number, name: string, quip: string, id?: string): SymbolDef {
  const payId = SLOT_PAY_IDS[slot - 1]!;
  return {
    id: id ?? (tierIndex === 0 ? payId : payId + "-t" + (tierIndex + 1)),
    slot,
    payId,
    tierIndex,
    name,
    src: paySymbol(payId).src,
    quip,
    ...tierStats(slot, tierIndex),
  };
}

/** Tier 2 (SLOBODA): základ blueprintov, jeden na slot. Názov, art a hlášku vždy prepíše DRIVE_ROWS (art sa nesmie opakovať). */
const SLOBODA_SET: readonly [string, string][] = [
  ["RJ45 Cat6 nový", "Konečne bez hrdze."],
  ["Wi-Fi 6 router", "Heslo už nie je na spodku."],
  ["hAP ax³", "Winbox stále na 8291."],
  ["Krytina PRO", "Nepadá ani v zime."],
  ["Set-top box 4K", "Prežil aj štvrtého providera."],
  ["Kufrík ALU", "Merací kábel, hnev a fixka."],
  ["OLP-88 Smart", "−24 dBm. Stále zázrak."],
  ["PDF 8K 6G", "ULTRA MAX PRO MAX. Stále PDF."],
  ["Dacia Bigster", "Väčšia. Stále bez hanby."],
];

/**
 * Schválené symboly z Martinových obrázkov (spracované 512×512 WebP v /deck/symbols/).
 * Každá SLOBODA karta má vlastný art (9/9). Karty, ktoré nahradili vzorové SLOBODA karty, PONECHÁVAJÚ ich ID (<payId>-t2),
 * takže staré uloženia parkizmus.deck.v1 (aj štartovací blueprint rj45-t2) ostávajú platné a hneď ukážu nový art.
 * Ostatné majú stabilné ID <payId>-<slug>. Pravidlo: žiadny art sa nesmie opakovať v inom tieri (stráži deck.test.ts).
 */
export interface DriveSymbolDef {
  slug: string;
  slot: SlotNo;
  /** 1 = SLOBODA … 5 = DUO. */
  tierIndex: number;
  name: string;
  id: string;
}

const DRIVE_ROWS: readonly [string, SlotNo, number, string, string][] = [
  ["rozstrapeny-rj45", 1, 1, "rj45-t2", "Rozjebaný Keystone"],
  ["sc-patchcord", 1, 3, "rj45-sc-patchcord", "Zmeškaný hovor"],
  ["sfp-modul", 2, 2, "router-sfp-modul", "SFP+ 10G LR modul"],
  ["hlavny-uzaver-tabula", 3, 1, "hap-t2", "Tabuľa HLAVNÝ UZÁVER PLYNU"],
  ["securoserv", 3, 3, "hap-securoserv", "SecuroServ (oko v pyramíde)"],
  ["pozostalost-komoda", 4, 2, "roof-pozostalost-komoda", "Komoda s pozostalosťou"],
  ["mcdonalds-bag", 5, 1, "arris-t2", "McKokot"],
  ["heny-kuracie", 5, 2, "arris-heny-kuracie", "Heny kuracie prsia"],
  ["santa-wolt", 5, 4, "arris-santa-wolt", "Mikuláš na bicykli s Wolt boxom"],
  ["izopropyl-nicolaus", 6, 1, "case-t2", "Izopropyl alkohol Nicolaus 4+"],
  ["santa-mikulas", 6, 3, "case-santa-mikulas", "Mikuláš s vrecom"],
  ["zvaracka-fx39", 7, 3, "meter-zvaracka-fx39", "Zváračka vlákien FX39"],
  ["excel", 8, 2, "pdf-excel", "Excel"],
  ["doktor-magneto", 8, 5, "pdf-doktor-magneto", "Doktor Magneto"],
  ["felicia-slimak", 9, 1, "dacia-t2", "Škoda Felicia so slimákom"],
  ["lambo-777", 9, 4, "dacia-lambo-777", "Lamborghini 777"],
  // 6 nových symbolov (13. 12. 2026): 4 nahrádzajú vzorové SLOBODA karty, ktoré len opakovali art KREDIT štartovacích kariet
  // (zachovali si ID <payId>-t2, takže staré uloženia ostávajú platné), 2 dopĺňajú tier SMART.
  ["malobolo-gold", 2, 1, "router-t2", "MáloBolo Gold"],
  ["c4", 4, 1, "roof-t2", "C4 (7355608)"],
  ["fejkita", 7, 1, "meter-t2", "FEJKITA (aku kávovar)"],
  ["clubcard", 8, 1, "pdf-t2", "Clubcard Grocery Battle Pass"],
  ["9mm-pro", 3, 2, "hap-9mm-pro", "9mm PRO"],
  ["motorak-812", 9, 2, "dacia-motorak-812", "Motorák 812"],
  // 9 nových symbolov (16. 12. 2026): SMART slot 1, 6, 7 (SMART je tým plný 9/9), 4KA TV slot 2, 4, 5, 8, 9 (4KA TV plná 9/9), OPTIKA slot 6.
  ["dr-fetker", 1, 2, "rj45-dr-fetker", "Dr. Fetker"],
  ["kolegov-prasok", 6, 2, "case-kolegov-prasok", "Kolegov prášok"],
  ["firemne-palivo", 7, 2, "meter-firemne-palivo", "Firemné palivo"],
  ["hello-kitty-prsten", 2, 3, "router-hello-kitty-prsten", "Hello Kitty prsteň"],
  ["domaci-automat-babicky", 4, 3, "roof-domaci-automat-babicky", "Domáci automat od babičky"],
  ["hrncek-papez", 5, 3, "arris-hrncek-papez", "Hrnček s pápežom"],
  ["lidl-kukla", 8, 3, "pdf-lidl-kukla", "Lidl kukla"],
  ["continental-surprise", 9, 3, "dacia-continental-surprise", "Continental Surprise"],
  ["jingle-bills", 6, 4, "case-jingle-bills", "Jingle Bills"],
  // 2 nové symboly (17. 12. 2026): OPTIKA slot 1 (BROKOLNICA) a OPTIKA slot 3 (3-FTTHAF), obe miesta boli voľné.
  ["brokolnica", 1, 4, "rj45-brokolnica", "BROKOLNICA"],
  ["ftthaf-3", 3, 4, "hap-ftthaf-3", "3-FTTHAF"],
  // 4 nové symboly (23. 12. 2026): voľné miesta v OPTIKA (slot 2, 4) a DUO (slot 7, 9); žiadny starý symbol sa nemení.
  ["stetka", 2, 4, "router-stetka", "Štetka"],
  ["filter-picovin", 4, 4, "roof-filter-picovin", "Filter pičovín"],
  ["liget-rack", 7, 5, "meter-liget-rack", "Liget Rack"],
  ["titanic", 9, 5, "dacia-titanic", "Titanič"],
  // 4 nové symboly (24. 12. 2026, schválené): voľné miesta OPTIKA slot 7, 8 a DUO slot 1, 2; žiadny starý symbol sa nemení.
  ["bordel", 7, 4, "meter-bordel", "Bordel"],
  ["trash-cash", 8, 4, "pdf-trash-cash", "Trash Cash"],
  ["skibidi-toilet", 1, 5, "rj45-skibidi-toilet", "Skibidi Toilet"],
  ["humenne-avengers", 2, 5, "router-humenne-avengers", "Humenné Avengers"],
  // 4 nové symboly (30. 12. 2026): rozšírenie tieru 5G NA DOMA (slot 3, 6, 7, 8); žiadny starý symbol sa nemení.
  ["covid-27-premium", 8, 6, "pdf-covid-27-premium", "COVID-27-PREMIUM"],
  ["vyjebany-mozog", 7, 6, "meter-vyjebany-mozog", "VYJEBANÝ MOZOG"],
  ["firewall-intense", 3, 6, "hap-firewall-intense", "Firewall Intense"],
  ["nadrz-anna", 6, 6, "case-nadrz-anna", "Nádrž Anna"],
  // Nový symbol (30. 12. 2026): voľné miesto 5G NA DOMA slot 5 (snack, kategória arris); žiadny starý symbol sa nemení.
  ["khokooo", 5, 6, "arris-khokooo", "Khokooo"],
  // Nový symbol (30. 12. 2026): voľné miesto 5G NA DOMA slot 2; žiadny starý symbol sa nemení.
  ["varila-mysicka-babicku", 2, 6, "router-varila-mysicka-babicku", "Myšička varila babičku"],
  // Nový symbol (30. 12. 2026): voľné miesto 5G NA DOMA slot 1; žiadny starý symbol sa nemení.
  ["ice-scream", 1, 6, "rj45-ice-scream", "Ice Scream"],
  // Nový symbol (30. 12. 2026): voľné miesto 5G NA DOMA slot 4; žiadny starý symbol sa nemení.
  ["kybel-prekurzorov", 4, 6, "roof-kybel-prekurzorov", "Kýbel prekurzorov"],
  // Nový symbol (31. 12. 2026): posledné voľné miesto 5G NA DOMA slot 9; žiadny starý symbol sa nemení.
  ["paincakes", 9, 6, "dacia-paincakes", "Paincakes"],
];

export const DRIVE_SYMBOLS: readonly DriveSymbolDef[] = DRIVE_ROWS.map(([slug, slot, tierIndex, id, name]) => ({ slug, slot, tierIndex, id, name }));

/** Prémiová karta s vlastným jemným efektom pri výhre na valcoch (pootočenie a zlatá žiara). */
export const PREMIUM_WIN_SLUG = "covid-27-premium";
export function hasPremiumWinFx(src: string | undefined): boolean {
  return !!src && src.startsWith("/deck/symbols/" + PREMIUM_WIN_SLUG + ".webp");
}

export function driveSymbolSrc(slug: string): string {
  // Santa Wolt má nové vektorové kolesá. Parameter mení adresu len tohto symbolu,
  // aby telefón so starou cache-first kópiou v parkizmus-assets-v2 nestiahol staré kolesá.
  if (slug === "santa-wolt") return "/deck/symbols/santa-wolt.webp?v=20261225w";
  // Zmeškaný hovor má nový červený obrázok. Parameter mení adresu len tohto symbolu,
  // aby telefón so starou cache-first kópiou v parkizmus-assets-v2 nestiahol starý SC/APC.
  if (slug === "sc-patchcord") return "/deck/symbols/sc-patchcord.webp?v=20261226zh";
  // Nové symboly majú verziu v adrese hneď od začiatku, aby prípadná úprava artu neostala v starej cache.
  if (slug === "covid-27-premium") return "/deck/symbols/covid-27-premium.webp?v=20261229c";
  if (slug === "vyjebany-mozog") return "/deck/symbols/vyjebany-mozog.webp?v=20261229m";
  if (slug === "firewall-intense") return "/deck/symbols/firewall-intense.webp?v=20261230f";
  if (slug === "nadrz-anna") return "/deck/symbols/nadrz-anna.webp?v=20261230n";
  if (slug === "khokooo") return "/deck/symbols/khokooo.webp?v=20261230k";
  if (slug === "varila-mysicka-babicku") return "/deck/symbols/varila-mysicka-babicku.webp?v=20261230v";
  if (slug === "ice-scream") return "/deck/symbols/ice-scream.webp?v=20261230i";
  if (slug === "kybel-prekurzorov") return "/deck/symbols/kybel-prekurzorov.webp?v=20261230p";
  if (slug === "paincakes") return "/deck/symbols/paincakes.webp?v=20261231p";
  return "/deck/symbols/" + slug + ".webp";
}

const DRIVE_QUIPS: Readonly<Record<string, string>> = {
  "rozstrapeny-rj45": "Drží. Na slovnú česť a jednu žilku.",
  "sc-patchcord": "Volal. Ty si bol na streche.",
  "sfp-modul": "10 gigabitov. Keď ho nevytiahneš za jazýček.",
  "hlavny-uzaver-tabula": "Nezavierať! Ani keď to smrdí.",
  securoserv: "Všetko vidí. Aj tvoju históriu.",
  "pozostalost-komoda": "Zdedené. Aj s dlhmi za internet.",
  "mcdonalds-bag": "Obed technika. Studený, ale včas.",
  "heny-kuracie": "Bielkoviny pred výjazdom.",
  "santa-wolt": "Doručí skôr, než príde kuriér.",
  "izopropyl-nicolaus": "Vyčistí konektor aj svedomie.",
  "santa-mikulas": "Vo vreci má optiku a jeden uhlie pre reklamáciu.",
  "zvaracka-fx39": "Zvarí aj to, čo si roztrhol.",
  excel: "Tabuľka, ktorá vie všetko. Aj to, čo nechceš.",
  "doktor-magneto": "Pritiahne signál aj stratené skrutky.",
  "felicia-slimak": "Pomaly, ale s istotou dôjde.",
  "lambo-777": "Sedmičky. A pokuta za rýchlosť.",
  "malobolo-gold": "Fajčenie zvyšuje riziko slepoty. Ideme na jednu?",
  c4: "Kód 7355608. Nedotýkať sa, ani keď router nejde.",
  fejkita: "Káva na aku. Vydrží dlhšie než zmluva.",
  clubcard: "Body za nákup. Battle Pass za tvoje nervy.",
  "9mm-pro": "Rieši reklamácie rýchlejšie než call centrum.",
  "motorak-812": "Mešká len preto, aby si stihol dopiť kávu.",
  "dr-fetker": "Predpíše ti koláč. Recept zostáva v kancelárii.",
  "kolegov-prasok": "Kolega hovorí, že je to cukor. Kolega klame.",
  "firemne-palivo": "Rich & Intense. Ako smena v pondelok.",
  "hello-kitty-prsten": "Kedy ma už požiada o ruku?",
  "domaci-automat-babicky": "Babička točí. Výhra príde, keď sa jej zachce.",
  "hrncek-papez": "Požehná kávu aj výjazd. Habemus espresso.",
  "lidl-kukla": "Anonymný nákup. Zľava aj tak vidno.",
  "continental-surprise": "V pneumatike prekvapenie. Väčšinou skrutka.",
  "jingle-bills": "Automat MAX WIN Jingle.",
  brokolnica: "Brokolicová brokovnica. Zdravá streľba, plný zásobník vitamínov.",
  "ftthaf-3": "Pes drží Huawei router v papuli. FTTH až do búdy.",
  stetka: "Ružový štetec s cigou a kabelkou. Vymaľuje stenu aj tvoju výplatu.",
  "filter-picovin": "Zachytí 99,9 % korporátnych kecov. Zvyšné 0,1 % povie vedúcko.",
  "liget-rack": "Káblový chaos za holografickými dverami. Ak to funguje, nechytaj to.",
  titanic: "Nepotopiteľný ako tvoja bilancia. Zatiaľ iba naberá vodu a sype mince.",
  bordel: "Otvorené nonstop. Optika tam ešte nedošla.",
  "trash-cash": "Vyhodené peniaze, ktoré sa vrátili v inom vreci.",
  "skibidi-toilet": "Spláchne latenciu aj trpezlivosť.",
  "humenne-avengers": "Zachránia Humenné. Router zachránia až potom.",
  "covid-27-premium": "Zlatá edícia s rubínmi. Šíri sa rýchlejšie než výplata.",
  "vyjebany-mozog": "Nalej mu Janko Danko Brain Reserve a vyplivne mince.",
  "firewall-intense": "Hrubý dezén pre jazdu v hlbokých výtlkoch. Cez tento port neprejde nič.",
  "nadrz-anna": "Priemyselná rezerva bez dna. Stačí otvoriť ventil a tečie z nej kredit.",
  khokooo: "Kokos v čokoláde. Sladká výplata, ktorá sa neroztopí ani v daždi.",
  "varila-mysicka-babicku": "Myšička varí, babička sa kúpe v hrnci. Výplata je horúca.",
  "ice-scream": "Zmrzlina, ktorá kričí hlasnejšie než reklamácia. Studená výplata, horúci krik.",
  "kybel-prekurzorov": "Allnature. Organicky, lokálne, nelegálne.",
  paincakes: "Raňajky od Waltera. Modré kryštáliky v cene, otázky navyše nie.",
};

function buildSymbols(): SymbolDef[] {
  const kredit = SLOTS.map((slot) => {
    const p = paySymbol(SLOT_PAY_IDS[slot - 1]!);
    return makeSymbol(slot, 0, p.name, p.quip);
  });
  const sloboda = SLOTS.map((slot) => makeSymbol(slot, 1, SLOBODA_SET[slot - 1]![0], SLOBODA_SET[slot - 1]![1]));
  const extra: SymbolDef[] = [];
  for (const d of DRIVE_SYMBOLS) {
    const src = driveSymbolSrc(d.slug);
    const quip = DRIVE_QUIPS[d.slug] ?? "";
    const idx = sloboda.findIndex((x) => x.id === d.id);
    if (idx >= 0) {
      const base = sloboda[idx]!;
      if (base.slot !== d.slot || base.tierIndex !== d.tierIndex) throw new Error("deck: drive symbol mismatch " + d.slug);
      sloboda[idx] = { ...base, name: d.name, src, quip };
    } else {
      extra.push({ ...makeSymbol(d.slot, d.tierIndex, d.name, quip, d.id), src });
    }
  }
  const all = [...kredit, ...sloboda, ...extra].sort((a, b) => a.slot - b.slot || a.tierIndex - b.tierIndex);
  // Kýbel prekurzorov: výplata stiahnutá na 89 % krivky tieru, aby RTP so všetkými PRO stupňami stúplo najviac o 1,5 %.
  return all.map((s) => {
    if (s.id === "roof-kybel-prekurzorov")
      return { ...s, basePayMult: round(s.basePayMult * KYBEL_PAY_SCALE, 2), payStep: round(s.payStep * KYBEL_PAY_SCALE, 3) };
    // Paincakes: výplata na 95 % krivky tieru; jednotná sila karty ostáva na krivke tieru.
    if (s.id === "dacia-paincakes")
      return { ...s, basePayMult: round(s.basePayMult * PAINCAKES_PAY_SCALE, 2), payStep: round(s.payStep * PAINCAKES_PAY_SCALE, 3) };
    return s;
  });
}

const KYBEL_PAY_SCALE = 0.89;
const PAINCAKES_PAY_SCALE = 0.95;

/** 9 KREDIT štartovacích kariet + karty vyšších tierov, zoradené podľa slotu a tieru. */
export const DECK_SYMBOLS: readonly SymbolDef[] = buildSymbols();

const SYMBOL_BY_ID = new Map(DECK_SYMBOLS.map((s) => [s.id, s]));
export function symbolDef(id: string): SymbolDef | undefined {
  return SYMBOL_BY_ID.get(id);
}
export function symbolsForSlot(slot: SlotNo): SymbolDef[] {
  return DECK_SYMBOLS.filter((s) => s.slot === slot).sort((a, b) => a.tierIndex - b.tierIndex);
}
/** Najvyšší tier, ktorý má zatiaľ nadefinované karty. */
export const MAX_SYMBOL_TIER = Math.max(...DECK_SYMBOLS.map((s) => s.tierIndex));

/**
 * ULT-217 (náhľad): jediná sila karty.
 * Číslo na karte = sila, z ktorej sa určuje tier = sila, z ktorej sa počíta damage vo Versus.
 * Výplata ostáva na symbolPayMult (násobič PRO výplaty sa nemení), preto sila už nesleduje výplatu.
 *
 * Krivka je geometrická, aby v každom slote na Lv 10 platilo
 * BASE(N+1) < PRO(N) < BASE(N+2), PRO+(N) < BASE(N+2), PRO MAX(N) < BASE(N+3),
 * ULTRA(N) < PRO(N+1) a ULTRA(N) < BASE(N+3).
 * KREDIT BASE na Lv 10 ostáva na dnešnej zobrazenej sile: 1000 + 90 × škála slotu.
 * Každý ďalší tier násobí silu ×1,22. Lv 1 je 1000 × 1,22^tier, medzi Lv 1 a Lv 10 lineárne.
 * PRO = ×1,38, PRO+ ×1,05, PRO MAX ×1,10, ULTRA ×1,15 oproti PRO.
 */
export const POWER_TIER_GROWTH = 1.22;
export const POWER_PRO_MULT = 1.38;

export function symbolPower(def: SymbolDef, level: number, proRank: ProRank = 0): number {
  const l = clampLevel(level);
  const t = Math.max(0, Math.floor(def.tierIndex));
  const growth = Math.pow(POWER_TIER_GROWTH, t);
  const top = (1000 + 90 * SLOT_SCALE[def.slot]) * growth;
  const start = 1000 * growth;
  const base = start + ((top - start) * (l - 1)) / 9;
  if (proRank <= 0) return Math.round(base);
  return Math.round(base * POWER_PRO_MULT * (1 + PRO_RANK_FORTIFY_BONUS[proRank]));
}
export function symbolPayMult(def: SymbolDef, level: number, proRank: ProRank = 0): number {
  const base = def.basePayMult + def.payStep * (clampLevel(level) - 1);
  if (proRank <= 0) return round(base, 3);
  const pm = proPowerMultiplier(def.tierIndex, proRank);
  // Celý WWE PRO násobič, rovnaký ako interná sila (bez tlmenia).
  return round(base * pm, 3);
}
/**
 * Zobrazená sila symbolu (palubovka, porovnanie pri výmene, odhalenie balíčka).
 * Sleduje násobič výplaty symbolPayMult (vrátane PRO bonusu, ktorý ukazuje výplata v palubovke),
 * aby v tom istom slote symbol s vyššou zobrazenou silou nikdy nevyplácal menej.
 * symbolPayMult je zaokrúhlený na 3 desatinné miesta, preto ×1000 dá celé číslo a zachová poradie.
 * Interná symbolPower ostáva nezmenená: z nej sa počíta deckPower a tier hráča.
 */
export function symbolDisplayPower(def: SymbolDef, level: number, proRank: ProRank = 0): number {
  return symbolPower(def, level, proRank);
}
function clampLevel(level: number): number {
  return Math.min(MAX_LEVEL, Math.max(1, Math.floor(Number.isFinite(level) ? level : 1)));
}

/* ───────────────────────── Stav ───────────────────────── */

export type PartBag = Record<PartId, number>;

export interface DeckState {
  v: 1;
  tokens: number;
  parts: PartBag;
  /** Vlastnené karty → level, PRO stupeň (0..4) a počet výhier symbolom. */
  owned: Record<string, { level: number; proRank?: ProRank; wins?: number }>;
  /** equipped[slot - 1] = id karty v slote. Vždy 9/9. */
  equipped: string[];
  /** Neodomknuté blueprinty (počet kusov). */
  blueprints: Record<string, number>;
}

export const DECK_STORAGE_KEY = "parkizmus.deck.v1";

export function emptyParts(): PartBag {
  return { cip: 0, gastrace: 0, paas: 0, pokuta: 0, zlaty_rj45: 0, pervitin: 0 };
}

/** Nové uloženie: len 9/9 KREDIT kariet, 0 dielikov, 0 Jebalgin 400, 0 blueprintov (žiadne testovacie suroviny zadarmo). */
export function starterDeck(): DeckState {
  const owned: Record<string, { level: number }> = {};
  for (const id of SLOT_PAY_IDS) owned[id] = { level: 1 };
  return {
    v: 1,
    tokens: 0,
    parts: emptyParts(),
    owned,
    equipped: [...SLOT_PAY_IDS],
    blueprints: {},
  };
}

const count = (n: unknown, max = 1_000_000) =>
  typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(0, Math.floor(n))) : 0;

/** Poškodené / prázdne / cudzie uloženie → platný stav s 9/9 plnými slotmi. */
export function sanitizeDeckState(raw: unknown): DeckState {
  if (!raw || typeof raw !== "object") return starterDeck();
  const r = raw as Partial<Record<keyof DeckState, unknown>>;
  if (r.v !== 1) return starterDeck();
  const parts = emptyParts();
  const rp = (r.parts && typeof r.parts === "object" ? r.parts : {}) as Record<string, unknown>;
  for (const id of PART_IDS) parts[id] = count(rp[id]);
  const owned: Record<string, { level: number; proRank?: ProRank; wins?: number }> = {};
  const ro = (r.owned && typeof r.owned === "object" ? r.owned : {}) as Record<string, unknown>;
  for (const [id, v] of Object.entries(ro)) {
    if (!symbolDef(id)) continue;
    const obj = v && typeof v === "object" ? (v as { level?: unknown; proRank?: unknown; wins?: unknown }) : {};
    const entry: { level: number; proRank?: ProRank; wins?: number } = {
      level: clampLevel(typeof obj.level === "number" ? obj.level : 1),
    };
    const pr = clampProRank(obj.proRank);
    if (pr > 0) entry.proRank = pr;
    const w = count(obj.wins);
    if (w > 0) entry.wins = w;
    owned[id] = entry;
  }
  for (const id of SLOT_PAY_IDS) if (!owned[id]) owned[id] = { level: 1 };
  const re = Array.isArray(r.equipped) ? r.equipped : [];
  const equipped = SLOTS.map((slot, i) => {
    const id = re[i];
    const def = typeof id === "string" ? symbolDef(id) : undefined;
    return def && def.slot === slot && owned[def.id] ? def.id : SLOT_PAY_IDS[i]!;
  });
  const blueprints: Record<string, number> = {};
  const rb = (r.blueprints && typeof r.blueprints === "object" ? r.blueprints : {}) as Record<string, unknown>;
  for (const [id, n] of Object.entries(rb)) {
    const c = count(n, 999);
    if (symbolDef(id) && c > 0) blueprints[id] = c;
  }
  return { v: 1, tokens: count(r.tokens), parts, owned, equipped, blueprints };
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
export function loadDeck(s?: KV | null): DeckState {
  const st = storage(s);
  if (!st) return starterDeck();
  try {
    const txt = st.getItem(DECK_STORAGE_KEY);
    return txt ? sanitizeDeckState(JSON.parse(txt)) : starterDeck();
  } catch {
    return starterDeck();
  }
}
export function saveDeck(state: DeckState, s?: KV | null): void {
  const st = storage(s);
  if (!st) return;
  try {
    st.setItem(DECK_STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* plné úložisko: stav ostane v pamäti */
  }
}

/* ───────────────────────── Sila a tier ───────────────────────── */

export function equippedDefs(state: DeckState): SymbolDef[] {
  return state.equipped.map((id, i) => symbolDef(id) ?? symbolDef(SLOT_PAY_IDS[i]!)!);
}
export function levelOf(state: DeckState, id: string): number {
  return state.owned[id]?.level ?? 0;
}
export function proRankOf(state: DeckState, id: string): ProRank {
  return clampProRank(state.owned[id]?.proRank);
}
export function winsOf(state: DeckState, id: string): number {
  return state.owned[id]?.wins ?? 0;
}

/** Zaznamená výhru vybaveným symbolom pre každý výherný payId spinu (nahrádza WWE played matches). */
export function recordSymbolWins(state: DeckState, payIds: Iterable<PayId>): DeckState {
  const unique = new Set<PayId>();
  for (const pid of payIds) unique.add(pid);
  if (unique.size === 0) return state;
  let changed = false;
  const owned = { ...state.owned };
  for (const pid of unique) {
    const slotIdx = SLOT_PAY_IDS.indexOf(pid);
    if (slotIdx < 0) continue;
    const eqId = state.equipped[slotIdx];
    if (!eqId || !owned[eqId]) continue;
    // Postup k 100 výhrám je zamknutý, kým hráč nemá duplikát symbolu.
    if ((state.blueprints[eqId] ?? 0) < 1) continue;
    const cur = owned[eqId]!;
    owned[eqId] = { ...cur, wins: Math.min(1_000_000, (cur.wins ?? 0) + 1) };
    changed = true;
  }
  return changed ? { ...state, owned } : state;
}

/** Míľnik postupu Base → PRO (každých 25 výhier: 25/100, 50/100, 75/100, 100/100). */
export interface ProWinMilestone { id: string; milestone: number; required: number; ready: boolean }
export const PRO_WIN_MILESTONE_STEP = 25;
/**
 * Čistá detekcia prekročených míľnikov výhier na PRO medzi dvoma stavmi decku.
 * Hlási iba symboly s odomknutým počítaním (duplikát) a ešte nie PRO; pri skoku cez viac
 * hraníc vráti najvyšší prekročený míľnik.
 */
export function detectProWinMilestones(before: DeckState, after: DeckState, step = PRO_WIN_MILESTONE_STEP): ProWinMilestone[] {
  const out: ProWinMilestone[] = [];
  if (before === after || step <= 0) return out;
  for (const id of Object.keys(after.owned)) {
    if ((after.blueprints[id] ?? 0) < 1) continue;
    if (proRankOf(after, id) > 0) continue;
    const req = PRO_WINS_REQUIRED;
    const a = Math.min(req, winsOf(after, id));
    const b = Math.min(req, winsOf(before, id));
    if (a <= b) continue;
    const m = Math.floor(a / step) * step;
    if (m > 0 && m > b) out.push({ id, milestone: m, required: req, ready: m >= req });
  }
  return out;
}

export function deckPower(state: DeckState): number {
  return equippedDefs(state).reduce((a, d) => a + symbolPower(d, levelOf(state, d.id) || 1, proRankOf(state, d.id)), 0);
}

/**
 * Zobrazená sila Zostavy = súčet zobrazenej sily (symbolDisplayPower) 9 nasadených symbolov.
 * Len na texty: interná deckPower a výpočet tieru ostávajú nezmenené.
 */
export function deckDisplayPower(state: DeckState): number {
  return deckPower(state);
}

/**
 * Skratka zobrazenej sily tieru / zostavy, aby dlhé čísla nepretekali cez emblémy a texty.
 * Pod 1 000 celé číslo, od 1 000 v tisícoch s jedným desatinným miestom a slovenskou čiarkou, bez koncovej nuly:
 * 9 000 → „9k“, 10 226 → „10,2k“, 15 319 → „15,3k“. Mení len text, nie škálu ani hodnoty.
 */
export function formatTierPowerK(n: number): string {
  const v = Math.round(Number.isFinite(n) ? n : 0);
  if (Math.abs(v) < 1000) return String(v);
  const k = Math.round(v / 100) / 10;
  return (Number.isInteger(k) ? String(k) : k.toFixed(1).replace(".", ",")) + "k";
}

/**
 * Prepočet interného čísla sily (sila zostavy, prah tieru, ďalší pod-tier) na škálu zobrazenej sily hráča.
 * Prah sa vynásobí pomerom zobrazená / interná sila aktuálnej Zostavy, takže pomer postupu ostáva rovnaký
 * a zobrazená sila dosiahne zobrazený cieľ práve vtedy, keď interná sila dosiahne skutočný prah
 * (kým sa pomer pri zmene zostavy nezmení). Interná sila 0 alebo chýbajúca → číslo ostáva.
 */
export function tierPowerOnDisplayScale(internalValue: number, _state?: DeckState): number {
  return Math.round(Number.isFinite(internalValue) ? internalValue : 0) || 0;
}

/** Pod-tier v rámci tieru: 0 = Tier, 1 = Tier+, 2 = Tier++. */
export type SubTier = 0 | 1 | 2;
export const SUB_TIER_SUFFIX: Readonly<Record<SubTier, "" | "+" | "++">> = { 0: "", 1: "+", 2: "++" };

export interface DeckTierInfo {
  power: number;
  tier: TierDef;
  next: TierDef | null;
  /** Prah ďalšieho tieru (null na poslednom). */
  nextAt: number | null;
  /** 0..100 v rámci aktuálneho tieru. */
  fill: number;
  /** Pod-tier 0 (Tier) → 1 (Tier+) → 2 (Tier++). */
  subTier: SubTier;
  subSuffix: "" | "+" | "++";
  /** Zobrazovaný názov vrátane + / ++ (napr. "OPTIKA+"). */
  displayName: string;
  /** 0..100 v rámci aktuálneho pod-tieru. */
  subFill: number;
  /** Prah ďalšieho pod-tieru alebo ďalšieho tieru. */
  subNextAt: number | null;
  /** Podiel 0..1 v rámci celého tieru. */
  tierFrac: number;
  /** 0..1 výplň baru aktuálneho pod-tieru (0 na začiatku tretiny, 1 na konci). */
  subProgress: number;
  /** Skóre, kde aktuálny pod-tier začína / končí (null = MAX). */
  subStartScore: number;
  subEndScore: number | null;
  /** Názov najbližšieho cieľa (napr. "OPTIKA+", "OPTIKA++", "DUO"). */
  nextLabel: string | null;
}

/**
 * ULT-217 (náhľad, Martin 30. 12. 2026): koniec 4-FTTB++ („hit ďalšieho tieru“) =
 * sila všetkých 9 slotov so základnými PRO kartami 4-FTTB na Lv 10 (podľa krivky tieru, karty 4-FTTB ešte nie sú).
 */
export const TOP_TIER_END_POWER = 75278;

export function tierForPower(power: number): TierDef {
  let t = DECK_TIERS[0]!;
  for (const d of DECK_TIERS) if (power >= d.minPower) t = d;
  return t;
}

/** Strieborné (Tier+) / zlaté (Tier++) Blender prídavky k emblému. */
export function tierAccSrc(subTier: SubTier): string {
  return (subTier === 2 ? "/deck/tiers/acc-plusplus-gold.webp" : "/deck/tiers/acc-plus-silver.webp") + "?v=20261225p";
}

export function deckTier(state: DeckState): DeckTierInfo {
  return deckTierForPower(deckPower(state));
}

export function deckTierForPower(power: number): DeckTierInfo {
  const tier = tierForPower(power);
  const next = DECK_TIERS[tier.index + 1] ?? null;
  const fill = next ? Math.min(100, Math.max(0, round(((power - tier.minPower) / (next.minPower - tier.minPower)) * 100, 1))) : 100;

  let subTier: SubTier = 0;
  let subFill = 100;
  let subNextAt: number | null = null;
  let nextLabel: string | null = null;
  let subStartScore = tier.minPower;

  if (next) {
    const span = Math.max(1, next.minPower - tier.minPower);
    const b1 = tier.minPower + Math.round(span / 3);
    const b2 = tier.minPower + Math.round((span * 2) / 3);
    subTier = power >= b2 ? 2 : power >= b1 ? 1 : 0;
    const bandStart = subTier === 2 ? b2 : subTier === 1 ? b1 : tier.minPower;
    const bandEnd = subTier === 2 ? next.minPower : subTier === 1 ? b2 : b1;
    subStartScore = bandStart;
    subFill = Math.min(100, Math.max(0, round(((power - bandStart) / Math.max(1, bandEnd - bandStart)) * 100, 1)));
    subNextAt = bandEnd;
    nextLabel = subTier === 0 ? tier.name + "+" : subTier === 1 ? tier.name + "++" : next.name;
  } else {
    // ULT-217 (náhľad): najvyšší tier (4-FTTB) sa delí na tretiny rovnako ako ostatné tiery,
    // ale voči koncu 4-FTTB++ = „hit ďalšieho tieru“ TOP_TIER_END_POWER. Po jeho dosiahnutí je 4-FTTB++ MAX.
    const span = Math.max(1, TOP_TIER_END_POWER - tier.minPower);
    const b1 = tier.minPower + Math.round(span / 3);
    const b2 = tier.minPower + Math.round((span * 2) / 3);
    subTier = power >= b2 ? 2 : power >= b1 ? 1 : 0;
    const bandStart = subTier === 2 ? b2 : subTier === 1 ? b1 : tier.minPower;
    const bandEnd = subTier === 2 ? TOP_TIER_END_POWER : subTier === 1 ? b2 : b1;
    subStartScore = bandStart;
    if (subTier === 2 && power >= TOP_TIER_END_POWER) {
      subFill = 100;
      subNextAt = null;
      nextLabel = null;
    } else {
      subFill = Math.min(100, Math.max(0, round(((power - bandStart) / Math.max(1, bandEnd - bandStart)) * 100, 1)));
      subNextAt = bandEnd;
      nextLabel = subTier === 0 ? tier.name + "+" : subTier === 1 ? tier.name + "++" : tier.name + "++ MAX";
    }
  }

  const subSuffix = SUB_TIER_SUFFIX[subTier];
  return {
    power,
    tier,
    next,
    nextAt: next ? next.minPower : null,
    fill,
    subTier,
    subSuffix,
    displayName: tier.name + subSuffix,
    subFill,
    subNextAt,
    nextLabel,
    tierFrac: next ? Math.min(1, Math.max(0, (power - tier.minPower) / Math.max(1, next.minPower - tier.minPower))) : 1,
    subProgress: subFill / 100,
    subStartScore,
    subEndScore: subNextAt,
  };
}

/* ───────────────────────── Upgrade ───────────────────────── */

export interface UpgradeCost {
  credits: number;
  parts: PartBag;
}

/** Cena za level → level+1. Dieliky z pásma slotu: hlavný (level+1), druhý (⌈(level+1)/2⌉), tretí (⌈level/3⌉), × (tier+1). Kredit podľa upgrade-curve.ts. */
export function upgradeCost(def: SymbolDef, currentLevel: number): UpgradeCost {
  const level = clampLevel(currentLevel);
  const tm = 1 + def.tierIndex;
  const [a, b, c] = bandOfSlot(def.slot).parts;
  const parts = emptyParts();
  parts[a] += (level + 1) * tm;
  parts[b] += Math.ceil((level + 1) / 2) * tm;
  parts[c] += Math.ceil(level / 3) * tm;
  const credits = upgradeCredits(def.tierIndex, SLOT_SCALE[def.slot], level, DECK_TIERS[def.tierIndex]?.bet || undefined);
  return { credits, parts };
}

export function hasParts(have: PartBag, need: PartBag): boolean {
  return PART_IDS.every((id) => have[id] >= need[id]);
}

export function canUpgradeSymbol(state: DeckState, symbolId: string, credits: number): boolean {
  const def = symbolDef(symbolId);
  const lvl = levelOf(state, symbolId);
  if (!def || lvl < 1 || lvl >= MAX_LEVEL) return false;
  const cost = upgradeCost(def, lvl);
  return credits + 1e-9 >= cost.credits && hasParts(state.parts, cost.parts);
}

export type DeckResult<X = object> = ({ ok: true; state: DeckState; creditCost: number } & X) | { ok: false; reason: string };

export function applyUpgrade(state: DeckState, symbolId: string, credits: number): DeckResult<{ level: number }> {
  const def = symbolDef(symbolId);
  if (!def) return { ok: false, reason: "Neznámy symbol" };
  const lvl = levelOf(state, symbolId);
  if (lvl < 1) return { ok: false, reason: "Symbol nevlastníš" };
  if (lvl >= MAX_LEVEL) return { ok: false, reason: "Maximálny level" };
  const cost = upgradeCost(def, lvl);
  if (!hasParts(state.parts, cost.parts)) return { ok: false, reason: "Chýba kontraband" };
  if (credits + 1e-9 < cost.credits) return { ok: false, reason: "Málo kreditu" };
  const parts = { ...state.parts };
  for (const id of PART_IDS) parts[id] -= cost.parts[id];
  return {
    ok: true,
    state: { ...state, parts, owned: { ...state.owned, [symbolId]: { ...state.owned[symbolId]!, level: lvl + 1 } } },
    creditCost: cost.credits,
    level: lvl + 1,
  };
}

/* ───────────────────────── Blueprinty a výmena ───────────────────────── */

export function unlockCredits(def: SymbolDef): number {
  return Math.round(250 * SLOT_SCALE[def.slot] * (def.tierIndex + 1));
}

/** Duplicitný blueprint → dieliky pásma slotu: 3 / 2 / 1 × (tier+1). */
export function duplicateParts(def: SymbolDef): PartBag {
  const tm = 1 + def.tierIndex;
  const [a, b, c] = bandOfSlot(def.slot).parts;
  const out = emptyParts();
  out[a] += 3 * tm;
  out[b] += 2 * tm;
  out[c] += 1 * tm;
  return out;
}

export interface ProUpgradeCheck {
  ok: boolean;
  reason?: string;
  currentRank: ProRank;
  nextRank?: ProRank;
  winsHave: number;
  winsNeed: number;
  duplicatesHave: number;
}

/**
 * Kontrola, či možno duplicitný blueprint zlúčiť na PRO / PRO PLUS / PRO MAX / ULTRA.
 * BASE → PRO vyžaduje dosiahnutý počet výhier symbolom; Fortify (PRO → PRO PLUS → PRO MAX → ULTRA) žerie duplikát priamo.
 */
export function canProUpgrade(state: DeckState, symbolId: string): ProUpgradeCheck {
  const def = symbolDef(symbolId);
  const currentRank = proRankOf(state, symbolId);
  const winsHave = winsOf(state, symbolId);
  const winsNeed = def ? proWinsRequired(def) : 0;
  const duplicatesHave = state.blueprints[symbolId] ?? 0;
  if (!def) return { ok: false, reason: "Neznámy symbol", currentRank, winsHave, winsNeed, duplicatesHave };
  if (!state.owned[symbolId]) return { ok: false, reason: "Symbol najprv odomkni", currentRank, winsHave, winsNeed, duplicatesHave };
  if (currentRank >= MAX_PRO_RANK) return { ok: false, reason: "Maximálny stupeň ULTRA", currentRank, winsHave, winsNeed, duplicatesHave };
  if (duplicatesHave < 1) return { ok: false, reason: "Vyžaduje duplikát pre postup", currentRank, winsHave, winsNeed, duplicatesHave };
  if (currentRank === 0 && winsHave < winsNeed) {
    return {
      ok: false,
      reason: `Chýba ${winsNeed - winsHave} výhier symbolom (${winsHave}/${winsNeed})`,
      currentRank,
      nextRank: 1,
      winsHave,
      winsNeed,
      duplicatesHave,
    };
  }
  return {
    ok: true,
    currentRank,
    nextRank: (currentRank + 1) as ProRank,
    winsHave,
    winsNeed,
    duplicatesHave,
  };
}

export interface DuplicateStageInfo {
  /** Cieľový stupeň, ktorý duplicita umožňuje (1=PRO, 2=PRO PLUS, 3=PRO MAX, 4=ULTRA). */
  nextRank: ProRank;
  /** Plný názov cieľového stupňa: "PRO" | "PRO PLUS" | "PRO MAX" | "ULTRA". */
  label: string;
  /** Krátky štítok cieľového stupňa: "PRO" | "PRO+" | "PRO MAX" | "ULTRA". */
  shortLabel: string;
}

/**
 * Určí, aký nový stav symbolu umožňuje duplicitný blueprint.
 * Ak symbol ešte nie je vlastnený alebo už dosiahol ULTRA (vrátane už držaných duplikátov), vráti null (obyčajná DUPLICITA).
 */
export function duplicateUnlockTarget(
  owned: DeckState["owned"],
  symbolId: string,
  priorDuplicates = 0,
): DuplicateStageInfo | null {
  const entry = owned[symbolId];
  if (!entry) return null;
  const rank = (entry.proRank ?? 0) as ProRank;
  const effective = rank + Math.max(0, Math.floor(priorDuplicates));
  if (effective >= MAX_PRO_RANK) return null;
  const nextRank = (effective + 1) as ProRank;
  return {
    nextRank,
    label: PRO_RANK_NAMES[nextRank],
    shortLabel: PRO_RANK_SHORT[nextRank],
  };
}

/**
 * Štítok pre duplicitný blueprint: názov cieľového stupňa ("PRO", "PRO PLUS", "PRO MAX", "ULTRA"),
 * ak duplicita umožňuje postup na nový stav, inak "DUPLICITA".
 */
export function duplicateStageLabel(
  owned: DeckState["owned"],
  symbolId: string,
  priorDuplicates = 0,
): string {
  return duplicateUnlockTarget(owned, symbolId, priorDuplicates)?.label ?? "DUPLICITA";
}

/** Zlúči 1 duplicitný blueprint do PRO / PRO PLUS / PRO MAX / ULTRA (hráčova voľba namiesto rozobratia). */
export function applyProUpgrade(state: DeckState, symbolId: string): DeckResult<{ proRank: ProRank }> {
  const check = canProUpgrade(state, symbolId);
  if (!check.ok || check.nextRank === undefined) {
    return { ok: false, reason: check.reason ?? "Nedá sa vylepšiť na PRO" };
  }
  const blueprints = { ...state.blueprints };
  const left = (blueprints[symbolId] ?? 0) - 1;
  if (left > 0) blueprints[symbolId] = left;
  else delete blueprints[symbolId];
  const cur = state.owned[symbolId]!;
  return {
    ok: true,
    state: {
      ...state,
      blueprints,
      owned: { ...state.owned, [symbolId]: { ...cur, proRank: check.nextRank } },
    },
    creditCost: 0,
    proRank: check.nextRank,
  };
}

/** Rozoberie 1 duplicitný blueprint vlastneného symbolu na kontraband (hráčova voľba namiesto PRO). */
export function applyDismantleDuplicate(state: DeckState, symbolId: string): DeckResult<{ converted: PartBag }> {
  const def = symbolDef(symbolId);
  if (!def) return { ok: false, reason: "Neznámy symbol" };
  if (!state.owned[symbolId]) return { ok: false, reason: "Symbol nevlastníš" };
  const have = state.blueprints[symbolId] ?? 0;
  if (have < 1) return { ok: false, reason: "Nemáš duplicitný blueprint" };
  const blueprints = { ...state.blueprints };
  if (have - 1 > 0) blueprints[symbolId] = have - 1;
  else delete blueprints[symbolId];
  const converted = duplicateParts(def);
  const parts = { ...state.parts };
  for (const id of PART_IDS) parts[id] += converted[id];
  return {
    ok: true,
    state: { ...state, parts, blueprints },
    creditCost: 0,
    converted,
  };
}

export function applyUnlockBlueprint(
  state: DeckState,
  symbolId: string,
  credits: number,
): DeckResult<{ converted: PartBag | null }> {
  const def = symbolDef(symbolId);
  if (!def) return { ok: false, reason: "Neznámy blueprint" };
  const have = state.blueprints[symbolId] ?? 0;
  if (have < 1) return { ok: false, reason: "Blueprint nemáš" };
  const blueprints = { ...state.blueprints };
  if (have - 1 > 0) blueprints[symbolId] = have - 1;
  else delete blueprints[symbolId];
  if (state.owned[symbolId]) {
    const converted = duplicateParts(def);
    const parts = { ...state.parts };
    for (const id of PART_IDS) parts[id] += converted[id];
    return { ok: true, state: { ...state, parts, blueprints }, creditCost: 0, converted };
  }
  const cost = unlockCredits(def);
  if (credits + 1e-9 < cost) return { ok: false, reason: "Málo kreditu" };
  return {
    ok: true,
    state: { ...state, blueprints, owned: { ...state.owned, [symbolId]: { level: 1 } } },
    creditCost: cost,
    converted: null,
  };
}

export function swapSlotSymbol(state: DeckState, slot: SlotNo, symbolId: string): DeckResult {
  if (!isSlotNo(slot)) return { ok: false, reason: "Neplatný slot" };
  const def = symbolDef(symbolId);
  if (!def) return { ok: false, reason: "Neznámy symbol" };
  if (def.slot !== slot) return { ok: false, reason: "Symbol patrí do slotu " + def.slot };
  if (!state.owned[symbolId]) return { ok: false, reason: "Symbol nevlastníš" };
  const equipped = [...state.equipped];
  equipped[slot - 1] = symbolId;
  return { ok: true, state: { ...state, equipped }, creditCost: 0 };
}

/* ───────── Červené bodky (pozornosť): čisté pravidlá ───────── */

function equippedDef(state: DeckState, slot: SlotNo): SymbolDef {
  return symbolDef(state.equipped[slot - 1] ?? "") ?? symbolDef(SLOT_PAY_IDS[slot - 1]!)!;
}

/** Najvyšší tier, ktorý v slote už vlastníš (vybavená karta je vždy vlastnená, takže je to aspoň jej tier). */
export function bestOwnedTier(state: DeckState, slot: SlotNo): number {
  let best = equippedDef(state, slot).tierIndex;
  for (const def of symbolsForSlot(slot)) if (levelOf(state, def.id) > 0 && def.tierIndex > best) best = def.tierIndex;
  return best;
}

/**
 * Blueprint svieti červeno IBA keď je reálne použiteľný a nový: ešte ho nevlastníš, máš ho, stačí kredit
 * na odomknutie a jeho tier je prísne VYŠŠÍ než čokoľvek, čo v slote už vlastníš. Staré, nižšie aj rovnaké
 * tiery a duplicity vlastnených kariet nikdy nesvietia.
 */
export function blueprintAttention(state: DeckState, symbolId: string, credits: number): boolean {
  const def = symbolDef(symbolId);
  if (!def || levelOf(state, def.id) > 0) return false;
  if ((state.blueprints[def.id] ?? 0) < 1) return false;
  if (credits + 1e-9 < unlockCredits(def)) return false;
  return def.tierIndex > bestOwnedTier(state, def.slot);
}

/** Upgrade bodka: len VYBAVENÁ karta slotu a len keď sa dá reálne vylepšiť (nevybavené karty nikdy). */
export function upgradeAttention(state: DeckState, slot: SlotNo, credits: number): boolean {
  return canUpgradeSymbol(state, equippedDef(state, slot).id, credits);
}

export type SymbolPowerRelation = "equipped" | "stronger_now" | "potential" | "weaker";

export interface SymbolPowerComparison {
  symbolId: string;
  equippedId: string;
  owned: boolean;
  relation: SymbolPowerRelation;
  /** Sila aktuálne nasadeného symbolu. */
  equippedPower: number;
  /** Aktuálna sila kandidáta (pri neodomknutom = sila na Lv 1 Base). */
  currentPower: number;
  /** Rozdiel currentPower - equippedPower (> 0 ak je už teraz silnejší, <= 0 ak je aktuálny zatiaľ silnejší/rovnaký). */
  currentDelta: number;
  /** PRO stupeň použitý pre potenciál: aktuálny stupeň kandidáta, bez ďalších duplikátov. */
  potentialProRank: ProRank;
  /** Maximálna sila kandidáta po vylepšení na MAX_LEVEL pri potentialProRank. */
  potentialPower: number;
  /** Maximálna sila nasadeného symbolu na MAX_LEVEL pri jeho aktuálnom PRO stupni. */
  equippedPotential: number;
  /** Rozdiel potentialPower - equippedPower (o koľko vie kandidát predbehnúť aktuálnu silu nasadeného). */
  potentialGain: number;
  /** Dosiahnuteľná sila kandidáta za aktuálne zdroje (kredit + kontraband + dostupný PRO/Fortify, pri blueprinte po odomknutí). */
  affordablePower: number;
  /** Dosiahnuteľný level za aktuálne zdroje. */
  affordableLevel: number;
  /** Dosiahnuteľný PRO stupeň za aktuálne zdroje. */
  affordableProRank: ProRank;
  /** Či ho už za aktuálne zdroje vieš vylepšiť na silu prísne vyššiu než aktuálne nasadený symbol. */
  canSurpassWithCurrentResources: boolean;
  /** Sila kandidáta po dostupnom zvýšení levelu, na jeho aktuálnom PRO stupni (bez použitia duplikátov). */
  affordablePowerAtCurrentPro: number;
}

function simulateAffordableUpgrade(
  state: DeckState,
  def: SymbolDef,
  credits: number,
): { level: number; proRank: ProRank; power: number } {
  let remCredits = Math.max(0, Number.isFinite(credits) ? credits : 0);
  const parts: PartBag = { ...state.parts };
  let bpLeft = state.blueprints[def.id] ?? 0;
  let lvl = levelOf(state, def.id);
  let pr: ProRank = lvl > 0 ? proRankOf(state, def.id) : 0;

  if (lvl === 0) {
    const unlock = unlockCredits(def);
    if (bpLeft < 1 || remCredits + 1e-9 < unlock) {
      return { level: 1, proRank: 0, power: symbolDisplayPower(def, 1, 0) };
    }
    remCredits -= unlock;
    bpLeft -= 1;
    lvl = 1;
  }

  while (pr < MAX_PRO_RANK && bpLeft >= 1) {
    if (pr === 0 && winsOf(state, def.id) < proWinsRequired(def)) break;
    pr = (pr + 1) as ProRank;
    bpLeft -= 1;
  }

  while (lvl < MAX_LEVEL) {
    const cost = upgradeCost(def, lvl);
    if (remCredits + 1e-9 < cost.credits || !hasParts(parts, cost.parts)) break;
    remCredits -= cost.credits;
    for (const id of PART_IDS) parts[id] -= cost.parts[id];
    lvl += 1;
  }

  return { level: lvl, proRank: pr, power: symbolDisplayPower(def, lvl, pr) };
}

/**
 * Porovná silu symbolu (vlastneného aj neodomknutého) proti aktuálne nasadenému symbolu v jeho slote.
 * Presne rozlišuje:
 * - "stronger_now": neosadený symbol je už teraz prísne silnejší než aktuálne nasadený.
 * - "potential": aktuálny symbol je zatiaľ silnejší (alebo rovnaký), ale tento symbol ho na MAX_LEVEL pri svojom aktuálnom PRO stupni predbehne.
 * - "weaker": slabší teraz aj po max. vylepšení (žiadna zavádzajúca notifikácia o sile).
 */
export function compareSlotSymbol(
  state: DeckState,
  slot: SlotNo,
  symbolId: string,
  credits = 0,
): SymbolPowerComparison {
  const eq = equippedDef(state, slot);
  const eqLvl = levelOf(state, eq.id) || 1;
  const eqPr = proRankOf(state, eq.id);
  const equippedPower = symbolDisplayPower(eq, eqLvl, eqPr);
  const def = symbolDef(symbolId);
  if (!def || def.slot !== slot) {
    return {
      symbolId,
      equippedId: eq.id,
      owned: false,
      relation: "weaker",
      equippedPower,
      currentPower: 0,
      currentDelta: -equippedPower,
      potentialProRank: eqPr,
      potentialPower: 0,
      equippedPotential: symbolDisplayPower(eq, MAX_LEVEL, eqPr),
      potentialGain: -equippedPower,
      affordablePower: 0,
      affordableLevel: 1,
      affordableProRank: 0,
      canSurpassWithCurrentResources: false,
      affordablePowerAtCurrentPro: 0,
    };
  }
  const owned = levelOf(state, def.id) > 0;
  const curLvl = owned ? levelOf(state, def.id) : 1;
  const curPr: ProRank = owned ? proRankOf(state, def.id) : 0;
  const currentPower = symbolDisplayPower(def, curLvl, curPr);
  const currentDelta = currentPower - equippedPower;
  // ULT-233: potenciál iba z levelovania na aktuálnom stupni. Ďalšie duplikáty sa nepočítajú,
  // ani keď ich hráč už vlastní.
  const potentialProRank: ProRank = curPr;
  const potentialPower = symbolDisplayPower(def, MAX_LEVEL, potentialProRank);
  const equippedPotential = symbolDisplayPower(eq, MAX_LEVEL, eqPr);
  const potentialGain = potentialPower - equippedPower;
  const aff = simulateAffordableUpgrade(state, def, credits);
  const canSurpassWithCurrentResources = aff.power > equippedPower;

  let relation: SymbolPowerRelation;
  if (def.id === eq.id) {
    relation = "equipped";
  } else if (currentPower > equippedPower) {
    relation = "stronger_now";
  } else if (potentialPower > equippedPower) {
    relation = "potential";
  } else {
    relation = "weaker";
  }

  return {
    symbolId: def.id,
    equippedId: eq.id,
    owned,
    relation,
    equippedPower,
    currentPower,
    currentDelta,
    potentialProRank,
    potentialPower,
    equippedPotential,
    potentialGain,
    affordablePower: aff.power,
    affordableLevel: aff.level,
    affordableProRank: aff.proRank,
    canSurpassWithCurrentResources,
    affordablePowerAtCurrentPro: symbolDisplayPower(def, aff.level, curPr),
  };
}

/** Vlastnené nevybavené karty slotu, ktoré sú prísne silnejšie než vybavená už teraz (výmena sa oplatí hneď). */
export function swapAttentionIds(state: DeckState, slot: SlotNo): string[] {
  const eq = equippedDef(state, slot);
  return symbolsForSlot(slot)
    .filter((d) => d.id !== eq.id && levelOf(state, d.id) > 0 && compareSlotSymbol(state, slot, d.id, 0).relation === "stronger_now")
    .map((d) => d.id);
}

/**
 * Vlastnené nevybavené karty slotu, pri ktorých je aktuálne nasadený symbol zatiaľ silnejší (alebo rovnaký),
 * ale vylepšovaním majú prísne vyšší potenciál predbehnúť aktuálne nasadený symbol.
 */
export function potentialAttentionIds(state: DeckState, slot: SlotNo): string[] {
  const eq = equippedDef(state, slot);
  return symbolsForSlot(slot)
    .filter((d) => d.id !== eq.id && levelOf(state, d.id) > 0 && compareSlotSymbol(state, slot, d.id, 0).relation === "potential")
    .map((d) => d.id);
}

/**
 * ULT-138: Zbierka symbolov (zoznam „Vymeniť v slote N“ v detaile slotu).
 * Symbol s vyšším potenciálom (ULT-85 relation "potential": vlastnený, neosadený, aktuálne nasadený je zatiaľ
 * silnejší alebo rovnaký, ale po vylepšení ho vie predbehnúť), ktorý hráč môže práve teraz vylepšiť o level,
 * lebo má dostatok kontrabandu na skutočnú cenu ďalšieho levelu (upgradeCost) a dosť kreditu naň.
 * MAX level, chýbajúci kontraband alebo málo kreditu → žiadna značka. Zlúčenie na PRO nie je vylepšenie za kontraband.
 */
export function collectionPotentialUpgradeReady(state: DeckState, slot: SlotNo, symbolId: string, credits: number): boolean {
  const def = symbolDef(symbolId);
  if (!def || def.slot !== slot) return false;
  if (def.id === equippedDef(state, slot).id) return false;
  if (levelOf(state, def.id) < 1) return false;
  if (compareSlotSymbol(state, slot, def.id, credits).relation !== "potential") return false;
  return canUpgradeSymbol(state, def.id, credits);
}

/** ID symbolov v zbierke slotu, ktoré dostanú značku „dá sa vylepšiť“ (pozri collectionPotentialUpgradeReady). */
export function collectionPotentialUpgradeIds(state: DeckState, slot: SlotNo, credits: number): string[] {
  return symbolsForSlot(slot)
    .filter((d) => collectionPotentialUpgradeReady(state, slot, d.id, credits))
    .map((d) => d.id);
}

export interface SlotAttention {
  upgrade: number;
  swap: number;
  potential: number;
  blueprint: number;
  total: number;
}

/** muteUpgrades = hráč si vypol bodky upgradu („nechcem upgrade“): upgrade sa nepočíta nikde. */
export function slotAttention(state: DeckState, slot: SlotNo, credits: number, muteUpgrades = false): SlotAttention {
  const upgrade = !muteUpgrades && upgradeAttention(state, slot, credits) ? 1 : 0;
  const swap = swapAttentionIds(state, slot).length;
  const potential = potentialAttentionIds(state, slot).length;
  const blueprint = symbolsForSlot(slot).filter((d) => blueprintAttention(state, d.id, credits)).length;
  return { upgrade, swap, potential, blueprint, total: upgrade + swap + potential + blueprint };
}

export interface DeckAttention {
  /** Spodná lišta + karta Zostava. */
  total: number;
  /** Karta Dieliky: pripravené upgrady vybavených kariet. */
  upgrades: number;
  /** Karta Blueprinty: nové, vyššie, odomknuteľné blueprinty. */
  blueprints: number;
  /** Vlastnené nevybavené karty silnejšie už teraz. */
  swaps: number;
  /** Vlastnené nevybavené karty zatiaľ slabšie, ale s vyšším potenciálom po vylepšení. */
  potentials: number;
  bySlot: Record<SlotNo, SlotAttention>;
}

export function deckAttention(state: DeckState, credits: number, muteUpgrades = false): DeckAttention {
  const bySlot = {} as Record<SlotNo, SlotAttention>;
  let upgrades = 0;
  let blueprints = 0;
  let swaps = 0;
  let potentials = 0;
  for (const s of SLOTS) {
    const a = slotAttention(state, s, credits, muteUpgrades);
    bySlot[s] = a;
    upgrades += a.upgrade;
    blueprints += a.blueprint;
    swaps += a.swap;
    potentials += a.potential;
  }
  return { total: upgrades + blueprints + swaps + potentials, upgrades, blueprints, swaps, potentials, bySlot };
}

/** Červený badge slotu (pozri slotAttention). */
export function slotBadgeCount(state: DeckState, slot: SlotNo, credits: number, muteUpgrades = false): number {
  return slotAttention(state, slot, credits, muteUpgrades).total;
}

export function deckBadgeCount(state: DeckState, credits: number, muteUpgrades = false): number {
  return deckAttention(state, credits, muteUpgrades).total;
}

/* ───────── Výplata symbolu pri stávke aktívneho Tieru ───────── */

export interface TierPayRow {
  /** 8 / 10 / 12 symbolov. */
  count: 8 | 10 | 12;
  label: "8–9" | "10–11" | "12+";
  /** Násobok stávky presne ako v engine.ts (základ × násobič karty). */
  x: number;
  /** Výplata v € pri stávke tieru (rovnako zaokrúhlená ako výhra v hre). */
  eur: number;
}
export interface SymbolTierPayouts {
  bet: number;
  mult: number;
  rows: [TierPayRow, TierPayRow, TierPayRow];
  min: number;
  max: number;
}

/** Presne ako engine.ts: payX = základ × násobič (zaokrúhlené na 4 desatinné), výhra = payX × stávka (na 2 desatinné). */
export function symbolTierPayouts(def: SymbolDef, level: number, tierBet: number, proRank: ProRank = 0): SymbolTierPayouts {
  const sym = paySymbol(def.payId);
  const mult = symbolPayMult(def, level, proRank);
  const bet = Math.max(0, Number.isFinite(tierBet) ? tierBet : 0);
  const mk = (count: 8 | 10 | 12, label: TierPayRow["label"]): TierPayRow => {
    const base = payForCount(sym.pays, count);
    const x = mult === 1 ? base : Math.round(base * mult * 10000) / 10000;
    return { count, label, x, eur: +(x * bet).toFixed(2) };
  };
  const rows: [TierPayRow, TierPayRow, TierPayRow] = [mk(8, "8–9"), mk(10, "10–11"), mk(12, "12+")];
  return { bet, mult, rows, min: rows[0].eur, max: rows[2].eur };
}

/** Kompaktný zápis € pre malé dlaždice: 0,25 · 12,5 · 4 800 · 12,5 tis. · 1,2 mil. */
export function formatPayCompact(n: number): string {
  const v = Math.max(0, n);
  const trim = (x: number, d: number) => x.toFixed(d).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "").replace(".", ",");
  if (v >= 1e6) return trim(v / 1e6, 1) + " mil.";
  if (v >= 1e5) return trim(v / 1e3, 0) + " tis.";
  if (v >= 1e4) return trim(v / 1e3, 1) + " tis.";
  if (v >= 1000) return Math.round(v).toLocaleString("sk-SK");
  return trim(v, v >= 10 ? 1 : 2) || "0";
}
export function formatPayRange(p: SymbolTierPayouts): string {
  return formatPayCompact(p.min) + "–" + formatPayCompact(p.max) + " €";
}

/* ───────── Názvy a art symbolov podľa vybavenej karty (placeholder → aktuálny symbol) ───────── */

/** Názov vybavenej karty v slote pay symbolu; pôvodný KREDIT názov, ak je vybavená štartovacia karta. */
export function equippedSymbolName(state: DeckState, payId: PayId): string {
  const i = SLOT_PAY_IDS.indexOf(payId);
  return i < 0 ? paySymbol(payId).name : equippedDef(state, (i + 1) as SlotNo).name;
}
/** Art vybavenej karty pre daný level (štádiá), inak pôvodný art symbolu automatu. */
export function equippedSymbolArt(state: DeckState, payId: PayId): string {
  const i = SLOT_PAY_IDS.indexOf(payId);
  if (i < 0) return paySymbol(payId).src;
  const def = equippedDef(state, (i + 1) as SlotNo);
  return def.tierIndex > 0 ? symbolArt(def, levelOf(state, def.id) || 1) : paySymbol(payId).src;
}
/** Text s pôvodnými názvami symbolov → názvy kariet vybavených v danom stave (šablóna pre tikety, hlášky, tabuľky). */
export function resolveSymbolLabel(state: DeckState, text: string): string {
  return resolveSymbolText(text, deckPayNames(state));
}
/** Mapa pay symbol → názov vybavenej karty (pre symbols.ts setDeckPayNames). */
export function deckPayNames(state: DeckState): Record<PayId, string> {
  const out = {} as Record<PayId, string>;
  for (const id of SLOT_PAY_IDS) out[id] = equippedSymbolName(state, id);
  return out;
}

/* ───────────────────────── Liekové balíčky DR. MAX BET (Predpisy) ───────────────────────── */

export interface MedicineMeta {
  slug: string;
  medicine: string;
  strengthLabel: string;
  rxRequired: boolean;
  accent: string;
  pearlColor: string;
  pearlTint: string;
  humorLine: string;
  humorSub: string;
}

/** 9 liekov zoradených od voľnopredajného základu po narkotikum na prísny predpis (1..9 = tiery). */
export const MEDICINE_LADDER: readonly MedicineMeta[] = [
  {
    slug: "paralen",
    medicine: "Paralen 500",
    strengthLabel: "Voľnopredajný · 500 mg",
    rxRequired: false,
    accent: "#38bdf8",
    pearlColor: "#bae6fd",
    pearlTint: "rgba(56, 189, 248, 0.34)",
    humorLine: "Dávkovanie: 2 tbl. po každej nule na valcoch.",
    humorSub: "Nepomáha na exekúciu ani prázdnu peňaženku.",
  },
  {
    slug: "panadol",
    medicine: "Panadol Extra Rapide",
    strengthLabel: "Šumivý · 500/65 mg",
    rxRequired: false,
    accent: "#ef4444",
    pearlColor: "#fecaca",
    pearlTint: "rgba(239, 68, 68, 0.34)",
    humorLine: "Rýchlejší nástup účinku než tvoj výplatný deň.",
    humorSub: "Kofeín na nočné točenie bez spánku.",
  },
  {
    slug: "nalgesin",
    medicine: "Nalgesin S 275",
    strengthLabel: "Proti bolesti · 275 mg",
    rxRequired: false,
    accent: "#3b82f6",
    pearlColor: "#bfdbfe",
    pearlTint: "rgba(59, 130, 246, 0.36)",
    humorLine: "Tlmí bolesť z 19 dead spinov za sebou.",
    humorSub: "Pri pretrvávajúcej chudobe navštív vedúcka.",
  },
  {
    slug: "jebalgin",
    medicine: "JEBALGIN 400",
    strengthLabel: "Modrý pruh · 48 tbl.",
    rxRequired: false,
    accent: "#d946ef",
    pearlColor: "#f5d0fe",
    pearlTint: "rgba(217, 70, 239, 0.44)",
    humorLine: "Originál z temnej lekárne. 400 mg pravdy.",
    humorSub: "Tlmí bolesť hlavy, zubov aj životných volieb.",
  },
  {
    slug: "flector",
    medicine: "Flector Rapid 50",
    strengthLabel: "Na predpis · Granulát 50 mg",
    rxRequired: true,
    accent: "#f97316",
    pearlColor: "#fed7aa",
    pearlTint: "rgba(249, 115, 22, 0.36)",
    humorLine: "Rozpustiť v slzách z nezaplatenej faktúry.",
    humorSub: "Vypiť na ex pred ďalším vkladom.",
  },
  {
    slug: "novalgin",
    medicine: "Novalgin 500",
    strengthLabel: "Na predpis · Injekčný roztok",
    rxRequired: true,
    accent: "#22c55e",
    pearlColor: "#bbf7d0",
    pearlTint: "rgba(34, 197, 94, 0.36)",
    humorLine: "Injekčný roztok pre tvrdé povahy.",
    humorSub: "Aplikovať, keď 4KA TV bonus vyplatí 4×.",
  },
  {
    slug: "novocaine",
    medicine: "Novocaine 0,4%",
    strengthLabel: "Na predpis · Anestetikum",
    rxRequired: true,
    accent: "#eab308",
    pearlColor: "#fef08a",
    pearlTint: "rgba(234, 179, 8, 0.38)",
    humorLine: "Znecitliví svedomie aj kreditnú kartu.",
    humorSub: "Neúčinkuje na zrak daňového úradu.",
  },
  {
    slug: "lexaurin",
    medicine: "Lexaurin 1,5 mg",
    strengthLabel: "Na predpis · Bromazepam",
    rxRequired: true,
    accent: "#ec4899",
    pearlColor: "#fbcfe8",
    pearlTint: "rgba(236, 72, 153, 0.40)",
    humorLine: "Na nervy zo slabého signálu a 39 núl.",
    humorSub: "Neužívať pred podpisom zmluvy s operátorom.",
  },
  {
    slug: "morfium",
    medicine: "Morfium 5 mg/10 ml",
    strengthLabel: "Prísny opiát · IV/Epidural",
    rxRequired: true,
    accent: "#d97706",
    pearlColor: "#fde68a",
    pearlTint: "rgba(217, 119, 6, 0.46)",
    humorLine: "Len na prísny predpis. Silný kaliber.",
    humorSub: "Necítiš mráz, dlhy ani stávku 16 000 €.",
  },
] as const;

export interface PackDef extends MedicineMeta {
  id: string;
  tierIndex: number;
  name: string;
  packSrc: string;
  price: number;
  parts: number;
  blueprintChance: number;
}

/** Priama kúpa z regálu je zámerne ~2,5× drahšia; RNG výdaj na predpis stojí vždy 1 Predpis. */
export const RX_RANDOM_PRICE = 1;
/** Ceny priamej kúpy; Tier 5–9 (na predpis) sa priamo kúpiť nedá, len cez RNG výdaj. */
const PACK_PRICES = [3, 5, 8, 13, 20, 30, 45, 65, 100] as const;

/** 9 liekových balíčkov, jeden na tier. Kúpiť sa dá balíček do svojho Tieru automatu za Predpisy. */
export const DECK_PACKS: readonly PackDef[] = DECK_TIERS.map((t) => {
  const med = MEDICINE_LADDER[t.index]!;
  return {
    id: "pack-" + t.id,
    tierIndex: t.index,
    name: med.medicine,
    packSrc: "/deck/packs/pack-" + med.slug + ".webp",
    price: PACK_PRICES[t.index] ?? 40,
    parts: 4 + 2 * t.index,
    blueprintChance: round(0.2 + 0.04 * t.index, 2),
    ...med,
  };
});

/** Odomknuté voľnopredajné liekové balíčky v DR. MAX BET pre daný tier hráča (nikdy nie zamknuté ani Rx-only). */
export function unlockedShelfPacks(tierIndex: number): PackDef[] {
  const maxTier = Math.max(0, Math.floor(Number.isFinite(tierIndex) ? tierIndex : 0));
  return DECK_PACKS.filter((p) => !p.rxRequired && p.tierIndex <= maxTier);
}

export interface PackLoot {
  parts: PartBag;
  blueprint: string | null;
}

/**
 * Blueprint z balíčka: tier balíčka (KREDIT balíček dáva SLOBODA), najviac najvyšší tier s kartami.
 * Ak v tom tieri žiadna karta nie je, berie najbližší nižší tier s kartami (nikdy prázdny výsledok).
 */
export interface TierDropEntry {
  tierIndex: number;
  weight: number;
  /** Zaokrúhlená šanca 0..100 %. */
  pct: number;
}

/**
 * WWE SuperCard pod-tier drop tabuľka (Tier → Tier+ → Tier++).
 * - Každé '+' zvyšuje šancu na vlastný tier aj na vyšší tier (N+1).
 * - Opravuje bug v najvyšších tieroch (DUO, 5G, NEKONEČNO, 4-FTTB), kde doteraz všetko padalo na jedinú DUO kartu:
 *   ak má najvyšší tier < 3 karty alebo 0 kariet, váhy sa rozdelia medzi najvyššie osadené tiery (DUO ako vzácny chase + OPTIKA + 4KA TV).
 */
export function packTierDropTable(packTierIndex: number, subTier: SubTier = 0): TierDropEntry[] {
  // ULT-86 + ULT-72 WWE SuperCard: balíky ťahajú aj základné (tier 0 / KREDIT) symboly pre PRO/ULTRA verzie,
  // jadro váhy ostáva vlastný + susedný tier (+ chase vyšší), nižší chvost plynule klesá až po KREDIT (base).
  const populated = Array.from(new Set(DECK_SYMBOLS.filter((s) => s.tierIndex >= 0).map((s) => s.tierIndex))).sort((a, b) => a - b);
  if (!populated.length) return [];
  const st = subTier === 2 ? 2 : subTier === 1 ? 1 : 0;
  const maxPop = populated[populated.length - 1]!;
  const minPop = populated[0]!;
  const want = Math.max(1, Math.floor(Number.isFinite(packTierIndex) ? packTierIndex : 1));
  const top = want >= maxPop && countIn(maxPop) < 3;
  // Vrch (DUO a vyššie balíky): vlastný = najvyšší plný tier, DUO je chase.
  const own = top ? Math.max(minPop, maxPop - 1) : Math.min(want, maxPop);
  const next = top ? maxPop : own + 1;
  const has = (ti: number) => countIn(ti) > 0;
  // ULT-91: každý nižší tier má prísne vyššiu šancu než vlastný tier balíčka (čím nižší, tým častejší).
  const ownTi = has(own) ? own : populated.filter((t) => t <= own).pop() ?? minPop;
  const lower = populated.filter((ti) => ti < ownTi);
  const n = lower.length;
  const nextF = [0.3, 0.4, 0.5][st]!;
  const weights = new Map<number, number>();
  weights.set(ownTi, [1, 1.08, 1.16][st]!);
  for (const ti of lower) weights.set(ti, 1.25 + 0.1 * (ownTi - ti) + 0.02 * n);
  if (has(next) && next > ownTi) weights.set(next, nextF);
  const total = Array.from(weights.values()).reduce((a, b) => a + b, 0) || 1;
  return Array.from(weights.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([tierIndex, w]) => ({ tierIndex, weight: w / total, pct: round((w / total) * 100, 1) }));
}

function countIn(ti: number): number {
  return DECK_SYMBOLS.filter((s) => s.tierIndex === ti).length;
}

/**
 * Všetky karty dostupné z daného balíčka (vrátane viacerých tierov pri top balíčkoch — nikdy pád na jedinú DUO kartu).
 */
export function packBlueprintPool(packTierIndex: number, subTier: SubTier = 0): SymbolDef[] {
  const table = packTierDropTable(packTierIndex, subTier);
  const tiers = new Set(table.map((e) => e.tierIndex));
  return DECK_SYMBOLS.filter((s) => tiers.has(s.tierIndex) && droppable(s));
}

/** Admin môže symbol vyradiť z balíčkov. Vlastnené kusy, slot, tier aj ID ostávajú; v tieri musí ostať aspoň jeden. */
export function droppable(s: SymbolDef): boolean {
  return !cfgHidden(s.id) || !DECK_SYMBOLS.some((o) => o.tierIndex === s.tierIndex && !cfgHidden(o.id));
}

export function rollPackBlueprint(packTierIndex: number, rng: () => number, subTier: SubTier = 0): string | null {
  const table = packTierDropTable(packTierIndex, subTier);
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
  const pool = DECK_SYMBOLS.filter((s) => s.tierIndex === chosenTier && droppable(s));
  if (!pool.length) return null;
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))]?.id ?? null;
}

/**
 * Jackpoty dávajú okrem peňazí aj liekový balíček (29. 12. 2026):
 * najväčší (4-FTTB / stat) Morfium, druhý (kraj) Lexaurin, tretí (okres) Novocaine, najmenší (ulica) Novalgin.
 * Kľúče sú TierId z jackpot.ts (tu bez importu, aby nevznikol cyklus).
 */
export const JACKPOT_PACK_SLUGS = { stat: "morfium", kraj: "lexaurin", okres: "novocaine", ulica: "novalgin" } as const;
export type JackpotPotId = keyof typeof JACKPOT_PACK_SLUGS;

export function jackpotPack(id: JackpotPotId): PackDef {
  const slug = JACKPOT_PACK_SLUGS[id];
  return DECK_PACKS.find((p) => p.slug === slug) ?? DECK_PACKS[DECK_PACKS.length - 1]!;
}

/** Otvorí jackpotový balíček zadarmo (rovnaký obsah ako ten istý balíček z regálu / RNG výdaja). */
export function grantJackpotPack(state: DeckState, id: JackpotPotId, rng: () => number): { state: DeckState; pack: PackDef; loot: PackLoot } {
  return grantFreePack(state, jackpotPack(id).tierIndex, rng);
}

/** Otvorí balíček daného tieru zadarmo (napr. odmena zo Zlatej Kontroly). */
export function grantFreePack(
  state: DeckState,
  tierIndex: number,
  rng: () => number,
): { state: DeckState; pack: PackDef; loot: PackLoot } {
  const idx = Math.min(DECK_PACKS.length - 1, clampPlannedTierIndex(tierIndex));
  const pack = DECK_PACKS[idx]!;
  const gained = emptyParts();
  for (let i = 0; i < pack.parts; i++) gained[rollTicketPart(rng)] += 1;
  let blueprint: string | null = null;
  if (rng() < pack.blueprintChance) {
    blueprint = rollPackBlueprint(pack.tierIndex, rng);
  }
  const parts = { ...state.parts };
  for (const id of PART_IDS) parts[id] += gained[id];
  const blueprints = { ...state.blueprints };
  if (blueprint) blueprints[blueprint] = (blueprints[blueprint] ?? 0) + 1;
  return {
    state: { ...state, parts, blueprints },
    pack,
    loot: { parts: gained, blueprint },
  };
}

export function openPack(state: DeckState, packId: string, rng: () => number): DeckResult<{ loot: PackLoot }> {
  const pack = DECK_PACKS.find((p) => p.id === packId);
  if (!pack) return { ok: false, reason: "Neznámy balíček" };
  if (pack.rxRequired) return { ok: false, reason: "Iba na predpis – len RNG výdaj u lekárnika" };
  if (pack.tierIndex > deckTier(state).tier.index) return { ok: false, reason: "Balíček je nad tvojím tierom" };
  if (state.tokens < pack.price) return { ok: false, reason: "Málo Predpisov" };
  const gained = emptyParts();
  for (let i = 0; i < pack.parts; i++) gained[rollTicketPart(rng)] += 1;
  let blueprint: string | null = null;
  if (rng() < pack.blueprintChance) {
    blueprint = rollPackBlueprint(pack.tierIndex, rng);
  }
  const parts = { ...state.parts };
  for (const id of PART_IDS) parts[id] += gained[id];
  const blueprints = { ...state.blueprints };
  if (blueprint) blueprints[blueprint] = (blueprints[blueprint] ?? 0) + 1;
  return {
    ok: true,
    state: { ...state, tokens: state.tokens - pack.price, parts, blueprints },
    creditCost: 0,
    loot: { parts: gained, blueprint },
  };
}


/** Výdaj na 1 Predpis v DR. MAX BET: hráč predloží 1 Predpis a lekárnik vytiahne RNG liekový balík z regálu. */
export function openRandomRxPack(state: DeckState, rng: () => number): DeckResult<{ pack: PackDef; loot: PackLoot }> {
  if (state.tokens < RX_RANDOM_PRICE) return { ok: false, reason: "Málo Predpisov" };
  const rolled = rollRxPackInto(state, rng);
  return {
    ok: true,
    state: { ...rolled.state, tokens: state.tokens - RX_RANDOM_PRICE },
    creditCost: 0,
    pack: rolled.pack,
    loot: rolled.loot,
  };
}

/**
 * Rovnaký RNG liekový balíček ako openRandomRxPack (rxRandomPackTable tieru hráča, rovnaký počet dielikov
 * a šanca na blueprint), ale zadarmo: Predpisy sa neminú. Odmena víťaza VERSUS.
 */
export function rollFreeRxPack(state: DeckState, rng: () => number): { state: DeckState; pack: PackDef; loot: PackLoot } {
  return rollRxPackInto(state, rng);
}

function rollRxPackInto(state: DeckState, rng: () => number): { state: DeckState; pack: PackDef; loot: PackLoot } {
  const tierNow = deckTier(state);
  const table = rxRandomPackTable(tierNow.tier.index, tierNow.subTier);
  let r = Math.min(Math.max(rng(), 0), 0.999999999);
  let picked = table[0]!.pack;
  for (const e of table) {
    r -= e.weight;
    if (r < 0) {
      picked = e.pack;
      break;
    }
  }
  const gained = emptyParts();
  const partCount = picked.tierIndex >= 4 ? 5 : 4;
  for (let i = 0; i < partCount; i++) gained[rollTicketPart(rng)] += 1;
  const blueprint = rng() < picked.blueprintChance ? rollPackBlueprint(picked.tierIndex, rng) : null;
  const parts = { ...state.parts };
  for (const id of PART_IDS) parts[id] += gained[id];
  const blueprints = { ...state.blueprints };
  if (blueprint) blueprints[blueprint] = (blueprints[blueprint] ?? 0) + 1;
  return {
    state: { ...state, parts, blueprints },
    pack: picked,
    loot: { parts: gained, blueprint },
  };
}

/* ───────────────────────── Detail balíčka (šance zo živých drop funkcií) ───────────────────────── */

export interface RxPackOdds {
  pack: PackDef;
  weight: number;
  /** Zaokrúhlená šanca 0..100 %. */
  pct: number;
}

/**
 * ULT-185: posun šancí balíčkov s tierom hráča.
 * Váha balíčka i (0 = Paralen) je exp(k × i), kde sklon k plynule rastie s postupom hráča
 * p = tier + pod-tier/3: k = RX_PACK_TILT_BASE + (RX_PACK_TILT_TOP − RX_PACK_TILT_BASE) × p / 8.
 * Na KREDITE je k = ln 0,38, teda pôvodná krivka 0,38^i (nízke balíčky najčastejšie).
 * Strop tierov je pripravený na 24 tierov: krivka sa nezastaví na 4-FTTB ani 4-FTTB++, pokračuje
 * rovnakým sklonom a svoj strop dosiahne až na tier 24++ (p = 23 + 2/3). Tiery 1–9 (okrem 4-FTTB+ a ++)
 * majú presne schválené hodnoty; 4-FTTB+ a ++ sa už nezastavia na hodnote 4-FTTB.
 */
export const RX_PACK_TILT_BASE = Math.log(0.38);
export const RX_PACK_TILT_TOP = 0.45;
/** Postup, pri ktorom krivka dosiahne strop: tier 24++ = index 23 + 2/3. */
export const RX_PACK_TILT_CAP_PROGRESS = GAME_TIER_MAX - 1 + 2 / 3;

export function rxPackTilt(maxTierIndex: number, subTier: SubTier = 0): number {
  const max = clampPlannedTierIndex(maxTierIndex);
  const st = subTier === 2 ? 2 : subTier === 1 ? 1 : 0;
  const p = Math.min(RX_PACK_TILT_CAP_PROGRESS, max + st / 3);
  return RX_PACK_TILT_BASE + (RX_PACK_TILT_TOP - RX_PACK_TILT_BASE) * (p / 8);
}

/** Šanca na konkrétny balíček pri RNG výdaji na 1 Predpis (balíčky Tier 1..maxTier+1, posun podľa tieru a pod-tieru hráča). */
export function rxRandomPackTable(maxTierIndex: number, subTier: SubTier = 0): RxPackOdds[] {
  // Hráč nad 4-FTTB (tier 10–24) má odomknuté všetky dnešné balíčky; sklon sa ďalej posúva.
  const max = Math.min(DECK_PACKS.length - 1, clampPlannedTierIndex(maxTierIndex));
  const unlocked = DECK_PACKS.slice(0, max + 1);
  const k = rxPackTilt(maxTierIndex, subTier);
  const raw = unlocked.map((_, i) => Math.exp(k * i));
  const total = raw.reduce((a, b) => a + b, 0) || 1;
  return unlocked.map((pack, i) => ({ pack, weight: raw[i]! / total, pct: round((raw[i]! / total) * 100, 1) }));
}

/** Počet kontrabandu pri RNG výdaji (vlastné pravidlo openRandomRxPack). */
export function rxPackPartCount(pack: PackDef): number {
  return pack.tierIndex >= 4 ? 5 : 4;
}

export interface PackDetailTier {
  tierIndex: number;
  name: string;
  color: string;
  ink: string;
  /** Šanca na tier, keď padne karta (0..100 %). */
  pct: number;
  /** Absolútna šanca na kartu daného tieru v jednom balíčku (0..100 %). */
  absPct: number;
  cards: number;
}

export interface PackDetailInfo {
  pack: PackDef;
  blueprintPct: number;
  tiers: PackDetailTier[];
  hasBase: boolean;
}

/** Detail balíčka priamo z packTierDropTable (tie isté váhy, ktoré používa openPack / rollPackBlueprint). */
export function packDetailInfo(pack: PackDef, subTier: SubTier = 0): PackDetailInfo {
  const table = packTierDropTable(pack.tierIndex, subTier);
  const tiers = table.map((e) => {
    const t = DECK_TIERS[e.tierIndex]!;
    return {
      tierIndex: e.tierIndex,
      name: t.name,
      color: t.color,
      ink: t.ink,
      pct: e.pct,
      absPct: round(e.weight * pack.blueprintChance * 100, 1),
      cards: DECK_SYMBOLS.filter((s) => s.tierIndex === e.tierIndex && droppable(s)).length,
    };
  });
  return { pack, blueprintPct: round(pack.blueprintChance * 100, 1), tiers, hasBase: tiers.some((t) => t.tierIndex === 0) };
}

/* ───────────────────────── Odhalenie balíčka (animácia) ───────────────────────── */

export type RevealItem =
  | { kind: "part"; id: PartId; n: number }
  | { kind: "blueprint"; id: string; duplicate: boolean; unlockStage?: ProRank }
  /** ULT-185: manažér (support postava) vytiahnutý z balíčka. */
  | { kind: "manager"; id: string; duplicate: boolean };

/** Dieliky v poradí PART_IDS (od najčastejšieho po najvzácnejší), nulové vynechá. */
export function bagEntries(bag: PartBag): { id: PartId; n: number }[] {
  return PART_IDS.filter((id) => bag[id] > 0).map((id) => ({ id, n: bag[id] }));
}

/**
 * Poradie odhaľovania balíčka: dieliky od najčastejšieho po najvzácnejší, blueprint vždy posledný.
 * `owned` je stav PRED otvorením: blueprint na kartu, ktorú už vlastníš, je duplicita (premení sa na dieliky).
 */
export function packRevealItems(
  loot: PackLoot,
  owned: DeckState["owned"],
  priorBlueprints?: DeckState["blueprints"],
): RevealItem[] {
  const items: RevealItem[] = bagEntries(loot.parts).map((e) => ({ kind: "part", id: e.id, n: e.n }));
  if (loot.blueprint) {
    const duplicate = !!owned[loot.blueprint];
    const target = duplicate ? duplicateUnlockTarget(owned, loot.blueprint, priorBlueprints?.[loot.blueprint] ?? 0) : null;
    items.push(
      target
        ? { kind: "blueprint", id: loot.blueprint, duplicate: true, unlockStage: target.nextRank }
        : { kind: "blueprint", id: loot.blueprint, duplicate },
    );
  }
  return items;
}

/* ═════════════════════════ TIER REMAKE (2026-12-13): stávky, výplaty, dropy, exekúcia ═════════════════════════ */

/** Tier id → id RP ligy pre staré perky (ante, buy, 4KA TV točenia…). 4-FTTB používa perky NEKONEČNA. */
export function perkRankOfTier(tierId: string): string {
  return tierId === "fttb4" ? "nekonecno" : tierId;
}

/** Strop stávky = stávka aktívneho Tieru (KREDIT 1 € … 4-FTTB 16 000 €). */
export function tierMaxBet(state: DeckState): number {
  return deckTier(state).tier.bet;
}

/** Index najvyššej povolenej stávky v rebríčku (bets = BETS zo symbols.ts). */
export function maxBetIndexFor(bets: readonly number[], tierBet: number): number {
  let idx = 0;
  bets.forEach((b, i) => {
    if (b <= tierBet + 1e-9) idx = i;
  });
  return idx;
}

/** Násobič výplaty každého symbolu valcov podľa vybavenej karty v jeho slote (tier + level + PRO stupeň). */
export function deckPayBoost(state: DeckState): Record<PayId, number> {
  const out = {} as Record<PayId, number>;
  equippedDefs(state).forEach((def) => {
    out[def.payId] = symbolPayMult(def, levelOf(state, def.id) || 1, proRankOf(state, def.id));
  });
  return out;
}

/** Art vybavených kariet vyššieho tieru (KREDIT karty nevracajú nič → pôvodný art automatu). */
export function deckReelArt(state: DeckState): Partial<Record<PayId, string>> {
  const out: Partial<Record<PayId, string>> = {};
  equippedDefs(state).forEach((def) => {
    if (def.tierIndex > 0) out[def.payId] = symbolArt(def, levelOf(state, def.id) || 1);
  });
  return out;
}

/* ───────── Dropy z hrania ───────── */

/** katv = 4KA TV Kontraband nosič (plechovka, src/lib/slot/kontra-can.ts). */
export type DropSource = "ticket" | "kontrola" | "koleso" | "zbox" | "zvratene" | "zasah" | "katv";

export interface DeckDrop {
  source: DropSource;
  parts: PartBag;
  tokens: number;
}

/** Pravidlá dropov: garantovaný dielik zdroja (null = tiket, váhy 40/26/15/11/5/3), šanca na 2. kus, šanca na token. */
export const DROP_RULES: Readonly<Record<DropSource, { part: PartId | null; extraChance: number; tokenChance: number }>> = {
  ticket: { part: null, extraChance: 0.25, tokenChance: 0.18 },
  kontrola: { part: "paas", extraChance: 0.5, tokenChance: 0.25 },
  koleso: { part: "pokuta", extraChance: 0.5, tokenChance: 0.25 },
  zbox: { part: "zlaty_rj45", extraChance: 0.4, tokenChance: 0.3 },
  zasah: { part: "pervitin", extraChance: 0.35, tokenChance: 1 },
  /** 4KA TV nosič: 1 kus podľa tiketových váh, bez 2. kusu a bez Jebalginu (reálne sa zbiera cez collectKontra). */
  katv: { part: null, extraChance: 0, tokenChance: 0 },
  /** Zvrátené karty: 1 kus podľa tiketových váh, konzervatívne (bez 2. kusu navyše, nízka šanca na token). */
  zvratene: { part: null, extraChance: 0.2, tokenChance: 0.12 },
};

/** tokenOverride: pevný počet Predpisov namiesto hodu tokenChance (Zásah: úspešný 2, unikol si 1, chytili ťa 0). */
export function rollDrop(source: DropSource, rng: () => number, extraChanceBonus = 0, tokenOverride?: number): DeckDrop {
  const rule = DROP_RULES[source];
  const parts = emptyParts();
  const pick = () => rule.part ?? rollTicketPart(rng);
  parts[pick()] += 1;
  const extraChance = Math.min(1, rule.extraChance + Math.max(0, extraChanceBonus));
  if (rng() < extraChance) parts[pick()] += 1;
  const tokens =
    tokenOverride != null ? Math.max(0, Math.floor(tokenOverride)) : rule.tokenChance >= 1 || rng() < rule.tokenChance ? 1 : 0;
  return { source, parts, tokens };
}

export function applyDrop(state: DeckState, drop: Pick<DeckDrop, "parts" | "tokens">): DeckState {
  const parts = { ...state.parts };
  for (const id of PART_IDS) parts[id] = Math.min(1_000_000, parts[id] + Math.max(0, Math.floor(drop.parts[id] ?? 0)));
  return { ...state, parts, tokens: Math.min(1_000_000, state.tokens + Math.max(0, Math.floor(drop.tokens))) };
}

export interface KontraDropSummary {
  parts: PartBag;
  tokens: number;
  label: string;
}

export function emptyKontraDrop(): { parts: PartBag; tokens: number } {
  return { parts: emptyParts(), tokens: 0 };
}

export function hasKontraDrop(d: Pick<DeckDrop, "parts" | "tokens"> | null | undefined): boolean {
  if (!d) return false;
  if (d.tokens > 0) return true;
  return PART_IDS.some((id) => (d.parts[id] ?? 0) > 0);
}

export function mergeKontraDrops(
  a: Pick<DeckDrop, "parts" | "tokens">,
  b: Pick<DeckDrop, "parts" | "tokens">,
): { parts: PartBag; tokens: number } {
  const parts = emptyParts();
  for (const id of PART_IDS) parts[id] = (a.parts[id] ?? 0) + (b.parts[id] ?? 0);
  return { parts, tokens: (a.tokens ?? 0) + (b.tokens ?? 0) };
}

export function formatKontraDrop(d: Pick<DeckDrop, "parts" | "tokens">): string {
  const bits: string[] = [];
  for (const id of PART_IDS) {
    const n = d.parts[id] ?? 0;
    if (n > 0) bits.push(`+${n}× ${DECK_PARTS[id].name}`);
  }
  if (d.tokens > 0) bits.push(`+${d.tokens}× ${TOKEN.name}`);
  return bits.join(", ");
}

/** Náhodný kontraband vrátane Jebalginu 400 (Koleso / Ž-BOX). */
export function rollRandomKontra(
  rng: () => number,
  opts?: { jebalginChance?: number; extraChance?: number },
): KontraDropSummary {
  const parts = emptyParts();
  const jebChance = opts?.jebalginChance ?? 0.35;
  const extraChance = opts?.extraChance ?? 0.3;
  let tokens = 0;
  if (rng() < jebChance) {
    tokens = 1;
    if (rng() < extraChance) parts[rollTicketPart(rng)] += 1;
  } else {
    parts[rollTicketPart(rng)] += 1;
    if (rng() < extraChance) parts[rollTicketPart(rng)] += 1;
  }
  return { parts, tokens, label: formatKontraDrop({ parts, tokens }) };
}


/* ───────── EXEKÚCIA (bankrot) ───────── */

export type PunishKind = "parts_half" | "parts_all" | "card_reset_one" | "cards_halve_multi" | "tokens_confiscate" | "empty";

export const PUNISH_NAMES: Readonly<Record<PunishKind, string>> = {
  parts_half: "Exekútor zhabal polovicu kontrabandu",
  parts_all: "Exekútor vybral všetok kontraband",
  card_reset_one: "Symbol spadol na Lv 1",
  cards_halve_multi: "Symboly stratili polovicu levelov",
  tokens_confiscate: "Zabavené Predpisy",
  empty: "Prázdne vrecká",
};

/** Punish Points za 1 kus dielika = 40 / váha v tiketoch (Čip 1,00 … Pervitin 13,33). */
export function partPunishValue(id: PartId): number {
  return 40 / DECK_PARTS[id].ticketWeight;
}
export function bagPunishValue(bag: PartBag): number {
  return PART_IDS.reduce((a, id) => a + Math.max(0, bag[id]) * partPunishValue(id), 0);
}
/** Kredit → Punish Points (20 € kreditu vylepšenia = 1 PP). */
export const PP_CREDIT_UNIT = 20;

/** Hodnota levelov from → to (to < from): súčet cien vylepšení (kredit / 20 + dieliky v PP) za stratené levely. */
export function levelLossPunishValue(def: SymbolDef, from: number, to: number): number {
  let pp = 0;
  for (let l = clampLevel(to); l < clampLevel(from); l++) {
    const c = upgradeCost(def, l);
    pp += legacyUpgradeCredits(def.tierIndex, SLOT_SCALE[def.slot], l) / PP_CREDIT_UNIT + bagPunishValue(c.parts);
  }
  return pp;
}

/** 1 Jebalgin 400 = očakávaná hodnota KREDIT balíčka (dieliky + šanca na blueprint ako duplicitné dieliky) / cena. */
export const TOKEN_PUNISH_VALUE: number = (() => {
  const pack = DECK_PACKS[0]!;
  const total = PART_IDS.reduce((a, id) => a + DECK_PARTS[id].ticketWeight, 0);
  const avgPart = PART_IDS.reduce((a, id) => a + (DECK_PARTS[id].ticketWeight / total) * partPunishValue(id), 0);
  const poolTiers = new Set(packTierDropTable(pack.tierIndex).map((e) => e.tierIndex));
  const pool = DECK_SYMBOLS.filter((s) => poolTiers.has(s.tierIndex));
  const avgBp = pool.length ? pool.reduce((a, d) => a + bagPunishValue(duplicateParts(d)), 0) / pool.length : 0;
  return round((pack.parts * avgPart + pack.blueprintChance * avgBp) / RX_RANDOM_PRICE, 2);
})();

/* ───────────────────────── Výkup kontrabandu za Predpisy (prísne záporné RTP) ───────────────────────── */

/** Výkupná cena 1 Predpisu v Punish Points (29,0 PP → RTP cyklu ~58 %, prísne < 100 %). */
export const CONTRABAND_TRADE_PP_PER_PREDPIS = 29;

/** Počet kusov jedného druhu kontrabandu za 1 Predpis (zaokrúhlené nahor → vždy prísne záporné RTP). */
export const CONTRABAND_PART_COST: Readonly<Record<PartId, number>> = (() => {
  const out = {} as Record<PartId, number>;
  for (const id of PART_IDS) {
    out[id] = Math.ceil(CONTRABAND_TRADE_PP_PER_PREDPIS / partPunishValue(id));
  }
  return out;
})();

/** Očakávané RTP cyklu kúpa balíčka za 1 Predpis → predaj kontrabandu späť za Predpisy (vždy < 0,65). */
export const CONTRABAND_TRADE_RTP: number = round(TOKEN_PUNISH_VALUE / CONTRABAND_TRADE_PP_PER_PREDPIS, 3);

export function sellPartForPredpis(state: DeckState, partId: PartId, predpisCount = 1): DeckResult<{ sold: number; gained: number }> {
  const n = Math.floor(predpisCount);
  if (!Number.isFinite(n) || n < 1) return { ok: false, reason: "Neplatný počet Predpisov" };
  const need = CONTRABAND_PART_COST[partId] * n;
  if ((state.parts[partId] ?? 0) < need) {
    return { ok: false, reason: "Potrebuješ aspoň " + need + "× " + DECK_PARTS[partId].name };
  }
  const parts = { ...state.parts, [partId]: state.parts[partId] - need };
  return {
    ok: true,
    state: { ...state, parts, tokens: state.tokens + n },
    creditCost: 0,
    sold: need,
    gained: n,
  };
}

export function quoteMixedContrabandTrade(parts: PartBag): { maxPredpis: number; totalPP: number; remainderPP: number } {
  const totalPP = round(bagPunishValue(parts), 2);
  const maxPredpis = Math.floor(totalPP / CONTRABAND_TRADE_PP_PER_PREDPIS);
  const remainderPP = round(totalPP - maxPredpis * CONTRABAND_TRADE_PP_PER_PREDPIS, 2);
  return { maxPredpis, totalPP, remainderPP };
}

export function sellMixedContrabandForPredpis(state: DeckState, predpisCount = 1): DeckResult<{ consumed: PartBag; gained: number }> {
  const n = Math.floor(predpisCount);
  if (!Number.isFinite(n) || n < 1) return { ok: false, reason: "Neplatný počet Predpisov" };
  const targetPP = n * CONTRABAND_TRADE_PP_PER_PREDPIS;
  if (bagPunishValue(state.parts) + 1e-9 < targetPP) {
    return { ok: false, reason: "Málo kontrabandu na výkup" };
  }
  const parts = { ...state.parts };
  const consumed = emptyParts();
  let acc = 0;
  for (const id of PART_IDS) {
    const val = partPunishValue(id);
    while (parts[id] > 0 && acc + 1e-9 < targetPP) {
      parts[id] -= 1;
      consumed[id] += 1;
      acc += val;
    }
    if (acc + 1e-9 >= targetPP) break;
  }
  if (acc + 1e-9 < targetPP) return { ok: false, reason: "Málo kontrabandu na výkup" };
  return {
    ok: true,
    state: { ...state, parts, tokens: state.tokens + n },
    creditCost: 0,
    consumed,
    gained: n,
  };
}


export const BAILOUT_MIN_SPINS = 200;
export const BAILOUT_MAX_SPINS = 600;
/** PP, pri ktorých bonus dosiahne +100 otočov (log krivka: 25 → +100, 75 → +200, 175 → +300, 375+ → +400). */
export const BAILOUT_PP_SCALE = 25;

/** Otočky kreditu po exekúcii: 200 + min(400, round(100 × log2(1 + PP / 25))). */
export function bailoutSpins(punishPoints: number): number {
  const pp = Math.max(0, Number.isFinite(punishPoints) ? punishPoints : 0);
  return Math.min(BAILOUT_MAX_SPINS, BAILOUT_MIN_SPINS + Math.round(100 * Math.log2(1 + pp / BAILOUT_PP_SCALE)));
}
export function bailoutCredit(punishPoints: number, postTierBet: number): number {
  return round(bailoutSpins(punishPoints) * postTierBet, 2);
}

export interface CardLoss {
  id: string;
  from: number;
  to: number;
}

export interface BankruptcyResult {
  state: DeckState;
  punishment: PunishKind;
  title: string;
  parts: PartBag;
  tokens: number;
  cards: CardLoss[];
  punishPoints: number;
  preTier: TierDef;
  postTier: TierDef;
  spins: number;
  bailoutCredit: number;
}

/** Ktoré tresty sa dajú reálne použiť (nikdy „zober tokeny“ pri 0 tokenoch). */
export function applicablePunishments(state: DeckState): PunishKind[] {
  const out: PunishKind[] = [];
  if (PART_IDS.some((id) => state.parts[id] > 0)) out.push("parts_half", "parts_all");
  if (Object.values(state.owned).some((o) => o.level > 1)) out.push("card_reset_one", "cards_halve_multi");
  if (state.tokens > 0) out.push("tokens_confiscate");
  return out;
}

function pickIdx(rng: () => number, n: number): number {
  return Math.min(n - 1, Math.max(0, Math.floor(rng() * n)));
}

/**
 * EXEKÚCIA: náhodný trest z použiteľných (alebo vynútený force, ak je použiteľný), Punish Points z reálne zabavenej
 * hodnoty, Tier PO treste a kredit na ďalšie hranie: vždy aspoň 200 × stávka tieru po exekúcii. Nemutuje vstup.
 */
export function executeBankruptcy(state: DeckState, rng: () => number = Math.random, force?: PunishKind): BankruptcyResult {
  const preTier = deckTier(state).tier;
  const pool = applicablePunishments(state);
  const punishment: PunishKind = pool.length === 0 ? "empty" : force && pool.includes(force) ? force : pool[pickIdx(rng, pool.length)]!;
  const lost = emptyParts();
  let tokens = 0;
  const cards: CardLoss[] = [];
  const parts = { ...state.parts };
  const owned = { ...state.owned };
  let tokenLeft = state.tokens;
  const leveled = () => Object.keys(state.owned).filter((id) => state.owned[id]!.level > 1 && symbolDef(id)).sort();

  if (punishment === "parts_half" || punishment === "parts_all") {
    for (const id of PART_IDS) {
      const have = state.parts[id];
      if (have <= 0) continue;
      lost[id] = punishment === "parts_all" ? have : Math.ceil(have * 0.5);
      parts[id] = have - lost[id];
    }
  } else if (punishment === "card_reset_one") {
    const ids = leveled();
    const id = ids[pickIdx(rng, ids.length)]!;
    cards.push({ id, from: state.owned[id]!.level, to: 1 });
  } else if (punishment === "cards_halve_multi") {
    const left = leveled();
    const want = 2 + pickIdx(rng, 3);
    const chosen: string[] = [];
    while (chosen.length < want && left.length) chosen.push(left.splice(pickIdx(rng, left.length), 1)[0]!);
    for (const id of chosen.sort()) {
      const from = state.owned[id]!.level;
      cards.push({ id, from, to: Math.max(1, Math.floor(from / 2)) });
    }
  } else if (punishment === "tokens_confiscate") {
    tokens = Math.min(state.tokens, Math.max(1, Math.ceil(state.tokens * (0.5 + 0.5 * rng()))));
    tokenLeft = state.tokens - tokens;
  }
  for (const c of cards) owned[c.id] = { level: c.to };
  const next: DeckState = { ...state, parts, owned, tokens: tokenLeft };

  const punishPoints = round(
    bagPunishValue(lost) + tokens * TOKEN_PUNISH_VALUE + cards.reduce((a, c) => a + levelLossPunishValue(symbolDef(c.id)!, c.from, c.to), 0),
    2,
  );
  const postTier = deckTier(next).tier;
  const spins = bailoutSpins(punishPoints);
  return {
    state: next,
    punishment,
    title: PUNISH_NAMES[punishment],
    parts: lost,
    tokens,
    cards,
    punishPoints,
    preTier,
    postTier,
    spins,
    bailoutCredit: bailoutCredit(punishPoints, postTier.bet),
  };
}

/* ───────────────────────── Nastavenia z admin ovládača ───────────────────────── */

/** Predvolené šance dropov a hlášky symbolov, pred prepísaním z admin ovládača. */
export const DROP_DEFAULTS: Readonly<Record<DropSource, { extraChance: number; tokenChance: number }>> = Object.fromEntries(
  (Object.keys(DROP_RULES) as DropSource[]).map((k) => [k, { extraChance: DROP_RULES[k].extraChance, tokenChance: DROP_RULES[k].tokenChance }]),
) as Record<DropSource, { extraChance: number; tokenChance: number }>;
export const QUIP_DEFAULTS: Readonly<Record<string, string>> = Object.fromEntries(DECK_SYMBOLS.map((s) => [s.id, s.quip]));
onGameConfig((c) => {
  for (const k of Object.keys(DROP_RULES) as DropSource[]) {
    DROP_RULES[k].extraChance = c.drops[k]?.extra ?? DROP_DEFAULTS[k].extraChance;
    DROP_RULES[k].tokenChance = c.drops[k]?.token ?? DROP_DEFAULTS[k].tokenChance;
  }
  for (const s of DECK_SYMBOLS) s.quip = c.quips[s.id] ?? QUIP_DEFAULTS[s.id]!;
});
