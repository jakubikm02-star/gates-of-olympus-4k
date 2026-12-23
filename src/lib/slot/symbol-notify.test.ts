import { describe, expect, it } from "vitest";
import {
  MAX_LEVEL,
  compareSlotSymbol,
  deckAttention,
  deckBadgeCount,
  potentialAttentionIds,
  slotAttention,
  slotBadgeCount,
  starterDeck,
  swapAttentionIds,
  symbolDef,
  symbolPower,
  type DeckState,
} from "./deck";

const RICH = 1_000_000;
const FULL_PARTS = { cip: 500, gastrace: 500, paas: 500, pokuta: 500, zlaty_rj45: 500, pervitin: 500 };

describe("ULT-85: notifikácie a rozlíšenie sily symbolov (silnejší teraz vs. potenciál po vylepšení)", () => {
  it("neosadený symbol silnejší už teraz → stronger_now, swapAttentionIds a badge", () => {
    const s: DeckState = {
      ...starterDeck(),
      owned: {
        ...starterDeck().owned,
        rj45: { level: 1 }, // sila 10
        "rj45-t2": { level: 1 }, // sila 16
      },
    };
    const cmp = compareSlotSymbol(s, 1, "rj45-t2", 0);
    expect(cmp.relation).toBe("stronger_now");
    expect(cmp.currentPower).toBe(16);
    expect(cmp.equippedPower).toBe(10);
    expect(cmp.currentDelta).toBe(6);

    expect(swapAttentionIds(s, 1)).toEqual(["rj45-t2"]);
    expect(potentialAttentionIds(s, 1)).toEqual([]);
    const sa = slotAttention(s, 1, 0);
    expect(sa.swap).toBe(1);
    expect(sa.potential).toBe(0);
    expect(sa.total).toBe(1);
    expect(deckBadgeCount(s, 0)).toBe(1);
  });

  it("nový symbol zatiaľ slabší než vylepšený aktuálny, ale po vylepšení silnejší → potential + notifikácia", () => {
    const s: DeckState = {
      ...starterDeck(),
      owned: {
        ...starterDeck().owned,
        rj45: { level: 8 }, // sila 10 + 2*7 = 24, max Lv10 = 28
        "rj45-t2": { level: 1 }, // sila 16, max Lv10 = 43
      },
    };

    const cmpNoRes = compareSlotSymbol(s, 1, "rj45-t2", 0);
    expect(cmpNoRes.relation).toBe("potential");
    expect(cmpNoRes.equippedPower).toBe(24);
    expect(cmpNoRes.currentPower).toBe(16);
    expect(cmpNoRes.currentDelta).toBe(-8);
    expect(cmpNoRes.potentialPower).toBe(43);
    expect(cmpNoRes.equippedPotential).toBe(28);
    expect(cmpNoRes.potentialGain).toBe(19);
    expect(cmpNoRes.canSurpassWithCurrentResources).toBe(false);

    // Notifikácia svieti aj keď je aktuálny symbol zatiaľ silnejší
    expect(swapAttentionIds(s, 1)).toEqual([]);
    expect(potentialAttentionIds(s, 1)).toEqual(["rj45-t2"]);
    const sa = slotAttention(s, 1, 0);
    expect(sa.swap).toBe(0);
    expect(sa.potential).toBe(1);
    expect(sa.total).toBe(1);
    expect(deckAttention(s, 0).potentials).toBe(1);
    expect(deckBadgeCount(s, 0)).toBe(1);

    // S dostatočnými zdrojmi vie predbehnúť aktuálny symbol už aktuálnym vylepšovaním
    const richState: DeckState = { ...s, parts: { ...FULL_PARTS } };
    const cmpRich = compareSlotSymbol(richState, 1, "rj45-t2", RICH);
    expect(cmpRich.relation).toBe("potential");
    expect(cmpRich.canSurpassWithCurrentResources).toBe(true);
    expect(cmpRich.affordableLevel).toBe(MAX_LEVEL);
    expect(cmpRich.affordablePower).toBe(43);
  });

  it("aktuálny symbol na Lv 10 PRO vs. nový vyšší tier na Lv 1 Base → potential porovnaný na PRO", () => {
    const s: DeckState = {
      ...starterDeck(),
      owned: {
        ...starterDeck().owned,
        rj45: { level: 10, proRank: 1 }, // PRO10 = 47
        "rj45-t2": { level: 1 }, // Lv1 Base = 16, PRO10 = 64
      },
    };
    const eqDef = symbolDef("rj45")!;
    const candDef = symbolDef("rj45-t2")!;
    const cmp = compareSlotSymbol(s, 1, "rj45-t2", 0);

    expect(cmp.relation).toBe("potential");
    expect(cmp.equippedPower).toBe(symbolPower(eqDef, 10, 1));
    expect(cmp.currentPower).toBe(symbolPower(candDef, 1, 0));
    expect(cmp.currentDelta).toBeLessThan(0);
    expect(cmp.potentialProRank).toBe(1);
    expect(cmp.potentialPower).toBe(symbolPower(candDef, 10, 1));
    expect(cmp.potentialPower).toBeGreaterThan(cmp.equippedPower);
    expect(potentialAttentionIds(s, 1)).toEqual(["rj45-t2"]);
  });

  it("starší nižší tier je slabší aj po max. vylepšení → weaker a žiadna zavádzajúca notifikácia", () => {
    const s: DeckState = {
      ...starterDeck(),
      owned: {
        ...starterDeck().owned,
        rj45: { level: 1 }, // Tier 0, Lv1 = 10, max = 28
        "rj45-t2": { level: 1 }, // Tier 1, Lv1 = 16, max = 43
      },
      equipped: ["rj45-t2", ...starterDeck().equipped.slice(1)],
    };

    const cmp = compareSlotSymbol(s, 1, "rj45", RICH);
    expect(cmp.relation).toBe("weaker");
    expect(swapAttentionIds(s, 1)).toEqual([]);
    expect(potentialAttentionIds(s, 1)).toEqual([]);
    expect(slotBadgeCount(s, 1, 0)).toBe(0);
  });

  it("neodomknutý blueprint vyššieho tieru presne rozlišuje silnejší teraz vs. potenciál", () => {
    const sStronger: DeckState = {
      ...starterDeck(),
      blueprints: { "rj45-t2": 1 },
    };
    expect(compareSlotSymbol(sStronger, 1, "rj45-t2", 0).relation).toBe("stronger_now");

    const sPotential: DeckState = {
      ...starterDeck(),
      owned: { ...starterDeck().owned, rj45: { level: 10 } }, // sila 28
      blueprints: { "rj45-t2": 1 }, // Lv1 = 16, max = 43
      parts: { ...FULL_PARTS },
    };
    const cmp = compareSlotSymbol(sPotential, 1, "rj45-t2", RICH);
    expect(cmp.owned).toBe(false);
    expect(cmp.relation).toBe("potential");
    expect(cmp.currentDelta).toBe(-12);
    expect(cmp.potentialPower).toBe(43);
    expect(cmp.canSurpassWithCurrentResources).toBe(true);
  });

  it("muteUpgrades = true stlmí iba upgrade, ale zachová swap, potential aj blueprint", () => {
    const s: DeckState = {
      ...starterDeck(),
      parts: { ...FULL_PARTS },
      owned: {
        ...starterDeck().owned,
        rj45: { level: 8 }, // vylepšiteľný na 9, sila 24
        "rj45-t2": { level: 1 }, // potential (sila 16, max 43)
      },
    };
    const on = deckAttention(s, RICH, false);
    const off = deckAttention(s, RICH, true);

    expect(on.upgrades).toBe(9);
    expect(off.upgrades).toBe(0);
    expect(on.potentials).toBe(1);
    expect(off.potentials).toBe(1);
    expect(off.total).toBe(1);
    expect(slotAttention(s, 1, RICH, true).potential).toBe(1);
    expect(slotAttention(s, 1, RICH, true).total).toBe(1);
  });
});
