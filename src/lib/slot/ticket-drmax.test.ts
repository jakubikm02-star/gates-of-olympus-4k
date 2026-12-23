import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createRng } from "./engine.ts";
import { DECK_PACKS, unlockedShelfPacks } from "./deck.ts";
import {
  DRMAX_MAX_SPINS,
  DRMAX_TEMPLATE_IDS,
  dealFeature,
  dealJobs,
  featureOf,
  jobMeter,
  jobScopeLabel,
  jobStatus,
  tickJob,
  type DrMaxAction,
  type JobCard,
  type JobEvent,
  type JobFloor,
} from "./spend.ts";
import { ticketBonus } from "./ticket-bonus.ts";
import { sanitizePlayerSave } from "./player-save.ts";

const FLOORS: JobFloor[] = ["lacna", "stred", "draha"];
const baseSpin: JobEvent = {
  win: false,
  dead: true,
  tumbles: 0,
  live: false,
  ticket: null,
  pdf: false,
  signal: 0,
  clusters: 0,
  orbs: false,
};
const spin = (o: Partial<JobEvent> = {}): JobEvent => ({ ...baseSpin, ...o });
const pharmacy = (drmax: DrMaxAction): JobEvent => spin({ spun: false, dead: false, drmax });

describe("DR. MAX BET tickets: generation & constraints", () => {
  it("all 4 DR. MAX BET templates never exceed 100 spins across all floors and deals", () => {
    const rng = createRng(107);
    for (const id of DRMAX_TEMPLATE_IDS) {
      assert.equal(featureOf(id), "drmax");
      for (const floor of FLOORS) {
        for (let k = 0; k < 60; k++) {
          const j = dealFeature(id, floor, rng, 5000, 1, { tierIndex: k % 9 });
          assert.equal(j.kind, "drmax");
          assert.ok(j.limit >= 20 && j.limit <= DRMAX_MAX_SPINS, `${id} ${floor} limit=${j.limit} > 100`);
          assert.equal(j.limit % 5, 0);
          assert.ok(j.payout > j.stake);
          assert.equal(jobScopeLabel(j), "BASE GAME · DR. MAX BET");
          const tb = ticketBonus(j);
          assert.equal(tb.need, "drmax");
          assert.equal(tb.pill, "DR. MAX");
          if (id === "drmaxPrepad") {
            assert.equal(j.need, j.limit);
            assert.ok(j.need <= DRMAX_MAX_SPINS);
          }
        }
      }
    }
  });

  it("drmaxLiek only selects currently unlocked OTC medicines (never locked tiers or Rx-only packs)", () => {
    const rxIds = new Set(DECK_PACKS.filter((p) => p.rxRequired).map((p) => p.id));
    for (let tierIndex = 0; tierIndex < DECK_PACKS.length; tierIndex++) {
      const allowed = unlockedShelfPacks(tierIndex);
      const allowedIds = new Set(allowed.map((p) => p.id));
      assert.ok(allowed.length >= 1, `tier ${tierIndex} must have at least 1 unlocked OTC pack`);
      const rng = createRng(300 + tierIndex);
      const seen = new Set<string>();
      for (let k = 0; k < 80; k++) {
        const j = dealFeature("drmaxLiek", FLOORS[k % 3]!, rng, 5000, 1, { tierIndex });
        assert.ok(j.packId && allowedIds.has(j.packId), `tier ${tierIndex} got disallowed packId ${j.packId}`);
        assert.ok(!rxIds.has(j.packId), `tier ${tierIndex} must never pick Rx-only pack ${j.packId}`);
        assert.ok(j.packName && j.goal?.includes(j.packName), `goal should name exact medicine: ${j.goal}`);
        seen.add(j.packId);
      }
      // Every unlocked OTC pack for this tier should be reachable.
      assert.deepEqual([...seen].sort(), [...allowedIds].sort());
    }
  });

  it("dealJobs respects tierIndex context and <= 100 spin cap whenever a DR. MAX BET ticket is dealt", () => {
    const rng = createRng(999);
    let found = 0;
    const tier0Allowed = new Set(unlockedShelfPacks(0).map((p) => p.id));
    for (let i = 0; i < 600; i++) {
      for (const j of dealJobs(rng, 5000, 1, { tierIndex: 0 })) {
        if (featureOf(j.template) !== "drmax") continue;
        found++;
        assert.ok(j.limit <= DRMAX_MAX_SPINS);
        if (j.template === "drmaxLiek") {
          assert.ok(j.packId && tier0Allowed.has(j.packId));
        }
      }
    }
    assert.ok(found > 20, `expected DR. MAX BET tickets in deals, got ${found}`);
  });
});

