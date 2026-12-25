import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  MAX_LEVEL,
  PART_IDS,
  collectionPotentialUpgradeIds,
  collectionPotentialUpgradeReady,
  compareSlotSymbol,
  potentialAttentionIds,
  starterDeck,
  symbolDef,
  upgradeCost,
  type DeckState,
  type PartBag,
} from "./deck";

const RICH = 1_000_000;

/** Kontraband presne na cenu ďalšieho levelu daného symbolu (nič navyše). */
function exactParts(id: string, level: number): PartBag {
  return { ...upgradeCost(symbolDef(id)!, level).parts };
}
function minusOne(parts: PartBag): PartBag {
  const out = { ...parts };
  const id = PART_IDS.find((p) => out[p] > 0)!;
  out[id] -= 1;
  return out;
}

/** Potenciál podľa výplaty: nasadený rj45 PRO Lv 10 (zobrazená sila 1498), vlastnený rj45-t2 Lv 1 (1100, max Base 1235, s PRO viac). */
function potentialState(parts: PartBag): DeckState {
  const base = starterDeck();
  return {
    ...base,
    parts: { ...base.parts, ...parts },
    owned: { ...base.owned, rj45: { level: 10, proRank: 1 }, "rj45-t2": { level: 1 } },
  };
}

describe("ULT-138: zbierka symbolov – vyšší potenciál, ktorý sa dá vylepšiť za kontraband", () => {
  it("potenciál + kontraband presne na ďalší level → značka", () => {
    const s = potentialState(exactParts("rj45-t2", 1));
    expect(compareSlotSymbol(s, 1, "rj45-t2", RICH).relation).toBe("potential");
    expect(collectionPotentialUpgradeReady(s, 1, "rj45-t2", RICH)).toBe(true);
    expect(collectionPotentialUpgradeIds(s, 1, RICH)).toEqual(["rj45-t2"]);
  });

  it("potenciál, ale o 1 kus kontrabandu menej → bez značky (bodka potenciálu ostáva)", () => {
    const s = potentialState(minusOne(exactParts("rj45-t2", 1)));
    expect(potentialAttentionIds(s, 1)).toEqual(["rj45-t2"]);
    expect(collectionPotentialUpgradeReady(s, 1, "rj45-t2", RICH)).toBe(false);
    expect(collectionPotentialUpgradeIds(s, 1, RICH)).toEqual([]);
  });

  it("kontraband stačí, ale kredit na ďalší level nie → vylepšenie nie je možné, bez značky", () => {
    const s = potentialState(exactParts("rj45-t2", 1));
    const price = upgradeCost(symbolDef("rj45-t2")!, 1).credits;
    expect(collectionPotentialUpgradeReady(s, 1, "rj45-t2", price)).toBe(true);
    expect(collectionPotentialUpgradeReady(s, 1, "rj45-t2", price - 1)).toBe(false);
  });

  it("nasadený symbol, symbol silnejší už teraz a slabší symbol značku nedostanú", () => {
    const full = { cip: 500, gastrace: 500, paas: 500, pokuta: 500, zlaty_rj45: 500, pervitin: 500 } as PartBag;
    const pot = potentialState(full);
    expect(collectionPotentialUpgradeReady(pot, 1, "rj45", RICH)).toBe(false);

    const stronger: DeckState = { ...starterDeck(), parts: full, owned: { ...starterDeck().owned, rj45: { level: 1 }, "rj45-t2": { level: 1 } } };
    expect(compareSlotSymbol(stronger, 1, "rj45-t2", RICH).relation).toBe("stronger_now");
    expect(collectionPotentialUpgradeReady(stronger, 1, "rj45-t2", RICH)).toBe(false);

    const weaker: DeckState = {
      ...starterDeck(),
      parts: full,
      owned: { ...starterDeck().owned, rj45: { level: 1 }, "rj45-t2": { level: 1 } },
      equipped: ["rj45-t2", ...starterDeck().equipped.slice(1)],
    };
    expect(compareSlotSymbol(weaker, 1, "rj45", RICH).relation).toBe("weaker");
    expect(collectionPotentialUpgradeReady(weaker, 1, "rj45", RICH)).toBe(false);
  });

  it("MAX level sa už nedá vylepšiť o level → bez značky; neodomknutý blueprint tiež nie", () => {
    const full = { cip: 500, gastrace: 500, paas: 500, pokuta: 500, zlaty_rj45: 500, pervitin: 500 } as PartBag;
    const base = starterDeck();
    // rj45-t2 na MAX Lv 10 Base (sila 43) vs. nasadený rj45 Lv 7 ULTRA (sila 43): rovnaká sila teraz, potenciál cez PRO.
    const maxed: DeckState = { ...base, parts: full, owned: { ...base.owned, rj45: { level: 7, proRank: 4 }, "rj45-t2": { level: MAX_LEVEL } } };
    expect(compareSlotSymbol(maxed, 1, "rj45-t2", RICH).relation).toBe("potential");
    expect(collectionPotentialUpgradeReady(maxed, 1, "rj45-t2", RICH)).toBe(false);
    const locked: DeckState = { ...base, parts: full, owned: { ...base.owned, rj45: { level: 10, proRank: 1 } }, blueprints: { "rj45-t2": 1 } };
    expect(collectionPotentialUpgradeReady(locked, 1, "rj45-t2", RICH)).toBe(false);
  });

  it("symbol z iného slotu sa v zbierke tohto slotu neoznačí", () => {
    const s = potentialState(exactParts("rj45-t2", 1));
    expect(collectionPotentialUpgradeReady(s, 2, "rj45-t2", RICH)).toBe(false);
  });

  it("UI: značka je v zozname Vymeniť v slote popri bodke potenciálu a rešpektuje reduced motion", () => {
    const ui = readFileSync(new URL("../../components/slot/CarPlayDeck.tsx", import.meta.url), "utf8");
    expect(ui).toContain("collectionPotentialUpgradeReady(deck, slot, d.id, credits)");
    expect(ui).toContain('className="cpd-upready"');
    const css = readFileSync(new URL("../../components/slot/carplay-deck.css", import.meta.url), "utf8");
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.cpd-upready \{ animation: none; \}/);
  });
});
