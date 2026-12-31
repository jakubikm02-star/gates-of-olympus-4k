import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { commitHpSpin, hpQueuedCount, hpQueueFull, MAX_VS_QUEUE, startDuel } from "./duel.ts";
import { buildStrip, fromWire, toWire } from "./versus-live.ts";
import { grantVersusRewards, VERSUS_WINNER_PACKS } from "./versus-rewards.ts";
import { starterDeck } from "./deck.ts";
import { SOUND_EVENT_IDS } from "./sound-events.ts";
import {
  classifyQueueKind,
  effectToCode,
  POISON_PCT_PER_CAN,
  poisonTickDamage,
  rollVersusEffect,
  VERSUS_EXTRA_PACK_CAP,
  VERSUS_FX_SPINS,
} from "./versus-effects.ts";

const M = [0, 0, 0, 0, 0, 0, 0, 0, 0] as const;

describe("ULT-208: Versus 4KA bonus effects", () => {
  it("rolls all 5 effects including last breath", () => {
    assert.equal(rollVersusEffect(() => 0.0), "double_dmg");
    assert.equal(rollVersusEffect(() => 0.3), "extra_pack");
    assert.equal(rollVersusEffect(() => 0.5), "poison");
    assert.equal(rollVersusEffect(() => 0.7), "reflect");
    assert.equal(rollVersusEffect(() => 0.9), "last_breath");
  });

  it("1) 2x damage doubles damage for 15 spins then expires", () => {
    let d = startDuel({ mode: "hp", a: "A", b: "B", bet: 1, seatHp: [5000, 5000] });
    // Trigger 2x damage on spin 1 with 100 base dmg -> deals 200 immediately, stays at 15 for next 15 spins
    d = commitHpSpin(d, 0, { steps: [{ meters: [...M], damage: 100, fxId: effectToCode("double_dmg") }] }, false);
    assert.equal(d.seats[1]!.hp, 4800);
    assert.equal(d.seats[0]!.fx?.doubleDmg, VERSUS_FX_SPINS);

    // Play 15 alternating rounds
    for (let i = 0; i < 15; i++) {
      d = commitHpSpin(d, 1, { steps: [{ meters: [...M], damage: 0 }] }, false);
      const hpBefore: number = d.seats[1]!.hp!;
      d = commitHpSpin(d, 0, { steps: [{ meters: [...M], damage: 50 }] }, false);
      assert.equal(d.seats[1]!.hp, hpBefore - 100);
    }
    assert.equal(d.seats[0]!.fx?.doubleDmg, 0);
    // 16th spin deals normal 1x damage
    d = commitHpSpin(d, 1, { steps: [{ meters: [...M], damage: 0 }] }, false);
    const hpBefore: number = d.seats[1]!.hp!;
    d = commitHpSpin(d, 0, { steps: [{ meters: [...M], damage: 50 }] }, false);
    assert.equal(d.seats[1]!.hp, hpBefore - 50);
  });

  it("2) extra_pack grants +1 reward pack on win (capped at +3)", () => {
    let d = startDuel({ mode: "hp", a: "A", b: "B", bet: 1, seatHp: [2400, 2400] });
    d = commitHpSpin(d, 0, { steps: [{ meters: [...M], damage: 0, fxId: effectToCode("extra_pack") }] }, false);
    assert.equal(d.seats[0]!.fx?.extraPacks, 1);
    d = commitHpSpin(d, 1, { steps: [{ meters: [...M], damage: 0 }] }, false);
    d = commitHpSpin(d, 0, { steps: [{ meters: [...M], damage: 3000 }] }, false);
    d = commitHpSpin(d, 1, { steps: [{ meters: [...M], damage: 0 }] }, false);
    assert.equal(d.phase, "done");
    const { rewards } = grantVersusRewards(d, starterDeck(), () => 0.42);
    const winSeat = rewards.seats.find((s) => s.seat === 0 && s.role === "winner");
    assert.ok(winSeat);
    assert.equal(winSeat.packs.length, VERSUS_WINNER_PACKS + 1);
    assert.ok(VERSUS_EXTRA_PACK_CAP >= 3);
  });

  it("3) poison collects Toluén cans and ticks toxic damage for 15 spins", () => {
    let d = startDuel({ mode: "hp", a: "A", b: "B", bet: 1, seatHp: [5000, 5000] });
    // Trigger poison + collect 2 Toluén cans on the trigger spin
    d = commitHpSpin(d, 0, { steps: [{ meters: [...M], damage: 0, fxId: effectToCode("poison"), toluen: 2 }] }, false);
    assert.equal(d.seats[0]!.fx?.poisonLeft, 15);
    assert.equal(d.seats[0]!.fx?.poisonCans, 2);
    const expectedTick1 = poisonTickDamage(5000, 2);
    assert.equal(expectedTick1, Math.round((5000 * 2 * POISON_PCT_PER_CAN) / 100 * 100) / 100);
    assert.equal(d.seats[1]!.hp, 5000 - expectedTick1);

    // Next turn collects 3 more cans -> 5 cans total -> ticks 3% of 5000 = 150 HP
    d = commitHpSpin(d, 1, { steps: [{ meters: [...M], damage: 0 }] }, false);
    const hpBefore: number = d.seats[1]!.hp!;
    d = commitHpSpin(d, 0, { steps: [{ meters: [...M], damage: 0, toluen: 3 }] }, false);
    assert.equal(d.seats[0]!.fx?.poisonCans, 5);
    assert.equal(d.seats[0]!.fx?.poisonLeft, 14);
    assert.equal(d.seats[1]!.hp, hpBefore - poisonTickDamage(5000, 5));
  });

  it("4) VIEŠ KTO SOM? (reflect) halves incoming damage and bounces half back to attacker", () => {
    let d = startDuel({ mode: "hp", a: "A", b: "B", bet: 1, seatHp: [4000, 4000] });
    d = commitHpSpin(d, 0, { steps: [{ meters: [...M], damage: 0, fxId: effectToCode("reflect") }] }, false);
    assert.equal(d.seats[0]!.fx?.reflectLeft, 15);
    // Opponent hits for 600 -> seat 0 takes 300, opponent seat 1 receives 300 reflected
    d = commitHpSpin(d, 1, { steps: [{ meters: [...M], damage: 600 }] }, false);
    assert.equal(d.seats[0]!.hp, 3700);
    assert.equal(d.seats[1]!.hp, 3700);
  });

  it("wire transport preserves fxId and toluen across toWire/fromWire", () => {
    const wire = toWire({ steps: [{ meters: [1, 2, 0, 0, 0, 0, 0, 0, 0], damage: 150, fxId: 3, toluen: 2, healPct: 10 }] });
    const parsed = fromWire(wire);
    assert.equal(parsed.steps[0]!.fxId, 3);
    assert.equal(parsed.steps[0]!.toluen, 2);
    assert.equal(parsed.steps[0]!.healPct, 10);
    assert.equal(parsed.steps[0]!.damage, 150);
  });
});