describe("DR. MAX BET tickets: progression & settlement", () => {
  it("drmaxPredaj completes on selling contraband without consuming a spin, ignores other actions", () => {
    let j: JobCard = { ...dealFeature("drmaxPredaj", "stred", createRng(1), 5000, 1), need: 2, have: 0, limit: 60, spun: 0 };
    j = tickJob(j, spin());
    assert.equal(j.spun, 1);
    assert.equal(j.have, 0);
    // Unrelated pharmacy actions do nothing and do not spend a spin
    j = tickJob(j, pharmacy({ type: "rx" }));
    j = tickJob(j, pharmacy({ type: "buy", packId: DECK_PACKS[0]!.id }));
    assert.equal(j.spun, 1);
    assert.equal(j.have, 0);
    // Selling contraband increments progress without spending a spin
    j = tickJob(j, pharmacy({ type: "sell" }));
    assert.equal(j.have, 1);
    assert.equal(j.spun, 1);
    assert.equal(jobStatus(j), "run");
    assert.equal(jobMeter(j), "1/2");
    // 4KA TV free spin does not spend a spin
    j = tickJob(j, spin({ liveSpin: true }));
    assert.equal(j.spun, 1);
    j = tickJob(j, pharmacy({ type: "sell" }));
    assert.equal(jobStatus(j), "ok");
  });

  it("drmaxPredpis completes on redeeming a prescription (rx) and fails if spins run out", () => {
    let j: JobCard = { ...dealFeature("drmaxPredpis", "lacna", createRng(2), 5000, 1), need: 1, have: 0, limit: 5, spun: 0 };
    j = tickJob(j, pharmacy({ type: "sell" }));
    assert.equal(j.have, 0);
    j = tickJob(j, pharmacy({ type: "rx" }));
    assert.equal(jobStatus(j), "ok");

    let failJ: JobCard = { ...dealFeature("drmaxPredpis", "lacna", createRng(2), 5000, 1), need: 1, have: 0, limit: 3, spun: 0 };
    failJ = tickJob(failJ, spin());
    failJ = tickJob(failJ, spin());
    failJ = tickJob(failJ, spin());
    assert.equal(jobStatus(failJ), "fail");
  });

  it("drmaxLiek completes only when buying the exact unlocked packId", () => {
    const panadol = DECK_PACKS[1]!;
    const paralen = DECK_PACKS[0]!;
    let j: JobCard = {
      ...dealFeature("drmaxLiek", "stred", createRng(3), 5000, 1, { tierIndex: 1 }),
      need: 1,
      have: 0,
      limit: 50,
      spun: 0,
      packId: panadol.id,
      packName: panadol.name,
    };
    j = tickJob(j, pharmacy({ type: "buy", packId: paralen.id }));
    assert.equal(j.have, 0);
    assert.equal(jobStatus(j), "run");
    j = tickJob(j, pharmacy({ type: "buy", packId: panadol.id }));
    assert.equal(j.have, 1);
    assert.equal(jobStatus(j), "ok");
  });

  it("drmaxPrepad succeeds when spinning out all spins without DR. MAX BET, and fails immediately on any DR. MAX BET action", () => {
    let okJ: JobCard = { ...dealFeature("drmaxPrepad", "lacna", createRng(4), 5000, 1), need: 3, have: 0, limit: 3, spun: 0 };
    okJ = tickJob(okJ, spin());
    assert.equal(okJ.have, 1);
    assert.equal(okJ.spun, 1);
    okJ = tickJob(okJ, spin({ liveSpin: true }));
    assert.equal(okJ.have, 1);
    assert.equal(okJ.spun, 1);
    okJ = tickJob(okJ, spin());
    okJ = tickJob(okJ, spin());
    assert.equal(okJ.have, 3);
    assert.equal(jobStatus(okJ), "ok");

    let failJ: JobCard = { ...dealFeature("drmaxPrepad", "lacna", createRng(5), 5000, 1), need: 10, have: 0, limit: 10, spun: 0 };
    failJ = tickJob(failJ, spin());
    failJ = tickJob(failJ, spin());
    assert.equal(jobStatus(failJ), "run");
    failJ = tickJob(failJ, pharmacy({ type: "sell" }));
    assert.equal(jobStatus(failJ), "fail");
  });

  it("pharmacy actions do not affect classic or other feature tickets", () => {
    const classic = dealJobs(createRng(12), 5000, 1).find((c) => !featureOf(c.template))!;
    const after = tickJob(classic, pharmacy({ type: "rx" }));
    assert.deepEqual(after, classic);
  });

  it("player-save round-trip preserves drmax kind, packId, packName and enforces <= 100 spin cap", () => {
    const j = dealFeature("drmaxLiek", "stred", createRng(7), 5000, 1, { tierIndex: 2 });
    const saved = sanitizePlayerSave({ job: { ...j, limit: 250 } });
    assert.equal(saved.job?.kind, "drmax");
    assert.equal(saved.job?.packId, j.packId);
    assert.equal(saved.job?.packName, j.packName);
    assert.equal(saved.job?.limit, 100);
  });
});
