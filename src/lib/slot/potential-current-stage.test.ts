import { describe, expect, it } from "vitest";
import {
  MAX_LEVEL,
  PRO_RANKS,
  compareSlotSymbol,
  collectionPotentialUpgradeReady,
  potentialAttentionIds,
  slotAttention,
  starterDeck,
  swapAttentionIds,
  symbolDef,
  symbolDisplayPower,
  type DeckState,
  type ProRank,
} from "./deck";

const FULL_PARTS = { cip: 500, gastrace: 500, paas: 500, pokuta: 500, zlaty_rj45: 500, pervitin: 500 };

function state(candidate: string, equippedRank: ProRank = 1, candidateRank: ProRank = 0, copies = 0): DeckState {
  const base = starterDeck();
  return {
    ...base,
    owned: {
      ...base.owned,
      rj45: { level: MAX_LEVEL, proRank: equippedRank },
      [candidate]: { level: 1, proRank: candidateRank, wins: 100 },
    },
    blueprints: copies ? { [candidate]: copies } : {},
  };
}

describe("ULT-233: potenciál iba na aktuálnom stupni symbolu", () => {
  it("nasadený PRO vs. novší BASE bez duplikátu, ktorý by ho predbehol iba ako PRO → bez značky", () => {
    const s = state("rj45-t2");
    const cmp = compareSlotSymbol(s, 1, "rj45-t2");
    expect(cmp.relation).toBe("weaker");
    expect(cmp.potentialProRank).toBe(0);
    expect(cmp.potentialPower).toBe(symbolDisplayPower(symbolDef("rj45-t2")!, MAX_LEVEL, 0));
    expect(slotAttention(s, 1, 0)).toMatchObject({ swap: 0, potential: 0 });

    const rich: DeckState = { ...s, parts: { ...FULL_PARTS } };
    expect(collectionPotentialUpgradeReady(rich, 1, "rj45-t2", 1_000_000)).toBe(false);
  });

  it("dostupné duplikáty a splnené výhry potenciál nezmenia", () => {
    const s: DeckState = { ...state("rj45-t2", 1, 0, 4), parts: { ...FULL_PARTS } };
    const cmp = compareSlotSymbol(s, 1, "rj45-t2", 1_000_000);
    expect(cmp.affordableProRank).toBe(4);
    expect(cmp.relation).toBe("weaker");
    expect(cmp.potentialPower).toBe(symbolDisplayPower(symbolDef("rj45-t2")!, MAX_LEVEL, 0));
    expect(potentialAttentionIds(s, 1)).toEqual([]);
  });

  it("novší BASE o niekoľko tierov vyšší, ktorého BASE maximum prekoná PRO → Potenciál", () => {
    for (const copies of [0, 4]) {
      const s = state("rj45-dr-fetker", 1, 0, copies);
      const cmp = compareSlotSymbol(s, 1, "rj45-dr-fetker");
      expect(cmp.relation).toBe("potential");
      expect(cmp.potentialProRank).toBe(0);
      expect(cmp.potentialPower).toBe(1622);
      expect(slotAttention(s, 1, 0)).toMatchObject({ swap: 0, potential: 1 });
    }
  });

  it("novší už PRO a silnejší → Silnejší", () => {
    const s = state("rj45-t2", 1, 1);
    expect(compareSlotSymbol(s, 1, "rj45-t2").relation).toBe("stronger_now");
    expect(swapAttentionIds(s, 1)).toEqual(["rj45-t2"]);
    expect(slotAttention(s, 1, 0)).toMatchObject({ swap: 1, potential: 0 });

    const base = state("rj45-sc-patchcord");
    expect(compareSlotSymbol(base, 1, "rj45-sc-patchcord").relation).toBe("stronger_now");
  });

  it("platí pre všetky stupne vrátane vyšších než PRO", () => {
    for (const er of PRO_RANKS) {
      for (const cr of PRO_RANKS) {
        const s = state("rj45-dr-fetker", er, cr, 4);
        const cmp = compareSlotSymbol(s, 1, "rj45-dr-fetker");
        const max = symbolDisplayPower(symbolDef("rj45-dr-fetker")!, MAX_LEVEL, cr);
        const expected = cmp.currentPower > cmp.equippedPower ? "stronger_now" : max > cmp.equippedPower ? "potential" : "weaker";
        expect(cmp.relation).toBe(expected);
        expect(cmp.potentialProRank).toBe(cr);
        expect(cmp.potentialPower).toBe(max);
      }
    }
  });
});
