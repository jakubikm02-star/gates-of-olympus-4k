import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { abortDuel, forfeitDuel, startDuel, type Duel } from "./duel.ts";
import { applyDrop, openRandomRxPack, rollDrop, rollFreeRxPack, starterDeck, type DeckState } from "./deck.ts";
import { VERSUS_WINNER_PACKS, grantVersusRewards, versusRewardPlan } from "./versus-rewards.ts";

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function done(d: Duel, scores: number[]): Duel {
  return { ...d, phase: "done", seats: d.seats.map((s, i) => ({ ...s, score: scores[i] ?? 0, have: d.need })) };
}

describe("VERSUS rewards: plan", () => {
  it("2 seats, normal finish: winner 3 packs, loser ticket contraband", () => {
    const d = done(startDuel({ mode: "spins", a: "A", b: "B", bet: 1, kind: "online", you: 1 }), [5, 9]);
    assert.deepEqual(versusRewardPlan(d), [{ seat: 1, role: "winner" }]);
    const e = done(startDuel({ mode: "spins", a: "A", b: "B", bet: 1, kind: "online", you: 1 }), [9, 5]);
    assert.deepEqual(versusRewardPlan(e), [{ seat: 1, role: "loser" }]);
  });
  it("hot-seat rewards every seat on the one device", () => {
    const d = done(startDuel({ mode: "spins", names: ["A", "B", "C"], bet: 1 }), [3, 9, 1]);
    assert.deepEqual(versusRewardPlan(d), [
      { seat: 1, role: "winner" },
      { seat: 0, role: "loser" },
      { seat: 2, role: "loser" },
    ]);
  });
  it("tie, aborted and unfinished duels give nothing", () => {
    const tie = done(startDuel({ mode: "spins", a: "A", b: "B", bet: 1 }), [4, 4]);
    assert.deepEqual(versusRewardPlan(tie), []);
    const top = done(startDuel({ mode: "spins", names: ["A", "B", "C"], bet: 1 }), [7, 7, 1]);
    assert.deepEqual(versusRewardPlan(top), []);
    const win = done(startDuel({ mode: "spins", a: "A", b: "B", bet: 1 }), [7, 1]);
    assert.deepEqual(versusRewardPlan(abortDuel({ ...win, phase: "play" })), []);
    assert.deepEqual(versusRewardPlan({ ...win, aborted: true }), []);
    assert.deepEqual(versusRewardPlan({ ...win, phase: "play" }), []);
  });
  it("2 seats ended by a forfeit: no rewards", () => {
    const d = forfeitDuel(startDuel({ mode: "spins", a: "A", b: "B", bet: 1 }), 1);
    assert.equal(d.phase, "done");
    assert.deepEqual(versusRewardPlan(d), []);
  });
  it("3-4 seats: a seat that forfeited gets no contraband", () => {
    let d = startDuel({ mode: "spins", names: ["A", "B", "C", "D"], bet: 1 });
    d = forfeitDuel(d, 3);
    d = done({ ...d, phase: "play" }, [2, 8, 5, 0]);
    const plan = versusRewardPlan(d);
    assert.equal(plan[0]!.seat, 1);
    assert.ok(!plan.some((p) => p.seat === 3));
  });
});

describe("VERSUS rewards: grant", () => {
  it("winner: 3 free pharmacist rolls, same as openRandomRxPack, Predpisy untouched", () => {
    assert.equal(VERSUS_WINNER_PACKS, 3);
    const base: DeckState = { ...starterDeck(), tokens: 0 };
    const d = done(startDuel({ mode: "spins", a: "A", b: "B", bet: 1, kind: "online", you: 0 }), [9, 1]);
    const got = grantVersusRewards(d, base, lcg(7));
    assert.equal(got.rewards.seats.length, 1);
    assert.equal(got.rewards.seats[0]!.packs.length, 3);
    assert.equal(got.deck.tokens, 0);
    // Same sequence as three paid rolls (each paid roll spends 1 Predpis).
    let ref: DeckState = { ...base, tokens: 3 };
    const rng = lcg(7);
    const packs: string[] = [];
    for (let i = 0; i < 3; i++) {
      const r = openRandomRxPack(ref, rng);
      assert.ok(r.ok);
      if (r.ok) {
        ref = r.state;
        packs.push(r.pack.id);
      }
    }
    assert.equal(ref.tokens, 0);
    assert.deepEqual(got.deck.parts, ref.parts);
    assert.deepEqual(got.deck.blueprints, ref.blueprints);
    assert.deepEqual(got.rewards.seats[0]!.packs.map((p) => p.pack.id), packs);
    const free = rollFreeRxPack(base, lcg(3));
    assert.equal(free.state.tokens, 0);
  });
  it("loser: exactly rollDrop(ticket) applied with applyDrop", () => {
    const base = starterDeck();
    const d = done(startDuel({ mode: "spins", a: "A", b: "B", bet: 1, kind: "online", you: 1 }), [9, 1]);
    const got = grantVersusRewards(d, base, lcg(11));
    const drop = rollDrop("ticket", lcg(11));
    assert.deepEqual(got.rewards.seats[0]!.drop, drop);
    assert.deepEqual(got.deck, applyDrop(base, drop));
  });
  it("tie grants nothing and leaves the deck as it was", () => {
    const base = starterDeck();
    const d = done(startDuel({ mode: "spins", a: "A", b: "B", bet: 1 }), [3, 3]);
    const got = grantVersusRewards(d, base, lcg(1));
    assert.deepEqual(got.rewards.seats, []);
    assert.equal(got.deck, base);
  });

  it("precomputes RevealItem[] on each winner pack for PackOpeningOverlay sequence", () => {
    const d = done(startDuel({ mode: "spins", a: "A", b: "B", bet: 1, kind: "online", you: 0 }), [50, 10]);
    const { rewards } = grantVersusRewards(d, starterDeck(), lcg(42));
    const win = rewards.seats.find((s) => s.role === "winner")!;
    assert.equal(win.packs.length, VERSUS_WINNER_PACKS);
    for (const p of win.packs) {
      assert.ok(Array.isArray(p.items) && p.items.length > 0, "each pack must have RevealItem[]");
    }
  });
});
