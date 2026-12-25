/**
 * PARKVOLT SPEKTRUM — CHÉMIA PLECHOVIEK (remake 2026-12-11). Pure: no network, no Supabase.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sanitizePlayerSave } from "./player-save.ts";
import { RANK_PERKS } from "./ranks.ts";
import { timerChips } from "./spektrum-summary.ts";
import { readFileSync } from "node:fs";
import { createRng, evaluate, listOrbs, resolvePaidSpin } from "./engine.ts";
import { PAY_SYMBOLS, payForCount, type Cell } from "./symbols.ts";
import {
  CARRY_CAP,
  COLORS,
  ECHO_FRAC,
  ECHO_NAME,
  GOOD_P,
  REACT_P,
  splitUlica,
  COMBO_GAP,
  LOCK_MAX,
  applySpectrum,
  blastPayX,
  cleanTumble,
  drainCashback,
  explainCombo,
  spectrumHud,
  topPaySymbols,
  emptySpectrum,
  hash32,
  CLASH_P,
  paintCan,
  paintPlan,
  rollDay,
  rollWeather,
  SPECTRUM_TUNE,
  sanitizeSpectrum,
  spectrumActive,
  spectrumMark,
  syncSpectrumDay,
  type SpecCell,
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

/** 5×6 board of pay symbols; `cans` maps "r,c" → can uid. */
function board(cans: Record<string, number>): SpecCell[][] {
  const ids = ["rj45", "router", "hap", "roof", "arris", "case", "dacia", "meter", "pdf"];
  return Array.from({ length: 5 }, (_, r) =>
    Array.from({ length: 6 }, (_, c) => {
      const uid = cans[`${r},${c}`];
      return uid != null ? { kind: "mult", uid } : { kind: "pay", payId: ids[(r * 6 + c) % 9], uid: 100 + r * 6 + c };
    }),
  );
}

