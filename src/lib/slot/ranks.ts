import { BUY_COST_X, BUY_X_BY_FS, buyXForFs } from "./symbols.ts";

/*
 * Tiery automatu (KREDIT … NEKONEČNO) a ich výhody. Tier určuje sila 9-slotovej Zostavy (deck.ts).
 * ULT-40 (17. 12. 2026): RP mechaniky (body, divízie, týždenný a denný pokles, SUCHO −1 RP, RP z tiketov,
 * postup / pád, štít, SMRŤ EGA) sú úplne odstránené. Staré uloženia ich polia nesú, čítanie ich ignoruje.
 */

const ANTE_BASE = 1.13;
const FS_BASE = 15;

export interface RankDef {
  id: string;
  name: string;
  product: string;
  divisions: number;
  entry: number;
  color: string;
  ink: string;
}

/** Apex-style ladder named after 4ka services / products. */
export const RANKS: RankDef[] = [
  { id: "kredit", name: "KREDIT", product: "Dobitie", divisions: 4, entry: 0, color: "#8d939b", ink: "#e8eaee" },
  { id: "sloboda", name: "SLOBODA", product: "Paušál 200 / 400", divisions: 4, entry: 3, color: "#c47a3a", ink: "#ffe1c0" },
  { id: "smart", name: "SMART", product: "SMART paušál", divisions: 4, entry: 4, color: "#b7c2ce", ink: "#f4f7fb" },
  { id: "telka", name: "4KA TV", product: "Telka cez anténu", divisions: 4, entry: 5, color: "#e2b01a", ink: "#fff4c4" },
  { id: "optika", name: "OPTIKA", product: "Internet XL", divisions: 4, entry: 6, color: "#3ec6e0", ink: "#d9f7ff" },
  { id: "duo", name: "DUO", product: "Internet + TV", divisions: 4, entry: 7, color: "#6ea8ff", ink: "#e7f0ff" },
  { id: "fiveg", name: "5G NA DOMA", product: "5G na doma", divisions: 1, entry: 8, color: "#c86bff", ink: "#f6e5ff" },
  { id: "nekonecno", name: "NEKONEČNO", product: "SLOBODA NEKONEČNO", divisions: 1, entry: 10, color: "#ff3b4e", ink: "#ffe3b0" },
];

export interface Standing {
  /** Sila Zostavy (body sily tieru, nie RP). */
  power: number;
  rankIndex: number;
  division: number;
  roman: string;
  name: string;
  product: string;
  id: string;
  color: string;
  ink: string;
  entry: number;
  into: number;
  need: number;
  floor: number;
  nextFloor: number | null;
}

export interface RankPerk {
  id: string;
  title: string;
  detail: string;
  pityBonus: number;
  jackTicket: number;
  streakHold: boolean;
  anteMul: number;
  fsExtra: number;
  buyOff: number;
  deadRebate: number;
  stickyOrbs: boolean;
  orbBonus: number;
  /** Highest safe KONTROLA price shown before the pick. 0 = blind. */
  peekCap: number;
  /** How many safe prices are shown. */
  peekCount: number;
}

