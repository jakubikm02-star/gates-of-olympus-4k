import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyDismantleDuplicate, applyUnlockBlueprint, starterDeck } from "./deck.ts";
import { addManager, applyManagerDismantle, emptyManagers } from "./managers.ts";
import { duplicatesText, sumCounts, symbolCounts, versionCounts } from "./owned-counts.ts";

describe("Počty vlastnených kusov", () => {
  it("symbol: vlastnená karta plus nevyužité duplikáty", () => {
    const d = starterDeck();
    assert.equal(symbolCounts(d, "rj45").total, 1);
    d.blueprints.rj45 = 2;
    assert.deepEqual(symbolCounts(d, "rj45"), {
      owned: true,
      total: 3,
      duplicates: 2,
      blueprints: 0,
    });

    d.blueprints["rj45-t2"] = 3;
    assert.deepEqual(symbolCounts(d, "rj45-t2"), {
      owned: false,
      total: 0,
      duplicates: 0,
      blueprints: 3,
    });
    const u = applyUnlockBlueprint(d, "rj45-t2", 1_000_000_000);
    assert.ok(u.ok);
    assert.deepEqual(symbolCounts(u.state, "rj45-t2"), {
      owned: true,
      total: 3,
      duplicates: 2,
      blueprints: 0,
    });

    const cut = applyDismantleDuplicate(d, "rj45");
    assert.ok(cut.ok);
    assert.deepEqual(symbolCounts(cut.state, "rj45"), {
      owned: true,
      total: 2,
      duplicates: 1,
      blueprints: 0,
    });
    assert.equal(d.blueprints.rj45, 2);
  });

  it("manažér: súčet cez tiery a pokles po spotrebovaní duplikátu", () => {
    let m = addManager(emptyManagers(), "mgr-magda-t1", 3, () => 0.5);
    m = addManager(m, "mgr-magda-t2", 2, () => 0.5);
    const all = () =>
      sumCounts(
        ["mgr-magda-t1", "mgr-magda-t2", "mgr-magda-t3"].map((id) => versionCounts(m.owned, id)),
      );
    assert.deepEqual(all(), { owned: true, total: 5, duplicates: 3, blueprints: 0 });
    const cut = applyManagerDismantle(m, "mgr-magda-t1");
    assert.ok(cut.ok);
    m = cut.state;
    assert.equal(all().total, 4);
    assert.equal(all().duplicates, 2);
    assert.equal(versionCounts(m.owned, "mgr-magda-t3").total, 0);
  });

  it("slovenské tvary", () => {
    assert.deepEqual([0, 1, 2, 4, 5].map(duplicatesText), [
      "0 duplikátov",
      "+1 duplikát",
      "+2 duplikáty",
      "+4 duplikáty",
      "+5 duplikátov",
    ]);
  });
});
