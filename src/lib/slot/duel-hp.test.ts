import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DECK_TIERS, SLOT_PAY_IDS, starterDeck, type DeckState } from "./deck.ts";
import { evaluate, type LineWin } from "./engine.ts";
import type { Cell, PayId } from "./symbols.ts";
import {
  calcMachineHp,
  emptySlotMeters,
  hitCallout,
  hitSeverity,
  stepHpMeters,
} from "./duel-hp.ts";
import {
  applyHpBoardStep,
  canDuelSpin,
  duelLeaders,
  duelOutcome,
  duelWinner,
  finishHpSpin,
  reconcileDuel,
  resolveSimultaneousHpSpin,
  startDuel,
  tickHpDuel,
} from "./duel.ts";

function makeBoard(entries: { payId?: PayId; kind?: Cell["kind"]; count: number; evidence?: boolean }[]): Cell[][] {
  const flat: Cell[] = [];
  let uid = 1;
  for (const e of entries) {
    for (let i = 0; i < e.count; i++) {
      flat.push({
        uid: uid++,
        kind: e.kind ?? "pay",
        payId: e.kind && e.kind !== "pay" ? undefined : e.payId,
        evidence: e.evidence,
      });
    }
  }
  while (flat.length < 30) {
    flat.push({ uid: uid++, kind: "mult", mult: 2 });
  }
  const grid: Cell[][] = [];
  for (let r = 0; r < 5; r++) {
    grid.push(flat.slice(r * 6, (r + 1) * 6));
  }
  return grid;
}

describe("VERSUS HP: machine HP formula", () => {
  it("starter deck (9 owned, 0 blueprints, 0 contraband, KREDIT bet 1) = 90 HP", () => {
    const deck = starterDeck();
    const hp = calcMachineHp(deck);
    assert.equal(hp.ownedCount, 9);
    assert.equal(hp.duplicateCount, 0);
    assert.equal(hp.contrabandCount, 0);
    assert.equal(hp.totalPieces, 9);
    assert.equal(hp.tierName, "KREDIT");
    assert.equal(hp.tierBet, 1);
    assert.equal(hp.maxHp, 90);
  });

  it("counts owned cards + duplicate blueprints + all 6 contraband parts without consuming them", () => {
    const deck: DeckState = {
      ...starterDeck(),
      parts: { cip: 3, gastrace: 2, paas: 1, pokuta: 2, zlaty_rj45: 1, pervitin: 1 }, // 10 contraband
      blueprints: { "rj45-t2": 5, "arris-t2": 3 }, // 8 duplicates
    };
    const before = structuredClone(deck);
    const hp = calcMachineHp(deck);
    assert.equal(hp.ownedCount, 9);
    assert.equal(hp.duplicateCount, 8);
    assert.equal(hp.contrabandCount, 10);
    assert.equal(hp.totalPieces, 27);
    assert.equal(hp.maxHp, 27 * hp.tierBet * 10);
    // Deck was not mutated or consumed
    assert.deepEqual(deck, before);
  });

  it("verifies tier bets match KREDIT..4-FTTB ladder", () => {
    const expected = [
      ["KREDIT", 1],
      ["SLOBODA", 5],
      ["SMART", 40],
      ["4KA TV", 200],
      ["OPTIKA", 1000],
      ["DUO", 2000],
      ["5G NA DOMA", 4000],
      ["NEKONEČNO", 8000],
      ["4-FTTB", 16000],
    ];
    assert.deepEqual(
      DECK_TIERS.map((t) => [t.name, t.bet]),
      expected,
    );
  });
});

