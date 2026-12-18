
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRng } from "./engine.ts";
import { LOCK_MAX, LOCK_RNG_WEIGHTS, applySpectrum, emptySpectrum, rollLockSpins, type SpectrumInput, type SpectrumState } from "./spectrum.ts";

/** ULT-63: SIGNÁL ZÁMOK – dĺžka podľa RNG, mŕtvy spin zámok nepoužije, výherný spin áno (ako bežná plechovka). */
const ctx = { day: "2026-12-18", playerId: "p" };
const close = (a: number, b: number, msg?: string) => assert.ok(Math.abs(a - b) < 1e-6, msg ?? a + " ≠ " + b);

function fresh(): SpectrumState {
  const s = emptySpectrum();
  s.day = ctx.day;
  s.weather = 1;
  return s;
}
function winCan(mult: number): SpectrumInput {
  return { sequenceX: 10, orbSum: mult, tumbles: 1, orbs: [{ uid: 7, mult }], colors: [3], hitMax: false, basePaidX: 10 * mult };
}
function dead(): SpectrumInput {
  return { sequenceX: 0, orbSum: 0, tumbles: 0, orbs: [], hitMax: false, basePaidX: 0 };
}
/** Winning spin without any can on the board (only the sticky lock can add a multiplier). */
function winBare(seq: number, tumbles: number): SpectrumInput {
  return { sequenceX: seq, orbSum: 0, tumbles, orbs: [], hitMax: false, basePaidX: seq };
}
function locked(rngVal: number, losing: number): SpectrumState {
  const s = fresh();
  s.losing = losing;
  applySpectrum(s, winCan(5), () => rngVal, ctx, { forceFace: "good" });
  assert.ok(s.lock, "lock created");
  return s;
}

describe("ULT-63 SIGNÁL ZÁMOK podľa RNG", () => {
  it("rollLockSpins: vždy 1 … LOCK_MAX, krajné hodnoty RNG dávajú 1 a 15", () => {
    assert.equal(LOCK_RNG_WEIGHTS.length, LOCK_MAX);
    assert.equal(rollLockSpins(() => 0), 1);
    assert.equal(rollLockSpins(() => 0.9999999), LOCK_MAX);
    const rng = createRng(123);
    const seen = new Set<number>();
    for (let i = 0; i < 20000; i++) {
      const n = rollLockSpins(rng);
      assert.ok(Number.isInteger(n) && n >= 1 && n <= LOCK_MAX, "range " + n);
      seen.add(n);
    }
    assert.equal(seen.size, LOCK_MAX);
  });

  it("rozdelenie RNG zámku má priemer blízko starého pravidla (≈ 2,82 spinu)", () => {
    const rng = createRng(99);
    let sum = 0;
    const N = 200000;
    for (let i = 0; i < N; i++) sum += rollLockSpins(rng);
    const avg = sum / N;
    assert.ok(avg > 2.6 && avg < 3.0, "avg " + avg);
  });

  it("dĺžka zámku nezávisí od série prehier: rovnaké RNG, rôzna séria → rovnaká dĺžka", () => {
    for (const v of [0, 0.3, 0.5, 0.7, 0.9, 0.99, 0.9999]) {
      const lens = [0, 1, 3, 8, 15, 99].map((losing) => locked(v, losing).lock!.spins);
      assert.ok(lens.every((l) => l === lens[0]), "rng " + v + ": " + lens.join(","));
    }
    // Séria 8 a RNG, ktoré dá 2: zámok je 2, nie 8.
    assert.equal(locked(0.5, 8).lock!.spins, 2);
    // Séria 2 a RNG, ktoré dá 8: zámok je 8, nie 2.
    assert.equal(locked(0.94, 2).lock!.spins, 8);
  });

  it("mŕtvy spin: zamknutá plechovka nerobí nič, len sa odpočíta", () => {
    const s = locked(0.94, 0);
    const before = s.lock!.spins;
    assert.equal(before, 8);
    const fx = applySpectrum(s, dead(), () => 0.5, ctx);
    assert.equal(fx.lockUsed, 0);
    assert.equal(fx.paidX, 0);
    assert.equal(s.lock!.spins, before - 1);
  });

  it("výherný spin: zamknutá sticky plechovka sa pripočíta v tumble ako bežná plechovka", () => {
    // Bez plechovky na ploche: výhra × súčet tumblov × zámok ×5.
    const s = locked(0.94, 0);
    const fx = applySpectrum(s, winBare(3, 2), () => 0.5, ctx);
    assert.equal(fx.lockUsed, 5);
    close(fx.paidX, 3 * 5, "lock alone");
    // S bežnou plechovkou ×4 na ploche: súčet 4 + 5, rovnako ako dve bežné plechovky.
    const s2 = locked(0.94, 0);
    const withCan: SpectrumInput = { sequenceX: 2, orbSum: 4, tumbles: 2, orbs: [{ uid: 9, mult: 4 }], colors: [null], hitMax: false, basePaidX: 8 };
    const fx2 = applySpectrum(s2, withCan, () => 0.5, ctx);
    assert.equal(fx2.lockUsed, 5);
    close(fx2.paidX, 2 * (4 + 5), "lock + plain can");
  });

  it("striedanie: mŕtvy, výhra, mŕtvy – zámok sa použije len pri výhre a každý spin ho odpočíta", () => {
    const s = locked(0.94, 0);
    const a = applySpectrum(s, dead(), () => 0.5, ctx);
    assert.equal(a.lockUsed, 0);
    const b = applySpectrum(s, winBare(4, 1), () => 0.5, ctx);
    assert.equal(b.lockUsed, 5);
    close(b.paidX, 20);
    const c = applySpectrum(s, dead(), () => 0.5, ctx);
    assert.equal(c.lockUsed, 0);
    assert.equal(s.lock?.spins, 5);
  });
});

