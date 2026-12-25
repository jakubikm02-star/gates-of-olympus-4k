import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { startDuel, commitHpSpin, hpSpinResolvesNow, canDuelSpin, duelLeft, duelWinner, hpQueuedCount, forfeitDuel } from "./duel.ts";

function spin(damage: number) {
  return { steps: [{ meters: [0, 0, 0, 0, 0, 0, 0, 0, 0] as [number, number, number, number, number, number, number, number, number], damage }] };
}

describe("VERSUS HP: unlimited spins, turns alternate in a queue", () => {
  it("keeps playing past the old 10-spin limit and ends only at 0 HP", () => {
    let d = startDuel({ mode: "hp", a: "HRÁČ 1", b: "ZUZKA", bet: 1, kind: "hotseat", seatHp: [400, 400] });
    assert.equal(duelLeft(d), Number.POSITIVE_INFINITY);
    for (let i = 0; i < 14; i++) {
      const live = hpSpinResolvesNow(d, 0);
      d = commitHpSpin(d, 0, spin(1), false);
      d = commitHpSpin(d, 1, spin(1), false);
      assert.equal(d.phase, "play", "still playing after " + (i + 1));
      assert.equal(canDuelSpin(d), true);
    }
    assert.ok(d.seats[0]!.have > 10);
    assert.ok((d.seats[1]!.hp ?? 0) > 0);
    // Lethal turn from seat 0, then seat 1 answers without a KO -> seat 0 wins.
    d = commitHpSpin(d, 0, spin(500), false);
    if (d.phase === "play") d = commitHpSpin(d, 1, spin(0), false);
    assert.equal(d.phase, "done");
    assert.equal(d.seats[1]!.hp, 0);
    assert.equal(duelWinner(d), 0);
  });

  it("lets a player spin ahead; later spins wait and resolve alternately", () => {
    let d = startDuel({ mode: "hp", a: "HRÁČ 1", b: "ZUZKA", bet: 1, kind: "hotseat", seatHp: [1000, 1000] });
    // Player 1 spins three times in a row.
    d = commitHpSpin(d, 0, spin(10), false);
    assert.equal(d.seats[1]!.hp, 990, "first spin is player 1's turn and applies");
    d = commitHpSpin(d, 0, spin(20), false);
    d = commitHpSpin(d, 0, spin(30), false);
    assert.equal(d.seats[1]!.hp, 990, "queued spins do not apply damage yet");
    assert.equal(hpQueuedCount(d, 0), 2);
    assert.equal(canDuelSpin(d), true, "player can keep spinning while queued");

    // Opponent's first spin fills the gap: order becomes P1, P2, then queued P1.
    d = commitHpSpin(d, 1, spin(5), false);
    assert.equal(d.seats[0]!.hp, 995);
    assert.equal(d.seats[1]!.hp, 970, "second player-1 spin resolves after opponent");
    assert.equal(hpQueuedCount(d, 0), 1);

    d = commitHpSpin(d, 1, spin(5), false);
    assert.equal(d.seats[1]!.hp, 940, "third player-1 spin resolves after opponent's second");
    assert.equal(hpQueuedCount(d, 0), 0);
    assert.equal(d.phase, "play");
  });

  it("drops queued turns after 0 HP and keeps surrender", () => {
    let d = startDuel({ mode: "hp", a: "HRÁČ 1", b: "ZUZKA", bet: 1, kind: "hotseat", seatHp: [50, 15] });
    d = commitHpSpin(d, 0, spin(15), false);
    // Opponent matching turn is not in yet, battle waits for it.
    assert.equal(d.phase, "play");
    d = commitHpSpin(d, 0, spin(40), false);
    assert.equal(hpQueuedCount(d, 0), 1);
    d = commitHpSpin(d, 1, spin(0), false);
    assert.equal(d.phase, "done");
    assert.equal(d.seats[1]!.hp, 0);
    assert.equal(hpQueuedCount(d, 0), 0, "later queued spins do not extend the battle");

    let f = startDuel({ mode: "hp", a: "A", b: "B", bet: 1, kind: "hotseat", seatHp: [80, 80] });
    f = forfeitDuel(f, 0);
    assert.equal(f.phase, "done");
    assert.equal(f.forfeit, 0);
  });
});
