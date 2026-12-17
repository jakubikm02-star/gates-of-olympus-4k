import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DECK_SYMBOLS, DECK_TIERS, type RevealItem } from "./deck.ts";
import {
  TEAR_COMPLETE_THRESHOLD,
  cardStats,
  classifyReveal,
  computeTearProgress,
  highRarityBadge,
  remainingCount,
} from "./pack-reveal.ts";

describe("ULT-50 pack-reveal choreografia", () => {
  it("klasifikuje položky do 3 úrovní (common / support / high)", () => {
    const bpNew: RevealItem = { kind: "blueprint", id: DECK_SYMBOLS[9]!.id, duplicate: false };
    const bpDup: RevealItem = { kind: "blueprint", id: DECK_SYMBOLS[9]!.id, duplicate: true };
    assert.equal(classifyReveal({ kind: "part", id: "cip", n: 2 }), "common");
    assert.equal(classifyReveal({ kind: "part", id: "gastrace", n: 1 }), "common");
    assert.equal(classifyReveal({ kind: "part", id: "paas", n: 1 }), "support");
    assert.equal(classifyReveal({ kind: "part", id: "pokuta", n: 1 }), "support");
    assert.equal(classifyReveal({ kind: "part", id: "zlaty_rj45", n: 1 }), "support");
    assert.equal(classifyReveal({ kind: "part", id: "pervitin", n: 1 }), "high");
    assert.equal(classifyReveal(bpNew), "high");
    assert.equal(classifyReveal(bpDup), "high");
  });

  it("počíta ZOSTÁVA: N správne a nikdy nejde pod 0", () => {
    assert.equal(remainingCount(5, 0), 4);
    assert.equal(remainingCount(5, 3), 1);
    assert.equal(remainingCount(5, 4), 0);
    assert.equal(remainingCount(5, 10), 0);
    assert.equal(remainingCount(0, 0), 0);
  });

  it("computeTearProgress mapuje potiahnutie doprava plynulo do [0, 1]", () => {
    assert.equal(computeTearProgress(-40, 200), 0);
    assert.equal(computeTearProgress(0, 200), 0);
    const mid = computeTearProgress(62, 200);
    assert.ok(mid > 0.4 && mid < 0.6, "mid=" + mid);
    assert.ok(computeTearProgress(140, 200) >= TEAR_COMPLETE_THRESHOLD);
    assert.equal(computeTearProgress(500, 200), 1);
  });

  it("odznak a štatistiky pre blueprint a najvzácnejší dielik", () => {
    const sym = DECK_SYMBOLS.find((s) => s.tierIndex >= 1)!;
    const bpNew: RevealItem = { kind: "blueprint", id: sym.id, duplicate: false };
    const bpDup: RevealItem = { kind: "blueprint", id: sym.id, duplicate: true };
    const ultraPart: RevealItem = { kind: "part", id: "pervitin", n: 2 };

    assert.deepEqual(highRarityBadge(bpNew), { text: "NOVÁ", kind: "new" });
    assert.deepEqual(highRarityBadge(bpDup), { text: "DUPLICITA", kind: "dupe" });
    assert.deepEqual(highRarityBadge(ultraPart), { text: "+2", kind: "count" });

    const stats = cardStats(bpNew, DECK_TIERS[sym.tierIndex]!);
    assert.equal(stats.length, 4);
    assert.equal(stats[0]!.label, "TIER");
    assert.equal(stats[1]!.label, "SLOT");
    assert.equal(stats[2]!.label, "SILA");
    assert.equal(stats[3]!.label, "VÝPLATA");
    assert.ok(stats[3]!.value.startsWith("×"));

    const pStats = cardStats(ultraPart, DECK_TIERS[0]!);
    assert.equal(pStats.length, 3);
    assert.equal(pStats[2]!.value, "×2");
  });
});