const ctx = { day: "2026-12-11", playerId: "p" };
const flat: SpectrumTune = { ...SPECTRUM_TUNE, amp: 1 };
const close = (a: number, b: number, msg?: string) => assert.ok(Math.abs(a - b) < 1e-6, msg ?? `${a} ≠ ${b}`);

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
  it("0 REKLAMÁCIA: ×2 and +25 % to all 8 neighbours / POKRČENÁ crumples only this can to 0×", () => {
    close(one(0, "good").fx.paidX, 100);
    // Can at (2,2): 8 pay neighbours add 25 % of the tumble win, and the board shows them.
    const g = one(0, "good", { grid: board({ "2,2": 7 }) }).fx;
    close(g.paidX, (10 + 10 * 0.25) * 10);
    assert.equal(g.boost.length, 8);
    // A neighbouring can is lifted ×1,25 too.
    const two2 = applySpectrum(fresh(), spin({ orbSum: 10, orbs: [{ uid: 1, mult: 5 }, { uid: 2, mult: 5 }], colors: [0, null], grid: board({ "2,2": 1, "2,3": 2 }) }), scripted([0.5]), ctx, { forceFace: "good" }, flat);
    assert.ok(two2.boost.some((p) => p.r === 2 && p.c === 3));
    const bad = one(0, "bad").fx;
    close(bad.paidX, 10, "only the can is gone: the spin still pays ×1");
    assert.equal(bad.cans[0].good, false);
    const pair = applySpectrum(fresh(), spin({ orbSum: 10, orbs: [{ uid: 1, mult: 5 }, { uid: 2, mult: 5 }], colors: [0, null] }), scripted([0.5]), ctx, { forceFace: "bad" }, flat);
    close(pair.paidX, 50, "the other can keeps its value");
  });

  it("1 PRÍPLATOK: UPGRADE VLNA / bad sends the WHOLE win to the 1-FTTB pool", () => {
    close(one(1, "good").fx.paidX, 10 * 5 * 1.35);
    const bad = one(1, "bad").fx;
    close(bad.ulicaX, 50);
    close(bad.paidX, 0);
  });

  it("2 UPOMIENKA: hlásenie is the bad event; good arms ZÁSAH with 4KA TV cans", () => {
    const { s, fx } = one(2, "good");
    assert.equal(fx.heat, 35);
    assert.equal(fx.yellowArm, true);
    assert.equal(s.yellowArm, 1);
    close(fx.paidX, 50);
    const bad = one(2, "bad");
    assert.equal(bad.fx.heat, 35);
    assert.equal(bad.fx.yellowArm, false);
    assert.equal(bad.s.yellowArm, 0);
    close(bad.fx.paidX, 32.5);
  });

  it("3 SIGNÁL: sticky lock for an RNG number of spins / every tumble −30 %", () => {
    const s = fresh();
    for (let i = 0; i < 8; i++) applySpectrum(s, spin({ sequenceX: 0, basePaidX: 0, orbs: [], orbSum: 0 }), scripted([0.5]), ctx, undefined, flat);
    assert.equal(s.losing, 8);
    const fx = applySpectrum(s, spin({ colors: [3] }), scripted([0.5]), ctx, { forceFace: "good" }, flat);
    close(fx.paidX, 50);
    assert.equal(s.losing, 0);
    // ULT-63: RNG 0,5 gives 2 spins, not the 8-spin losing streak.
    assert.equal(s.lock?.spins, 2);
    close(s.lock?.val ?? 0, 5);
    let used = 0;
    for (let i = 0; i < 2; i++) {
      const next = applySpectrum(s, spin({ orbs: [], orbSum: 0, basePaidX: 10 }), scripted([0.5]), ctx, undefined, flat);
      if (next.lockUsed > 0) used += 1;
      close(next.paidX, 10 * 5);
    }
    assert.equal(used, 2);
    assert.equal(s.lock, null);
    // A long losing streak no longer decides the length.
    assert.equal(one(3, "good").s.lock?.spins, 2);
    const long = fresh();
    long.losing = 99;
    applySpectrum(long, spin({ colors: [3] }), scripted([0.5]), ctx, { forceFace: "good" }, flat);
    assert.equal(long.lock?.spins, 2);
    close(one(3, "bad", { tumbles: 1 }).fx.paidX, 10 * 5 * 0.7);
    close(one(3, "bad", { tumbles: 3 }).fx.paidX, 10 * 5 * 0.7 ** 3);
  });

  it("4 ČAKAČKA: ČISTIČ runs a REAL extra tumble on the board + bar / bad drains the cashback bar by the can's multiplier in %", () => {
    // No board given: nothing fake is paid any more.
    const blind = one(4, "good", { tumbles: 1 }).fx;
    assert.equal(blind.extraSteps, 0);
    assert.equal(blind.clean, null);
    close(blind.paidX, 50);
    assert.equal(blind.pity, 12);
    const g = one(4, "good", { tumbles: 1, grid: board({ "2,2": 7 }) }).fx;
    assert.ok(g.clean, "the board really tumbled");
    assert.equal(g.extraSteps, 1);
    assert.equal(g.clean?.frames[0].kind, "clean");
    assert.ok((g.clean?.frames[0].ids.length ?? 0) >= 2);
    close(g.paidX, (10 + (g.clean?.winX ?? 0)) * 5);
    assert.equal(spectrumMark(g)?.sweep, true);
    const s = fresh();
    s.cashback = 2; // full bar = 100 %
    const bad = applySpectrum(s, spin({ colors: [4], orbs: [{ uid: 7, mult: 30 }], orbSum: 30, basePaidX: 300 }), scripted([0.5]), ctx, { forceFace: "bad" }, flat);
    assert.equal(bad.drain, 30);
    close(bad.paidX, 300);
    assert.equal(s.cashback, 1); // 100 % − 30 = 70 % → floored to the 50 % step
    // Martin's example: 30 % bar, 50× can → 0 %.
    assert.deepEqual(drainCashback(0.6, 50).next, 0);
    assert.equal(drainCashback(2, 50).next, 1);
    assert.equal(drainCashback(0, 50).next, 0);
  });

  it("5 SOLIDARITA: REŤAZOVKA + PREMENA morphs the ring into one symbol / bad blocks the bonus — no RP", () => {
    const s = fresh();
    const fx = applySpectrum(s, spin({ orbSum: 12, orbs: [{ uid: 1, mult: 10 }, { uid: 2, mult: 2 }], colors: [5, null], basePaidX: 120 }), scripted([0.5]), ctx, { forceFace: "good" }, flat);
    close(fx.paidX, 10 * (10 + 2 + 3.5));
    const m = one(5, "good", { grid: board({ "2,2": 7 }) }).fx;
    assert.ok(m.morph, "ring morphs");
    assert.equal(m.morph?.cells.length, 8);
    assert.ok(m.paidX >= 67.5);
    const bad = one(5, "bad", { fsTrigger: true });
    assert.equal(bad.fx.blockBonus, true);
    assert.equal(bad.s.bonusBlock, 0, "the trigger itself was blocked, no shield left");
    close(bad.fx.paidX, 50);
    const shield = one(5, "bad");
    assert.equal(shield.s.bonusBlock, 1, "no trigger this spin: the next spin cannot start 4KA TV");
    const after = applySpectrum(shield.s, spin({ colors: [null] }), scripted([0.5]), ctx, undefined, flat);
    assert.equal(after.blockBonus, true);
    assert.equal(shield.s.bonusBlock, 0);
  });


  it("REŤAZOVKA: po premene sa plocha znova vyhodnotí — 8 rovnakých symbolov zaplatí a príde tumble", () => {
    // Plocha bez výhry; okolo plechovky (2,2) nie je žiadny HAP a mimo okolia tiež nie.
    const base = [
      "rj45 router case roof arris case",
      "dacia meter pdf rj45 router dacia",
      "roof arris CAN case dacia meter",
      "pdf rj45 router meter roof arris",
      "case dacia meter pdf rj45 router",
    ];
    let uid = 100;
    const grid: SpecCell[][] = base.map((line) =>
      line.split(" ").map((id) => (id === "CAN" ? { kind: "mult", uid: 7 } : { kind: "pay", payId: id, uid: uid++ })),
    );
    assert.equal(evaluate(grid as unknown as Cell[][]).winX, 0, "settled board has no win");
    const s = fresh();
    const fx = applySpectrum(
      s,
      spin({ tumbles: 0, colors: [5], grid }),
      createRng(1),
      ctx,
      { forceFace: "good" },
      flat,
    );
    assert.equal(fx.morph?.payId, "hap");
    const run = fx.morphRun;
    assert.ok(run, "REŤAZOVKA ran a chain");
    const hapAfter = run!.morphed.flat().filter((c) => c.kind === "pay" && c.payId === "hap").length;
    assert.equal(hapAfter, 8, "the transform made 8 identical symbols");
    // Win paid with the normal rules (evaluate: 8–9 tier of the paytable + equipped-card boost).
    const expectX = evaluate(run!.morphed).wins.find((w) => w.payId === "hap")!.payX;
    assert.ok(expectX > 0);
    assert.equal(run!.frames.length >= 1, true, "the new cluster is shown");
    assert.equal(run!.frames[0].wins[0].count, 8);
    close(run!.frames[0].winX, expectX);
    close(run!.winX, expectX);
    // A tumble happened: winners popped and the board was refilled.
    assert.ok(run!.tumbles >= 1, "tumble after the REŤAZOVKA win");
    assert.notDeepEqual(
      run!.board.map((row) => row.map((c) => c.payId ?? c.kind)),
      run!.morphed.map((row) => row.map((c) => c.payId ?? c.kind)),
    );
    assert.equal(evaluate(run!.board).wins.filter((w) => w.payId !== "scatter").length, 0, "chain ends on a board without a cluster win");
    // Paid exactly once, multiplied by the can sum like the rest of the spin: (10 + 0,5) × 6,75.
    close(fx.paidX, (10 + expectX) * fx.appliedSum);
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

  it("SKRAT: opposites on one board — SKRATOVÝ VÝBUCH ×2, or no collision (each can keeps its own face)", () => {
    const boom = applySpectrum(fresh(), two(0, 5), scripted([0.5]), ctx, { forceClash: true }, flat);
    assert.equal(boom.combo?.kind, "clash");
    // Both clashing colours fire their good face (REKLAMÁCIA ×2 on one, SOLIDARITA lift on the other), then ×2.
    assert.ok(boom.paidX > 10 * 10 * 2, `boom ${boom.paidX}`);
    assert.ok(boom.cans.every((c) => c.good === true));
    // Every clash is the explosion: no black-hole outcome exists any more.
    const s = fresh();
    s.carry = 5;
    s.lock = { val: 4, spins: 3, r: 0, c: 0, color: 3 };
    const none = applySpectrum(s, two(0, 5), scripted([0.5]), ctx, { forceClash: false, forceFace: "bad" }, flat);
    assert.equal(none.combo, null, "no collision: no combo, nothing devoured");
    assert.notEqual(none.event, "clash");
    assert.ok(none.cans.every((c) => c.good === false));
    assert.ok(none.paidX > 0, "multipliers are not swallowed");
  });

  it("three colours: no combo of their own, every can keeps its own face (no ×2, no bonus fall)", () => {
    const three = (): SpectrumInput =>
      spin({ orbSum: 9, orbs: [{ uid: 1, mult: 3 }, { uid: 2, mult: 3 }, { uid: 3, mult: 3 }], colors: [0, 1, 4], basePaidX: 90 });
    const fx = applySpectrum(fresh(), three(), scripted([0.5]), ctx, { forceFace: "bad" }, flat);
    assert.equal(fx.combo, null);
    assert.equal(fx.extraSteps, 0);
    assert.ok(fx.cans.every((c) => c.label !== "×2 ŽIVÁ"));
    const real = applySpectrum(
      fresh(),
      { ...three(), grid: board({ "0,0": 1, "0,1": 2, "0,2": 3 }) },
      scripted([0.5]),
      ctx,
      { forceFace: "bad" },
      flat,
    );
    assert.equal(real.clean, null, "only ČAKAČKA's own good face runs the clean tumble");
  });
});

describe("good / bad face odds (13. 12. 2026: exactly 50 / 50)", () => {
  it("good faces and reactions are 50 %, SKRATOVÝ VÝBUCH stays at 22 % of opposite pairs", () => {
    assert.equal(GOOD_P, 0.5);
    assert.ok(SPECTRUM_TUNE.p.length === 7 && SPECTRUM_TUNE.p.every((p) => p === 0.5));
    assert.equal(SPECTRUM_TUNE.reactP, 0.5);
    assert.equal(REACT_P, 0.5);
    assert.equal(SPECTRUM_TUNE.clashP, 0.22);
    assert.equal(CLASH_P, 0.22);
  });
});