export const RANK_PERKS: RankPerk[] = [
  {
    id: "kredit",
    title: "Štart",
    detail: "1 lístok. Žiadny herný perk — šliap vyššie.",
    pityBonus: 0,
    jackTicket: 1,
    streakHold: false,
    anteMul: ANTE_BASE,
    fsExtra: 0,
    buyOff: 0,
    deadRebate: 0,
    stickyOrbs: false,
    orbBonus: 0,
    peekCap: 0,
    peekCount: 0,
  },
  {
    id: "sloboda",
    title: "Hold série",
    detail: "Jeden mŕtvy spin sériu výhier nezhodí. Kontrola je stále naslepo.",
    pityBonus: 0,
    jackTicket: 1,
    streakHold: true,
    anteMul: ANTE_BASE,
    fsExtra: 0,
    buyOff: 0,
    deadRebate: 0,
    stickyOrbs: false,
    orbBonus: 0,
    peekCap: 0,
    peekCount: 0,
  },
  {
    id: "smart",
    title: "Ante 1,10×",
    detail: "Ante 1,10×. Na kontrole vidíš cenu jedného lístka do 0,20×.",
    pityBonus: 0,
    jackTicket: 1,
    streakHold: true,
    anteMul: 1.1,
    fsExtra: 0,
    buyOff: 0,
    deadRebate: 0,
    stickyOrbs: false,
    orbBonus: 0,
    peekCap: 0.2,
    peekCount: 1,
  },
  {
    id: "telka",
    title: "Hold + ante",
    detail: "Ante 1,10× a hold série. Na kontrole vidíš lístok do 0,40×.",
    pityBonus: 0,
    jackTicket: 1,
    streakHold: true,
    anteMul: 1.1,
    fsExtra: 0,
    buyOff: 0,
    deadRebate: 0,
    stickyOrbs: false,
    orbBonus: 0,
    peekCap: 0.4,
    peekCount: 1,
  },
  {
    id: "optika",
    title: "3 % späť",
    detail: "Mŕtvy spin 3 % späť, strop 20 stávok / 100 spinov. Na kontrole vidíš lístok do 0,50×.",
    pityBonus: 0,
    jackTicket: 1,
    streakHold: true,
    anteMul: 1.1,
    fsExtra: 0,
    buyOff: 0,
    deadRebate: 0.03,
    stickyOrbs: false,
    orbBonus: 0,
    peekCap: 0.5,
    peekCount: 1,
  },
  {
    id: "duo",
    title: "4KA TV 16",
    detail: `4KA TV 16, buy ${BUY_X_BY_FS[16]}×. Na kontrole vidíš lístok do 0,80×.`,
    pityBonus: 0,
    jackTicket: 1,
    streakHold: true,
    anteMul: 1.1,
    fsExtra: 1,
    buyOff: 0,
    deadRebate: 0.03,
    stickyOrbs: false,
    orbBonus: 0,
    peekCap: 0.8,
    peekCount: 1,
  },
  {
    id: "fiveg",
    title: "4KA TV 16",
    detail: `4KA TV 16, buy ${BUY_X_BY_FS[16]}×. Na kontrole vidíš cenu do 1×.`,
    pityBonus: 0,
    jackTicket: 1,
    streakHold: true,
    anteMul: 1.1,
    fsExtra: 1,
    buyOff: 0,
    deadRebate: 0.03,
    stickyOrbs: false,
    orbBonus: 0,
    peekCap: 1,
    peekCount: 1,
  },
  {
    id: "nekonecno",
    title: "4KA TV 17",
    detail: `4KA TV 17, buy ${BUY_X_BY_FS[17]}×, 5 % späť so stropom. Na kontrole vidíš dve ceny, najviac 1× a 0,80×. Druhá plechovka len v 20 %.`,
    pityBonus: 0,
    jackTicket: 1,
    streakHold: true,
    anteMul: 1.1,
    fsExtra: 2,
    buyOff: 0,
    deadRebate: 0.05,
    stickyOrbs: false,
    orbBonus: 1,
    peekCap: 1,
    peekCount: 2,
  },
];

export function perkOf(rankId: string | undefined): RankPerk {
  return RANK_PERKS.find((p) => p.id === rankId) ?? RANK_PERKS[0];
}

export const REBATE_WINDOW = 100;
export const REBATE_CAP_BETS = 20;

/** Cashback inside a 100-spin window. Never pays more than 20 bets in that window. */
export function nextRebate(opts: {
  rate: number;
  bet: number;
  paid: number;
  spins: number;
  dead: boolean;
}): { pay: number; paid: number; spins: number } {
  let spins = opts.spins + 1;
  let paid = opts.paid;
  if (spins > REBATE_WINDOW) {
    spins = 1;
    paid = 0;
  }
  if (!opts.dead || opts.rate <= 0 || opts.bet <= 0) return { pay: 0, paid, spins };
  const cap = REBATE_CAP_BETS * opts.bet;
  const want = +(opts.bet * opts.rate).toFixed(2);
  const room = Math.max(0, +(cap - paid).toFixed(2));
  const pay = +Math.min(want, room).toFixed(2);
  return { pay, paid: +(paid + pay).toFixed(2), spins };
}

/** Buy price in bets: priced on the free spins the rank gets (lib/slot/symbols BUY_X_BY_FS), ~100 % return. */
export function buyXOf(rankId?: string): number {
  return Math.max(BUY_COST_X, buyXForFs(fsSpinsOf(rankId)) - perkOf(rankId).buyOff);
}

export function anteMulOf(rankId?: string): number {
  return perkOf(rankId).anteMul;
}

export function fsSpinsOf(rankId?: string): number {
  return FS_BASE + perkOf(rankId).fsExtra;
}

export const RELOAD_GRANT = 5000;
export const RELOAD_STABILIZE = 80;
