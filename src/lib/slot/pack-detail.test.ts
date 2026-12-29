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
  it("RNG výdaj: súčet 100 %, na nízkych tieroch klesajúce šance, na najvyššom rastúce (ULT-185)", () => {
    for (let m = 0; m < DECK_PACKS.length; m++) {
      const t = rxRandomPackTable(m);
      expect(t.length).toBe(m + 1);
      expect(Math.abs(t.reduce((a, x) => a + x.weight, 0) - 1)).toBeLessThan(1e-9);
    }
    for (let m = 1; m <= 4; m++) {
      const t = rxRandomPackTable(m);
      for (let i = 1; i < t.length; i++) expect(t[i]!.weight).toBeLessThan(t[i - 1]!.weight);
    }
    const top = rxRandomPackTable(8);
    for (let i = 1; i < top.length; i++) expect(top[i]!.weight).toBeGreaterThan(top[i - 1]!.weight);
    for (let m = 1; m < DECK_PACKS.length; m++) expect(rxRandomPackTable(m)[0]!.weight).toBeLessThan(rxRandomPackTable(m - 1)[0]!.weight);
  });
  it("openRandomRxPack ťahá podľa rxRandomPackTable", () => {
    const s = { ...starterDeck(), tokens: 5 };
    const r = openRandomRxPack(s, () => 0);
    expect(r.ok && r.pack.id).toBe(DECK_PACKS[0]!.id);
  });
  it("ULT-91: každý nižší tier má prísne vyššiu šancu než vlastný tier balíčka, súčet 100 %", () => {
    for (let pt = 1; pt <= 9; pt++) for (const st of [0, 1, 2] as const) {
      const tbl = packTierDropTable(pt, st);
      const sum = tbl.reduce((a, e) => a + e.weight, 0);
      expect(Math.abs(sum - 1)).toBeLessThan(1e-9);
      const ownT = Math.min(pt, Math.max(...tbl.map((e) => e.tierIndex)));
      const w = (ti: number) => tbl.find((e) => e.tierIndex === ti)?.weight ?? 0;
      const low = tbl.map((e) => e.tierIndex).filter((ti) => ti <= ownT).sort((a, b) => a - b);
      const own = low[low.length - 1]!;
      for (let i = 0; i < low.length; i++) for (let j = i + 1; j < low.length; j++) expect(w(low[i]!)).toBeGreaterThan(w(low[j]!));
      for (const e of tbl) if (e.tierIndex > own) expect(e.weight).toBeLessThan(w(own));
      if (st === 0) console.log("T91", pt, tbl.map((e) => e.tierIndex + ":" + e.pct).join(" "));
    }
  });
});
