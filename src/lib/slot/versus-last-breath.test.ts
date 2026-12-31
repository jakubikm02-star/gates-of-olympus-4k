import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyHpBoardStep, commitHpSpin, hpSpinBaseFx, startDuel, type Duel } from "./duel.ts";
import { buildStrip, commitLogged, fromWire, toWire } from "./versus-live.ts";
import { computeSlotHitDamage, isLastBreath, type CombatStep } from "./versus-combat.ts";
import { codeToEffect, effectToCode, rollVersusEffect, VERSUS_EFFECT_IDS, VERSUS_FX_META, type VersusEffectId } from "./versus-effects.ts";
import { SOUND_EVENT_IDS } from "./sound-events.ts";

const M = [0, 0, 0, 0, 0, 0, 0, 0, 0];
const duel = () => startDuel({ mode: "hp", a: "A", b: "B", bet: 1, seatHp: [20000, 20000] });
const make = (damage = 0, extra: CombatStep = {}) => ({ steps: [{ meters: [...M], damage, ...extra } as never] });
const spin = (d: Duel, who: number, damage = 0, extra: CombatStep = {}) => commitHpSpin(d, who, make(damage, extra) as Parameters<typeof commitHpSpin>[2], false);
const LB: CombatStep = { fxId: 5 };

describe("4KA bonus: Posledný dych", () => {
  it("every effect can be rolled; extra pack keeps its 25 % chance", () => {
    const n: Record<string, number> = {};
    for (let i = 0; i < 10000; i++) {
      const id = rollVersusEffect(() => (i + 0.5) / 10000);
      n[id] = (n[id] ?? 0) + 1;
    }
    assert.equal(VERSUS_EFFECT_IDS.length, 5);
    assert.equal(n.extra_pack, 2500);
    for (const id of ["double_dmg", "poison", "reflect", "last_breath"] as VersusEffectId[]) {
      assert.equal(n[id], 1875);
      assert.equal(codeToEffect(effectToCode(id)), id);
    }
    assert.equal(codeToEffect(6), null);
    assert.ok(SOUND_EVENT_IDS.includes(VERSUS_FX_META.last_breath.soundEvent as typeof SOUND_EVENT_IDS[number]));
  });

  it("gives +15 % at full HP for 15 own spins, then expires", () => {
    let d = spin(duel(), 0, 100, LB);
    assert.equal(d.seats[1]!.hp, 19900);
    assert.equal(d.seats[0]!.fx?.lastBreathLeft, 15);
    for (let i = 0; i < 15; i++) {
      d = spin(d, 1, 10);
      const before: number = d.seats[1]!.hp!;
      d = spin(d, 0, 100);
      assert.equal(d.seats[1]!.hp, before - 115);
    }
    assert.equal(d.seats[0]!.fx?.lastBreathLeft ?? 0, 0);
    d = spin(d, 1);
    const before: number = d.seats[1]!.hp!;
    d = spin(d, 0, 100);
    assert.equal(d.seats[1]!.hp, before - 100);
    assert.ok((d.seats[0]!.hp ?? 0) > 0);
    assert.equal(d.seats[0]!.fx?.extraPacks ?? 0, 0);
  });

  it("does not stack with natural last breath and combines with 2x damage", () => {
    let d = spin(duel(), 0, 0, LB);
    d = spin(d, 1);
    let before = d.seats[1]!.hp!;
    d = spin(d, 0, 115, { lastBreath: 1 });
    assert.equal(d.seats[1]!.hp, before - 115);
    d = spin(d, 1);
    d = spin(d, 0, 0, { fxId: 1 });
    d = spin(d, 1);
    before = d.seats[1]!.hp!;
    d = spin(d, 0, 100);
    assert.equal(d.seats[1]!.hp, before - 230);

    assert.equal(isLastBreath(200, 1000), true);
    const base = { collected: 0, cardPower: 1000, deckPower: 9000, rng: () => 0.99 };
    const normal = computeSlotHitDamage(base).damage;
    const natural = computeSlotHitDamage({ ...base, lastBreath: true }).damage;
    assert.ok(Math.abs(natural - normal * 1.15) < 0.02);
  });

  it("works for queued spins and survives online transport", () => {
    const d0 = duel();
    const wire = fromWire(toWire(make(0, LB) as Parameters<typeof toWire>[0]));
    assert.equal(wire.steps[0]!.fxId, 5);
    let d = spin(d0, 1, 0, LB);
    assert.equal(hpSpinBaseFx(d, 1).lastBreathLeft, 15);
    d = spin(d, 1, 100);
    const strip = buildStrip(d, [], [false, false]);
    assert.ok(strip.some((c) => c.state === "queued" && c.fx === "last_breath"));
    assert.ok(strip.some((c) => c.state === "queued" && c.dmg === 115));

    const first = commitLogged(d, d, 0, make(0) as Parameters<typeof commitLogged>[3], false);
    assert.ok(first.turns.some((t) => t.seat === 1 && t.fx === "last_breath"));
    d = first.next;
    d = spin(d, 0);
    assert.equal(d.seats[0]!.hp, 20000 - 115);
  });

  it("applies the same bonus to live spins", () => {
    let d = duel();
    const meters = M as Parameters<typeof applyHpBoardStep>[1];
    d = applyHpBoardStep(d, meters, 0, 0, LB);
    d = commitHpSpin(d, 0, make(0, LB) as Parameters<typeof commitHpSpin>[2], true);
    d = spin(d, 1);
    d = applyHpBoardStep(d, meters, 100, 0, {});
    assert.equal(d.seats[1]!.hp, 20000 - 115);
    const r = commitLogged(d, d, 0, make(100) as Parameters<typeof commitLogged>[3], true);
    assert.equal(r.next.seats[0]!.fx?.lastBreathLeft, 14);
  });
});
