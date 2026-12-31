import {
  MAX_PRO_RANK,
  PART_IDS,
  duplicateParts,
  emptyParts,
  proRankOf,
  symbolDef,
  type DeckState,
  type PartBag,
  type ProRank,
} from "./deck.ts";

/** Každý krok BASE → PRO → PRO PLUS → PRO MAX → ULTRA spotrebuje jednu ďalšiu kópiu. */
export const COPIES_TO_ULTRA = MAX_PRO_RANK;

export interface UltraCopies {
  owned: boolean;
  rank: ProRank;
  duplicates: number;
  /** Kópie od BASE: už zlúčené + pripravené na zlúčenie, najviac 4. */
  progress: number;
  /** Koľko nevyužitých kópií treba ponechať do dosiahnutia ULTRA. */
  keep: number;
  /** Koľko ďalších kópií ešte chýba do ULTRA. */
  missing: number;
  surplus: number;
  unlockBlueprints: number;
}

const clean = (n: unknown): number =>
  typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;

export function ultraCopies(deck: DeckState, id: string): UltraCopies {
  const duplicates = clean(deck.blueprints[id]);
  const rank = proRankOf(deck, id);
  if (!deck.owned[id] || !symbolDef(id)) {
    return { owned: false, rank, duplicates: 0, progress: 0, keep: 0, missing: 0, surplus: 0, unlockBlueprints: duplicates };
  }
  const remaining = Math.max(0, COPIES_TO_ULTRA - rank);
  const keep = Math.min(duplicates, remaining);
  return {
    owned: true,
    rank,
    duplicates,
    progress: rank + keep,
    keep,
    missing: remaining - keep,
    surplus: Math.max(0, duplicates - remaining),
    unlockBlueprints: 0,
  };
}

export interface SurplusItem {
  id: string;
  count: number;
  keep: number;
  duplicates: number;
  rank: ProRank;
  reward: PartBag;
}

export interface SurplusPlan {
  items: SurplusItem[];
  total: number;
  reward: PartBag;
}

export function surplusPlan(deck: DeckState, onlyId?: string): SurplusPlan {
  const ids = onlyId !== undefined ? [onlyId] : Object.keys(deck.owned).sort();
  const items: SurplusItem[] = [];
  const reward = emptyParts();
  let total = 0;
  for (const id of ids) {
    const def = symbolDef(id);
    if (!def) continue;
    const c = ultraCopies(deck, id);
    if (!c.owned || c.surplus <= 0) continue;
    // Poškodené neuložené hodnoty nerozoberáme.
    if (deck.blueprints[id] !== c.duplicates) continue;
    const one = duplicateParts(def);
    const itemReward = emptyParts();
    for (const p of PART_IDS) {
      itemReward[p] = one[p] * c.surplus;
      reward[p] += itemReward[p];
    }
    total += c.surplus;
    items.push({ id, count: c.surplus, keep: c.keep, duplicates: c.duplicates, rank: c.rank, reward: itemReward });
  }
  return { items, total, reward };
}

export function sameSurplusPlan(a: SurplusPlan, b: SurplusPlan): boolean {
  return a.total === b.total &&
    a.items.length === b.items.length &&
    a.items.every((x, i) => {
      const y = b.items[i]!;
      return x.id === y.id && x.count === y.count && x.keep === y.keep &&
        x.duplicates === y.duplicates && x.rank === y.rank &&
        PART_IDS.every((p) => x.reward[p] === y.reward[p]);
    }) &&
    PART_IDS.every((p) => a.reward[p] === b.reward[p]);
}

/** Rovnaká odmena ako pri rozobratí jednej kópie; uloží sa celý potvrdený plán naraz. */
export function applySurplusDismantle(
  deck: DeckState,
  confirmed: SurplusPlan,
  onlyId?: string,
): { ok: true; state: DeckState; converted: PartBag; total: number } | { ok: false; reason: string; current: SurplusPlan } {
  const current = surplusPlan(deck, onlyId);
  if (!sameSurplusPlan(confirmed, current)) {
    return { ok: false, reason: "Počty kópií sa zmenili. Skontroluj aktualizovaný prehľad.", current };
  }
  if (current.total === 0) return { ok: false, reason: "Nemáš žiadne kópie navyše.", current };
  const parts = { ...deck.parts };
  for (const p of PART_IDS) {
    parts[p] += current.reward[p];
    if (parts[p] > 1_000_000) {
      return { ok: false, reason: "Kontrabandu by bolo viac, než sa dá uložiť. Najprv ho použi alebo predaj.", current };
    }
  }
  const blueprints = { ...deck.blueprints };
  for (const item of current.items) {
    if (item.keep > 0) blueprints[item.id] = item.keep;
    else delete blueprints[item.id];
  }
  return { ok: true, state: { ...deck, blueprints, parts }, converted: current.reward, total: current.total };
}

export function ultraProgressText(c: UltraCopies): string {
  if (!c.owned) return "Na odomknutie";
  if (c.rank >= MAX_PRO_RANK) return "ULTRA dosiahnuté";
  return "Postup na ULTRA: " + c.progress + "/4";
}
