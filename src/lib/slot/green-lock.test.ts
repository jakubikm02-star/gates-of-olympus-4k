import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { applySpectrum, emptySpectrum, fsAppliedWithLock, fsLockValue, type SpectrumInput, type SpectrumState } from "./spectrum.ts";

/** Zelené (SIGNÁL) plechovky zo Spektra: zámok akejkoľvek hodnoty musí násobiť výhru aj tumble, v základnej hre aj v 4KA TV. */
const ctx = { day: "2026-12-15", playerId: "p" };
const flat = undefined;
const VALUES = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 50, 100, 250, 500];

function fresh(): SpectrumState {
  const s = emptySpectrum();
  s.day = ctx.day;
  s.weather = 1;
  return s;
}
function win(seq: number, tumbles: number): SpectrumInput {
  return { sequenceX: seq, orbSum: 0, tumbles, orbs: [], hitMax: false, basePaidX: seq };
}
const close = (a: number, b: number, msg: string) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} ≠ ${b}`);

describe("zelené SIGNÁL plechovky: zámok každej hodnoty násobí", () => {
  it("základná hra: zámok ×N bez plechovky na ploche násobí výhru aj tumble (sequenceX = súčet tumblov)", () => {
    for (const v of VALUES) {
      for (const tumbles of [0, 1, 3]) {
        const s = fresh();
        s.lock = { val: v, spins: 5, r: 1, c: 3, color: 3 };
        const seq = 2.4;
        const fx = applySpectrum(s, win(seq, tumbles), () => 0.5, ctx, flat);
        assert.equal(fx.lockUsed, v, `lockUsed ×${v}`);
        close(fx.paidX, seq * Math.max(1, v), `paid ×${v}, tumbles ${tumbles}`);
        assert.equal(fx.appliedSum, Math.max(1, v));
      }
    }
  });
  it("základná hra: zámok ×N sa pripočíta aj k plechovke na ploche", () => {
    for (const v of VALUES) {
      const s = fresh();
      s.lock = { val: v, spins: 3, r: 0, c: 0, color: 3 };
      const fx = applySpectrum(s, { sequenceX: 1.5, orbSum: 4, tumbles: 2, orbs: [{ uid: 9, mult: 4 }], colors: [null], hitMax: false, basePaidX: 6 }, () => 0.5, ctx, flat);
      close(fx.appliedSum, 4 + v, `sum ×${v}`);
      close(fx.paidX, 1.5 * (4 + v), `paid ×${v}`);
    }
  });
  it("zelená dobrá plechovka ×N zamkne svoju vlastnú hodnotu a ďalšie spiny ňou násobia", () => {
    for (const v of VALUES) {
      const s = fresh();
      s.losing = 4;
      applySpectrum(s, { sequenceX: 10, orbSum: v, tumbles: 1, orbs: [{ uid: 3, mult: v }], colors: [3], hitMax: false, basePaidX: 10 * v }, () => 0.5, ctx, { forceFace: "good" });
      assert.ok(s.lock, `lock ×${v}`);
      close(s.lock!.val, v, `lock val ×${v}`);
      const next = applySpectrum(s, win(3, 2), () => 0.5, ctx, flat);
      close(next.lockUsed, v, `next lockUsed ×${v}`);
      close(next.paidX, 3 * Math.max(1, v), `next paid ×${v}`);
    }
  });
  it("4KA TV: zámok ×N sa pripočíta ku každej výhre free spinu, aj bez plechovky", () => {
    for (const v of VALUES) {
      const l = fsLockValue({ val: v, spins: 2, r: 2, c: 2, color: 3 });
      assert.equal(l, v);
      assert.equal(fsAppliedWithLock(0, 0, l), Math.max(1, v));
      assert.equal(fsAppliedWithLock(3, 3, l), 3 + v);
      assert.equal(fsAppliedWithLock(12, 2, l), 12 + v);
    }
  });
});
