import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createRng } from "./engine.ts";
import { PART_IDS, bagPunishValue, emptyParts, starterDeck } from "./deck.ts";
import { TASK_DROP, rollTaskDrop, taskDrops, BAND, DRMAX_TASKS, bandOf, isDrMaxTask, orderQuote, reqOdds, taskCatalog } from "./drmax-tasks.ts";
import { sanitizePlayerSave } from "./player-save.ts";
import { upgradeCost, symbolsForSlot, DECK_TIERS } from "./deck.ts";
import { curveBet, upgradeBets, upgradeCredits } from "./upgrade-curve.ts";
import { FLOOR_RATE } from "./bet-ticket.ts";
import { taskDropOnTick, PAY_RANGES, dailyPool, dealDrMax, dealFeature, dealJobs, dealTemplate, freshDaily, jobStatus, refreshDaily, tickJob, type DealContext, type DrMaxAction, type JobEvent, type JobFloor } from "./spend.ts";
import { ticketBonus } from "./ticket-bonus.ts";
import { ECON, econStake, payXFor, planFor, planForDeck, plannedSteps, refUpgrade, spinsPerZasah, tierSteps } from "./ticket-tier.ts";

const FL: JobFloor[] = ["lacna", "stred", "draha"];
const rich = { parts: { cip: 40, gastrace: 25, paas: 15, pokuta: 10, zlaty_rj45: 5, pervitin: 3 }, tokens: 15 };
const ctx = (step: number): DealContext => { const plan = planFor(step); return { tierIndex: plan.tierIndex, plan }; };
const spin: JobEvent = { win: false, dead: true, tumbles: 0, live: false, ticket: null, pdf: false, signal: 0, clusters: 0, orbs: false };
const act = (drmax: DrMaxAction): JobEvent => ({ ...spin, dead: false, spun: false, drmax });

describe("tikety podľa tieru", () => {
  it("27 stupňov s neklesajúcou silou a cenou", () => {
    const all = tierSteps();
    assert.equal(all.length, 27);
    for (let i = 1; i < 27; i++) { assert.ok(all[i]!.factor >= all[i - 1]!.factor); assert.ok(all[i]!.upgrade >= all[i - 1]!.upgrade); }
    assert.equal(planForDeck(starterDeck()).tierIndex, 0);
  });
  it("cieľ v € rastie so silou zostavy", () => {
    const a = dealTemplate("odpis", "stred", createRng(3), 1e6, 100, ctx(0));
    const b = dealTemplate("odpis", "stred", createRng(3), 1e6, 100, ctx(15));
    assert.ok(Math.abs(b.need / a.need - planFor(15).factor) < 0.05);
    const t1 = dealTemplate("tutovka", "stred", createRng(3), 1e6, 100, ctx(0));
    const t2 = dealTemplate("tutovka", "stred", createRng(3), 1e6, 100, ctx(15));
    assert.ok(t2.bet!.goalX > t1.bet!.goalX);
    assert.ok(dealFeature("lup", "stred", createRng(3), 1e6, 100, ctx(15)).need > dealFeature("lup", "stred", createRng(3), 1e6, 100, ctx(0)).need);
  });
  it("vklad rastie s tierom a rešpektuje kredit aj nižšiu stávku", () => {
    assert.ok(econStake(9, "stred", 200, 1e7).stake > econStake(3, "stred", 5, 1e7).stake);
    assert.ok(econStake(9, "stred", 20, 1e7).stake < econStake(9, "stred", 200, 1e7).stake);
    assert.ok(econStake(9, "draha", 200, 1000).stake <= 600);
  });
  it("úlohy DR. MAX BET majú rovnakú šancu ako bežný tiket", () => {
    const rng = createRng(9);
    const seen: Record<string, number> = {};
    let none = 0;
    for (let i = 0; i < 3000; i++) {
      const cards = dealJobs(rng, 1e5, 200, ctx(10));
      assert.ok(cards.every((c) => c.tier != null && !(c.mystery && c.kind === "drmax")));
      const day = cards.filter((c) => !c.mystery);
      if (!day.some((c) => isDrMaxTask(c.template))) none++;
      assert.deepEqual(day.map((c) => c.floor), FL);
      assert.equal(new Set(day.map((c) => c.template)).size, 3);
      for (const c of day) if (isDrMaxTask(c.template)) assert.equal(c.floor, bandOf(reqOdds({ task: c.template, need: c.need, partId: c.partId, partB: c.partB, combo: c.combo }, spinsPerZasah(c.tierK!))));
      for (const c of day) seen[c.template] = (seen[c.template] ?? 0) + 1;
    }
    assert.ok(none > 1000);
    const ref = (seen.zber! + seen.balik! + seen.pada! + seen.vynos!) / 4;
    for (const t of DRMAX_TASKS) assert.ok(Math.abs(seen[t]! / ref - 1) < 0.25, t + " " + seen[t] + " vs " + ref);
    assert.equal(seen.drmaxPredaj, undefined);
    assert.ok(dailyPool(200).every((t) => !isDrMaxTask(t.id)));
  });
});

