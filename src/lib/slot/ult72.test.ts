import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createRng } from "./engine.ts";
import { BUY_SPIN_COST, buyEatsSpins, dealFeature, jobStatus, tickJob, type JobCard, type JobEvent } from "./spend.ts";
import * as D from "./deck.ts";

const base: JobEvent = { win: false, dead: true, tumbles: 0, live: false, ticket: null, pdf: false, signal: 0, clusters: 0, orbs: false };
const spin = (o: Partial<JobEvent> = {}): JobEvent => ({ ...base, ...o });
const buyOver = (o: Partial<JobEvent> = {}): JobEvent => spin({ spun: false, bought: true, buyOver: true, featureOver: true, ...o });
const zasah = (): JobCard => ({ ...dealFeature("zasah", "stred", createRng(7), 5000, 1), need: 2, have: 0, spun: 0, limit: 100 });

describe("ULT-72 ZÁSAH obkľuka: kúpa bonusu berie spiny", () => {
  it("kúpený bonus zje 20 spinov ZÁSAH tiketu", () => {
    assert.equal(BUY_SPIN_COST, 20);
    const j = tickJob(zasah(), buyOver());
    assert.equal(j.spun, 20);
    assert.equal(jobStatus(j), "run");
  });
  it("live spiny kúpeného kola spiny neberú, až koniec kola", () => {
    let j = zasah();
    for (let i = 0; i < 10; i++) j = tickJob(j, spin({ bought: true, liveSpin: true }));
    assert.equal(j.spun, 0);
  });
  it("spamovanie kúpy neobíde limit — tiket padne", () => {
    let j = zasah();
    for (let i = 0; i < 5; i++) j = tickJob(j, buyOver());
    assert.equal(j.spun, j.limit);
    assert.equal(jobStatus(j), "fail");
    assert.equal(tickJob(j, buyOver()).spun, j.limit);
  });
  it("ZÁSAH spustený pred vyčerpaním rozpočtu sa ráta, splnený tiket kúpa nepokazí", () => {
    let j: JobCard = { ...zasah(), need: 1, spun: 90 };
    j = tickJob(j, spin({ chaseStart: true }));
    assert.equal(jobStatus(j), "ok");
    assert.equal(jobStatus(tickJob(j, buyOver())), "ok");
  });
  it("tiket s kúpou bonusu nie je penalizovaný a splní sa", () => {
    const buy: JobCard = { ...zasah(), kind: "buy", template: "noc", scope: "live", feat: undefined, need: 2, have: 0, spun: 0, limit: 3 };
    assert.equal(buyEatsSpins(buy), false);
    let j = tickJob(buy, spin({ bought: true, liveSpin: true, win: true, dead: false }));
    j = tickJob(j, spin({ bought: true, liveSpin: true, win: true, dead: false }));
    j = tickJob(j, buyOver());
    assert.equal(jobStatus(j), "ok");
  });
});

describe("ULT-72 WWE SuperCard drop tabuľka", () => {
  const pop = new Set(D.DECK_SYMBOLS.filter((s) => s.tierIndex >= 0).map((s) => s.tierIndex));
  const minPop = Math.min(...pop);
  it("vyššie balíky majú nenulovú šancu na všetky nižšie tiery, súčet 1, reálne karty", () => {
    for (let t = 2; t < D.TIER_COUNT; t++) for (const st of [0, 1, 2] as const) {
      const tbl = D.packTierDropTable(t, st);
      const sum = tbl.reduce((a, e) => a + e.weight, 0);
      assert.ok(Math.abs(sum - 1) < 1e-9);
      for (const e of tbl) { assert.ok(e.weight > 0); assert.ok(pop.has(e.tierIndex)); }
      const own = Math.min(t, Math.max(...pop));
      for (let lo = minPop; lo < Math.min(own, Math.max(...pop)); lo++) if (pop.has(lo)) assert.ok(tbl.some((e) => e.tierIndex === lo), "tier " + t + " ťahá " + lo);
      assert.ok(tbl.length >= 2);
    }
  });
  it("Tier < Tier+ < Tier++ zvyšuje vlastný+vyšší tier", () => {
    for (let t = 2; t < D.TIER_COUNT; t++) {
      const own = Math.min(t, Math.max(...pop) - 1);
      const hi = (st: 0 | 1 | 2) => D.packTierDropTable(t, st).filter((e) => e.tierIndex >= own).reduce((a, e) => a + e.weight, 0);
      assert.ok(hi(0) < hi(1) && hi(1) < hi(2), "tier " + t);
    }
  });

  it("ULT-91: nižší tier má vždy vyššiu šancu než vlastný tier balíčka", () => {
    for (let t = 1; t <= 9; t++) for (const st of [0, 1, 2] as const) {
      const tbl = D.packTierDropTable(t, st);
      assert.ok(Math.abs(tbl.reduce((a, e) => a + e.weight, 0) - 1) < 1e-9);
      const own = Math.min(t, Math.max(...tbl.map((e) => e.tierIndex)));
      const low = tbl.filter((e) => e.tierIndex <= own).sort((a, b) => a.tierIndex - b.tierIndex);
      for (let i = 1; i < low.length; i++) assert.ok(low[i - 1]!.weight > low[i]!.weight, "tier " + t + "/" + st);
    }
  });
});
