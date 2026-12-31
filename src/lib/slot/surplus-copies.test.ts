import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyDismantleDuplicate, applyProUpgrade, starterDeck, type ProRank } from "./deck.ts";
import { applySurplusDismantle, surplusPlan, ultraCopies } from "./surplus-copies.ts";

describe("Kópie do ULTRA a kópie navyše", () => {
  it("každý stupeň ponechá presne toľko kópií, koľko treba do ULTRA", () => {
    for (const rank of [0, 1, 2, 3, 4] as ProRank[]) {
      for (let n = 0; n <= 7; n++) {
        const d = starterDeck();
        d.owned.rj45 = { level: 1, proRank: rank, wins: 100 };
        d.blueprints.rj45 = n;
        const c = ultraCopies(d, "rj45");
        assert.equal(c.keep, Math.min(n, 4 - rank));
        assert.equal(c.surplus, Math.max(0, n - (4 - rank)));
        assert.equal(c.progress, Math.min(4, rank + n));
      }
    }
  });

  it("rovnaká odmena ako opakované rozobratie jednej kópie a zachovanie ULTRA", () => {
    let d = starterDeck();
    d.owned.rj45 = { level: 1, wins: 100 };
    d.owned.router = { level: 3, proRank: 2 };
    d.owned.hap = { level: 10, proRank: 4, wins: 100 };
    d.blueprints = { rj45: 6, router: 3, hap: 3, "rj45-t2": 2 };
    const original = structuredClone(d);
    let expected = d;
    for (const id of ["rj45", "rj45", "router", "hap", "hap", "hap"]) {
      const r = applyDismantleDuplicate(expected, id);
      assert.ok(r.ok);
      if (r.ok) expected = r.state;
    }
    const plan = surplusPlan(d);
    assert.equal(plan.total, 6);
    const r = applySurplusDismantle(d, plan);
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.deepEqual(d, original);
    assert.deepEqual(r.state.parts, expected.parts);
    assert.deepEqual(r.state.blueprints, { rj45: 4, router: 2, "rj45-t2": 2 });
    assert.equal(applySurplusDismantle(r.state, plan).ok, false);
    d = r.state;
    for (const id of ["rj45", "rj45", "rj45", "rj45", "router", "router"]) {
      const up = applyProUpgrade(d, id);
      assert.ok(up.ok);
      if (up.ok) d = up.state;
    }
    assert.equal(d.owned.rj45!.proRank, 4);
    assert.equal(d.owned.router!.proRank, 4);
  });

  it("jednotlivý symbol nemení ostatné a zmenený plán sa nevykoná", () => {
    const d = starterDeck();
    d.blueprints = { rj45: 5, router: 7 };
    const one = surplusPlan(d, "router");
    const r = applySurplusDismantle(d, one, "router");
    assert.ok(r.ok);
    if (r.ok) assert.deepEqual(r.state.blueprints, { rj45: 5, router: 4 });
    d.blueprints.router = 6;
    assert.equal(applySurplusDismantle(d, one, "router").ok, false);
    assert.equal(ultraCopies(d, "rj45-t2").surplus, 0);
  });
});
