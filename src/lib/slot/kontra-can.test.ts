/**
 * ULT-34 · 4KA TV Kontraband nosič. Pure: žiadna sieť, žiadny Supabase.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createRng, resolvePaidSpin } from "./engine.ts";
import { FS_RETRIGGER, FS_SPINS, type Cell, type PayId } from "./symbols.ts";
import { DECK_PARTS, PART_IDS } from "./deck.ts";
import { KONTRA_CAN_P, bagSize, collectKontra, markKontraCans, rollKontraCan } from "./kontra-can.ts";

const can = (uid: number, extra: Partial<Cell> = {}): Cell => ({ uid, kind: "mult", mult: 5, ...extra });
const PAY0: PayId = "router";
const pay = (uid: number): Cell => ({ uid, kind: "pay", payId: PAY0 });

describe("4KA TV Kontraband nosič", () => {
  it("šanca nosiča je ~18 % a kus sa ťahá podľa tiketových váh", () => {
    const rng = createRng(77);
    const N = 200_000;
    const seen: Record<string, number> = {};
    let hits = 0;
    for (let i = 0; i < N; i++) {
      const p = rollKontraCan(rng);
      if (!p) continue;
      hits += 1;
      seen[p] = (seen[p] ?? 0) + 1;
    }
    assert.ok(Math.abs(hits / N - KONTRA_CAN_P) < 0.005, "šanca " + hits / N);
    const total = PART_IDS.reduce((a, id) => a + DECK_PARTS[id].ticketWeight, 0);
    for (const id of PART_IDS) {
      const want = DECK_PARTS[id].ticketWeight / total;
      assert.ok(Math.abs((seen[id] ?? 0) / hits - want) < 0.01, id);
    }
  });

  it("farebná Spektrum plechovka nikdy nie je nosič", () => {
    const rng = createRng(5);
    for (let i = 0; i < 5000; i++) assert.equal(rollKontraCan(rng, true), null);
    const g: Cell[][] = [[can(1), can(2)]];
    const out = markKontraCans(g, [{ r: 0, c: 0 }, { r: 0, c: 1 }], () => 0, true, () => true);
    assert.equal(out.marked, 0);
  });

  it("mimo 4KA TV (alebo vo VERSUS) sa nič neoznačí a pôvodná mriežka sa nemení", () => {
    const g: Cell[][] = [[can(1), pay(2)]];
    const off = markKontraCans(g, [{ r: 0, c: 0 }], () => 0, false);
    assert.equal(off.marked, 0);
    assert.equal(off.grid, g);
    const on = markKontraCans(g, [{ r: 0, c: 0 }, { r: 0, c: 1 }], () => 0, true);
    assert.equal(on.marked, 1, "len plechovka, nie symbol");
    assert.ok(on.grid[0]![0]!.kontra);
    assert.equal(g[0]![0]!.kontra, undefined, "pôvodná mriežka ostala");
  });

  it("kus sa zoberie len keď spin vyhrá; mŕtva plechovka ho stratí", () => {
    const g: Cell[][] = [[can(1, { kontra: "cip" }), can(2, { kontra: "gastrace" }), can(3), pay(4)]];
    const won = collectKontra(g, true);
    assert.equal(won.n, 2);
    assert.equal(won.bag.cip, 1);
    assert.equal(won.bag.gastrace, 1);
    assert.equal(bagSize(won.bag), 2);
    const dead = collectKontra(g, false);
    assert.equal(dead.n, 0);
    assert.equal(dead.lost, 2);
    assert.equal(bagSize(dead.bag), 0);
  });

  it("ekonomika: ~0,45–0,8 kusu na 4KA TV bonus (zber len pri výhre)", () => {
    const rng = createRng(2026_12_15);
    const kr = createRng(99);
    const BONUSES = 1500;
    let pieces = 0;
    let shown = 0;
    for (let b = 0; b < BONUSES; b++) {
      let left = FS_SPINS;
      let gm = 0;
      while (left > 0) {
        left -= 1;
        const s = resolvePaidSpin(rng, { ante: false, free: true, globalMult: gm });
        gm = s.globalMult;
        for (let i = 0; i < s.orbs; i++) {
          if (!rollKontraCan(kr)) continue;
          shown += 1;
          if (s.sequenceX > 0) pieces += 1;
        }
        if (s.retrigger) left += FS_RETRIGGER;
      }
    }
    const perBonus = pieces / BONUSES;
    assert.ok(perBonus > 0.45 && perBonus < 0.8, "kusov na bonus " + perBonus);
    assert.ok(shown / BONUSES > 1, "nosičov vidno viac ako 1 na bonus");
  });
});