describe("VERSUS HP: 9-slot damage meters", () => {
  it("slot 5 (arris) gets 4 + 5 + 7 = 16, then wins with a ×1.4 multiplier and burns all 16", () => {
    const slot5 = SLOT_PAY_IDS.indexOf("arris");
    assert.equal(slot5, 4);
    let meters = emptySlotMeters();

    // Board 1: 4 non-winning arris
    const b1 = makeBoard([{ payId: "arris", count: 4 }]);
    const s1 = stepHpMeters(meters, b1, evaluate(b1).wins, 200);
    assert.equal(s1.meters[slot5], 4);
    assert.equal(s1.added[slot5], 4);
    assert.equal(s1.damage, 0);
    meters = s1.meters;

    // Board 2: 5 non-winning arris
    const b2 = makeBoard([{ payId: "arris", count: 5 }]);
    const s2 = stepHpMeters(meters, b2, evaluate(b2).wins, 200);
    assert.equal(s2.meters[slot5], 9);
    assert.equal(s2.damage, 0);
    meters = s2.meters;

    // Board 3: 7 non-winning arris
    const b3 = makeBoard([{ payId: "arris", count: 7 }]);
    const s3 = stepHpMeters(meters, b3, evaluate(b3).wins, 200);
    assert.equal(s3.meters[slot5], 16);
    assert.equal(s3.damage, 0);
    meters = s3.meters;

    // Board 4: winning arris with win amount 700 credits (e.g. payX = 3.5 at bet 200)
    const b4 = makeBoard([{ payId: "arris", count: 10 }]);
    const customWin: LineWin[] = [{ payId: "arris", count: 10, payX: 3.5, cells: [] }];
    const s4 = stepHpMeters(meters, b4, customWin, 200);
    assert.equal(s4.hits[0]!.mult, 1.4);
    assert.equal(s4.damage, Math.round(10 * Math.sqrt(3.5) * 1.4 * 200 * 100) / 100);
    assert.equal(s4.meters[slot5], 0, "meter resets to 0 and winning symbols are NOT added");
    assert.equal(s4.hits.length, 1);
    assert.equal(s4.hits[0]!.meterBefore, 16);
    assert.equal(s4.hits[0]!.winCredits, 700);
    assert.equal(s4.hits[0]!.damage, s4.damage);
  });

  it("winning with an empty meter (0) hits with ×1 and keeps meter at 0", () => {
    const slot1 = SLOT_PAY_IDS.indexOf("rj45");
    const b = makeBoard([{ payId: "rj45", count: 9 }]);
    const ev = evaluate(b);
    assert.ok(ev.wins.some((w) => w.payId === "rj45"));
    const s = stepHpMeters(emptySlotMeters(), b, ev.wins, 100);
    assert.equal(s.hits[0]!.mult, 1);
    assert.equal(s.meters[slot1], 0);
    assert.equal(s.hits.length, 1);
    assert.equal(s.hits[0]!.meterBefore, 0);
    assert.ok(s.hits[0]!.damage > 0);
  });

  it("counts both initial stopped board and tumble boards of a paid spin, and handles multiple slots on one board", () => {
    const s0 = SLOT_PAY_IDS.indexOf("rj45");
    const s1 = SLOT_PAY_IDS.indexOf("router");
    let meters = emptySlotMeters();
    meters[s0] = 5;

    // Initial stopped board: rj45 wins (8), router has 6 non-winning
    const initial = makeBoard([
      { payId: "rj45", count: 8 },
      { payId: "router", count: 6 },
    ]);
    const ev1 = evaluate(initial);
    const step1 = stepHpMeters(meters, initial, ev1.wins, 10);
    assert.ok(step1.damage > 0);
    assert.equal(step1.meters[s0], 0);
    assert.equal(step1.meters[s1], 6);

    // Tumble board: router now wins (8), rj45 has 3 non-winning
    const tumble = makeBoard([
      { payId: "router", count: 8 },
      { payId: "rj45", count: 3 },
    ]);
    const ev2 = evaluate(tumble);
    const step2 = stepHpMeters(step1.meters, tumble, ev2.wins, 10);
    assert.ok(step2.damage > 0);
    assert.equal(step2.meters[s1], 0);
    assert.equal(step2.meters[s0], 3);
  });

  it("ignores evidence cells and scatter cells", () => {
    const b = makeBoard([
      { payId: "pdf", count: 3, evidence: true },
      { payId: "pdf", count: 2 },
      { kind: "scatter", count: 4 },
    ]);
    const s = stepHpMeters(emptySlotMeters(), b, [], 10);
    assert.equal(s.meters[SLOT_PAY_IDS.indexOf("pdf")], 2);
  });
});

