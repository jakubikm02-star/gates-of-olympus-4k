import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fsAppliedWithLock, fsLockValue, tickLock } from "./spectrum.ts";

const lock = (val: number, spins: number) => ({ val, spins, r: 2, c: 2, color: 3 });

describe("SIGNÁL ZÁMOK vo free spinoch 4KA TV", () => {
  it("zamknutá 5× plechovka sa pripočíta k výhre z tumble aj v 4KA TV", () => {
    const l = fsLockValue(lock(5, 4));
    assert.equal(l, 5);
    // bez plechovky na ploche: výhra × 5 (predtým ×1, zámok nefungoval)
    assert.equal(fsAppliedWithLock(0, 0, l), 5);
    // s plechovkou ×3 a nazbieraným násobičom: 3 + 5
    assert.equal(fsAppliedWithLock(3, 3, l), 8);
  });
  it("bez zámku sa free spin správa ako doteraz", () => {
    assert.equal(fsLockValue(null), 0);
    assert.equal(fsLockValue(lock(5, 0)), 0);
    assert.equal(fsAppliedWithLock(0, 0, 0), 1);
    assert.equal(fsAppliedWithLock(7, 2, 0), 7);
  });
  it("každý free spin odpočíta zámku 1 spin", () => {
    assert.deepEqual(tickLock(lock(5, 3)), lock(5, 2));
    assert.equal(tickLock(lock(5, 1)), null);
    assert.equal(tickLock(null), null);
  });
});
