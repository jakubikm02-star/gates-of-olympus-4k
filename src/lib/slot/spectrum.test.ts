/**
 * PARKVOLT SPEKTRUM — CHÉMIA PLECHOVIEK (remake 2026-12-11). Pure: no network, no Supabase.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sanitizePlayerSave } from "./player-save.ts";
import { createRng, listOrbs, resolvePaidSpin } from "./engine.ts";
import {
  CARRY_CAP,
  COLORS,
  COMBO_GAP,
  applySpectrum,
  emptySpectrum,
  hash32,
  paintCan,
  paintPlan,
  rollDay,
  rollWeather,
  SPECTRUM_TUNE,
  sanitizeSpectrum,
  spectrumActive,
  spectrumMark,
  syncSpectrumDay,
  type SpectrumInput,
  type SpectrumState,
  type SpectrumTune,
} from "./spectrum.ts";

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: unknown) => {
  throw new Error(`network blocked in spectrum test: ${String(input)}`);
}) as typeof fetch;
void realFetch;

function scripted(values: number[]): () => number {
  let i = 0;
  return () => {
    const v = values[i] ?? values[values.length - 1] ?? 0;
    i += 1;
    return v;
  };
}

function spin(over: Partial<SpectrumInput> = {}): SpectrumInput {
  return { sequenceX: 10, orbSum: 5, tumbles: 1, orbs: [{ uid: 7, mult: 5 }], hitMax: false, basePaidX: 50, ...over };
}

function two(a: number, b: number, ma = 5, mb = 5): SpectrumInput {
  return spin({ orbSum: ma + mb, orbs: [{ uid: 1, mult: ma }, { uid: 2, mult: mb }], colors: [a, b], basePaidX: 10 * (ma + mb) });
}

function fresh(): SpectrumState {
  const s = emptySpectrum();
  s.day = "2026-12-11";
  s.mood = 0;
  s.support = 1;
  s.opponent = 5;
  s.weather = 1;
  s.sinceCombo = 0;
  return s;
}

const ctx = { day: "2026-12-11", playerId: "p" };
const flat: SpectrumTune = { ...SPECTRUM_TUNE, amp: 1 };
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

function one(color: number, face: "good" | "bad", over: Partial<SpectrumInput> = {}, s = fresh()) {
  return { s, fx: applySpectrum(s, spin({ colors: [color], ...over }), scripted([0.5]), ctx, { forceFace: face }, flat) };
}

describe("spektrum day grammar (unchanged)", () => {
  it("is stable for the same player and day; support is a neighbour, never the opposite", () => {
    assert.deepEqual(rollDay("hrac-1", "2026-10-23", [], []), rollDay("hrac-1", "2026-10-23", [], []));
    assert.notEqual(hash32("hrac-1|2026-10-23|den"), hash32("hrac-2|2026-10-23|den"));
    for (let k = 0; k < 30; k++) {
      const plan = rollDay(`m${k}`, "2026-04-01", [], []);
      assert.notEqual(plan.support, COLORS[plan.mood].opposite);
      const d = Math.min(Math.abs(plan.support - plan.mood), 7 - Math.abs(plan.support - plan.mood));
      assert.equal(d, 1);
    }
  });

  it("bans a storm after a storm day", () => {
    for (let i = 0; i < 40; i++) assert.notEqual(rollWeather(scripted([i / 40]), [1, 0, 0]), 2);
  });
});

describe("paint: every can gets its colour on the drop", () => {
  it("is deterministic per spin seed and can uid, and the settle step reads the same colour", () => {
    const s = fresh();
    const plan = paintPlan(s, "p", ctx.day);
    const a = [1, 2, 3, 4, 5, 6, 7, 8].map((u) => paintCan(plan, u));
    const b = [1, 2, 3, 4, 5, 6, 7, 8].map((u) => paintCan(plan, u));
    assert.deepEqual(a, b);
    const fx = applySpectrum(s, spin({ orbs: [{ uid: 3, mult: 5 }] }), scripted([0.5]), ctx);
    const want = a[2];
    if (want == null) assert.equal(fx.cans.length, 0);
    else assert.equal(fx.cans[0].color, want);
  });

  it("no monopoly: mood ~42 %, support ~33 %, opponent ~25 %, a few wild colours, ~30 % plain", () => {
    const s = fresh();
    const hits = new Map<string, number>();
    const N = 20_000;
    for (let u = 0; u < N; u++) {
      const c = paintCan(paintPlan(s, "p", ctx.day), u);
      const key = c == null ? "plain" : c === s.mood ? "mood" : c === s.support ? "support" : c === s.opponent ? "opp" : "wild";
      hits.set(key, (hits.get(key) ?? 0) + 1);
    }
    const share = (k: string) => (hits.get(k) ?? 0) / N;
    assert.ok(Math.abs(share("plain") - 0.3) < 0.02);
    assert.ok(share("mood") < 0.36 && share("mood") > 0.22, `mood ${share("mood")}`);
    assert.ok(share("support") > 0.17 && share("opp") > 0.12 && share("wild") > 0.04);
  });
});

describe("seven colours: strong good and bad faces, never RP", () => {
  it("0 REKLAMÁCIA: OVERCHARGE ×2 / ZAMIETNUTÉ 0×", () => {
    close(one(0, "good").fx.paidX, 100);
    const bad = one(0, "bad").fx;
    close(bad.paidX, 0);
    assert.equal(bad.cans[0].good, false);
  });

  it("1 PRÍPLATOK: UPGRADE VLNA / EXEKÚCIA parks 25 % for 1-FTTB", () => {
    close(one(1, "good").fx.paidX, 10 * 5 * 1.35);
    const bad = one(1, "bad").fx;
    close(bad.ulicaX, 12.5);
    close(bad.paidX, 37.5);
  });

  it("2 UPOMIENKA: VÝBOJ +35 heat ×1,35 / POKUTA ×0,65", () => {
    const g = one(2, "good").fx;
    assert.equal(g.heat, 35);
    close(g.paidX, 67.5);
    close(one(2, "bad").fx.paidX, 32.5);
  });

  it("3 SIGNÁL: DRŽÁK carries 60 % of the can onto the next win / the can cracks", () => {
    const { s, fx } = one(3, "good");
    close(fx.paidX, 50);
    close(s.carry, 3);
    const next = applySpectrum(s, spin({ orbs: [], orbSum: 0, basePaidX: 10 }), scripted([0.5]), ctx, undefined, flat);
    assert.equal(next.event, "carry");
    close(next.carryUsed, 3);
    close(next.paidX, 30);
    assert.equal(s.carry, 0);
    close(one(3, "bad").fx.paidX, 0);
  });

  it("4 ČAKAČKA: ČISTIČ extra fall + bar / ZÁSEK", () => {
    const g = one(4, "good", { tumbles: 1 }).fx;
    assert.equal(g.extraSteps, 1);
    assert.equal(g.pity, 12);
    close(g.paidX, (10 + 5) * 5);
    assert.equal(spectrumMark(g)?.sweep, true);
    close(one(4, "bad").fx.paidX, 10 * 2.5 * 0.7);
  });

  it("5 SOLIDARITA: REŤAZOVKA lifts the other cans / STIAHNUTIE −35 % — pure board, no RP", () => {
    const s = fresh();
    const fx = applySpectrum(s, spin({ orbSum: 12, orbs: [{ uid: 1, mult: 10 }, { uid: 2, mult: 2 }], colors: [5, null], basePaidX: 120 }), scripted([0.5]), ctx, { forceFace: "good" }, flat);
    close(fx.paidX, 10 * (10 + 2 + 3.5));
    assert.equal(fx.rp, 0);
    const bad = one(5, "bad").fx;
    close(bad.paidX, 50 * 0.65);
    assert.equal(bad.rp, 0);
  });

  it("6 VERNOSŤ: ZRKADLO mirror + cashback / ROZCHOD wipes the store and ×0,8", () => {
    const { s, fx } = one(6, "good");
    close(s.mirror, 1.75);
    assert.equal(fx.cashbackDelta, 0.5);
    s.carry = 4;
    const bad = applySpectrum(s, spin({ colors: [6] }), scripted([0.5]), ctx, { forceFace: "bad" }, flat);
    close(bad.paidX, 40);
    assert.equal(bad.carryUsed, 0);
    assert.equal(s.carry, 0);
    assert.equal(s.mirror, 0);
  });

  it("no colour or combo ever moves RP or ticket steps (5 000 random spins)", () => {
    const s = fresh();
    const rng = createRng(9);
    for (let i = 0; i < 5000; i++) {
      const sp = resolvePaidSpin(rng, { ante: false, globalMult: 0, orbBonus: 1 });
      const fx = applySpectrum(
        s,
        { sequenceX: sp.sequenceX, orbSum: sp.orbSum, tumbles: sp.tumbles, orbs: listOrbs(sp.board), hitMax: sp.hitMax, basePaidX: sp.paidX },
        createRng(hash32(`t|${i}`)),
        ctx,
      );
      assert.equal(fx.rp, 0);
      assert.equal(fx.ticket, 0);
      assert.ok(fx.paidX >= 0 && Number.isFinite(fx.paidX));
    }
  });
});

describe("board chemistry", () => {
  it("FÚZIA: same colour twice shares one face and fuses ×1,35", () => {
    const s = fresh();
    const fx = applySpectrum(s, two(0, 0), scripted([0.5]), ctx, { forceFace: "good" }, flat);
    assert.equal(fx.combo?.kind, "fusion");
    assert.deepEqual(fx.combo?.uids, [1, 2]);
    assert.ok(fx.paidX > 100 * 1.35);
    assert.ok(fx.cans.every((c) => c.good === true));
  });

  it("REAKCIA: two non-opposite colours fire a named combo; SPÄTNÝ ÚDER is the bad side", () => {
    const good = applySpectrum(fresh(), two(0, 1), scripted([0.5]), ctx, { forceFace: "good" }, flat);
    assert.equal(good.combo?.kind, "reaction");
    assert.equal(good.combo?.name, "REAKCIA · PREŤAŽENIE");
    assert.ok(good.paidX > 100);
    const bad = applySpectrum(fresh(), two(0, 1), scripted([0.5]), ctx, { forceFace: "bad" }, flat);
    assert.equal(bad.combo?.kind, "backfire");
    assert.ok(bad.paidX < 100);
  });

  it("SKRAT: opposites on one board — SKRATOVÝ VÝBUCH ×2 or ČIERNA DIERA", () => {
    const boom = applySpectrum(fresh(), two(0, 5), scripted([0.5]), ctx, { forceHole: false }, flat);
    assert.equal(boom.combo?.kind, "clash");
    close(boom.paidX, 10 * 10 * 2);
    const s = fresh();
    s.carry = 5;
    const hole = applySpectrum(s, two(0, 5), scripted([0.5]), ctx, { forceHole: true }, flat);
    assert.equal(hole.combo?.kind, "hole");
    assert.equal(hole.event, "black");
    close(hole.paidX, 10);
    assert.equal(hole.pity, 15);
    assert.equal(s.fttb, 10);
    assert.equal(s.carry, 0);
    // 1-FTTB doubling only once a day.
    s.fttb = 0;
    applySpectrum(s, two(0, 5), scripted([0.5]), ctx, { forceHole: true }, flat);
    assert.equal(s.fttb, 0);
  });

  it("ŽIVÁ VODA: three colours double every can and add an extra fall", () => {
    const fx = applySpectrum(
      fresh(),
      spin({ orbSum: 9, orbs: [{ uid: 1, mult: 3 }, { uid: 2, mult: 3 }, { uid: 3, mult: 3 }], colors: [0, 1, 4], basePaidX: 90 }),
      scripted([0.5]),
      ctx,
      undefined,
      flat,
    );
    assert.equal(fx.combo?.kind, "triad");
    assert.equal(fx.event, "white");
    close(fx.paidX, (10 + 5) * 18);
  });
});

describe("cross-spin chemistry", () => {
  it("a lit opposite from an earlier spin short-circuits after the short cooldown", () => {
    const s = fresh();
    s.lit[5] = 6;
    s.sinceCombo = COMBO_GAP;
    const fx = applySpectrum(s, spin({ colors: [0] }), scripted([0, 0.9]), ctx, { forceHole: false }, flat);
    assert.equal(fx.combo?.kind, "clash");
    assert.equal(fx.combo?.ring, true);
    assert.equal(s.lit[5], 0);
    s.lit[5] = 6;
    const again = applySpectrum(s, spin({ colors: [0] }), scripted([0, 0.9]), ctx, { forceHole: false }, flat);
    assert.notEqual(again.combo?.kind, "clash", "cooldown");
  });

  it("a lit neighbour reacts with a single can", () => {
    const s = fresh();
    s.lit[1] = 6;
    s.sinceCombo = 10;
    const fx = applySpectrum(s, spin({ colors: [0] }), scripted([0]), ctx, { forceFace: "good" }, flat);
    assert.equal(fx.combo?.kind, "reaction");
    assert.equal(fx.combo?.ring, true);
  });

  it("dead spins still light the lamps but pay exactly the classic amount", () => {
    const s = fresh();
    const fx = applySpectrum(s, spin({ sequenceX: 0, basePaidX: 0, colors: [4] }), scripted([0.5]), ctx);
    assert.equal(fx.paidX, 0);
    assert.equal(fx.touched, false);
    assert.equal(s.lit[4], 11);
  });
});

describe("classic slot invariance and saves", () => {
  it("Spektrum is off below NEKONEČNO, in bonus, ZÁSAH, buy, duel and with the kill switch", () => {
    const base = { rankId: "nekonecno", free: false, chase: false, buy: false, duel: false };
    assert.equal(spectrumActive(base), true);
    for (const over of [{ rankId: "duo" }, { free: true }, { chase: true }, { buy: true }, { duel: true }, { enabled: false }]) {
      assert.equal(spectrumActive({ ...base, ...over }), false);
    }
  });

  it("a plain board and a capped spin pay the classic amount", () => {
    const s = fresh();
    const plain = applySpectrum(s, spin({ colors: [null] }), scripted([0.5]), ctx);
    assert.equal(plain.paidX, 50);
    const cap = applySpectrum(s, spin({ hitMax: true, basePaidX: 25_000, colors: [0] }), scripted([0.5]), ctx);
    assert.equal(cap.paidX, 25_000);
  });

  it("old saves load: no carry / mirror, old 20-spin gate, broken values", () => {
    const s = sanitizePlayerSave({ balance: 50, rp: 2700 });
    assert.equal(s.spectrum?.carry, 0);
    assert.equal(s.spectrum?.mirror, 0);
    const old = sanitizeSpectrum({ day: "2026-10-23", sinceCombo: 20, lit: [99, -3, "x", 4], pending: -8, cashback: 1 });
    assert.equal(old.lit[0], 12);
    assert.equal(old.pending, 0);
    assert.equal(old.carry, 0);
    assert.equal(old.cashback, 1);
    assert.equal(sanitizeSpectrum({ carry: 1e9, mirror: "x" }).carry, CARRY_CAP);
    assert.equal(sanitizeSpectrum({ carry: 1e9, mirror: "x" }).mirror, 0);
    assert.equal(sanitizeSpectrum({ ringAge: [3, 1000, -1] }).ringAge[1], 999);
    const s2 = fresh();
    s2.neutralsDay = 5;
    s2.black = 1;
    syncSpectrumDay(s2, "p", "2099-01-02");
    assert.equal(s2.neutralsDay, 0);
    assert.equal(s2.black, 0);
  });
});
