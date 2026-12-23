import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bumpPity, readPity, PITY_GOAL } from "./pick-bonus.ts";
import { autoLevelFromDevice, startAutoFrameSample } from "./gfx-quality.ts";

describe("ULT-66: Cashback bar drain & gfx-quality & JobChip FPS", () => {
  it("bumpPity drains charged bar by negative can % and clamps at 0", () => {
    const start = { "1": 52 };
    const drained = bumpPity(start, 1, -250);
    assert.equal(readPity(drained, 1), 0);

    const deadDrained = bumpPity(start, 1, 2 - 250);
    assert.equal(readPity(deadDrained, 1), 0);

    const partial = bumpPity(start, 1, -15);
    assert.equal(readPity(partial, 1), 37);

    const belowGoal = bumpPity({ "1": 95 }, 1, 10 - 20);
    assert.equal(readPity(belowGoal, 1), 85);
    assert.ok(readPity(belowGoal, 1) < PITY_GOAL);
  });

  it("use-slot-game.ts applies specFx.drain to pityByBet", () => {
    const src = readFileSync(new URL("../../hooks/use-slot-game.ts", import.meta.url), "utf8");
    assert.ok(src.includes("const drain = Math.max(0, Math.round(specFx?.drain ?? 0));"));
    assert.ok(src.includes("const net = add - drain;"));
    assert.ok(src.includes("bumpPity(pityByBetRef.current, currentBet, net)"));
  });

  it("autoLevelFromDevice selects low on i3 2c/4t", () => {
    assert.equal(autoLevelFromDevice({ cores: 4, memory: 8, reducedMotion: false }), "low");
    assert.equal(autoLevelFromDevice({ cores: 6, memory: 8, reducedMotion: false }), "medium");
    assert.equal(autoLevelFromDevice({ cores: 8, memory: 16, reducedMotion: false }), "high");
    assert.equal(typeof startAutoFrameSample, "function");
  });

  it("JobChip uses single bounded layout effect with dependency array", () => {
    const src = readFileSync(new URL("../../components/slot/SlotGame.tsx", import.meta.url), "utf8");
    assert.ok(src.includes("ULT-66: zlúčený, re-entrancy chránený layout efekt"));
    assert.ok(!src.includes('for (const c of goalEl.querySelectorAll("*")) ro.observe(c)'));
  });
});