describe("ceny vylepšení", () => {
  it("KREDIT ostáva, ďalej cena v stávkach plynulo klesá a v € rastie", () => {
    assert.equal(upgradeCost(symbolsForSlot(1)[0]!, 1).credits, 40);
    for (const t of DECK_TIERS) assert.equal(curveBet(t.index), t.bet);
    for (let t = 1; t < 24; t++) {
      assert.ok(upgradeBets(t) < upgradeBets(t - 1) && upgradeBets(t) >= 3);
      assert.ok(upgradeCredits(t, 1, 1) > upgradeCredits(t - 1, 1, 1));
    }
    assert.equal(curveBet(23), 524_288_000);
    const all = plannedSteps();
    assert.equal(all.length, 72);
    for (let i = 1; i < 72; i++) assert.ok(all[i]!.upgrade > all[i - 1]!.upgrade);
    assert.equal(refUpgrade(3, 1), tierSteps()[10]!.upgrade);
  });
  it("návratnosť tiketov 1,2 / 1,15 / 1,1", () => {
    assert.deepEqual(FL.map((f) => ECON.ret[f]), [1.2, 1.15, 1.1]);
    const rng = createRng(11);
    const cards = Array.from({ length: 1500 }, () => dealJobs(rng, 1e7, 200, ctx(10))).flat().filter((c) => !c.mystery);
    for (const f of FL) {
      assert.ok(Math.abs(payXFor(f) * FLOOR_RATE[f] - ECON.ret[f]) < 1e-9);
      const own = cards.filter((c) => c.floor === f);
      const off = 1 + PAY_RANGES.tilt * (0.5 - PAY_RANGES.center.single[f]);
      const r = own.reduce((a, c) => a + (c.payout * (c.bet?.p ?? c.odds ?? FLOOR_RATE[f])) / (c.kind === "drmax" ? 1 : off), 0) / own.reduce((a, c) => a + c.stake, 0);
      assert.ok(Math.abs(r - ECON.ret[f]) < 0.015, f + " " + r);
    }
  });
});

