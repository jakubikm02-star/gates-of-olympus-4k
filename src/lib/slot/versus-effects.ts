/**
 * VERSUS 4KA bonus náhodné efekty + typovanie okien fronty (ULT-208).
 * Čistý modul bez Reactu a siete.
 */
import type { Cell } from "./symbols.ts";
import { healHp, LAST_BREATH_BONUS, type CombatStep } from "./versus-combat.ts";

export type VersusEffectId = "double_dmg" | "extra_pack" | "poison" | "reflect" | "last_breath";

export const VERSUS_EFFECT_IDS: readonly VersusEffectId[] = [
  "double_dmg",
  "extra_pack",
  "poison",
  "reflect",
  "last_breath",
];

/** Trvanie dočasných efektov vo VERSUS (v počte vlastných vyhodnotených spinov). */
export const VERSUS_FX_SPINS = 15;
/** Maximálny počet extra balíkov za jedno kolo. */
export const VERSUS_EXTRA_PACK_CAP = 3;
/** Strop fronty spinov na hráča. */
export const MAX_VS_QUEUE = 15;

/** Jed: % max HP súpera za každú nazbieranú plechovku Toluén za 1 ťah. */
export const POISON_PCT_PER_CAN = 0.6;
/** Strop jedu za 1 ťah (% max HP súpera). */
export const POISON_MAX_TICK_PCT = 12;

/** „VIEŠ KTO SOM?“: podiel damage vrátený súperovi. */
export const REFLECT_SHARE = 0.5;

/** Šance na dopad bonusovej plechovky Toluén na doske počas Poison. */
export const TOLUEN_DROP_P1 = 0.55;
export const TOLUEN_DROP_P2 = 0.20;

/** Prah okna typu „brutal damage“ vo fronte (podiel max HP súpera). */
export const QUEUE_BRUTAL_RATIO = 0.25;

const r2 = (n: number) => Math.round(n * 100) / 100;

export interface SeatVersusFx {
  /** Zostávajúce spiny s 2× damage. */
  doubleDmg: number;
  /** Extra balíky pri výhre tohto kola. */
  extraPacks: number;
  /** Zostávajúce spiny okna Poison (padajú Toluén plechovky, jed tiká každý ťah). */
  poisonLeft: number;
  /** Počet nazbieraných Toluén plechoviek v aktuálnom okne Poison. */
  poisonCans: number;
  /** Zostávajúce spiny efektu „VIEŠ KTO SOM?“ (polovica damage späť súperovi). */
  reflectLeft: number;
  /** Zostávajúce spiny Posledného dychu získaného zo 4KA bonusu (+15 % damage pri akomkoľvek HP). */
  lastBreathLeft?: number;
}

export function emptySeatFx(): SeatVersusFx {
  return { doubleDmg: 0, extraPacks: 0, poisonLeft: 0, poisonCans: 0, reflectLeft: 0 };
}

export function cloneSeatFx(fx?: Partial<SeatVersusFx> | null): SeatVersusFx {
  const pos = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  return {
    doubleDmg: pos(fx?.doubleDmg),
    extraPacks: Math.min(VERSUS_EXTRA_PACK_CAP, pos(fx?.extraPacks)),
    poisonLeft: pos(fx?.poisonLeft),
    poisonCans: pos(fx?.poisonCans),
    reflectLeft: pos(fx?.reflectLeft),
    ...(pos(fx?.lastBreathLeft) > 0 ? { lastBreathLeft: pos(fx?.lastBreathLeft) } : {}),
  };
}

export function hasAnySeatFx(fx?: Partial<SeatVersusFx> | null): boolean {
  if (!fx) return false;
  return (fx.doubleDmg ?? 0) > 0 || (fx.extraPacks ?? 0) > 0 || (fx.poisonLeft ?? 0) > 0 || (fx.reflectLeft ?? 0) > 0 || (fx.lastBreathLeft ?? 0) > 0;
}

export function effectToCode(id: VersusEffectId | null | undefined): number {
  switch (id) {
    case "double_dmg": return 1;
    case "extra_pack": return 2;
    case "poison": return 3;
    case "reflect": return 4;
    case "last_breath": return 5;
    default: return 0;
  }
}

export function codeToEffect(code: unknown): VersusEffectId | null {
  switch (Number(code)) {
    case 1: return "double_dmg";
    case 2: return "extra_pack";
    case 3: return "poison";
    case 4: return "reflect";
    case 5: return "last_breath";
    default: return null;
  }
}

/** Extra balík ostáva na pôvodných 25 %, aby sa nemenil počet odmien. Zvyšok sa delí medzi bojové efekty. */
export const VERSUS_FX_WEIGHTS: Readonly<Record<VersusEffectId, number>> = {
  double_dmg: 18.75,
  extra_pack: 25,
  poison: 18.75,
  reflect: 18.75,
  last_breath: 18.75,
};

export function rollVersusEffect(rng: () => number): VersusEffectId {
  const r = Math.max(0, Math.min(0.999999, rng())) * 100;
  let end = 0;
  for (const id of VERSUS_EFFECT_IDS) {
    end += VERSUS_FX_WEIGHTS[id];
    if (r < end) return id;
  }
  return "last_breath";
}

