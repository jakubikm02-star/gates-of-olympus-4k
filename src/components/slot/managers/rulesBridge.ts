/**
 * Most medzi obrazovkou zbierky a pravidlami manažérov.
 * Číta src/lib/slot/managers.ts. Nič nezapisuje do parkizmus.deck.v1.
 */
import type { ManagersState, ManagerDuplicate, ManagerContrabandOffer, ManagerCharacterId } from "../../../lib/slot/managers";

import { customOf, headlineOf, templateOf } from "../../../lib/slot/custom-managers";

const rulesModules = import.meta.glob<Record<string, unknown>>("../../../lib/slot/managers.ts", { eager: true });
const mod = Object.values(rulesModules)[0] ?? {};

function fn<T>(name: string): T {
  const v = mod[name];
  if (typeof v !== "function") throw new Error("Chýba pravidlo " + name);
  return v as T;
}

export type { ManagersState, ManagerDuplicate, ManagerContrabandOffer };

export const rulesReady = typeof mod.addManager === "function" && typeof mod.managerBonusText === "function";

export const emptyManagers = () => fn<() => ManagersState>("emptyManagers")();
export const sanitizeManagersState = (raw: unknown) => fn<(raw: unknown) => ManagersState>("sanitizeManagersState")(raw);
export const addManager = (state: ManagersState, id: string, count = 1, rng: () => number = Math.random) =>
  fn<(state: ManagersState, id: string, count?: number, rng?: () => number) => ManagersState>("addManager")(state, id, count, rng);

export const managerBonusText = (character: string, tierIndex: number, rank = 0) =>
  fn<(character: string, tierIndex: number, rank?: number) => string>("managerBonusText")(character, tierIndex, rank);

export const managerRankOf = (state: ManagersState, versionId: string) =>
  fn<(state: ManagersState, versionId: string) => number>("managerRankOf")(state, versionId);

export const pendingDuplicates = (state: ManagersState, versionId: string) =>
  fn<(state: ManagersState, versionId: string) => ManagerDuplicate[]>("pendingDuplicates")(state, versionId);

export const formatManagerOffer = (offer: ManagerContrabandOffer) =>
  fn<(offer: ManagerContrabandOffer) => string>("formatManagerOffer")(offer);

export const canUpgradeManager = (state: ManagersState, versionId: string) =>
  fn<(state: ManagersState, versionId: string) => { ok: boolean; reason?: string; currentRank: number; nextRank?: number; duplicatesHave: number }>("canUpgradeManager")(state, versionId);

export const applyManagerUpgrade = (state: ManagersState, versionId: string, key?: string) =>
  fn<(state: ManagersState, versionId: string, key?: string) => { ok: true; state: ManagersState; rank: number } | { ok: false; reason: string }>("applyManagerUpgrade")(state, versionId, key);

export const applyManagerDismantle = (state: ManagersState, versionId: string, key?: string) =>
  fn<(state: ManagersState, versionId: string, key?: string) => { ok: true; state: ManagersState; offer: ManagerContrabandOffer } | { ok: false; reason: string }>("applyManagerDismantle")(state, versionId, key);

export const RANK_NAMES = (mod.MANAGER_RANK_NAMES ?? { 0: "BASE", 1: "PRO", 2: "PRO PLUS", 3: "PRO MAX", 4: "ULTRA" }) as Record<number, string>;

export function versionId(character: string, tier: number): string {
  return `mgr-${character}-t${tier}`;
}

export function previewManagersState(ownedKeys: Iterable<string>, active: string[], pending: ManagersState["pendingSwap"]): ManagersState {
  const owned: Record<string, number> = {};
  for (const raw of ownedKeys) {
    const k = raw.startsWith("mgr-") ? raw : `mgr-${raw}`;
    owned[k] = (owned[k] ?? 0) + 1;
  }
  let st = sanitizeManagersState({ v: 1, owned, active, pendingSwap: pending, ranks: {}, duplicates: {} });
  // Ukážkové duplikáty náhľadu, s pevnou ponukou, aby snímka bola opakovateľná.
  let seed = 20261225;
  const rng = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const extras: [string, number][] = [
    ["mgr-zlodej-t3", 2],
    ["mgr-pokutomat-t4", 1],
    ["mgr-inkasak-t4", 1],
    ["mgr-krovinorez-t2", 1],
    ["mgr-demon-t2", 1],
    ["mgr-motorka-t3", 1],
  ];
  for (const [id, n] of extras) {
    if ((st.owned[id] ?? 0) > 0) st = addManager(st, id, n, rng);
  }
  return st;
}