describe("ULT-208: Versus queue window types & 15-spin cap", () => {
  it("classifies all 4 queue window types and exposes them immediately on queued spins", () => {
    assert.equal(classifyQueueKind(150, 0, 2400), "damage");
    assert.equal(classifyQueueKind(700, 0, 2400), "brutal");
    assert.equal(classifyQueueKind(0, 240, 2400), "healing");
    assert.equal(classifyQueueKind(0, 0, 2400), "nothing");

    let d = startDuel({ mode: "hp", a: "A", b: "B", bet: 1, seatHp: [2400, 2400] });
    // Put opponent (seat 1) on turn so seat 0's spins stay queued
    d = { ...d, hpNext: 1 };
    d = commitHpSpin(d, 0, { steps: [{ meters: [...M], damage: 180 }] }, false);
    d = commitHpSpin(d, 0, { steps: [{ meters: [...M], damage: 800 }] }, false);
    d = commitHpSpin(d, 0, { steps: [{ meters: [...M], damage: 0, healPct: 20 }] }, false);
    d = commitHpSpin(d, 0, { steps: [{ meters: [...M], damage: 0 }] }, false);
    assert.equal(hpQueuedCount(d, 0), 4);

    const cells = buildStrip(d, [], [false, false], 10, 0);
    const mineQueued = cells.filter((c) => c.seat === 0 && c.state === "queued");
    assert.deepEqual(mineQueued.map((c) => c.kind), ["damage", "brutal", "healing", "nothing"]);
    assert.equal(mineQueued[0]!.dmg, 180);
    assert.equal(mineQueued[1]!.dmg, 800);
    assert.equal(mineQueued[2]!.heal, 480);
  });

  it("caps queue at 15 spins and reports hpQueueFull", () => {
    let d = startDuel({ mode: "hp", a: "A", b: "B", bet: 1, seatHp: [2400, 2400] });
    d = { ...d, hpNext: 1 };
    for (let i = 0; i < MAX_VS_QUEUE + 3; i++) {
      d = commitHpSpin(d, 0, { steps: [{ meters: [...M], damage: 50 }] }, false);
    }
    assert.equal(hpQueuedCount(d, 0), 15);
    assert.equal(hpQueueFull(d, 0), true);
  });

  it("registers all new Versus effect and queue sound slots in SOUND_EVENTS", () => {
    const expected = [
      "ev_versus_fx_trigger",
      "ev_versus_fx_double",
      "ev_versus_fx_pack",
      "ev_versus_fx_poison",
      "ev_versus_fx_reflect",
      "ev_versus_q_damage",
      "ev_versus_q_brutal",
      "ev_versus_q_heal",
      "ev_versus_q_nothing",
      "ev_versus_q_full",
    ];
    for (const id of expected) {
      assert.ok(SOUND_EVENT_IDS.includes(id), "missing sound slot: " + id);
    }
  });
});