describe("VERSUS HP: battle end conditions & ties", () => {
  it("plays past 10 spins until one machine reaches 0 HP", () => {
    let d = startDuel({ mode: "hp", a: "MARTIN", b: "SÚPER", bet: 10, kind: "hotseat", seatHp: [500, 500] });
    for (let i = 0; i < 12; i++) {
      d = tickHpDuel(d, 10);
      assert.equal(d.phase, "play");
      assert.equal(canDuelSpin(d), true);
    }
    // Seat 0 deals lethal damage (450 -> seat 1 HP hits 0)
    d = tickHpDuel(d, 450, undefined, 0);
    assert.equal(d.phase, "done");
    assert.equal(d.seats[1]!.hp, 0);
    assert.equal(duelWinner(d), 0);
    assert.equal(duelOutcome(d).result, "win");
  });

  it("treats both machines reaching 0 HP on the same spin as a tie", () => {
    let d = startDuel({ mode: "hp", a: "A", b: "B", bet: 10, kind: "online", you: 0, seatHp: [100, 100] });
    d = resolveSimultaneousHpSpin(d, [120, 150]);
    assert.equal(d.phase, "done");
    assert.equal(d.seats[0]!.hp, 0);
    assert.equal(d.seats[1]!.hp, 0);
    assert.deepEqual(duelLeaders(d), [0, 1]);
    assert.equal(duelWinner(d), null);
    assert.equal(duelOutcome(d).result, "draw");
  });

  it("online simultaneous play lets the opponent finish the same spin before declaring KO, allowing same-spin tie", () => {
    let d = startDuel({ mode: "hp", a: "A", b: "B", bet: 10, kind: "online", you: 0, seatHp: [100, 100] });
    // Seat 0 deals 100 on spin 1 -> seat 1 HP = 0, but seat 1 has have=0 < seat 0 have=1
    d = applyHpBoardStep(d, emptySlotMeters(), 100, 0);
    d = finishHpSpin(d, 0);
    assert.equal(d.phase, "play");
    assert.equal(canDuelSpin(d), true, "player may keep spinning; the result waits in the turn queue");

    // Seat 1 reconciles with 100 damage on spin 1 -> both at 0 HP on spin 1 -> tie!
    const tied = reconcileDuel(d, { forfeit: null, hostHave: 1, hostScore: 100, guestHave: 1, guestScore: 100 });
    assert.equal(tied.phase, "done");
    assert.equal(duelWinner(tied), null);
    assert.equal(duelOutcome(tied).result, "draw");

    // If seat 1 only dealt 40 on spin 1 -> seat 0 wins!
    const won = reconcileDuel(d, { forfeit: null, hostHave: 1, hostScore: 100, guestHave: 1, guestScore: 40 });
    assert.equal(won.phase, "done");
    assert.equal(duelWinner(won), 0);
    assert.equal(duelOutcome(won).result, "win");
  });

  it("classifies Mortal Kombat hit severity and callouts", () => {
    assert.equal(hitSeverity(0, 1000, 1000), "none");
    assert.equal(hitSeverity(50, 1000, 950), "hit");
    assert.equal(hitSeverity(200, 1000, 800), "heavy");
    assert.equal(hitSeverity(400, 1000, 600), "brutal");
    assert.equal(hitSeverity(100, 1000, 0), "finish");
    assert.equal(hitCallout("finish"), "FATALITY · K.O.!");
    assert.equal(hitCallout("brutal"), "BRUTAL HIT!");
  });
});