export type TriggerKind = "peniaze" | "kontraband" | "pro_zber" | "tikety" | "bonusy" | "versus";

export interface TriggerPreview {
  hit: boolean;
  title: string;
  detail: string;
  character: ManagerCharacterId | string;
}

export function simulateManagerTrigger(
  state: ManagersState,
  character: string,
  role: string,
  tierIndex: number,
  rng: () => number = Math.random,
): TriggerPreview {
  const rank = managerRankOf(state, versionId(character, tierIndex + 1));
  const text = managerBonusText(character, tierIndex, rank);
  const roll = rng();
  const powerFn = mod.managerVersionPower as ((c: string, t: number, r?: number) => { percent: number; damage?: number }) | undefined;
  const power = powerFn ? powerFn(character, tierIndex, rank) : { percent: 0 };
  const chance = Math.min(1, Math.max(0, power.percent));

  const custom = customOf(character)?.def;
  if (custom) {
    const hit = templateOf(custom.template).kind === "boost" || roll < chance;
    return { hit, character, title: hit ? "MANAŽÉR ZASIAHOL" : "MANAŽÉR NEZASIAHOL", detail: hit ? headlineOf(custom) : text + "." };
  }
  if (role === "pro_zber" || role === "pro") {
    const hit = roll < chance;
    return {
      hit,
      character,
      title: hit ? "MANAŽÉR ZASIAHOL" : "MANAŽÉR NEZASIAHOL",
      detail: hit ? "Výhra symbolom sa do postupu na PRO započítala 2× namiesto 1×." : "Výhra symbolom sa započítala 1×. Dvojitý zápis nepadol.",
    };
  }
  if (role === "tikety") {
    const hit = roll < chance;
    return {
      hit,
      character,
      title: hit ? "MANAŽÉR ZASIAHOL" : "MANAŽÉR NEZASIAHOL",
      detail: hit ? "Manažér pridal jeden krok tiketu." : "Krok tiketu ostal bez zásahu manažéra.",
    };
  }
  if (character === "magda") {
    const hit = roll < chance;
    return {
      hit,
      character,
      title: hit ? "MANAŽÉR ZASIAHOL" : "MANAŽÉR NEZASIAHOL",
      detail: hit ? "Magda od vedľa zmenila negatívnu plechovku na kladnú." : "Magda sa práve nepozerala cez kukátko. Plechovka ostala negatívna.",
    };
  }
  if (role === "kontraband") {
    const hit = roll < chance;
    return {
      hit,
      character,
      title: hit ? "MANAŽÉR ZASIAHOL" : "MANAŽÉR NEZASIAHOL",
      detail: hit ? "Zvýšená šanca zabrala: padol drop kontrabandu navyše." : "Drop kontrabandu navyše teraz nepadol.",
    };
  }
  if (role === "versus") {
    return {
      hit: true,
      character,
      title: "MANAŽÉR ZASIAHOL",
      detail: `Vo Versus platí ${text}.`,
    };
  }
  if (role === "bonusy") {
    return {
      hit: true,
      character,
      title: "MANAŽÉR ZASIAHOL",
      detail: `Pasívny bonus platí: ${text}.`,
    };
  }
  if (role === "zasah") {
    const hit = roll < chance;
    return {
      hit,
      character,
      title: hit ? "MANAŽÉR ZASIAHOL" : "MANAŽÉR NEZASIAHOL",
      detail: hit ? "Separ zastavil hit Finančnej správy a anuloval 1 hit." : `Hit Finančnej správy ostal. ${text}.`,
    };
  }
  return {
    hit: true,
    character,
    title: "MANAŽÉR ZASIAHOL",
    detail: `Peňažná výhra dostala ${text}.`,
  };
}
