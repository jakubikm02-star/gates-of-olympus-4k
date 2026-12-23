import { describe, it, expect } from "vitest";
import { DECK_PACKS, packDetailInfo, packTierDropTable, rxRandomPackTable, openRandomRxPack, starterDeck } from "./deck";

describe("detail balíčka", () => {
  it("tiery sedia na packTierDropTable a súčet je ~100 %", () => {
    for (const p of DECK_PACKS) {
      const info = packDetailInfo(p);
      const table = packTierDropTable(p.tierIndex);
      expect(info.tiers.map((t) => [t.tierIndex, t.pct])).toEqual(table.map((e) => [e.tierIndex, e.pct]));
      const sum = info.tiers.reduce((a, t) => a + t.pct, 0);
      expect(Math.abs(sum - 100)).toBeLessThanOrEqual(0.3);
      expect(info.tiers.every((t) => t.cards > 0)).toBe(true);
      expect(info.hasBase).toBe(info.tiers.some((t) => t.tierIndex === 0));
    }
  });
  it("RNG výdaj: súčet 100 % a klesajúce šance", () => {
    for (let m = 0; m < DECK_PACKS.length; m++) {
      const t = rxRandomPackTable(m);
      expect(t.length).toBe(m + 1);
      expect(Math.abs(t.reduce((a, x) => a + x.weight, 0) - 1)).toBeLessThan(1e-9);
      for (let i = 1; i < t.length; i++) expect(t[i]!.weight).toBeLessThan(t[i - 1]!.weight);
    }
  });
  it("openRandomRxPack ťahá podľa rxRandomPackTable", () => {
    const s = { ...starterDeck(), tokens: 5 };
    const r = openRandomRxPack(s, () => 0);
    expect(r.ok && r.pack.id).toBe(DECK_PACKS[0]!.id);
  });
});
