import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";
import { createRng, listOrbs, resolvePaidSpin } from "./engine.ts";
import { MAGDA_COLOR_QUIP, MAGDA_QUIPS, magdaFlip, magdaHooks, magdaQuip } from "./magda.ts";
import { MANAGER_CHARACTERS, contrabandBonus, magdaFlipChance, managerBonusText, managerCharacter, managerVersionPower, roleContributions, sanitizeManagersState, versionsOfCharacter } from "./managers.ts";
import { COLORS, FACE_NAME, applySpectrum, emptySpectrum, hash32, spectrumActive, syncSpectrumDay, type SpectrumHooks, type SpectrumInput } from "./spectrum.ts";
import { LOCAL_MANAGERS } from "../../components/slot/managers/catalog.ts";

const ctx = { day: "2026-12-29", playerId: "test" };
const fresh = () => {
  const s = emptySpectrum();
  syncSpectrumDay(s, ctx.playerId, ctx.day);
  s.weather = 1;
  s.sinceCombo = 0;
  return s;
};
const input = (colors: number[], seq = 2): SpectrumInput => ({
  sequenceX: seq, orbSum: 10 * colors.length, tumbles: 1, orbs: colors.map((_, i) => ({ uid: i + 1, mult: 10 })),
  hitMax: false, basePaidX: seq * 10 * colors.length, colors,
});
const run = (colors: number[], hooks: SpectrumHooks, s = fresh(), seq = 2) => applySpectrum(s, input(colors, seq), createRng(7), ctx, hooks);
const yes = () => true;
const no = () => false;

describe("Magda od vedľa: manažérka", () => {
  it("je v katalógu za pôvodnými 15, s artom pre všetky tiery", () => {
    assert.equal(managerCharacter("magda")?.name, "Magda od vedľa");
    assert.ok(MANAGER_CHARACTERS.findIndex((c) => c.id === "magda") >= 15);
    const vs = versionsOfCharacter("magda");
    assert.equal(vs.length, 9);
    for (const v of vs) for (const a of [v.art, v.fallbackArt]) assert.ok(existsSync(new URL("../../../public" + a, import.meta.url)), a);
  });
  it("8 % na KREDITE, 24 % na 4-FTTB, ULTRA dvojnásobok", () => {
    assert.equal(managerVersionPower("magda", 0).percent, 0.08);
    assert.equal(managerVersionPower("magda", 8).percent, 0.24);
    assert.equal(managerVersionPower("magda", 8, 4).percent, 0.48);
    const local = LOCAL_MANAGERS.find((m) => m.id === "magda")!;
    for (let t = 0; t < 9; t++) assert.equal(local.bonus(t + 1), managerBonusText("magda", t));
  });
  it("platí len aktívna a nezvyšuje drop kontrabandu", () => {
    const owned = { "mgr-magda-t5": 1, "mgr-ozran-t1": 1, "mgr-inkasak-t1": 1 };
    const on = sanitizeManagersState({ v: 1, owned, active: ["magda", "ozran"], ranks: { "mgr-magda-t5": 2 } });
    assert.equal(magdaFlipChance(on), 0.24);
    assert.equal(contrabandBonus(on), 0.03);
    assert.deepEqual(roleContributions(on, "kontraband").map((c) => c.version.character), ["ozran"]);
    assert.equal(magdaFlipChance(sanitizeManagersState({ v: 1, owned, active: ["ozran", "inkasak"] })), 0);
  });
});

describe("Magda od vedľa: premena", () => {
  it("každá farba dostane presne svoju dobrú stranu", () => {
    for (const { id } of COLORS) {
      const s = fresh();
      const fx = run([id], { forceFace: "bad", rescue: yes }, s);
      const good = run([id], { forceFace: "good" });
      assert.equal(fx.cans[0]!.good, true);
      assert.equal(fx.cans[0]!.rescued, true);
      assert.equal(fx.cans[0]!.label, good.cans[0]!.label);
      assert.equal(fx.paidX, good.paidX);
      assert.equal(fx.ulicaX, 0);
      assert.equal(fx.blockBonus, false);
      assert.equal(s.echo[id], 0);
      const flip = magdaFlip(fx, createRng(1))!;
      assert.deepEqual(flip.before.cans[1], { color: id, good: false, label: FACE_NAME[id]!.bad, flip: "bad" });
      assert.equal(flip.after.cans[1]!.flip, "good");
      assert.equal(flip.after.flip!.to, FACE_NAME[id]!.good);
    }
  });
  it("neúspech a dobrá strana nič nemenia", () => {
    assert.deepEqual(run([1], { forceFace: "bad", rescue: no }), run([1], { forceFace: "bad" }));
    assert.equal(magdaFlip(run([1], { forceFace: "bad", rescue: no })), null);
    let calls = 0;
    const count = () => { calls++; return true; };
    run([1], { forceFace: "good", rescue: count });
    run([1], { forceFace: "bad", rescue: count }, fresh(), 0);
    assert.equal(calls, 0);
    assert.equal(magdaHooks(0, Math.random), undefined);
  });
  it("FÚZIA a SPÄTNÝ ÚDER majú jeden pokus pre celú skupinu", () => {
    for (const colors of [[3, 3], [0, 1]]) {
      let calls = 0;
      const fx = run(colors, { forceFace: "bad", rescue: () => { calls++; return true; } });
      assert.equal(calls, 1);
      assert.ok(fx.combo?.good);
      assert.ok(fx.cans.every((c) => c.good && c.rescued));
      assert.equal(fx.paidX, run(colors, { forceFace: "good" }).paidX);
    }
  });
  it("samostatné plechovky majú každá vlastný pokus", () => {
    let i = 0;
    const fx = run([0, 5], { forceFace: "bad", forceClash: false, rescue: () => i++ === 0 });
    assert.deepEqual(fx.cans.map((c) => c.good), [true, false]);
  });
  it("vo VERSUS Spektrum nebeží", () => {
    assert.equal(spectrumActive({ free: false, chase: false, buy: false, duel: true }), false);
  });
  it("hlášky", () => {
    const r = createRng(3);
    for (let i = 0; i < 200; i++) {
      const q = magdaQuip(i % 7, r);
      assert.ok(q === MAGDA_COLOR_QUIP[i % 7] || MAGDA_QUIPS.includes(q));
    }
  });
});

describe("Magda od vedľa: simulácia", () => {
  it("podiel premien sedí so šancou a výplata rastie", () => {
    const rng = createRng(198);
    const base = emptySpectrum(), withM = emptySpectrum();
    const hooks = magdaHooks(0.24, createRng(99))!;
    let rolls = 0, hits = 0, a = 0, b = 0;
    for (let i = 0; i < 40000; i++) {
      const sp = resolvePaidSpin(rng, { ante: false, globalMult: 0 });
      const inp: SpectrumInput = { sequenceX: sp.sequenceX, orbSum: sp.orbSum, tumbles: sp.tumbles, orbs: listOrbs(sp.board), hitMax: sp.hitMax, basePaidX: sp.paidX, grid: sp.board, fsTrigger: sp.triggeredFs };
      const h = hash32("m" + i);
      a += applySpectrum(base, inp, createRng(h), ctx).paidX;
      b += applySpectrum(withM, inp, createRng(h), ctx, { rescue: () => { rolls++; const x = hooks.rescue!(); if (x) hits++; return x; } }).paidX;
    }
    assert.ok(rolls > 300, String(rolls));
    assert.ok(Math.abs(hits / rolls - 0.24) < 0.06, String(hits / rolls));
    assert.ok(b > a);
  });
});