describe("ČISTIČ: real extra tumble (2 most common symbols, paid out)", () => {
  /** rj45 ×7, router ×6, the rest fewer; a can, a scatter, a 1-FTTB ticket and a pinned rj45 that must stay. */
  function crowd(): SpecCell[][] {
    const rows = [
      ["rj45", "rj45", "router", "hap", "roof", "arris"],
      ["rj45", "router", "router", "case", "dacia", "meter"],
      ["rj45", "rj45", "router", "pdf", "hap", "roof"],
      ["rj45", "router", "rj45", "case", "dacia", "arris"],
      ["hap", "roof", "router", "pdf", "meter", "case"],
    ];
    const g: SpecCell[][] = rows.map((row, r) => row.map((payId, c) => ({ kind: "pay", payId, uid: 500 + r * 6 + c })));
    g[0][5] = { kind: "mult", uid: 900, mult: 7 } as SpecCell;
    g[4][5] = { kind: "scatter", uid: 901 };
    g[1][4] = { kind: "park", uid: 902 } as SpecCell;
    g[4][0] = { kind: "pay", payId: "rj45", uid: 903, pin: true } as SpecCell;
    return g;
  }

  it("picks the 2 pay symbols with the most cells (pinned cells do not count; ties go by paytable order)", () => {
    assert.deepEqual(topPaySymbols(crowd()), ["rj45", "router"]);
    const tie: SpecCell[][] = [[{ kind: "pay", payId: "pdf", uid: 1 }, { kind: "pay", payId: "router", uid: 2 }, { kind: "pay", payId: "rj45", uid: 3 }]];
    assert.deepEqual(topPaySymbols(tie), ["rj45", "router"]);
    assert.deepEqual(topPaySymbols([[{ kind: "pay", payId: "hap", uid: 1 }, { kind: "scatter", uid: 2 }]]), ["hap"]);
    assert.deepEqual(topPaySymbols([[{ kind: "scatter", uid: 2 }]]), []);
  });

  it("pops every cell of the 2 most common symbols and pays them; the other symbols, cans, scatters, tickets and pinned cells stay and drop", () => {
    const g = crowd();
    const res = cleanTumble(g, () => 0.37);
    assert.ok(res);
    const first = res.frames[0];
    assert.equal(first.kind, "clean");
    assert.deepEqual(first.ids, ["rj45", "router"]);
    let popped = 0;
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 6; c++) {
        const cell = g[r][c] as SpecCell & { pin?: boolean };
        const want = cell.kind === "pay" && !cell.pin && (cell.payId === "rj45" || cell.payId === "router");
        assert.equal(first.mask[r][c], want, `${r},${c}`);
        if (want) popped += 1;
      }
    }
    assert.equal(popped, 7 + 7 - 1, "rj45 ×7 + router ×7 (one rj45 pinned)");
    assert.ok(first.winX > 0, "the popped symbols pay right away");
    const after = first.after.flat();
    assert.equal(after.length, 30, "board refilled, no holes");
    assert.equal(after.find((c) => c.uid === 900)?.mult, 7, "the can survives with its value");
    assert.ok(after.some((c) => c.uid === 901), "scatter stays");
    assert.ok(after.some((c) => c.uid === 902), "ticket stays");
    assert.equal(first.after[4][0].uid, 903, "pinned cell holds its spot");
    // The other pay symbols stayed on the board (same uids), only rj45 / router went.
    const uidsAfter = new Set(after.map((c) => c.uid));
    g.forEach((row, r) =>
      row.forEach((c, k) => {
        if (c.kind === "pay" && !first.mask[r][k]) assert.ok(uidsAfter.has(c.uid), `kept ${c.uid}`);
        if (first.mask[r][k]) assert.ok(!uidsAfter.has(c.uid), `popped ${c.uid}`);
      }),
    );
    assert.equal(first.after[0][5].uid, 900, "column 5 had nothing to pop");
  });

  it("new symbols drop in and every new 8+ cluster pays and cascades like a normal tumble", () => {
    // First seeded refill that forms a new cluster (deterministic).
    let res: ReturnType<typeof cleanTumble> = null;
    for (let seed = 1; seed < 2000 && !res?.frames.some((f) => f.kind === "cluster"); seed++) res = cleanTumble(crowd(), createRng(seed));
    assert.ok(res);
    const clusters = res.frames.filter((f) => f.kind === "cluster");
    assert.ok(clusters.length >= 1, "a cascade ran");
    const blast = res.frames[0];
    assert.equal(blast.kind, "clean");
    assert.ok(blast.winX > 0, "the blast itself pays");
    close(res.winX, blast.winX + clusters.reduce((s, f) => s + f.winX, 0));
    for (const f of clusters) {
      const ev = evaluate(f.before as Cell[][]);
      close(f.winX, ev.winX - (ev.wins.find((w) => w.payId === "scatter")?.payX ?? 0));
    }
    // The final board has no unpaid cluster left.
    assert.equal(evaluate(res.board).wins.filter((w) => w.payId !== "scatter").length, 0);
  });

  it("the pop pays only the 2 chosen symbols: 8+ by the paytable tier, 1–7 pro rata of the 8-cell pay", () => {
    const g = crowd();
    const res = cleanTumble(g, () => 0.37);
    assert.ok(res);
    const mask = res.frames[0].mask;
    const counts = new Map<string, number>();
    g.forEach((row, r) => row.forEach((c, k) => mask[r][k] && counts.set(c.payId as string, (counts.get(c.payId as string) ?? 0) + 1)));
    assert.deepEqual([...counts.keys()].sort(), ["rj45", "router"]);
    let want = 0;
    for (const [id, n] of counts) {
      const sym = PAY_SYMBOLS.find((p) => p.id === id);
      assert.ok(sym);
      want += n >= 8 ? payForCount(sym.pays, n) : (n / 8) * sym.pays[0];
    }
    close(blastPayX(g, mask), want);
    close(res.frames[0].winX, want);
    // Other symbols on the same board, if masked alone, would pay, but are not part of this pop.
    const row12: SpecCell[][] = [Array.from({ length: 12 }, (_, i) => ({ kind: "pay", payId: "rj45", uid: i + 1 }))];
    close(blastPayX(row12, row12.map((r) => r.map(() => true))), 2);
    const row3: SpecCell[][] = [Array.from({ length: 3 }, (_, i) => ({ kind: "pay", payId: "rj45", uid: i + 1 }))];
    close(blastPayX(row3, row3.map((r) => r.map(() => true))), (3 / 8) * 0.25);
    close(blastPayX([[{ kind: "scatter", uid: 1 }]], [[true]]), 0);
  });

  it("an empty board of pay symbols does nothing", () => {
    assert.equal(cleanTumble([[{ kind: "scatter", uid: 1 }]], () => 0.5), null);
  });

  it("the classic engine never touches Spektrum (off = 100 % classic)", () => {
    const engine = readFileSync(new URL("./engine.ts", import.meta.url), "utf8");
    assert.doesNotMatch(engine, /spectrum/);
    const a = resolvePaidSpin(createRng(77), { ante: false, globalMult: 0 });
    const b = resolvePaidSpin(createRng(77), { ante: false, globalMult: 0 });
    assert.equal(a.paidX, b.paidX);
  });
});

