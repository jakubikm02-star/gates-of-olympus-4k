import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHpOrderTracker, deliverOrderedHpSpin } from "./versus-hp-sync.ts";
import { startDuel, commitHpSpin, applyPeerTick } from "./duel.ts";
import { emptySlotMeters } from "./duel-hp.ts";

describe("VERSUS HP sync: ordered spin delivery & HP damage", () => {
  it("delivers spins n = 1, 2, 3, 4 in order (regression: n >= 2 previously stuck in pending)", () => {
    const tracker = createHpOrderTracker();
    const got: number[] = [];
    const spin = (dmg: number) => ({ steps: [{ meters: emptySlotMeters(), damage: dmg }] });

    deliverOrderedHpSpin(tracker, 1, 1, spin(0), (_seat, n) => got.push(n));
    deliverOrderedHpSpin(tracker, 1, 2, spin(0), (_seat, n) => got.push(n));
    deliverOrderedHpSpin(tracker, 1, 3, spin(4), (_seat, n) => got.push(n));
    deliverOrderedHpSpin(tracker, 1, 4, spin(12), (_seat, n) => got.push(n));

    assert.deepEqual(got, [1, 2, 3, 4]);
  });

  it("buffers out-of-order spins and ignores duplicate retransmits", () => {
    const tracker = createHpOrderTracker();
    const got: { n: number; dmg: number }[] = [];
    const spin = (dmg: number) => ({ steps: [{ meters: emptySlotMeters(), damage: dmg }] });

    // Out-of-order arrival: 3, then 1, then duplicate 1, then 2, then duplicate 3
    deliverOrderedHpSpin(tracker, 0, 3, spin(9), (_s, n, sp) => got.push({ n, dmg: sp.steps[0]!.damage }));
    assert.deepEqual(got, []);
    deliverOrderedHpSpin(tracker, 0, 1, spin(0), (_s, n, sp) => got.push({ n, dmg: sp.steps[0]!.damage }));
    assert.deepEqual(got, [{ n: 1, dmg: 0 }]);
    deliverOrderedHpSpin(tracker, 0, 1, spin(0), (_s, n, sp) => got.push({ n, dmg: sp.steps[0]!.damage }));
    assert.deepEqual(got, [{ n: 1, dmg: 0 }]);
    deliverOrderedHpSpin(tracker, 0, 2, spin(4), (_s, n, sp) => got.push({ n, dmg: sp.steps[0]!.damage }));
    assert.deepEqual(got, [
      { n: 1, dmg: 0 },
      { n: 2, dmg: 4 },
      { n: 3, dmg: 9 },
    ]);
    deliverOrderedHpSpin(tracker, 0, 3, spin(9), (_s, n, sp) => got.push({ n, dmg: sp.steps[0]!.damage }));
    assert.equal(got.length, 3);
  });

  it("applies HP damage across alternating turns on both clients and ignores legacy room peer ticks in HP mode", () => {
    let a = startDuel({ mode: "hp", names: ["B", "A"], bet: 1, kind: "online", you: 1, room: "TEST", seatHp: [90, 90] });
    let b = startDuel({ mode: "hp", names: ["B", "A"], bet: 1, kind: "online", you: 0, room: "TEST", seatHp: [90, 90] });

    // Legacy room poll tick must NOT corrupt seat.have or seat.score in HP mode
    a = applyPeerTick(a, 5, 99, 0);
    assert.equal(a.seats[0]!.have, 0);
    assert.equal(a.seats[0]!.score, 0);

    const tA = createHpOrderTracker();
    const tB = createHpOrderTracker();
    const spin = (dmg: number) => ({ steps: [{ meters: emptySlotMeters(), damage: dmg }] });

    // Spin 1: A (seat 1) spins 0, B (seat 0) spins 0
    a = commitHpSpin(a, 1, spin(0), false);
    deliverOrderedHpSpin(tB, 1, 1, spin(0), (s, _n, sp) => { b = commitHpSpin(b, s, sp, false); });
    b = commitHpSpin(b, 0, spin(0), false);
    deliverOrderedHpSpin(tA, 0, 1, spin(0), (s, _n, sp) => { a = commitHpSpin(a, s, sp, false); });

    // Spin 2: A deals 4 dmg, B deals 10 dmg
    a = commitHpSpin(a, 1, spin(4), false);
    deliverOrderedHpSpin(tB, 1, 2, spin(4), (s, _n, sp) => { b = commitHpSpin(b, s, sp, false); });
    b = commitHpSpin(b, 0, spin(10), false);
    deliverOrderedHpSpin(tA, 0, 2, spin(10), (s, _n, sp) => { a = commitHpSpin(a, s, sp, false); });

    // Both clients agree: B (seat 0) took 4 -> 86 HP, A (seat 1) took 10 -> 80 HP
    assert.equal(a.seats[0]!.hp, 86);
    assert.equal(a.seats[1]!.hp, 80);
    assert.equal(b.seats[0]!.hp, 86);
    assert.equal(b.seats[1]!.hp, 80);
  });
});