export interface VersusEffectMeta {
  id: VersusEffectId;
  title: string;
  short: string;
  detail: string;
  soundEvent: string;
}

export const VERSUS_FX_META: Readonly<Record<VersusEffectId, VersusEffectMeta>> = {
  double_dmg: {
    id: "double_dmg",
    title: "2× DAMAGE",
    short: "2× DMG",
    detail: "15 spinov dávaš dvojnásobný damage",
    soundEvent: "ev_versus_fx_double",
  },
  extra_pack: {
    id: "extra_pack",
    title: "EXTRA BALÍK",
    short: "+BALÍK",
    detail: "Ak vyhráš toto kolo, dostaneš balík navyše",
    soundEvent: "ev_versus_fx_pack",
  },
  poison: {
    id: "poison",
    title: "TOLUÉN POISON",
    short: "POISON",
    detail: "15 spinov zbieraš Toluén plechovky a otravuješ súpera",
    soundEvent: "ev_versus_fx_poison",
  },
  reflect: {
    id: "reflect",
    title: "VIEŠ KTO SOM?",
    short: "ODRAZ 50%",
    detail: "15 spinov berieš polovicu damage a druhú vraciaš súperovi",
    soundEvent: "ev_versus_fx_reflect",
  },
  last_breath: {
    id: "last_breath",
    title: "POSLEDNÝ DYCH",
    short: "POSLEDNÝ DYCH",
    detail: "15 spinov dávaš +15 % damage pri akomkoľvek HP",
    soundEvent: "ev_versus_fx_last_breath",
  },
};

export function toluenDropCount(rng: () => number): number {
  const r = rng();
  if (r < TOLUEN_DROP_P2) return 2;
  if (r < TOLUEN_DROP_P2 + TOLUEN_DROP_P1) return 1;
  return 0;
}

/** Označí čerstvo padnuté plechovky ako bonusové 4KA TV Toluén plechovky (bez mult). */
export function markToluenCans(grid: Cell[][], drops: readonly { r: number; c: number }[]): Cell[][] {
  if (!drops.length) return grid;
  const next = grid.map((row) => row.slice());
  for (const d of drops) {
    const cell = next[d.r]?.[d.c];
    if (!cell || cell.kind !== "mult") continue;
    const { mult: _m, heal: _h, healHp: _hh, ...rest } = cell;
    next[d.r]![d.c] = { ...rest, toluen: true };
  }
  return next;
}

/** Spočíta nové Toluén plechovky na doske (každý uid najviac raz). */
export function takeNewToluenCans(board: readonly (readonly Cell[])[], seen: Set<number>): number {
  let count = 0;
  for (const row of board) {
    for (const cell of row) {
      if (cell.kind === "mult" && cell.toluen && !seen.has(cell.uid)) {
        seen.add(cell.uid);
        count++;
      }
    }
  }
  return count;
}

/** Poškodenie jedom za 1 ťah podľa počtu nazbieraných Toluén plechoviek. */
export function poisonTickDamage(targetMaxHp: number, cans: number): number {
  if (!(targetMaxHp > 0) || !(cans > 0)) return 0;
  const pct = Math.min(POISON_MAX_TICK_PCT, Math.floor(cans) * POISON_PCT_PER_CAN);
  return r2((targetMaxHp * pct) / 100);
}

/** 4 typy okien vo fronte spinov. */
export type QueueCellKind = "damage" | "brutal" | "healing" | "nothing";

export function classifyQueueKind(damage: number, heal: number, targetMaxHp: number): QueueCellKind {
  if (damage > 0) {
    const ratio = targetMaxHp > 0 ? damage / targetMaxHp : 0;
    return ratio >= QUEUE_BRUTAL_RATIO ? "brutal" : "damage";
  }
  if (heal > 0) return "healing";
  return "nothing";
}

export function queueKindSoundEvent(kind: QueueCellKind): string {
  switch (kind) {
    case "brutal": return "ev_versus_q_brutal";
    case "damage": return "ev_versus_q_damage";
    case "healing": return "ev_versus_q_heal";
    case "nothing": return "ev_versus_q_nothing";
  }
}

export function summarizeQueuedSpin(
  steps: readonly (CombatStep & { damage: number })[],
  attackerMaxHp: number,
  targetMaxHp: number,
  doubleDmgActive = false,
  lastBreathActive = false,
): { damage: number; heal: number; kind: QueueCellKind; fx: VersusEffectId | null; toluen: number } {
  let damage = 0;
  let heal = 0;
  let fx: VersusEffectId | null = null;
  let toluen = 0;
  let dbl = doubleDmgActive;
  const lb = lastBreathActive;
  for (const st of steps) {
    const trig = codeToEffect(st.fxId);
    if (trig) {
      fx = trig;
      if (trig === "double_dmg") dbl = true;
    }
    if (st.toluen && st.toluen > 0) toluen += st.toluen;
    const lbMul = lb && st.lastBreath !== 1 ? 1 + LAST_BREATH_BONUS : 1;
    if (st.damage > 0) damage = r2(damage + st.damage * lbMul * (dbl ? 2 : 1));
    if (st.healPct && st.healPct > 0) heal = r2(heal + healHp(attackerMaxHp, st.healPct));
  }
  return { damage, heal, kind: classifyQueueKind(damage, heal, targetMaxHp), fx, toluen };
}
