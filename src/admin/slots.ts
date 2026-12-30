import { ANTI2_AFTER, ANTI3_AFTER } from "@/lib/slot/anticipation";
import { SET_SLOTS, isSetSlot, slotHead, slotMembers } from "@/lib/slot/sound-sets";
import { CATALOG, type CatalogCue } from "./catalog";

export interface Slot { id: string; name: string; group: string; when: string; members: readonly string[]; cue: CatalogCue }

export const cueById = new Map(CATALOG.map((c) => [c.id, c]));

/** Názvy, ktoré hovoria, čo zvuk v hre robí. */
const NAMES: Record<string, string> = {
  click: "Kliknutie na tlačidlo",
  spin: "Točenie valcov",
  land: "Dopad valca",
  scatter: "Dopad scatteru",
  harp: "Tri scattere po dopade",
  thunder: "Štvrtý scatter a aktivácia násobičov",
  coin: "Malá výhra (do 5×)",
  win: "Výhra (5× až 20×)",
  winFull: "Veľká výhra v sekvencii (od 20×)",
  pop: "Zmiznutie výherných symbolov",
  tumble: "Pád nových symbolov",
  can: "Započítanie násobiča",
  can_lightning: "Blesk do výhernej plechovky",
  zap: "Spustenie rampy s plechovkami",
  electric: "Elektrika pri rampe",
  collect: "Zber výhry",
  payout: "Pripísanie výhry na kredit",
  fsStart: "Štart bonusu 4KA TV",
  zasah: "Hudba počas zásahu",
  zTravel: "Zásah · let skenovacieho okna",
  zHit: "Zásah · symbol sedí",
  zFs: "Zásah · finančná správa",
  zHeart: "Zásah · tlkot srdca",
  zEscape: "Zásah · úspešný únik",
  zTax: "Zásah · prehra",
  zNeutral: "Zásah · koniec bez výsledku",
  kontrola: "Štart Kontroly",
  zbox_scan: "Ž-BOX sken schránky",
  zbox_scan4: "Ž-BOX ozvena na konci vlny",
  taxDebuff: "Daňový úrad (−23 %)",
  taxBuff: "Daňový Bonus (+23 %)",
  koleso_vo_courier: "Hláška: kuriér",
  tableA: "Big win",
};

const SET_INFO: Record<string, [string, string]> = {
  bed: ["Základná skladba", "Hrá počas celého bonusu 4KA TV a začne na náhodnom mieste skladby."],
  anticipate: [`Napätie 1 · 1. až ${ANTI2_AFTER}. raz`, "Pred bonusom, keď padli aspoň 2 scattere a valce ešte idú. Prvé štyri napätia za sebou bez bonusu."],
  anticipation2: [`Napätie 2 · ${ANTI2_AFTER + 1}. až ${ANTI3_AFTER}. raz`, `${ANTI2_AFTER + 1}. až ${ANTI3_AFTER}. napätie za sebou bez bonusu. Hodí sa silnejšia slučka.`],
  anticipation3: [`Napätie 3 · od ${ANTI3_AFTER + 1}. razu`, `Od ${ANTI3_AFTER + 1}. napätia za sebou bez bonusu. Hodí sa najdramatickejšia slučka.`],
};

const WHEN: Record<string, string> = {
  land: "Keď sa zastaví stĺpec valcov.",
  tableA: "BIG od 20×, MEGA od 35×, SUPER MEGA od 50× a koniec 4KA TV s výhrou.",
  zbox_scan: "Sken zatvorenej schránky v Ž-BOXe.",
  taxDebuff: "Daňový úrad práve odsekol 23 % z výhry.",
  taxBuff: "Daňový Bonus práve pripísal 23 % Top-Up do tabule.",
  koleso_vo_courier: "Koleso zastane na poli KURIÉR.",
};

const make = (c: CatalogCue, name: string, when: string): Slot => ({ id: c.id, name, group: c.group, when, members: slotMembers(c.id), cue: c });

export const SLOTS: Slot[] = CATALOG.filter((c) => !isSetSlot(c.id) && slotHead(c.id) === c.id).map((c) => make(c, NAMES[c.id] ?? c.name, WHEN[c.id] ?? c.when));
export const BONUS_SLOTS: Slot[] = SET_SLOTS.map((id) => make(cueById.get(id)!, ...SET_INFO[id]));

/** Približná dĺžka syntetických zvukov. */
export const SYNTH_DUR: Record<string, number> = {
  zHeart: 0.3, zbox_miss: 0.34, koleso_tick: 0.02, koleso_letter: 0.42, koleso_miss: 0.26,
  ev_pack_rip: 0.42, ev_pack_charge: 0.65, ev_tier_charge: 0.42, ev_kontra_drop: 0.07, ev_nocna: 0.2,
  ev_gold_crack: 0.25, goldEnvelope: 0.52, goldWin: 1.1,
  ev_spek_land: 0.22, ev_spek_good: 0.35, ev_spek_clash: 0.56, ev_spek_bad: 0.32,
};

/** ULT-212: sloty podľa katalógu z manifestu hry. Známe sloty si nechajú názvy a popisy Ovládača, nové dostanú údaje z hry. */
export function slotsFromCatalog(catalog: readonly CatalogCue[]): { slots: Slot[]; bonus: Slot[] } {
  const byId = new Map(catalog.map((c) => [c.id, c]));
  const bundled = new Map(CATALOG.map((c) => [c.id, c]));
  const mk = (c: CatalogCue, name: string, when: string): Slot => ({ id: c.id, name, group: c.group, when, members: slotMembers(c.id), cue: c });
  const slots = catalog.filter((c) => !isSetSlot(c.id) && slotHead(c.id) === c.id).map((c) => {
    const b = bundled.get(c.id);
    return mk(c, b ? NAMES[c.id] ?? b.name : NAMES[c.id] ?? c.name, b ? WHEN[c.id] ?? b.when : WHEN[c.id] ?? c.when);
  });
  const bonus = SET_SLOTS.flatMap((id) => { const c = byId.get(id) ?? cueById.get(id); return c ? [mk(c, ...SET_INFO[id])] : []; });
  return { slots, bonus };
}
