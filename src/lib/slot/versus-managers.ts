/**
 * Pasívne schopnosti manažérov vo Versus súboji (ULT-217).
 * Každý manažér má jeden malý, tematický a zastropovaný pasív (očakávaný prínos ≤ +8 % damage).
 * Magda od vedľa má prísne ŽIADNY efekt vo Versus (trvalé pravidlo).
 * Žiadne modálne okno „MANAŽÉR ZASIAHOL“ – iba krátky flash.
 */
import { loadManagers, managerVersion, type ManagersState } from "./managers.ts";
import { customList } from "./custom-managers.ts";

export interface VersusManagerPassive {
  /** ID postavy (napr. "inkasak", "cmpikerparker01"). */
  id: string;
  /** Meno postavy. */
  name: string;
  /** Krátky slovenský popis pasívu vo Versus. */
  desc: string;
  /** Očakávaný ekvivalentný prínos k damage (0..0.08). */
  ev: number;
  /** Plošný bonus k damage (napr. 0.04 = +4 %). */
  flatDmg?: number;
  /** Extra šanca na kritický zásah v percentuálnych bodoch (napr. 0.05 = +5 p. b.). */
  critBonus?: number;
  /** Extra damage pri 0 nazbieraných kusoch. */
  zeroPieceDmg?: number;
  /** Extra damage pre sloty 0..3 (S1–S4). */
  lowSlotDmg?: number;
  /** Extra damage pre sloty 4..8 (S5–S9). */
  highSlotDmg?: number;
  /** Extra damage pri poslednom dychu (<25 % HP). */
  lastBreathDmg?: number;
  /** Extra damage pri 5+ nazbieraných kusoch. */
  midMeterDmg?: number;
  /** Extra damage pri 10+ nazbieraných kusoch. */
  highMeterDmg?: number;
  /** Extra damage na prvý zásah v spine. */
  firstHitDmg?: number;
  /** Bonus na liečenie vo Versus (napr. 0.10 = +10 %). */
  healBonus?: number;
  /** Šanca pri zásahu odtiahnuť súperovi 1 kus z najplnšieho metra (PIKER PARKER). */
  towChance?: number;
}

/** Strop celkového očakávaného prínosu pasívov manažérov vo Versus (+8 %). */
export const MAX_MANAGER_VERSUS_EV = 0.08;

/** Pasívy všetkých vstavaných manažérov (okrem Magdy od vedľa, ktorá vo Versus nemá žiaden efekt). */
export const VERSUS_MANAGER_PASSIVES: readonly VersusManagerPassive[] = [
  { id: "inkasak", name: "Inkasák", desc: "Úrok z omeškania: +4 % damage.", ev: 0.04, flatDmg: 0.04 },
  { id: "neplatic", name: "Neplatič", desc: "Na dlh: +5 % damage pri zásahu bez nazbieraných kusov.", ev: 0.025, zeroPieceDmg: 0.05 },
  { id: "myto", name: "Kontrolór diaľničnej", desc: "Mýtna brána: +5 % šanca na kritický zásah.", ev: 0.025, critBonus: 0.05 },
  { id: "zlodej", name: "Zlodej paragónov", desc: "Paragón z vrecka: +5 % damage na sloty 1–4.", ev: 0.022, lowSlotDmg: 0.05 },
  { id: "ozran", name: "Ožran z mriežky", desc: "Posledný poldecák: +6 % damage pri poslednom dychu.", ev: 0.015, lastBreathDmg: 0.06 },
  { id: "krovinorez", name: "KrovinoŠejker", desc: "Kosenie na plný plyn: +5 % damage pri 5+ kusoch.", ev: 0.03, midMeterDmg: 0.05 },
  { id: "general", name: "Generál podateľne", desc: "Pečiatka zhora: +4 % damage na sloty 5–9.", ev: 0.022, highSlotDmg: 0.04 },
  { id: "pokutomat", name: "Pokutomat", desc: "Bloková pokuta: +4 % šanca na kritický zásah.", ev: 0.02, critBonus: 0.04 },
  { id: "kurier", name: "Pekelný kuriér", desc: "Expresná zásielka: +5 % damage na prvý zásah v spine.", ev: 0.035, firstHitDmg: 0.05 },
  { id: "uradnicka", name: "Úradníčka za prepážkou", desc: "Zdravotná karta: +10 % účinok liečenia vo Versus.", ev: 0.02, healBonus: 0.1 },
  { id: "demon", name: "Démon žiariviek", desc: "Skrat žiarivky: +6 % šanca na kritický zásah.", ev: 0.03, critBonus: 0.06 },
  { id: "prednosta", name: "Prednosta", desc: "Podpis prednostu: +5 % damage.", ev: 0.05, flatDmg: 0.05 },
  { id: "motorka", name: "Motorka smrti", desc: "Plný plyn: +6 % damage.", ev: 0.06, flatDmg: 0.06 },
  { id: "anjel", name: "Anjel exekúcie", desc: "Exekúcia: +5 % damage pri 10+ kusoch.", ev: 0.025, highMeterDmg: 0.05 },
  { id: "separ", name: "Separ", desc: "Pirátsky úder: +5 % šanca na kritický zásah.", ev: 0.025, critBonus: 0.05 },
  // Custom manager: PIKER PARKER
  { id: "cmpikerparker01", name: "PIKER PARKER", desc: "Odťahovka: 18 % šanca odtiahnuť súperovi 1 kus z metra.", ev: 0.025, towChance: 0.18 },
];