describe("úlohy DR. MAX BET", () => {
  it("limit najviac 100 a po jeho vyčerpaní neúspech", () => {
    const rng = createRng(5);
    for (const f of FL) for (const t of DRMAX_TASKS) {
      let c = dealDrMax(f, rng, 1e5, 200, ctx(10), t);
      assert.equal(c.floor, f);
      assert.ok(Math.abs((c.payout / c.stake) * c.odds! - ECON.ret[f]) < 0.07);
      assert.ok(c.limit <= 100 && c.payout > c.stake);
      assert.ok(ticketBonus(c).hint.includes("neúspešný"));
      for (let i = 0; i < c.limit - 1; i++) c = tickJob(c, spin);
      assert.equal(jobStatus(c), "run");
      assert.equal(jobStatus(tickJob(c, spin)), "fail");
    }
  });
  it("každá úloha ráta len svoju akciu", () => {
    const c = ctx(10);
    const kus = { ...dealDrMax("stred", createRng(1), 1e5, 200, c, "drmaxKus"), partId: "paas" as const, partB: undefined, combo: undefined, need: 2 };
    assert.equal(kus.template, "drmaxKus");
    const other = PART_IDS.find((p) => p !== kus.partId)!;
    assert.equal(tickJob(kus, act({ type: "sell", sold: { ...emptyParts(), [other]: 5 } })).have, 0);
    const q = orderQuote(kus.template, kus.partId, kus.need, rich.parts);
    assert.equal(jobStatus(tickJob(kus, act({ type: "sell", sold: q.take, credit: q.credit }))), "ok");

    const mix = dealDrMax("stred", createRng(1), 1e5, 200, c, "drmaxMix");
    const m = orderQuote(mix.template, undefined, mix.need, rich.parts);
    assert.ok(bagPunishValue(m.take) >= mix.need - 1e-9);
    assert.equal(jobStatus(tickJob(mix, act({ type: "sell", sold: m.take, mixed: true, credit: m.credit }))), "ok");

    const rx = dealDrMax(null, createRng(1), 1e5, 200, c, "drmaxPredpis");
    assert.equal(tickJob(rx, act({ type: "rx" })).have, 1);

    const zber = dealDrMax("stred", createRng(1), 1e5, 200, c, "drmaxZber");
    assert.equal(tickJob(zber, act({ type: "rx" })).have, 0);
    assert.equal(jobStatus(tickJob(zber, act({ type: "gain", parts: rich.parts }))), "ok");
    const plain = dealTemplate("urok", "stred", createRng(1), 1e5, 200, c);
    assert.equal(tickJob(plain, act({ type: "gain", parts: rich.parts })), plain);
  });
  it("pásmo určí samotná požiadavka", () => {
    assert.deepEqual([0.8, 0.7, 0.69, 0.5, 0.49].map(bandOf), ["lacna", "lacna", "stred", "stred", "draha"]);
    const per = spinsPerZasah(1);
    const o = (r: Parameters<typeof reqOdds>[0]) => reqOdds(r, per);
    assert.equal(bandOf(o({ task: "drmaxKus", need: 1, partId: "paas" })), "draha");
    assert.equal(bandOf(o({ task: "drmaxKus", need: 2, partId: "gastrace" })), "draha");
    assert.equal(bandOf(o({ task: "drmaxZber", need: 2 })), "lacna");
    assert.equal(bandOf(o({ task: "drmaxZber", need: 4 })), "draha");
    assert.equal(bandOf(o({ task: "drmaxMix", need: 5 })), "lacna");
    assert.ok(o({ task: "drmaxKus", need: 1, partId: "paas", partB: "pokuta", combo: "or" }) > o({ task: "drmaxKus", need: 1, partId: "paas" }));
    for (const step of [0, 13, 26]) for (const t of DRMAX_TASKS) {
      const cat = taskCatalog(t, spinsPerZasah(planFor(step).factor));
      assert.ok(cat.length > 0, t + step);
      for (const x of cat) { assert.equal(x.floor, bandOf(reqOdds(x, spinsPerZasah(planFor(step).factor)))); assert.ok(Math.abs(x.p - FLOOR_RATE[x.floor]) <= BAND.slack && x.limit <= 100); }
    }
  });
  it("Čip a Gastráče padajú navyše len pre tiket, ktorý ich žiada", () => {
    assert.deepEqual(Object.keys(TASK_DROP).sort(), ["cip", "gastrace"]);
    for (const step of [0, 13, 26]) for (const id of ["cip", "gastrace"] as const) {
      const per = spinsPerZasah(planFor(step).factor);
      assert.ok(reqOdds({ task: "drmaxKus", need: 1, partId: id }, per) >= 0.5);
      assert.ok(taskCatalog("drmaxKus", per).some((x) => !x.combo && x.partId === id && x.need === 1));
    }
    assert.deepEqual(taskDrops({ task: "drmaxKus", need: 1, partId: "pervitin" }), []);
    assert.deepEqual(taskDrops({ task: "drmaxMix", need: 5 }), []);
    // Model sedí so skutočným losovaním.
    const rng = createRng(77), r = { task: "drmaxKus", need: 1, partId: "cip" };
    let hit = 0;
    for (let i = 0; i < 4000; i++) for (let s = 0; s < 99; s++) if (rollTaskDrop(r, undefined, () => rng())) { hit++; break; }
    assert.ok(Math.abs(hit / 4000 - (1 - (1 - TASK_DROP.cip!) ** 99)) < 0.03);

    const job = { ...dealDrMax("lacna", createRng(1), 1e5, 200, ctx(10), "drmaxKus"), partId: "gastrace" as const, partB: undefined, combo: undefined, need: 1, limit: 50 };
    const d = taskDropOnTick(job, tickJob(job, spin), () => 0)!;
    assert.deepEqual(d.parts, { ...emptyParts(), gastrace: 1 });
    assert.equal(taskDropOnTick(d.job, tickJob(d.job, spin), () => 0), null);
    assert.equal(taskDropOnTick(job, job, () => 0), null);
    const last = { ...job, spun: 49 };
    assert.equal(taskDropOnTick(last, tickJob(last, spin), () => 0), null);
    assert.deepEqual(sanitizePlayerSave(JSON.parse(JSON.stringify({ job: d.job }))).job!.got, { gastrace: 1 });
  });
  it("kombinácie dvoch tovarov", () => {
    const base = { ...dealDrMax("draha", createRng(1), 1e5, 200, ctx(10), "drmaxKus"), partId: "paas" as const, partB: "pokuta" as const, need: 2 };
    const or = { ...base, combo: "or" as const };
    const q = orderQuote(or.template, or.partId, 2, { ...emptyParts(), paas: 1, pokuta: 1 }, or.partB, or.combo);
    assert.equal(jobStatus(tickJob(or, act({ type: "sell", sold: q.take }))), "ok");
    const and = { ...base, combo: "and" as const };
    assert.equal(orderQuote(and.template, and.partId, 2, { ...emptyParts(), paas: 5 }, and.partB, and.combo).credit, 0);
    assert.equal(tickJob(and, act({ type: "sell", sold: { ...emptyParts(), paas: 5 } })).have, 0);
    const both = orderQuote(and.template, and.partId, 2, rich.parts, and.partB, and.combo);
    assert.equal(jobStatus(tickJob(and, act({ type: "sell", sold: both.take, order: true }))), "ok");
  });
  it("uloženie zachová nové polia aj vysoké sumy", () => {
    const kus = { ...dealDrMax("draha", createRng(1), 1e8, 16000, ctx(25), "drmaxKus"), partId: "paas" as const, partB: "pokuta" as const, combo: "or" as const };
    const cash = dealTemplate("odpis", "draha", createRng(1), 1e8, 16000, ctx(25));
    const s = sanitizePlayerSave(JSON.parse(JSON.stringify({ job: kus, dailyDay: "2026-12-29", dailyCards: [cash, kus, cash] })));
    for (const k of ["tier", "tierK", "partId", "partB", "combo", "odds", "stake", "payout", "lockBet"] as const) assert.equal(s.job![k], kus[k]);
    assert.equal(s.dailyCards[0]!.need, cash.need);
  });
  it("konkrétny tovar je náhodný zo všetkých šiestich", () => {
    const rng = createRng(2);
    const got = new Set(Array.from({ length: 300 }, () => dealDrMax(null, rng, 1e5, 200, ctx(10), "drmaxKus")).flatMap((c) => [c.partId, c.partB]).filter(Boolean));
    assert.equal(got.size, 6);
  });
  it("neodohraná ponuka sa prepočíta len pri zmene tieru", () => {
    const rng = createRng(4);
    const legacy = freshDaily(rng, 1e5, 200, "2026-12-29");
    const b = refreshDaily(legacy, 1e5, 200, rng, ctx(10));
    assert.ok(b.cards.every((c) => c.tier === 10));
    assert.equal(refreshDaily(b, 1e5, 200, rng, ctx(10)), b);
    const task = dealDrMax("stred", rng, 1e5, 200, ctx(10), "drmaxMix");
    const b2 = { ...b, cards: [b.cards[0]!, task, b.cards[2]!] };
    assert.equal(refreshDaily(b2, 1e5, 200, rng, ctx(10)), b2);
    const b3 = refreshDaily(b2, 1e5, 200, rng, ctx(11));
    assert.ok(b3.cards.every((c) => c.tier === 11));
    assert.equal(b3.cards[1]!.template, "drmaxMix");
    assert.equal(refreshDaily(b2, 1e5, 200, rng, ctx(11), task.id).cards[1], task);
  });
});