describe("combo explanations (plain Slovak, exact mechanics)", () => {
  it("SKRATOVÝ VÝBUCH carries its one-liner into the board mark", () => {
    const boom = applySpectrum(fresh(), two(0, 5), scripted([0.5]), ctx, { forceClash: true }, flat);
    assert.equal(boom.combo?.kind, "clash");
    assert.equal(spectrumMark(boom)?.explain, boom.explain);
    assert.doesNotMatch(boom.explain, /FTTB|zhltnut/);
  });

  it("every combo has a one-liner that matches what applySpectrum did", () => {
    const clash = applySpectrum(fresh(), two(0, 5), scripted([0.5]), ctx, { forceClash: true }, flat);
    assert.equal(clash.combo?.kind, "clash");
    assert.match(clash.explain, /Protiklady sa zrazili: všetky násobiče ×2 · plus dobrá strana oboch farieb/);
    const react = applySpectrum(fresh(), two(0, 1), scripted([0.5]), ctx, { forceFace: "good" }, flat);
    assert.match(react.explain, /Dve farby reagujú: dobrá strana oboch · výhra ×1,3/);
    const back = applySpectrum(fresh(), two(0, 1), scripted([0.5]), ctx, { forceFace: "bad" }, flat);
    assert.match(back.explain, /Dve farby sa pohádali: zlá strana oboch farieb/);
    const fus = applySpectrum(fresh(), two(0, 0), scripted([0.5]), ctx, { forceFace: "good" }, flat);
    assert.match(fus.explain, /Rovnaká farba viackrát: jedna dobrá strana pre celú skupinu · skupina ×1,35/);
    assert.equal(applySpectrum(fresh(), spin({ colors: [0] }), scripted([0.5]), ctx, { forceFace: "good" }, flat).explain, "");
    assert.match(explainCombo({ kind: "reaction", name: "REAKCIA · SYNERGIA", good: true, uids: [], colors: [], ring: false }, { synergia: true }), /×1,15/);
  });

  it("HUD exposes the combo pause: counts down from COMBO_GAP after a combo and is 0 when ready", () => {
    const s = fresh();
    s.sinceCombo = COMBO_GAP;
    assert.equal(spectrumHud(s, true).comboWait, 0);
    applySpectrum(s, two(0, 1), scripted([0.5]), ctx, { forceFace: "good" }, flat);
    assert.equal(spectrumHud(s, true).comboWait, COMBO_GAP);
    s.sinceCombo = COMBO_GAP - 1;
    assert.equal(spectrumHud(s, true).comboWait, 1);
    s.sinceCombo = 99;
    assert.equal(spectrumHud(s, true).comboWait, 0);
  });
});