const BY_ID = new Map(VERSUS_MANAGER_PASSIVES.map((p) => [p.id, p]));

/** Magda od vedľa nesmie mať žiadny efekt vo Versus. */
export function versusPassiveFor(characterId: string): VersusManagerPassive | null {
  if (!characterId || characterId === "magda") return null;
  const known = BY_ID.get(characterId);
  if (known) return known;
  // Fallback pre ostatných vlastných manažérov
  if (characterId.startsWith("cm")) {
    return { id: characterId, name: characterId, desc: "Vlastný pasív: +3 % damage.", ev: 0.03, flatDmg: 0.03 };
  }
  return null;
}

export interface AggregatedVersusPassives {
  flatDmg: number;
  critBonus: number;
  zeroPieceDmg: number;
  lowSlotDmg: number;
  highSlotDmg: number;
  lastBreathDmg: number;
  midMeterDmg: number;
  highMeterDmg: number;
  firstHitDmg: number;
  healBonus: number;
  towChance: number;
  /** ID prvého aktívneho manažéra s pasívom (pre krátky flash). */
  leadCharacter: string;
  /** ID PIKER PARKERA, ak je aktívny. */
  towCharacter: string;
  /** Zastropovaný celkový odhadovaný EV (≤ 0.08). */
  totalEv: number;
}

export function emptyVersusPassives(): AggregatedVersusPassives {
  return {
    flatDmg: 0,
    critBonus: 0,
    zeroPieceDmg: 0,
    lowSlotDmg: 0,
    highSlotDmg: 0,
    lastBreathDmg: 0,
    midMeterDmg: 0,
    highMeterDmg: 0,
    firstHitDmg: 0,
    healBonus: 0,
    towChance: 0,
    leadCharacter: "",
    towCharacter: "",
    totalEv: 0,
  };
}

/** Zloží pasívy aktívnych manažérov a zastropuje ich tak, aby celkový EV nepresiahol +8 %. */
export function aggregateVersusPassives(characterIds: readonly string[]): AggregatedVersusPassives {
  const out = emptyVersusPassives();
  const seen = new Set<string>();
  const list: VersusManagerPassive[] = [];
  for (const rawId of characterIds) {
    if (!rawId || seen.has(rawId)) continue;
    seen.add(rawId);
    const p = versusPassiveFor(rawId);
    if (p) list.push(p);
  }
  if (!list.length) return out;

  let rawEv = 0;
  for (const p of list) rawEv += p.ev;
  const scale = rawEv > MAX_MANAGER_VERSUS_EV ? MAX_MANAGER_VERSUS_EV / rawEv : 1;

  for (const p of list) {
    if (!out.leadCharacter) out.leadCharacter = p.id;
    if (p.flatDmg) out.flatDmg += p.flatDmg * scale;
    if (p.critBonus) out.critBonus += p.critBonus * scale;
    if (p.zeroPieceDmg) out.zeroPieceDmg += p.zeroPieceDmg * scale;
    if (p.lowSlotDmg) out.lowSlotDmg += p.lowSlotDmg * scale;
    if (p.highSlotDmg) out.highSlotDmg += p.highSlotDmg * scale;
    if (p.lastBreathDmg) out.lastBreathDmg += p.lastBreathDmg * scale;
    if (p.midMeterDmg) out.midMeterDmg += p.midMeterDmg * scale;
    if (p.highMeterDmg) out.highMeterDmg += p.highMeterDmg * scale;
    if (p.firstHitDmg) out.firstHitDmg += p.firstHitDmg * scale;
    if (p.healBonus) out.healBonus += p.healBonus * scale;
    if (p.towChance) {
      out.towChance = Math.min(0.25, out.towChance + p.towChance * scale);
      if (!out.towCharacter) out.towCharacter = p.id;
    }
  }
  out.totalEv = Math.min(MAX_MANAGER_VERSUS_EV, Math.round(rawEv * scale * 10000) / 10000);
  return out;
}

/** Pasívy zo stavu manažérov (čistá funkcia pre testy aj živú hru). */
export function versusPassivesFromState(state: ManagersState, customIds: readonly string[] = []): AggregatedVersusPassives {
  const ids: string[] = [];
  for (const id of state.active) {
    const v = managerVersion(id);
    if (v) ids.push(v.character);
  }
  for (const cid of customIds) ids.push(cid);
  return aggregateVersusPassives(ids);
}

/** Živé pasívy aktívnych manažérov hráča (vrátane aktívnych vlastných manažérov). */
export function liveVersusManagerPassives(): AggregatedVersusPassives {
  const state = loadManagers();
  const activeSet = new Set(state.active);
  const customActiveIds: string[] = [];
  for (const cm of customList()) {
    for (const id of activeSet) {
      if (id.startsWith("mgr-" + cm.id + "-")) {
        customActiveIds.push(cm.id);
        break;
      }
    }
  }
  return versusPassivesFromState(state, customActiveIds);
}
