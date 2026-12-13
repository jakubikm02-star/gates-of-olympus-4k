import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { tiketSpinDecide, tiketSpinDry, tiketSpinReason, type TiketSpinInput } from "./tiket-spin.ts";

const base: TiketSpinInput = {
  trackedId: "t1",
  activeId: "t1",
  sealed: null,
  balance: 100,
  stake: 1,
  freeSpin: false,
  minBet: 0.2,
};

describe("Tiket spin decision", () => {
  it("continues while the tracked ticket is in progress and credit is safe", () => {
    assert.deepEqual(tiketSpinDecide(base), { go: true });
    assert.deepEqual(tiketSpinDecide({ ...base, balance: 2, stake: 1 }), { go: true });
  });

  it("stops on ticket success", () => {
    assert.deepEqual(tiketSpinDecide({ ...base, activeId: null, sealed: { id: "t1", verdict: "ok" } }), {
      go: false,
      stop: "ticket_won",
    });
  });

  it("stops on ticket failure", () => {
    assert.deepEqual(tiketSpinDecide({ ...base, activeId: null, sealed: { id: "t1", verdict: "fail" } }), {
      go: false,
      stop: "ticket_lost",
    });
  });

  it("stops when the ticket is gone and the seal does not match or is missing", () => {
    assert.deepEqual(tiketSpinDecide({ ...base, activeId: null, sealed: null }), { go: false, stop: "ticket_lost" });
    assert.deepEqual(tiketSpinDecide({ ...base, activeId: null, sealed: { id: "other", verdict: "ok" } }), {
      go: false,
      stop: "ticket_lost",
    });
  });

  it("never spins into the next ticket when the ticket id changes", () => {
    assert.deepEqual(tiketSpinDecide({ ...base, activeId: "t2", sealed: { id: "t1", verdict: "ok" } }), {
      go: false,
      stop: "ticket_changed",
    });
    // Resolution wins over a low balance report.
    assert.deepEqual(tiketSpinDecide({ ...base, activeId: null, balance: 0, sealed: { id: "t1", verdict: "ok" } }), {
      go: false,
      stop: "ticket_won",
    });
  });

  it("handles no tracked ticket", () => {
    assert.deepEqual(tiketSpinDecide({ ...base, trackedId: null, activeId: null }), { go: false, stop: "no_ticket" });
  });

  it("stops when the spin cannot be afforded", () => {
    assert.deepEqual(tiketSpinDecide({ ...base, balance: 0.5, stake: 1 }), { go: false, stop: "low_balance" });
  });

  it("stops when paying would leave less than one more spin of the same stake", () => {
    assert.equal(tiketSpinDry(1.5, 1), true);
    assert.equal(tiketSpinDry(1, 1), true);
    assert.equal(tiketSpinDry(1.99, 1), true);
    assert.equal(tiketSpinDry(2, 1), false);
    assert.deepEqual(tiketSpinDecide({ ...base, balance: 1.5, stake: 1 }), { go: false, stop: "low_balance" });
  });

  it("handles cents without float drift", () => {
    assert.equal(tiketSpinDry(0.3, 0.1), false);
    assert.equal(tiketSpinDry(0.6, 0.2), false);
    assert.equal(tiketSpinDry(0.39, 0.2), true);
  });

  it("does not stop for low balance during free spins", () => {
    assert.deepEqual(tiketSpinDecide({ ...base, balance: 0, stake: 1, freeSpin: true }), { go: true });
  });

  it("has Slovak reasons", () => {
    assert.match(tiketSpinReason("ticket_won"), /ÚSPEŠNÝ/);
    assert.match(tiketSpinReason("ticket_lost"), /NEÚSPEŠNÝ/);
    assert.match(tiketSpinReason("low_balance"), /SUCHOM/);
    assert.match(tiketSpinReason("no_ticket"), /TIKET/);
    assert.match(tiketSpinReason("ticket_changed"), /ZMENIL/);
  });
});