describe("cross-spin chemistry", () => {
  it("a lit opposite from an earlier spin short-circuits after the short cooldown", () => {
    const s = fresh();
    s.lit[5] = 6;
    s.sinceCombo = COMBO_GAP;
    const fx = applySpectrum(s, spin({ colors: [0] }), scripted([0, 0.9]), ctx, { forceClash: true }, flat);
    assert.equal(fx.combo?.kind, "clash");
    assert.equal(fx.combo?.ring, true);
    assert.equal(s.lit[5], 0);
    s.lit[5] = 6;
    const again = applySpectrum(s, spin({ colors: [0] }), scripted([0, 0.9]), ctx, { forceClash: true }, flat);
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
  it("Spektrum runs from KREDIT on (Tier remake), off in bonus, ZÁSAH, buy, duel and with the kill switch", () => {
    const base = { rankId: "nekonecno", free: false, chase: false, buy: false, duel: false };
    assert.equal(spectrumActive(base), true);
    for (const rankId of ["kredit", "sloboda", "smart", "telka", "optika", "duo", "fiveg", "nekonecno", "fttb4"]) {
      assert.equal(spectrumActive({ ...base, rankId }), true, rankId);
    }
    assert.equal(spectrumActive({ free: false, chase: false, buy: false, duel: false }), true);
    for (const over of [{ free: true }, { chase: true }, { buy: true }, { duel: true }, { enabled: false }]) {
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
    const s = sanitizePlayerSave({ balance: 50 });
    assert.equal(s.spectrum?.carry, 0);
    assert.equal(s.spectrum?.mirror, 0);
    const old = sanitizeSpectrum({ day: "2026-10-23", sinceCombo: 20, lit: [99, -3, "x", 4], pending: -8, cashback: 1 });
    assert.equal(old.lit[0], 12);
    assert.equal(old.pending, 0);
    assert.equal(old.carry, 0);
    assert.equal(old.cashback, 1);
    assert.equal(sanitizeSpectrum({ carry: 1e9, mirror: "x" }).carry, CARRY_CAP);
    assert.equal(sanitizeSpectrum({ carry: 1e9, mirror: "x" }).mirror, 0);
    assert.equal(old.losing, 0);
    assert.equal(old.lock, null);
    assert.equal(old.yellowArm, 0);
    assert.equal(old.yellowChase, 0);
    assert.equal(old.bonusBlock, 0);
    const bad = sanitizeSpectrum({ losing: -4, lock: { val: 1e9, spins: 99, r: 9, c: "x", color: 3 }, yellowArm: 7, bonusBlock: "y" });
    assert.equal(bad.losing, 0);
    assert.ok(!bad.lock || (bad.lock.spins <= LOCK_MAX && bad.lock.val <= 1000));
    assert.ok(bad.yellowArm === 0 || bad.yellowArm === 1);
    assert.equal(bad.bonusBlock, 0);
    const s2 = fresh();
    syncSpectrumDay(s2, "p", "2099-01-02");
    assert.equal(s2.day, "2099-01-02");
  });
});

describe("only colours remain: ČIERNA DIERA and ŽIVÁ VODA are gone", () => {
  const LEGACY = {
    day: "2026-12-12",
    mood: 2,
    support: 3,
    opponent: 4,
    weather: 1,
    seen: [3, 7, 8, 1],
    lit: [3, 0, 0, 0, 0, 0, 0],
    ringAge: [3, 999, 999, 999, 999, 999, 999],
    white: 1,
    black: 1,
    neutrals: [0, 4],
    neutralsDay: 3,
    fttb: 10,
    fttb1: 6,
    triad: [1, 2, 3],
    holeEcho: 7,
    blackHole: 1,
    zivaVoda: 1,
    cistic: 1,
    pending: 12.5,
    cashback: 1,
  };

  it("a legacy save loads clean: retired fields are stripped, real fields survive, no phantom boost", () => {
    const s = sanitizeSpectrum(LEGACY) as unknown as Record<string, unknown>;
    assert.deepEqual(Object.keys(s).sort(), Object.keys(emptySpectrum()).sort(), "exactly the current fields, nothing else");
    for (const k of ["white", "black", "fttb", "fttb1", "triad", "ringAge", "neutrals", "neutralsDay", "holeEcho", "blackHole", "zivaVoda", "cistic"]) {
      assert.equal(k in s, false, k);
    }
    assert.deepEqual(s.seen, [3, 1], "tips of the retired white / black cans are dropped");
    assert.equal(s.pending, 12.5);
    assert.equal(s.cashback, 1);
    assert.equal(s.mood, 2);
    const hud = spectrumHud(sanitizeSpectrum(LEGACY), true) as unknown as Record<string, unknown>;
    assert.equal("fttb" in hud, false);
    assert.deepEqual(timerChips(spectrumHud(sanitizeSpectrum(LEGACY), true)).map((c) => c.key).filter((k) => k === "fttb"), []);
  });

  it("garbage in the retired fields never throws", () => {
    for (const bad of [{ fttb: "x", seen: "no" }, { seen: [7, 8, 99, -1, "a"] }, { ringAge: "x", triad: 5, white: {}, black: [] }, null, 5, "x"]) {
      const s = sanitizeSpectrum(bad);
      assert.deepEqual(Object.keys(s).sort(), Object.keys(emptySpectrum()).sort());
      assert.ok(s.seen.every((id) => id >= 0 && id <= 6));
    }
  });

  it("a legacy PlayerSave round-trips without the retired fields", () => {
    const save = sanitizePlayerSave({ balance: 50, spectrum: LEGACY });
    const sp = save.spectrum as unknown as Record<string, unknown>;
    assert.deepEqual(Object.keys(sp).sort(), Object.keys(emptySpectrum()).sort());
    assert.equal(JSON.stringify(save).includes("holeEcho"), false);
    assert.equal(JSON.stringify(save).includes("blackHole"), false);
    assert.equal(JSON.stringify(save).includes("zivaVoda"), false);
    const again = sanitizePlayerSave(JSON.parse(JSON.stringify(save)));
    assert.deepEqual(again.spectrum, save.spectrum);
  });

  it("the module no longer exports the echo roll or the white / black ids", async () => {
    const mod = (await import("./spectrum.ts")) as Record<string, unknown>;
    for (const k of ["rollHoleEcho", "holeEchoPay", "HOLE_ECHO_TIERS", "HOLE_P", "HOLE_N", "WHITE_ID", "BLACK_ID", "TRIAD_WINDOW"]) {
      assert.equal(k in mod, false, k);
    }
    assert.equal(Object.keys(SPECTRUM_TUNE).some((k) => /hole|white|triad/i.test(k)), false);
  });

  it("100 000 real spins: only colour combos, colours 0–6, no hole / triad / white / black, state stays clean", () => {
    const perk = RANK_PERKS.find((p) => p.id === "nekonecno") ?? RANK_PERKS[0]!;
    const rng = createRng(4242);
    const spec = emptySpectrum();
    const kinds = new Set<string>();
    const events = new Set<string>();
    let echoBoost = 0;
    for (let i = 0; i < 100_000; i++) {
      const day = new Date(Date.UTC(2026, 11, 1) + Math.floor(i / 1000) * 86_400_000).toISOString().slice(0, 10);
      const sp = resolvePaidSpin(rng, { ante: false, globalMult: 0, orbBonus: perk.orbBonus });
      const fx = applySpectrum(
        spec,
        {
          sequenceX: sp.sequenceX,
          orbSum: sp.orbSum,
          tumbles: sp.tumbles,
          orbs: listOrbs(sp.board).map((o) => ({ uid: o.uid, mult: o.mult })),
          hitMax: sp.hitMax,
          basePaidX: sp.paidX,
          grid: sp.board,
          fsTrigger: sp.triggeredFs,
        },
        createRng(hash32(`reg|${i}`)),
        { day, playerId: "reg" },
      );
      if (fx.combo) kinds.add(fx.combo.kind);
      events.add(fx.event);
      assert.ok(fx.color == null || (fx.color >= 0 && fx.color <= 6), `colour ${fx.color}`);
      for (const c of fx.cans) assert.ok(c.color >= 0 && c.color <= 6);
      assert.ok(!fx.cans.some((c) => c.label === "ZHLTNUTÁ" || c.label === "×2 ŽIVÁ"));
      assert.ok(!/ČIERN|ŽIV[AÁ] VOD|zhltnut/i.test(fx.label + fx.explain));
      if ("fttb" in (spec as object) || "holeEcho" in (spec as object)) echoBoost += 1;
      assert.ok(Number.isFinite(fx.paidX) && fx.paidX >= 0);
    }
    assert.equal(echoBoost, 0, "no echo counter ever appears on the state");
    assert.deepEqual([...kinds].filter((k) => k === "hole" || k === "triad"), []);
    assert.deepEqual([...events].filter((e) => e === "white" || e === "black" || e === "triad"), []);
    assert.ok(kinds.has("reaction") && kinds.has("backfire") && kinds.has("clash"), "colour combos still happen: " + [...kinds].join(","));
    assert.deepEqual(Object.keys(spec).sort(), Object.keys(emptySpectrum()).sort());
  });

  it("the colours themselves still work: seven cans, each good / bad face, FÚZIA, REAKCIA, SPÄTNÝ ÚDER", () => {
    assert.equal(COLORS.length, 7);
    assert.deepEqual(COLORS.map((c) => c.name), ["REKLAMÁCIA", "PRÍPLATOK", "UPOMIENKA", "SIGNÁL", "ČAKAČKA", "SOLIDARITA", "VERNOSŤ"]);
    for (let id = 0; id < 7; id++) {
      for (const face of ["good", "bad"] as const) {
        const { fx } = one(id, face);
        assert.equal(fx.touched, true, `${id} ${face}`);
        assert.equal(fx.cans[0]?.good, face === "good");
      }
    }
    assert.equal(applySpectrum(fresh(), two(0, 0), scripted([0.5]), ctx, { forceFace: "good" }, flat).combo?.kind, "fusion");
    assert.equal(applySpectrum(fresh(), two(0, 1), scripted([0.5]), ctx, { forceFace: "good" }, flat).combo?.kind, "reaction");
    assert.equal(applySpectrum(fresh(), two(0, 1), scripted([0.5]), ctx, { forceFace: "bad" }, flat).combo?.kind, "backfire");
    assert.equal(applySpectrum(fresh(), two(0, 5), scripted([0.5]), ctx, { forceClash: true }, flat).combo?.kind, "clash");
  });

  it("ČAKAČKA (ČISTIČ) good face still runs the real clean tumble", () => {
    const fx = applySpectrum(
      fresh(),
      spin({ colors: [4], grid: board({ "0,0": 7 }) }),
      scripted([0.5]),
      ctx,
      { forceFace: "good" },
      flat,
    );
    assert.ok(fx.clean, "blue good face = ČISTIČ tumble");
    assert.ok(fx.extraSteps >= 1);
  });

  it("opposites collide about 22 % of the time (the old non-hole share of SKRAT), never as a hole", () => {
    let clash = 0;
    const N = 20_000;
    const rng = createRng(99);
    for (let i = 0; i < N; i++) {
      const fx = applySpectrum(fresh(), two(0, 5), rng, ctx, undefined, flat);
      if (fx.combo?.kind === "clash") clash += 1;
      else assert.equal(fx.combo?.kind === undefined || ["reaction", "backfire", "fusion"].includes(fx.combo.kind), true);
    }
    assert.ok(Math.abs(clash / N - CLASH_P) < 0.02, String(clash / N));
  });

  it("UI sources carry no trace of the retired mechanics", () => {
    const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
    const hook = read("../../hooks/use-slot-game.ts");
    assert.doesNotMatch(hook, /rollHoleEcho|holeEchoPay|OZVENA|specFlash|setSpecFlash/);
    const dock = read("../../components/slot/Spektrum.tsx");
    assert.doesNotMatch(dock, /spec-flash|SPEK_FX|ČIERNA|ŽIVÁ/);
    const carton = read("../../components/slot/SpektrumCarton.tsx");
    assert.doesNotMatch(carton, /spec-fttb|hud\.fttb/);
    const summary = read("./spektrum-summary.ts");
    assert.doesNotMatch(summary, /2–4 FTTB|ČIERNA|ŽIVÁ VODA|fttb/);
    const art = read("./spektrum-art.ts");
    assert.doesNotMatch(art, /ziva-voda|cierna-diera|"white"|"black"/);
    const css = read("../../styles.css");
    assert.doesNotMatch(css, /\.spec-flash|\.is-void|\.spec-fttb|\.is-spec\.is-white|\.is-spec\.is-black/);
    const pay = read("../../components/slot/Paytable.tsx");
    assert.doesNotMatch(pay, /ČIERNA DIERA|ŽIVÚ VODU|ŽIVÁ VODA/);
    const audio = read("./audio.ts");
    assert.doesNotMatch(audio, /kind === "hole"|kind === "triad"/);
  });
});

/* ------------------------------------------------------------------ 13. 12. 2026: 50 / 50, ECHO, ZRKADLO, 1-FTTB */

const share = (n: number, of: number) => n / of;

describe("exact 50 / 50 good vs bad (no fairness caps, no debt, no bias)", () => {
  it("every colour rolls ~50 % good over 20 000 single cans each", () => {
    const rng = createRng(4242);
    for (let c = 0; c < 7; c++) {
      let good = 0;
      const N = 20_000;
      for (let i = 0; i < N; i++) {
        const fx = applySpectrum(fresh(), spin({ colors: [c] }), rng, ctx, undefined, flat);
        if (fx.cans[0]?.good === true) good += 1;
        else assert.equal(fx.cans[0]?.good, false);
      }
      assert.ok(Math.abs(share(good, N) - 0.5) < 0.012, `colour ${c}: ${share(good, N)}`);
    }
  });

  it("a streak of bad faces is never repaired: faces on ONE running state stay independent (50 % after 2 bads in a row)", () => {
    const rng = createRng(77);
    const s = fresh();
    let prevBad = 0;
    let after2Bad = 0;
    let after2BadGood = 0;
    for (let i = 0; i < 60_000; i++) {
      s.sinceCombo = 0;
      s.lit = [0, 0, 0, 0, 0, 0, 0];
      s.echo = [0, 0, 0, 0, 0, 0, 0];
      const fx = applySpectrum(s, spin({ colors: [2] }), rng, ctx, undefined, flat);
      const good = fx.cans[0]?.good === true;
      if (prevBad >= 2) {
        after2Bad += 1;
        if (good) after2BadGood += 1;
      }
      prevBad = good ? 0 : prevBad + 1;
    }
    assert.ok(after2Bad > 5000);
    assert.ok(Math.abs(share(after2BadGood, after2Bad) - 0.5) < 0.02, String(share(after2BadGood, after2Bad)));
  });

  it("two colours on one board: REAKCIA 50 % / SPÄTNÝ ÚDER 50 %", () => {
    const rng = createRng(31);
    let reaction = 0;
    const N = 20_000;
    for (let i = 0; i < N; i++) {
      const fx = applySpectrum(fresh(), two(0, 1), rng, ctx, undefined, flat);
      if (fx.combo?.kind === "reaction") reaction += 1;
      else assert.equal(fx.combo?.kind, "backfire");
    }
    assert.ok(Math.abs(share(reaction, N) - 0.5) < 0.012, String(share(reaction, N)));
  });
});

describe("a lingering negative can never forces the next can negative", () => {
  const lit = (c: number, echo: boolean): SpectrumState => {
    const s = fresh();
    s.sinceCombo = 10;
    s.lit[c] = 8;
    if (echo) s.echo[c] = 1;
    return s;
  };

  it("with a glowing negative neighbour / same colour / far colour the new can still rolls ~50 % good", () => {
    for (const [echoColor, canColor] of [[1, 0], [0, 0], [6, 0], [3, 4]] as const) {
      const rng = createRng(500 + echoColor * 10 + canColor);
      let good = 0;
      const N = 20_000;
      for (let i = 0; i < N; i++) {
        const fx = applySpectrum(lit(echoColor, true), spin({ colors: [canColor] }), rng, ctx, undefined, flat);
        if (fx.cans[0]?.good === true) good += 1;
      }
      assert.ok(Math.abs(share(good, N) - 0.5) < 0.012, `echo ${echoColor} → can ${canColor}: ${share(good, N)}`);
    }
  });

  it("forced good stays good with an echo on the board, a bad roll next to a lit lamp is a plain bad face (no SPÄTNÝ ÚDER)", () => {
    for (let c = 0; c < 7; c++) {
      const fx = applySpectrum(lit(c, true), spin({ colors: [(c + 1) % 7] }), scripted([0.5]), ctx, { forceFace: "good" }, flat);
      assert.equal(fx.cans[0]?.good, true, `echo ${c} must not flip the new can`);
    }
    const bad = applySpectrum(lit(1, false), spin({ colors: [0] }), scripted([0.5]), ctx, { forceFace: "bad" }, flat);
    assert.equal(bad.cans[0]?.good, false);
    assert.equal(bad.combo, null, "no ring backfire any more");
  });

  it("only a BAD face leaves an echo; a good face or an expired lamp clears it", () => {
    const s = fresh();
    applySpectrum(s, spin({ colors: [3] }), scripted([0.5]), ctx, { forceFace: "bad" }, flat);
    assert.equal(s.echo[3], 1);
    assert.deepEqual(spectrumHud(s, true).echo, [3]);
    s.sinceCombo = 0;
    applySpectrum(s, spin({ colors: [3] }), scripted([0.5]), ctx, { forceFace: "good" }, flat);
    assert.equal(s.echo[3], 0, "its own good face replaces the echo");
    const e = fresh();
    e.lit[2] = 1;
    e.echo[2] = 1;
    applySpectrum(e, spin({ sequenceX: 0, basePaidX: 0, colors: [] , orbs: []}), scripted([0.5]), ctx, undefined, flat);
    assert.equal(e.echo[2], 0, "the lamp went out: the echo is gone");
    assert.deepEqual(sanitizeSpectrum({ ...e, echo: [1, 1, 1, 1, 1, 1, 1], lit: [0, 0, 5, 0, 0, 0, 0] }).echo, [0, 0, 1, 0, 0, 0, 0]);
    assert.deepEqual(sanitizeSpectrum({ echo: "x" }).echo, [0, 0, 0, 0, 0, 0, 0]);
  });
});

describe("weakened carry-over of every negative can (ECHO, 45 % of the direct effect)", () => {
  const run = (c: number, echoOn: boolean, rngVals: number[], extra: (s: SpectrumState) => void = () => {}) => {
    const s = fresh();
    s.sinceCombo = 0;
    s.lit[c] = 8;
    if (echoOn) s.echo[c] = 1;
    extra(s);
    const fx = applySpectrum(s, spin({ colors: [0] }), scripted(rngVals), ctx, { forceFace: "good" }, flat);
    return { s, fx };
  };

  it("ECHO_FRAC is 45 % and every colour has a Slovak description", () => {
    assert.equal(ECHO_FRAC, 0.45);
    for (let c = 0; c < 7; c++) assert.ok((ECHO_NAME[c] ?? "").length > 10, String(c));
  });

  it("0 POKRČENÁ: the strongest can loses 45 % of its value (direct: 0×)", () => {
    const base = run(0, false, [0.5]).fx;
    const e = run(0, true, [0.5]).fx;
    close(base.paidX, 100);
    close(e.paidX, 100 * (1 - ECHO_FRAC));
    assert.equal(e.echo?.color, 0);
  });

  it("1 EXEKÚCIA: 45 % of the win goes to 1-FTTB (direct: 100 %)", () => {
    const e = run(1, true, [0.5]).fx;
    close(e.ulicaX, 45);
    close(e.paidX, 55);
    close(e.takeShare, 0.45);
    close(e.ulicaX + e.paidX, 100, "nothing is lost");
  });

  it("2 HLÁSENIE: win ×k(0,65; 0,45) = ×0,8425 and ZÁSAH +16 (direct: ×0,65, +35)", () => {
    const e = run(2, true, [0.5]).fx;
    close(e.paidX, 100 * 0.8425);
    assert.equal(e.heat, Math.round(35 * 0.45));
  });

  it("3 TUMBLE: ×k(0,7; 0,45) = ×0,865 per tumble (direct: ×0,7)", () => {
    const e = run(3, true, [0.5]).fx;
    close(e.paidX, 100 * 0.865);
  });

  it("4 CASHBACK BAR: drains 45 % of the strongest can value in % (direct: 100 %)", () => {
    const e = run(4, true, [0.5]).fx;
    assert.equal(e.drain, Math.round(10 * 0.45));
    close(e.paidX, 100, "the bar is the only thing it touches");
  });

  it("5 BLOK BONUSU: a 45 % chance to block 4KA TV (direct: always)", () => {
    assert.equal(run(5, true, [0.2]).fx.blockBonus, true);
    assert.equal(run(5, true, [0.7]).fx.blockBonus, false);
    let blocked = 0;
    const rng = createRng(8);
    for (let i = 0; i < 20_000; i++) {
      const s = fresh();
      s.sinceCombo = 0;
      s.lit[5] = 8;
      s.echo[5] = 1;
      if (applySpectrum(s, spin({ colors: [0] }), rng, ctx, { forceFace: "good" }, flat).blockBonus) blocked += 1;
    }
    assert.ok(Math.abs(share(blocked, 20_000) - 0.45) < 0.012, String(share(blocked, 20_000)));
  });

  it("6 ROZCHOD: the stored boost shrinks by 45 % (direct: wiped) and the win ×k(0,8; 0,45) = ×0,91", () => {
    const store = (s: SpectrumState) => {
      s.mirror = 10;
    };
    const base = run(6, false, [0.9], store).fx;
    close(base.paidX, 10 * (10 + 10));
    const e = run(6, true, [0.9], store).fx;
    close(e.carryUsed, 10 * 0.55);
    close(e.paidX, 10 * (10 + 5.5) * 0.91);
  });

  it("the echo is spent once, labelled, explained and never chains", () => {
    const { s, fx } = run(2, true, [0.5]);
    assert.equal(s.echo[2], 0);
    assert.match(fx.label, /ECHO HLÁSENIE 45 %/);
    assert.match(fx.explain, /Odraz zo svietiacej UPOMIENKA/);
    assert.match(fx.explain, /45 % sily/);
    assert.match(fx.explain, /50 \/ 50/);
    assert.equal(spectrumMark(fx)?.explain, fx.explain);
    assert.deepEqual(s.echo, [0, 0, 0, 0, 0, 0, 0], "the carried bad face does not make a new echo");
  });

  it("no can, no echo: a dead spin or a win without a coloured can keeps it waiting", () => {
    const dead = fresh();
    dead.lit[2] = 6;
    dead.echo[2] = 1;
    const fx = applySpectrum(dead, spin({ sequenceX: 0, basePaidX: 0, colors: [2] }), scripted([0.5]), ctx, undefined, flat);
    assert.equal(fx.echo, null);
    assert.equal(dead.echo[2], 1);
    const plain = fresh();
    plain.sinceCombo = 0;
    plain.lit[2] = 6;
    plain.echo[2] = 1;
    const p = applySpectrum(plain, spin({ colors: [null as unknown as number] }), scripted([0.5]), ctx, undefined, flat);
    assert.equal(p.echo, null);
    assert.equal(plain.echo[2], 1);
  });

  it("with several lit negatives the most recently lit one is carried, one per spin", () => {
    const s = fresh();
    s.sinceCombo = 0;
    s.lit[2] = 3;
    s.lit[3] = 9;
    s.echo[2] = 1;
    s.echo[3] = 1;
    const fx = applySpectrum(s, spin({ colors: [0] }), scripted([0.5]), ctx, { forceFace: "good" }, flat);
    assert.equal(fx.echo?.color, 3);
    assert.equal(s.echo[3], 0);
    assert.equal(s.echo[2], 1);
  });
});

describe("1-FTTB pot: the ripped win is added to the cent", () => {
  it("PRÍPLATOK bad parks the whole win: parked = win, paid cash 0", () => {
    const { fx } = one(1, "bad");
    const bet = 1.35;
    const sp = splitUlica(fx.paidX, fx.ulicaX, bet);
    close(fx.ulicaX, 50);
    assert.equal(sp.parked, +(50 * bet).toFixed(2));
    assert.equal(sp.cash, 0);
    assert.equal(sp.gross, sp.parked);
  });

  it("parked + paid cash = the whole spin win to the cent for 20 000 random splits", () => {
    const rng = createRng(2026);
    const bets = [0.1, 0.2, 0.3, 0.5, 1, 1.35, 2.5, 7, 40, 200, 1000];
    for (let i = 0; i < 20_000; i++) {
      const paidX = rng() * 300;
      const ulicaX = rng() < 0.2 ? 0 : rng() * 300;
      const bet = bets[Math.floor(rng() * bets.length)];
      const sp = splitUlica(paidX, ulicaX, bet);
      assert.equal(Math.round((sp.parked + sp.cash) * 100), Math.round(sp.gross * 100), `${paidX} ${ulicaX} ${bet}`);
      assert.equal(sp.parked, +(ulicaX * bet).toFixed(2));
      assert.ok(sp.cash >= 0);
    }
  });

  it("the ECHO of EXEKÚCIA splits a real spin 45 / 55 and the pot gets exactly the 45 %", () => {
    const s = fresh();
    s.sinceCombo = 0;
    s.lit[1] = 8;
    s.echo[1] = 1;
    const fx = applySpectrum(s, spin({ colors: [0] }), scripted([0.5]), ctx, { forceFace: "good" }, flat);
    const bet = 0.7;
    const sp = splitUlica(fx.paidX, fx.ulicaX, bet);
    assert.equal(sp.parked, +(45 * bet).toFixed(2));
    assert.equal(sp.cash, +(55 * bet).toFixed(2));
    assert.equal(sp.gross, +(100 * bet).toFixed(2));
  });

  it("UI: the pot, the rip layer and the hook are wired to the exact amount", () => {
    const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
    const hook = read("../../hooks/use-slot-game.ts");
    assert.match(hook, /splitUlica\(specFx\.paidX, specFx\.ulicaX, currentBet\)/);
    assert.match(hook, /pending \+ ripSplit\.parked/);
    assert.match(hook, /ripSplit && paidX === specFx\?\.paidX \? ripSplit\.cash/);
    const game = read("../../components/slot/SlotGame.tsx");
    assert.match(game, /data-fttb-pot/);
    assert.match(game, /data-win-src/);
    assert.match(game, /t\.pool \+ stash/);
    const rip = read("../../components/slot/FttbRip.tsx");
    assert.match(rip, /getBoundingClientRect/);
    assert.match(rip, /\[data-fttb-pot\]/);
    assert.match(rip, /prefers|reduced/);
    const css = read("../../components/slot/fttb-rip.css");
    assert.match(css, /prefers-reduced-motion/);
  });
});

describe("ZRKADLO (VERNOSŤ good): stored mirror pays on the next win, visibly", () => {
  it("good face stores 35 % of the can and +0,5× Cashback; the can tag says how much", () => {
    const s = fresh();
    const fx = applySpectrum(s, spin({ colors: [6] }), scripted([0.5]), ctx, { forceFace: "good" }, flat);
    close(s.mirror, 5 * 0.35);
    assert.equal(fx.cans[0]?.label, "ZRKADLO +1,75×");
    assert.equal(spectrumHud(s, true).mirror, 1.75);
  });

  it("the next win with NO coloured can still pays it, says so and is not silent (it used to vanish without a banner)", () => {
    const s = fresh();
    s.sinceCombo = 0;
    s.mirror = 1.75;
    const fx = applySpectrum(s, spin({ colors: [null as unknown as number] }), scripted([0.5]), ctx, undefined, flat);
    close(fx.mirrorUsed, 1.75);
    close(fx.paidX, 10 * (5 + 1.75));
    close(fx.mirrorX, 10 * 1.75, "exactly the mirror multiples × the spin win");
    assert.equal(s.mirror, 0, "consumed once");
    assert.equal(fx.color, 6, "the mirror colour tints the banner");
    assert.match(fx.label, /^ZRKADLO \+1,75×/);
    assert.match(fx.explain, /ZRKADLO z minulej výhry: k súčtu plechoviek sa pripočítalo \+1,75×/);
    const mark = spectrumMark(fx);
    assert.ok(mark, "a banner exists");
    assert.equal(mark?.explain, fx.explain);
  });

  it("with a coloured can on the board the mirror adds on top and the label names it", () => {
    const s = fresh();
    s.sinceCombo = 0;
    s.mirror = 3.5;
    const fx = applySpectrum(s, spin({ colors: [0] }), scripted([0.5]), ctx, { forceFace: "good" }, flat);
    // can ×2 → 10, mirror +3,5: sum 13,5 × seq 10
    close(fx.paidX, 10 * 13.5);
    close(fx.mirrorX, 10 * 3.5);
    assert.match(fx.label, /ZRKADLO \+3,5×$/);
  });

  it("a spin without a win keeps the mirror waiting; ROZCHOD wipes it without paying", () => {
    const s = fresh();
    s.mirror = 2;
    applySpectrum(s, spin({ sequenceX: 0, basePaidX: 0, colors: [4] }), scripted([0.5]), ctx, undefined, flat);
    assert.equal(s.mirror, 2);
    const w = fresh();
    w.sinceCombo = 0;
    w.mirror = 2;
    const fx = applySpectrum(w, spin({ colors: [6] }), scripted([0.5]), ctx, { forceFace: "bad" }, flat);
    assert.equal(fx.mirrorUsed, 0);
    assert.equal(fx.mirrorX, 0);
    assert.equal(w.mirror, 0);
  });

  it("the waiting chip and the popover explain it in plain Slovak", () => {
    const h = spectrumHud(Object.assign(fresh(), { mirror: 3.5 }), true);
    const chip = timerChips(h).find((c) => c.key === "mirror");
    assert.ok(chip);
    assert.match(chip.label, /^ZRKADLO \+3,5× čaká/);
    assert.match(chip.sub ?? "", /na ďalšiu výhru pridá \+3,5× k súčtu/);
    assert.match(chip.hint, /23,5× namiesto 20×/);
    assert.match(chip.hint, /35 % z plechovky VERNOSŤ/);
  });

  it("UI: the win callout, the Paytable and the hook are wired", () => {
    const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
    assert.match(read("../../hooks/use-slot-game.ts"), /specFx\.mirrorX > 0/);
    assert.match(read("../../components/slot/SlotGame.tsx"), /<MirrorCallout fx=\{g\.mirrorFx\}/);
    const rip = read("../../components/slot/FttbRip.tsx");
    assert.match(rip, /ZRKADLO \+\{formatMoney\(fx\.amount\)\}/);
    assert.match(rip, /export function MirrorArmed/);
    assert.match(read("../../components/slot/SlotGame.tsx"), /<MirrorArmed mirror=/);
    const pay = read("../../components/slot/Paytable.tsx");
    assert.match(pay, /<RulesSpektrum \/>/);
    assert.match(pay, /50 \/ 50/);
    const cards = read("../../components/slot/RulesCards.tsx");
    assert.match(cards, /title="ZRKADLO"/);
    assert.match(cards, /title="ODRAZ"/);
    assert.match(cards, /CAN_FACES/);
    assert.doesNotMatch(pay, /SPÄTNÝ ÚDER[^.]*zlú stranu ďalšej/);
  });
});

describe("damage trail factors (visual only)", () => {
  it("SIGNÁL bad reports the tumble cut without changing the −30 % payout", () => {
    const bad = one(3, "bad", { tumbles: 1 });
    close(bad.fx.tumbleCut, 0.7);
    close(bad.fx.paidX, 10 * 5 * 0.7);
    assert.equal(spectrumMark(bad.fx)?.tumbleCut, bad.fx.tumbleCut);
    const three = one(3, "bad", { tumbles: 3 });
    close(three.fx.tumbleCut, 0.7 ** 3);
    close(three.fx.paidX, 10 * 5 * 0.7 ** 3);
    const good = one(3, "good", { tumbles: 1 });
    assert.equal(good.fx.tumbleCut, 1);
  });

  it("ČAKAČKA bad still drains percentage points of the full cashback bar", () => {
    assert.equal(drainCashback(0.6, 50).next, 0);
    const bad = one(4, "bad", { orbs: [{ uid: 7, mult: 50 }], orbSum: 50 });
    assert.equal(bad.fx.drain, 50);
    assert.equal(bad.fx.tumbleCut, 1);
  });
});
