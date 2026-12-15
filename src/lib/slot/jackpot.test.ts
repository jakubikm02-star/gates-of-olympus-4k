import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  contribution,
  hiddenFloor,
  isEligibleBet,
  MUST_HIT_SPINS,
  reserveTake,
  rollHidden,
  rollTicket,
  simulateTable,
  ticketResolve,
  TIER_BY_ID,
  TIERS,
  TICKET_ODDS,
} from "./jackpot.ts";
import { applyWeeklyDecay, buyTurnoverPunish, buyXOf, dropOneDivision, fsSpinsOf, nextRebate, perkOf, reloadPunish, rpFromDead, rpFromJob, rpFromSpin, settleBuyRank, standing, WEEK_MS } from "./ranks.ts";
import { pityGain, rankPeekIds, type PickTile } from "./pick-bonus.ts";
import { startDuel, tickDuel, confirmSwap, duelWinner, applyPeerTick, duelPot, duelCreditDelta, canDuelSpin, duelView, forfeitDuel } from "./duel.ts";
import { PAY_SYMBOLS, payName, ORB_TABLE, ORB_VALUES, fsTriggerSpins } from "./symbols.ts";
import { POT_MIN_BET, potOffered, dropUnplayablePot, jobNeedsPot, dealVeducko, potLowBetScale, canSpend, dealJobs, freshDaily, hydraSplit, jobChip, jobClock, jobLcd, jobLeft, jobMeter, jobParknetBroke, jobShownGoal, jobStatus, missCollectPlan, stampDaily, symbolNeed, tickJob, spinWord, winCollectPlan, JOB_BANK, JOB_TEMPLATE_IDS, FEATURE_TEMPLATE_IDS, featureOf, type JobCard } from "./spend.ts";
import { bumpLocalDesk, bumpTicketDesk, emptyDesk, ticketProfit } from "./desk-api.ts";

describe("park jackpots", () => {
  it("takes 2.3% visible + 0.3% reserve", () => {
    assert.equal(contribution(100), 2.3);
    assert.equal(reserveTake(100), 0.3);
    assert.equal(contribution(0), 0);
    assert.ok(isEligibleBet(100));
    assert.ok(!isEligibleBet(99));
  });

  it("hidden sits between seed+15% range and cap", () => {
    const t = TIER_BY_ID.stat;
    const lo = hiddenFloor(t);
    assert.equal(lo, 135_000);
    for (let i = 0; i < 40; i++) {
      const h = rollHidden(t, () => i / 39);
      assert.ok(h >= lo && h <= t.cap, `h=${h}`);
    }
  });

  it("1 spin × 3 players: ŠTÁT stays on hundreds of thousands, ULICA ticks", () => {
    const pots = simulateTable(1, 3, 100, () => 0.5);
    const ulica = pots.find((p) => p.id === "ulica")!;
    const stat = pots.find((p) => p.id === "stat")!;
    assert.equal(stat.hits, 0);
    assert.ok(stat.pool >= 120_000 && stat.pool < 121_000, `stat ${stat.pool}`);
    assert.ok(ulica.pool > 500 && ulica.pool < 520, `ulica ${ulica.pool}`);
  });

  it("500 spins × 3: ULICA drops, ŠTÁT does not", () => {
    let s = 1;
    const rng = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 0x100000000;
    };
    const pots = simulateTable(500, 3, 100, rng);
    const ulica = pots.find((p) => p.id === "ulica")!;
    const stat = pots.find((p) => p.id === "stat")!;
    assert.ok(ulica.hits >= 1, `ulica hits ${ulica.hits}`);
    assert.equal(stat.hits, 0);
    assert.ok(stat.pool >= 120_000, `stat ${stat.pool}`);
    assert.ok(stat.pool < 140_000, `stat grew too fast ${stat.pool}`);
  });

  it("tier contrib rates match the table", () => {
    assert.equal(TIERS[0].contrib, 0.008);
    assert.equal(TIERS[1].contrib, 0.006);
    assert.equal(TIERS[2].contrib, 0.005);
    assert.equal(TIERS[3].contrib, 0.004);
    assert.equal(TIERS[3].winnerShare, 0.7);
  });
});

describe("rank stake + perk", () => {
  it("higher stake at the same multiple yields more RP because cash is larger", () => {
    const low = rpFromSpin({
      cash: 10,
      bet: 1,
      mult: 1,
      tumbles: 0,
      streak: 1,
      banner: null,
      kind: "base",
    });
    const high = rpFromSpin({
      cash: 1000,
      bet: 100,
      mult: 1,
      tumbles: 0,
      streak: 1,
      banner: null,
      kind: "base",
    });
    assert.ok(high.total > low.total);
    assert.ok(high.total > low.total * 2);
  });

  it("36 cents is far less RP than 75 euros", () => {
    const chip = rpFromSpin({ cash: 0.36, bet: 100, mult: 1, tumbles: 0, streak: 1, banner: null, kind: "base" });
    const fat = rpFromSpin({ cash: 75, bet: 100, mult: 1, tumbles: 0, streak: 1, banner: null, kind: "base" });
    const huge = rpFromSpin({ cash: 500, bet: 1, mult: 1, tumbles: 0, streak: 1, banner: null, kind: "base" });
    assert.ok(chip.total <= 4, `chip ${chip.total}`);
    assert.ok(fat.total > chip.total * 3, `fat ${fat.total}`);
    assert.ok(huge.total > fat.total, `500€ ${huge.total}`);
    assert.ok(huge.total <= 200);
  });

  it("published extras match the curve", () => {
    const m2 = rpFromSpin({ cash: 10, bet: 1, mult: 2, tumbles: 0, streak: 1, banner: null, kind: "base" });
    const m10 = rpFromSpin({ cash: 10, bet: 1, mult: 10, tumbles: 0, streak: 1, banner: null, kind: "base" });
    const m50 = rpFromSpin({ cash: 10, bet: 1, mult: 50, tumbles: 0, streak: 1, banner: null, kind: "base" });
    assert.ok(m2.fromMult > 0 && m2.fromMult < m10.fromMult);
    assert.ok(m10.fromMult < m50.fromMult);
    assert.ok(m50.total <= 200);
    const s2 = rpFromSpin({ cash: 10, bet: 1, mult: 1, tumbles: 0, streak: 2, banner: null, kind: "base" });
    const s5 = rpFromSpin({ cash: 10, bet: 1, mult: 1, tumbles: 0, streak: 5, banner: null, kind: "base" });
    assert.ok(s2.fromStreak > 0 && s2.fromStreak < s5.fromStreak);
    assert.ok(s5.fromStreak <= 40);
    const t = rpFromSpin({ cash: 10, bet: 1, mult: 1, tumbles: 5, streak: 1, banner: null, kind: "base" });
    assert.ok(t.fromTumble > 0);
    const big = rpFromSpin({ cash: 10, bet: 1, mult: 1, tumbles: 0, streak: 1, banner: "big", kind: "base" });
    const max = rpFromSpin({ cash: 10, bet: 1, mult: 1, tumbles: 0, streak: 1, banner: "max", kind: "base" });
    assert.ok(big.fromBanner > 0 && big.fromBanner < max.fromBanner);
  });

  it("dead spin scales with rank and stake, and max bet can fall from the top", () => {
    assert.equal(rpFromDead(1, 0).total, 0);
    const slo = rpFromDead(0.2, 3).total;
    const nekLow = rpFromDead(0.2, 10).total;
    const nekMax = rpFromDead(1000, 10).total;
    const sloMax = rpFromDead(1000, 3).total;
    assert.ok(nekLow < slo && slo < 0);
    assert.ok(nekMax < sloMax && sloMax < nekLow);
    assert.ok(nekMax <= -8 && nekMax >= -16, `nek max ${nekMax}`);
    const typical = rpFromSpin({ cash: 2800, bet: 1000, mult: 1, tumbles: 0, streak: 1, banner: null, kind: "base" }).total;
    const cold = 0.35 * typical + 0.65 * nekMax;
    assert.ok(cold < 0, `expected ${cold} typical ${typical}`);
    const grind = rpFromSpin({ cash: 3000, bet: 1000, mult: 1, tumbles: 0, streak: 1, banner: null, kind: "base" }).total;
    assert.ok(0.28 * grind + 0.72 * nekMax < 0, "max bet without a big win still bleeds at the top");
  });

  it("rank does not multiply RP", () => {
    const base = {
      cash: 50,
      bet: 1,
      mult: 2,
      tumbles: 2,
      streak: 2,
      banner: null,
      kind: "base" as const,
    };
    const kredit = rpFromSpin({ ...base, rankId: "kredit" });
    const top = rpFromSpin({ ...base, rankId: "nekonecno" });
    assert.equal(top.total, kredit.total);
    assert.equal(perkOf("nekonecno").jackTicket, 1);
    assert.equal(perkOf("sloboda").streakHold, true);
    assert.equal(perkOf("smart").anteMul, 1.1);
    assert.equal(perkOf("optika").deadRebate, 0.03);
    assert.equal(perkOf("nekonecno").deadRebate, 0.05);
    assert.equal(perkOf("nekonecno").stickyOrbs, false);
    assert.equal(buyXOf("kredit"), 102);
    assert.equal(buyXOf("duo"), 115);
    assert.equal(buyXOf("fiveg"), 115);
    assert.equal(buyXOf("nekonecno"), 123);
    assert.equal(fsSpinsOf("duo"), 16);
    assert.equal(fsSpinsOf("fiveg"), 16);
    assert.equal(fsSpinsOf("nekonecno"), 17);
    assert.equal(fsTriggerSpins(4), 15);
    assert.equal(fsTriggerSpins(5), 19);
    assert.equal(fsTriggerSpins(6), 23);
    assert.equal(fsTriggerSpins(6, 16), 24);
    const capped = nextRebate({ rate: 0.05, bet: 1, paid: 19.98, spins: 10, dead: true });
    assert.equal(capped.pay, 0.02);
    const reset = nextRebate({ rate: 0.05, bet: 1, paid: 20, spins: 100, dead: true });
    assert.equal(reset.spins, 1);
    assert.equal(reset.pay, 0.05);
  });

  it("buy FS ranks against the 100× turnover, not the 1€ bet", () => {
    const extras = { mult: 8, tumbles: 0, streak: 1, banner: null };
    const win = settleBuyRank({
      returned: 250,
      bet: 1,
      buyX: 100,
      entry: 5,
      extras,
    });
    const asBase = rpFromSpin({ cash: 250, bet: 1, ...extras, kind: "fs" });
    const vsBuy = rpFromSpin({ cash: 250, bet: 100, ...extras, kind: "fs" });
    assert.equal(win.delta, vsBuy.total);
    assert.ok(win.delta < asBase.total);
    assert.ok(win.delta > 10);
  });

  it("losing buy takes dead-spin turnover, capped at one division", () => {
    assert.equal(buyTurnoverPunish(0, 100), 0);
    assert.equal(buyTurnoverPunish(5, 100), 100);
    const loss = settleBuyRank({
      returned: 40,
      bet: 1,
      buyX: 100,
      entry: 5,
      extras: { mult: 1, tumbles: 0, streak: 0, banner: null },
    });
    assert.ok(loss.delta < 0);
    assert.ok(loss.delta >= -100);
    const half = settleBuyRank({
      returned: 50,
      bet: 1,
      buyX: 100,
      entry: 5,
      extras: { mult: 1, tumbles: 0, streak: 0, banner: null },
    });
    assert.ok(half.delta > loss.delta);
    assert.ok(half.delta < 0);
  });

  it("reload costs RP only in 5G and NEKONEČNO, at most half a division", () => {
    const low = reloadPunish({ bet: 100, rp: 0, streak: 1, maxBet: 100 });
    assert.equal(low.delta, 0);
    const optika = reloadPunish({ bet: 100, rp: 1600, streak: 3, maxBet: 100 });
    assert.equal(optika.delta, 0);
    const top = reloadPunish({ bet: 100, rp: 2700, streak: 2, maxBet: 100 });
    assert.ok(top.delta < 0);
    assert.ok(top.delta >= -50);
  });

  it("weekly drop moves one division, and AFK stops after one group", () => {
    const tv2 = standing(1400);
    assert.equal(tv2.id, "telka");
    assert.equal(tv2.roman, "II");
    const next = standing(dropOneDivision(1400));
    assert.equal(next.id, "telka");
    assert.equal(next.roman, "III");
    assert.equal(dropOneDivision(0), 0);
    assert.equal(dropOneDivision(3827), 3727);
    assert.equal(standing(dropOneDivision(3827)).id, "nekonecno");
    const now = 1_000_000_000_000;
    const fresh = applyWeeklyDecay(1400, 0, now);
    assert.equal(fresh.drops, 0);
    assert.equal(fresh.rp, 1400);
    const week = applyWeeklyDecay(1400, now - WEEK_MS - 1000, now);
    assert.equal(week.drops, 1);
    assert.equal(week.after.id, "telka");
    assert.equal(week.after.roman, "III");
    const afk = applyWeeklyDecay(1400, now - WEEK_MS * 10, now);
    assert.equal(afk.drops, 4);
    assert.equal(afk.after.id, "smart");
  });
});

describe("kontrola pity", () => {
  it("dead spin is always +2, wins give 0, 3 scatters +30", () => {
    assert.equal(pityGain(0, false), 0);
    assert.equal(pityGain(1, false), 0);
    assert.equal(pityGain(0, true), 2);
    assert.equal(pityGain(3, false), 30);
    assert.equal(pityGain(4, true), 0);
    assert.equal(perkOf("kredit").peekCap, 0);
    assert.equal(perkOf("nekonecno").peekCount, 2);
    const tiles: PickTile[] = [
      { id: 0, kind: "listok", payX: 0.2, title: "LÍSTOK", note: "", zone: "" },
      { id: 1, kind: "pokuta", payX: 2, title: "POKUTA", note: "", zone: "" },
      { id: 2, kind: "odtah", payX: 0, title: "ODŤAH", note: "", zone: "" },
      { id: 3, kind: "listok", payX: 0.8, title: "LÍSTOK", note: "", zone: "" },
      { id: 4, kind: "listok", payX: 1, title: "LÍSTOK", note: "", zone: "" },
    ];
    assert.deepEqual(rankPeekIds(tiles, 0, 1), []);
    assert.deepEqual(rankPeekIds(tiles, 0.5, 1), [0]);
    assert.deepEqual(rankPeekIds(tiles, 1, 2), [4, 3]);
    assert.ok(!rankPeekIds(tiles, 5, 3).includes(2));
    assert.equal(perkOf("nekonecno").pityBonus, 0);
    assert.equal(perkOf("fiveg").pityBonus, 0);
    assert.equal(perkOf("telka").pityBonus, 0);
    assert.equal(perkOf("telka").jackTicket, 1);
  });
});

describe("plechovky", () => {
  const tot = ORB_TABLE.reduce((s, o) => s + o.w, 0);
  const share = (lo: number, hi: number) =>
    ORB_TABLE.filter((o) => o.value >= lo && o.value <= hi).reduce((s, o) => s + o.w, 0) / tot;
  const mean = ORB_TABLE.reduce((s, o) => s + o.value * o.w, 0) / tot;

  it("uses the official 15-value pool", () => {
    assert.deepEqual(ORB_TABLE.map((o) => o.value), [...ORB_VALUES]);
    assert.equal(new Set(ORB_VALUES).size, 15);
  });

  it("low cans dominate, mean ~7×, 500× rarer than PDF 8+", () => {
    assert.ok(share(2, 5) > 0.68 && share(2, 5) < 0.76, `2-5 ${share(2, 5)}`);
    assert.ok(share(6, 15) > 0.16 && share(6, 15) < 0.26, `6-15 ${share(6, 15)}`);
    assert.ok(share(50, 100) < 0.04, `50-100 ${share(50, 100)}`);
    assert.ok(share(250, 500) < 0.008, `250-500 ${share(250, 500)}`);
    assert.ok(mean > 6 && mean < 9, `mean ${mean}`);
    const p500 = (ORB_TABLE.find((o) => o.value === 500)?.w ?? 0) / tot;
    assert.ok(p500 < 1 / 100);
  });
});

describe("lístok", () => {
  it("grey is rarer than PDF 8+ anchor 1/100", () => {
    assert.ok(TICKET_ODDS.ulica < 1 / 100);
    assert.ok(TICKET_ODDS.ulica <= 1 / 2400 + 1e-12);
    assert.ok(TICKET_ODDS.stat <= 1 / 80000 + 1e-12);
  });

  it("rollTicket returns at most one color", () => {
    assert.equal(rollTicket(() => 0), "ulica");
    assert.equal(rollTicket(() => 0.999), null);
    assert.equal(rollTicket(() => 0.5, "stat"), "stat");
  });

  it("4ka TV trigger stashes the ticket, LIVE defers claim", () => {
    assert.equal(ticketResolve(true, false, "ulica"), "stash");
    assert.equal(ticketResolve(false, true, "kraj"), "stash");
    assert.equal(ticketResolve(false, false, "okres"), "claim");
    assert.equal(ticketResolve(false, false, null), "none");
  });

  it("crossing hidden does not pay until the window + force", () => {
    const rng = () => 0.999;
    const pots = simulateTable(80, 1, 100, rng);
    const ulica = pots.find((p) => p.id === "ulica")!;
    assert.equal(ulica.hits, 0, "80 spins without tickets must not mystery-pay");
    const forced = simulateTable(2000, 1, 100, rng);
    const hit = forced.find((p) => p.id === "ulica")!;
    assert.ok(hit.hits >= 1, `must-hit should force after window, hits=${hit.hits}`);
  });

  it("must-hit window is 15 then force on 16", () => {
    assert.equal(MUST_HIT_SPINS, 15);
  });
});

describe("míňať", () => {
  it("jobs open at 100 credit and scale with bank and bet", () => {
    assert.equal(JOB_BANK, 100);
    assert.equal(canSpend(99.99), true);
    assert.equal(canSpend(0), false);
    assert.equal(canSpend(100), true);
    assert.equal(canSpend(150, 1), true);
    let s = 1;
    const rng = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 0x100000000;
    };
    const small = dealJobs(rng, 200, 1);
    s = 1;
    const fat = dealJobs(rng, 20000, 1);
    s = 1;
    const highBet = dealJobs(rng, 200, 100);
    assert.equal(small.length, 4);
    assert.deepEqual(
      small.slice(0, 3).map((j) => j.floor),
      ["lacna", "stred", "draha"],
    );
    assert.equal(small[3].mystery, true);
    assert.ok(small[0].stake < small[1].stake);
    assert.ok(small[1].stake < small[2].stake);
    assert.ok(small[2].stake < 200);
    assert.ok(small.every((j) => j.payout > j.stake));
    assert.ok(small.every((j) => j.lockBet === 1));
    assert.ok(fat[0].stake > small[0].stake);
    assert.ok(highBet[0].stake > small[0].stake);
    for (const j of small.slice(0, 3)) {
      assert.equal(j.limit % 5, 0);
      // Feature tickets (ZÁSAH / bar bonus) wait for a feature: longer budgets, bar points above the spin count.
      // SUCHO's window starts at 10 (JOB_RANGES); this deal now draws it because the feature card takes rng draws.
      assert.ok(j.limit >= 10 && j.limit <= (featureOf(j.template) ? 400 : 120));
      if (featureOf(j.template)) assert.ok(j.need >= 1);
      else if (j.kind === "collect") assert.ok(j.need > j.limit);
      else if (j.kind === "cash") assert.match(j.goal ?? "", /^Nazbieraj .+ € vo výhrach do \d+/);
      else assert.ok(j.need >= 1 && j.need <= j.limit);
      assert.equal(jobLeft(j), j.limit);
      const clock = jobClock(j);
      assert.ok(clock === `ešte ${j.limit} ${spinWord(j.limit)}` || clock === "ČAKÁ NA 4KA TV");
    }
    s = 99;
    const other = dealJobs(rng, 200, 1);
    const same = small.map((j) => `${j.template}:${j.need}:${j.limit}:${j.title}`).join("|");
    const alt = other.map((j) => `${j.template}:${j.need}:${j.limit}:${j.title}`).join("|");
    assert.notEqual(same, alt);
  });

  it("keeps the same three daily tickets and stamps one without touching the rest", () => {
    let s = 3;
    const rng = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 0x100000000;
    };
    const board = freshDaily(rng, 4000, 1, "2026-09-24");
    assert.equal(board.cards.length, 3);
    assert.ok(board.cards.every((c) => !c.mystery));
    assert.deepEqual(
      board.cards.map((c) => c.floor),
      ["lacna", "stred", "draha"],
    );
    const stamped = stampDaily(board, board.cards[0], "ok");
    assert.deepEqual(stamped.marks, ["ok", null, null]);
    const held = stampDaily(stamped, board.cards[0], "fail");
    assert.equal(held.marks[0], "ok");
    const otrs = { ...board.cards[1], mystery: true };
    assert.equal(stampDaily(stamped, otrs, "fail"), stamped);
  });

  it("names collected symbols from the paytable, not nicknames", () => {
    const official = new Set(PAY_SYMBOLS.map((s) => s.name));
    let s = 11;
    const rng = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 0x100000000;
    };
    for (let i = 0; i < 30; i++) {
      for (const job of dealJobs(rng, 8000, 1)) {
        if (job.kind !== "symbol" && job.kind !== "collect" && job.kind !== "hydra") continue;
        const text = `${job.goal ?? ""} ${jobMeter(job)}`;
        if (job.payId) {
          const name = payName(job.payId);
          assert.equal(official.has(name), true);
          assert.equal(text.includes(name), true, text);
        }
        if (job.payIdB) {
          const name = payName(job.payIdB);
          assert.equal(text.includes(name), true, text);
        }
        assert.equal(/\bDAC\b|\bHAP\b|\bKRYT\b|\bKUF\b|WifiPRO/.test(text), false, text);
      }
    }
  });

  it("sets winning and non-winning collects from the spin rates", () => {
    const easy = winCollectPlan("rj45", "lacna");
    const mid = winCollectPlan("rj45", "stred");
    const hard = winCollectPlan("rj45", "draha");
    assert.deepEqual(easy, { need: 2, limit: 30 });
    assert.deepEqual(mid, { need: 3, limit: 30 });
    assert.deepEqual(hard, { need: 4, limit: 30 });
    assert.deepEqual(winCollectPlan("pdf", "draha"), { need: 1, limit: 55 });
    const loose = missCollectPlan("rj45", "lacna");
    const tight = missCollectPlan("rj45", "draha");
    assert.deepEqual(loose, { need: 72, limit: 20 });
    assert.deepEqual(tight, { need: 180, limit: 45 });
    assert.ok(loose.need < 20 * 3.917);
    assert.ok(tight.need > 45 * 3.917);
    const jobs = dealJobs(() => 0.2, 4000, 1);
    const win = jobs.find((j) => j.template === "vyherne");
    const miss = jobs.find((j) => j.template === "nevyherne");
    if (win) assert.match(win.goal ?? "", /výhier /);
    if (miss) assert.match(miss.goal ?? "", /nevýherných /);
  });

  it("OTRS is one task from the full list, and a quarter are two-goal combos", () => {
    let s = 7;
    const rng = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 0x100000000;
    };
    const skip = new Set(["sucho", "hydra", "retaz"]);
    // Feature tickets are singles only (never an OTRS leg).
    const pool = JOB_TEMPLATE_IDS.filter((id) => !skip.has(id) && !FEATURE_TEMPLATE_IDS.includes(id));
    const singles = new Set<string>();
    const pairs = new Set<string>();
    let combos = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) {
      const otrs = dealJobs(rng, 5000, 100).find((j) => j.mystery);
      assert.ok(otrs);
      if (otrs.kindB && otrs.templateB) {
        combos += 1;
        assert.notEqual(otrs.template, otrs.templateB);
        assert.equal(skip.has(otrs.template), false);
        assert.equal(skip.has(otrs.templateB), false);
        assert.match(otrs.goal ?? "", / \+ /);
        assert.equal(otrs.limit % 5, 0);
        if (otrs.tries != null) {
          // Split dual: limit is the base goal's own base-spin budget, tries the 4KA TV rounds.
          assert.ok(otrs.limit >= 15 && otrs.limit <= (otrs.template === "pot" ? 1200 : 400), `dual base spins ${otrs.limit}`);
          assert.ok(otrs.tries >= 1 && otrs.tries <= 5, `dual tries ${otrs.tries}`);
        } else if (otrs.template === "pot" || otrs.templateB === "pot") {
          // ULT-32: POT (1-FTTB ~1/700) has a long window, so its combos run longer.
          assert.ok(otrs.limit >= 25 && otrs.limit <= 1700, `pot combo spins ${otrs.limit}`);
        } else assert.ok(otrs.limit >= 25 && otrs.limit <= 220, `combo spins ${otrs.limit}`);
        pairs.add([otrs.template, otrs.templateB].sort().join("+"));
      } else {
        assert.equal(otrs.kindB, undefined);
        singles.add(otrs.template);
      }
    }
    assert.ok(combos / n > 0.2 && combos / n < 0.3);
    assert.deepEqual([...singles].sort(), [...JOB_TEMPLATE_IDS].sort());
    assert.equal(pairs.size, (pool.length * (pool.length - 1)) / 2);
  });

  it("Slovak spin words and SPLNENÁ", () => {
    assert.equal(spinWord(1), "točenie");
    assert.equal(spinWord(2), "točenia");
    assert.equal(spinWord(4), "točenia");
    assert.equal(spinWord(5), "točení");
    assert.equal(spinWord(12), "točení");
    assert.equal(spinWord(22), "točenia");
  });

  it("a paid job awards RP from the payout", () => {
    const tiny = rpFromJob(35, 20);
    const fat = rpFromJob(35000, 18000);
    assert.ok(tiny.total >= 1);
    assert.ok(fat.total > tiny.total);
  });

  it("REŤAZ is 3 wins in a row, a dead spin resets", () => {
    const chain: ReturnType<typeof dealJobs>[number] = {
      id: "retaz",
      floor: "lacna",
      template: "retaz",
      title: "REŤAZ",
      detail: "3× výhier v rade",
      stake: 20,
      payout: 35,
      need: 8,
      have: 5,
      limit: 25,
      spun: 0,
      kind: "wins",
      lockBet: 1,
    };
    const patched = tickJob(chain, {
      win: true,
      dead: false,
      tumbles: 0,
      live: false,
      ticket: null,
      pdf: false,
      signal: 0,
      clusters: 1,
      orbs: false,
    });
    assert.equal(patched.need, 3);
    assert.equal(patched.limit, 50);
    assert.equal(patched.have, 3);
    const dead = tickJob({ ...patched, have: 2 }, {
      win: false,
      dead: true,
      tumbles: 0,
      live: false,
      ticket: null,
      pdf: false,
      signal: 0,
      clusters: 0,
      orbs: false,
    });
    assert.equal(dead.have, 0);
  });

  it("DUO counts two clusters on one spin, including sequential tumbles", () => {
    const duo: ReturnType<typeof dealJobs>[number] = {
      id: "duo",
      floor: "lacna",
      template: "duo",
      title: "DUO",
      detail: "2× dva clustre na spine",
      stake: 1000,
      payout: 2000,
      need: 2,
      have: 0,
      limit: 30,
      spun: 0,
      kind: "wins",
      lockBet: 1,
    };
    const one = tickJob(duo, {
      win: true,
      dead: false,
      tumbles: 1,
      live: false,
      ticket: null,
      pdf: false,
      signal: 0,
      clusters: 1,
      orbs: false,
    });
    assert.equal(one.have, 0);
    const two = tickJob(duo, {
      win: true,
      dead: false,
      tumbles: 1,
      live: false,
      ticket: null,
      pdf: false,
      signal: 0,
      clusters: 2,
      orbs: false,
    });
    assert.equal(two.have, 1);
    assert.equal(two.spun, 1);
  });

  it("POT job needs a grey ticket, not a silent must-hit", () => {
    const job = dealJobs(() => 0.1, 5000, 1).find((j) => j.kind === "ticket") ?? {
      id: "pot",
      floor: "lacna" as const,
      template: "pot",
      title: "POT",
      detail: "",
      stake: 1000,
      payout: 2000,
      need: 1,
      have: 0,
      limit: 40,
      spun: 0,
      kind: "ticket" as const,
      lockBet: 1,
    };
    const miss = tickJob(job, {
      win: true,
      dead: false,
      tumbles: 0,
      live: false,
      ticket: "stat",
      pdf: false,
      signal: 0,
      clusters: 1,
      orbs: false,
    });
    assert.equal(miss.have, 0);
    const hit = tickJob(job, {
      win: false,
      dead: true,
      tumbles: 0,
      live: false,
      ticket: "ulica",
      pdf: false,
      signal: 0,
      clusters: 0,
      orbs: false,
    });
    assert.equal(hit.have, 1);
    assert.equal(jobStatus(hit), "ok");
  });

  it("WifiPRO / STB / multi tumble / cestou tick on the right events", () => {
    const wifi = dealJobs(() => 0.11, 500, 1).find((j) => j.template === "wifipro") ?? {
      id: "wifipro",
      floor: "lacna" as const,
      template: "wifipro",
      title: "DOPOJ WIFIPRO",
      detail: "",
      stake: 10,
      payout: 20,
      need: 1,
      have: 0,
      limit: 35,
      spun: 0,
      kind: "symbol" as const,
      lockBet: 1,
      payId: "router" as const,
    };
    const miss = tickJob(wifi, {
      win: true,
      dead: false,
      tumbles: 0,
      live: false,
      ticket: null,
      pdf: false,
      signal: 0,
      clusters: 1,
      orbs: false,
      pays: ["dacia"],
    });
    assert.equal(miss.have, 0);
    const hit = tickJob(wifi, {
      win: true,
      dead: false,
      tumbles: 1,
      live: false,
      ticket: null,
      pdf: false,
      signal: 0,
      clusters: 1,
      orbs: false,
      pays: ["router"],
    });
    assert.equal(hit.have, 1);
    const stb = tickJob(
      { ...wifi, id: "stb", template: "stb", title: "BOX DO OBÝVAČKY", payId: "arris", have: 0 },
      {
        win: true,
        dead: false,
        tumbles: 1,
        live: false,
        ticket: null,
        pdf: false,
        signal: 0,
        clusters: 1,
        orbs: false,
        pays: ["arris"],
      },
    );
    assert.equal(stb.have, 1);
    const missCase = tickJob(
      { ...stb, have: 0 },
      {
        win: true,
        dead: false,
        tumbles: 1,
        live: false,
        ticket: null,
        pdf: false,
        signal: 0,
        clusters: 1,
        orbs: false,
        pays: ["case"],
      },
    );
    assert.equal(missCase.have, 0);
    const chain = tickJob(
      {
        ...wifi,
        id: "balik",
        template: "balik",
        kind: "chain",
        have: 0,
      },
      {
        win: true,
        dead: false,
        tumbles: 1,
        live: false,
        ticket: null,
        pdf: false,
        signal: 0,
        clusters: 1,
        orbs: false,
        pays: ["router"],
      },
    );
    assert.equal(chain.have, 0);
    const multi = tickJob(
      { ...chain, have: 0 },
      {
        win: true,
        dead: false,
        tumbles: 2,
        live: false,
        ticket: null,
        pdf: false,
        signal: 0,
        clusters: 1,
        orbs: false,
        pays: ["router"],
      },
    );
    assert.equal(multi.have, 1);
    const sum = tickJob(
      { ...wifi, id: "pada", template: "pada", kind: "tumbles", have: 0, need: 10 },
      {
        win: true,
        dead: false,
        tumbles: 3,
        live: false,
        ticket: null,
        pdf: false,
        signal: 0,
        clusters: 1,
        orbs: false,
      },
    );
    assert.equal(sum.have, 3);
    const files = tickJob(
      { ...wifi, id: "prilohy", template: "prilohy", kind: "collect", scope: "any", payId: "dacia", have: 0, need: 40 },
      {
        win: false,
        dead: true,
        tumbles: 0,
        live: false,
        ticket: null,
        pdf: false,
        signal: 0,
        clusters: 0,
        orbs: false,
        shown: 4,
      },
    );
    assert.equal(files.have, 4);
    const paidFiles = tickJob(
      { ...files, have: 0 },
      {
        win: true,
        dead: false,
        tumbles: 0,
        live: false,
        ticket: null,
        pdf: false,
        signal: 0,
        clusters: 1,
        orbs: false,
        pays: ["dacia"],
        shown: 9,
      },
    );
    assert.equal(paidFiles.have, 0);
    const liveSkip = tickJob(
      { ...wifi, scope: "base", have: 0 },
      {
        win: true,
        dead: false,
        tumbles: 1,
        live: false,
        ticket: null,
        pdf: false,
        signal: 0,
        clusters: 1,
        orbs: false,
        pays: ["router"],
        liveSpin: true,
      },
    );
    assert.equal(liveSkip.have, 0);
  });

  it("TACHYKARDIA sums multiplier cans across spins", () => {
    const job = {
      id: "tachy",
      floor: "stred" as const,
      template: "signal",
      title: "TACHYKARDIA",
      detail: "15× násobičov súčtom plechoviek",
      stake: 20,
      payout: 40,
      need: 15,
      have: 0,
      limit: 50,
      spun: 0,
      kind: "signal" as const,
      lockBet: 1,
    };
    const a = tickJob(job, {
      win: true,
      dead: false,
      tumbles: 1,
      live: false,
      ticket: null,
      pdf: false,
      signal: 20,
      clusters: 1,
      orbs: true,
      orbSum: 5,
    });
    assert.equal(a.have, 5);
    const b = tickJob(a, {
      win: true,
      dead: false,
      tumbles: 0,
      live: false,
      ticket: null,
      pdf: false,
      signal: 0,
      clusters: 1,
      orbs: true,
      orbSum: 10,
    });
    assert.equal(b.have, 15);
    assert.equal(jobStatus(b), "ok");
    const dead = tickJob(job, {
      win: false,
      dead: true,
      tumbles: 0,
      live: false,
      ticket: null,
      pdf: false,
      signal: 0,
      clusters: 0,
      orbs: false,
      orbSum: 0,
    });
    assert.equal(dead.have, 0);
  });

  it("POHOTOVOSŤ counts only bought free spins and fails when the feature ends", () => {
    const job = {
      id: "noc",
      floor: "stred" as const,
      template: "noc",
      title: "POHOTOVOSŤ",
      detail: "",
      stake: 100,
      payout: 180,
      need: 6,
      have: 0,
      limit: 20,
      spun: 0,
      kind: "buy" as const,
      lockBet: 1,
    };
    const base = tickJob(job, {
      win: true,
      dead: false,
      tumbles: 1,
      live: false,
      ticket: null,
      pdf: false,
      signal: 0,
      clusters: 1,
      orbs: false,
    });
    assert.equal(base.have, 0);
    assert.equal(base.spun, 0);
    const hit = tickJob(job, {
      win: true,
      dead: false,
      tumbles: 1,
      live: false,
      ticket: null,
      pdf: false,
      signal: 0,
      clusters: 1,
      orbs: false,
      bought: true,
    });
    assert.equal(hit.have, 1);
    const over = tickJob(
      { ...hit, have: 2 },
      {
        win: false,
        dead: true,
        tumbles: 0,
        live: false,
        ticket: null,
        pdf: false,
        signal: 0,
        clusters: 0,
        orbs: false,
        bought: true,
        buyOver: true,
        spun: false,
      },
    );
    assert.equal(over.have, 2);
    assert.equal(over.spun, 20);
    assert.equal(jobStatus(over), "fail");
  });

  it("HYDRA needs both symbols and asks more hits from the commoner", () => {
    const split = hydraSplit("rj45", "pdf", 50);
    assert.ok(split.needA > split.needB);
    assert.equal(split.needB, 1);
    const even = hydraSplit("router", "hap", 50);
    assert.ok(Math.abs(even.needA - even.needB) <= 1);
    const dacia = symbolNeed("dacia", 35, 0.5);
    assert.equal(dacia, 1);
    const job = {
      id: "hydra",
      floor: "stred" as const,
      template: "hydra",
      title: "HYDRA",
      detail: "",
      stake: 20,
      payout: 40,
      need: 3,
      needB: 2,
      have: 0,
      haveB: 0,
      limit: 50,
      spun: 0,
      kind: "hydra" as const,
      lockBet: 1,
      payId: "rj45" as const,
      payIdB: "pdf" as const,
    };
    const a = tickJob(job, {
      win: true,
      dead: false,
      tumbles: 0,
      live: false,
      ticket: null,
      pdf: false,
      signal: 0,
      clusters: 1,
      orbs: false,
      pays: ["rj45"],
    });
    assert.equal(a.have, 1);
    assert.equal(a.haveB, 0);
    assert.equal(jobStatus(a), "run");
    let cur = a;
    for (let i = 0; i < 2; i++) {
      cur = tickJob(cur, {
        win: true,
        dead: false,
        tumbles: 0,
        live: false,
        ticket: null,
        pdf: false,
        signal: 0,
        clusters: 1,
        orbs: false,
        pays: ["rj45"],
      });
    }
    assert.equal(cur.have, 3);
    assert.equal(jobStatus(cur), "run");
    const both = tickJob(cur, {
      win: true,
      dead: false,
      tumbles: 1,
      live: false,
      ticket: null,
      pdf: true,
      signal: 0,
      clusters: 2,
      orbs: false,
      pays: ["rj45", "pdf"],
    });
    assert.equal(both.have, 3);
    assert.equal(both.haveB, 1);
    const done = tickJob(both, {
      win: true,
      dead: false,
      tumbles: 0,
      live: false,
      ticket: null,
      pdf: true,
      signal: 0,
      clusters: 1,
      orbs: false,
      pays: ["pdf"],
    });
    assert.equal(done.haveB, 2);
    assert.equal(jobStatus(done), "ok");
    assert.equal(jobClock({ ...job, have: 0, spun: 50 }), "NEÚSPEŠNÝ TIKET");
  });
});

describe("tiket meter", () => {
  const blank = (over: Partial<JobCard> & Pick<JobCard, "template" | "kind">): JobCard => ({
    id: "t",
    floor: "stred",
    title: "T",
    detail: "",
    goal: "4× PDF 8+",
    stake: 50,
    payout: 90,
    need: 4,
    have: 0,
    limit: 10,
    spun: 0,
    lockBet: 1,
    ...over,
  });
  const miss = {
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

  it("fails SUCHO when the dead spins left cannot cover the gap", () => {
    const next = tickJob(blank({ template: "sucho", kind: "deads", need: 8, have: 4, limit: 10, spun: 6 }), miss);
    assert.equal(next.have, 5);
    assert.equal(jobLeft(next), 3);
    assert.equal(jobStatus(next), "run");
    const early = tickJob(blank({ template: "sucho", kind: "deads", need: 8, have: 4, limit: 10, spun: 6 }), {
      ...miss,
      dead: false,
      win: false,
    });
    assert.equal(early.have, 4);
    assert.equal(jobStatus(early), "fail");
  });

  it("kills SUCHO the moment a win or 4ka TV lands", () => {
    const won = tickJob(blank({ template: "sucho", kind: "deads", need: 8, have: 6, limit: 20, spun: 1 }), {
      ...miss,
      win: true,
      dead: false,
    });
    assert.equal(jobStatus(won), "fail");
    const tv = tickJob(blank({ template: "sucho", kind: "deads", need: 8, have: 6, limit: 20, spun: 1 }), {
      ...miss,
      live: true,
    });
    assert.equal(jobStatus(tv), "fail");
  });

  it("ODPIS adds win euros and ignores PARKNET spins", () => {
    const job = blank({
      template: "odpis",
      kind: "cash",
      title: "ODPIS NÁKLADOV",
      need: 10,
      have: 0,
      limit: 5,
      spun: 0,
      goal: "Nazbieraj 10.00 € vo výhrach do 5 točení",
    });
    const a = tickJob(job, { ...miss, win: true, dead: false, cash: 4.5 });
    assert.equal(a.have, 4.5);
    assert.equal(a.spun, 1);
    assert.equal(jobStatus(a), "run");
    const live = tickJob(a, { ...miss, win: true, dead: false, cash: 20, liveSpin: true });
    assert.equal(live.have, 4.5);
    assert.equal(live.spun, 1);
    const b = tickJob(live, { ...miss, win: true, dead: false, cash: 6 });
    assert.equal(b.have, 10);
    assert.equal(jobStatus(b), "ok");
    assert.match(jobShownGoal(job), /Nazbieraj .+ vo výhrach/);
    assert.match(jobMeter(a), /4\.50/);
  });

  it("fails a symbol ticket as soon as the remaining spins are short", () => {
    const pdf = tickJob(blank({ template: "vynos", kind: "pdf", need: 4, have: 1, limit: 10, spun: 7 }), miss);
    assert.equal(pdf.have, 1);
    assert.equal(jobStatus(pdf), "fail");
    const sym = tickJob(
      blank({ template: "wifipro", kind: "symbol", payId: "rj45", goal: "4× RJ45 8+", need: 4, have: 1, limit: 10, spun: 7 }),
      { ...miss, pays: ["pdf"] },
    );
    assert.equal(jobStatus(sym), "fail");
  });

  it("does not treat a jackpot ticket as a ZBER hit", () => {
    const next = tickJob(blank({ template: "zber", kind: "wins", goal: "4× výherných spinov", need: 4, have: 1, limit: 30, spun: 2 }), {
      ...miss,
      ticket: "ulica",
    });
    assert.equal(next.have, 1);
    assert.equal(jobStatus(next), "run");
  });

  it("keeps REŤAZ alive until the clock actually ends", () => {
    const next = tickJob(blank({ template: "retaz", kind: "wins", need: 3, have: 2, limit: 5, spun: 2 }), miss);
    assert.equal(next.have, 0);
    assert.equal(jobLeft(next), 2);
    assert.equal(jobStatus(next), "run");
  });

  it("fails PLECHOVKY only above 6 cans per remaining spin", () => {
    const alive = tickJob(
      blank({ template: "plechovky", kind: "tumbles", scope: "live", need: 8, have: 1, limit: 4, spun: 1 }),
      { ...miss, liveSpin: true, orbs: true, orbCount: 1 },
    );
    assert.equal(alive.have, 2);
    assert.equal(jobStatus(alive), "run");
    const dead = tickJob(
      blank({ template: "plechovky", kind: "tumbles", scope: "live", need: 8, have: 1, limit: 3, spun: 1 }),
      { ...miss, liveSpin: true, orbCount: 0 },
    );
    assert.equal(jobStatus(dead), "fail");
  });

  it("fails DUO/HYDRA when either branch can no longer land", () => {
    const next = tickJob(
      blank({
        template: "hydra",
        kind: "hydra",
        payId: "rj45",
        payIdB: "pdf",
        need: 3,
        have: 3,
        needB: 2,
        haveB: 0,
        limit: 10,
        spun: 8,
      }),
      miss,
    );
    assert.equal(jobStatus(next), "fail");
  });

  it("holds SIGNÁL until the LIVE feature closes", () => {
    const mid = tickJob(blank({ template: "signal", kind: "signal", scope: "live", need: 10, have: 1, limit: 2, spun: 1 }), {
      ...miss,
      liveSpin: true,
      orbSum: 2,
    });
    assert.equal(mid.seal, true);
    assert.equal(jobStatus(mid), "run");
    const over = tickJob(mid, { ...miss, featureOver: true, spun: false });
    assert.equal(jobStatus(over), "fail");
  });

  it("draws PASS and FAIL on the same seven rows", () => {
    const job = blank({ template: "wifipro", kind: "symbol", have: 1, need: 4, limit: 31, spun: 28, goal: "4× RJ45 8+" });
    assert.equal(jobChip(job), "TIKET 1/4 · 3");
    const run = jobLcd(job, "run");
    assert.equal(run.header, "TIKET");
    assert.equal(run.rows[1]?.value, "3 / 31");
    assert.equal(run.rows[4]?.value, "3");
    assert.equal(run.rows[5]?.value, "----");
    const pass = jobLcd({ ...job, have: 4 }, "ok");
    assert.equal(pass.header, "PASS");
    assert.equal(pass.rows[5]?.value, "+90");
    const fail = jobLcd(job, "fail");
    assert.equal(fail.header, "FAIL");
    assert.equal(fail.rows[0]?.value, "----");
    assert.equal(fail.rows[5]?.value, "0.0");
    assert.match(fail.rows[6]?.value ?? "", /50/);
  });

  it("drops a PARKNET ticket when the wallet can no longer enter", () => {
    const live = blank({ template: "plechovky", kind: "tumbles", scope: "live", need: 4, have: 0, limit: 12, spun: 0 });
    assert.equal(jobParknetBroke(live, 0.1, 1, 100), true);
    assert.equal(jobParknetBroke(live, 5, 1, 100), false);
    assert.equal(jobParknetBroke(live, 120, 1, 100), false);
    const buy = blank({ template: "noc", kind: "buy", scope: "live", need: 6, have: 0, limit: 15, spun: 0 });
    assert.equal(jobParknetBroke(buy, 40, 1, 100), true);
    assert.equal(jobParknetBroke(buy, 100, 1, 100), false);
    const trigger = blank({ template: "siet", kind: "live", scope: "base", need: 1, have: 0, limit: 30, spun: 4 });
    assert.equal(jobParknetBroke(trigger, 0.05, 0.2, 20), true);
    assert.equal(jobParknetBroke(trigger, 1, 0.2, 20), false);
    const base = blank({ template: "zber", kind: "wins", scope: "base", need: 4, have: 1, limit: 20, spun: 3 });
    assert.equal(jobParknetBroke(base, 0, 1, 100), false);
  });
});

describe("duel", () => {
  it("hot-seat 10 spins, higher score wins, tie is remíza", () => {
    let d = startDuel({ mode: "spins", a: "A", b: "B", bet: 1 });
    assert.equal(d.need, 10);
    assert.equal(d.turn, 0);
    for (let i = 0; i < 10; i++) d = tickDuel(d, 2);
    assert.equal(d.phase, "swap");
    assert.equal(d.seats[0].score, 20);
    d = confirmSwap(d);
    assert.equal(d.turn, 1);
    assert.equal(d.have, 0);
    for (let i = 0; i < 9; i++) d = tickDuel(d, 1);
    d = tickDuel(d, 1);
    assert.equal(d.phase, "done");
    assert.equal(duelWinner(d), 0);
    let t = startDuel({ mode: "live", a: "A", b: "B", bet: 10 });
    assert.equal(t.need, 1);
    t = tickDuel(t, 50);
    t = confirmSwap(t);
    t = tickDuel(t, 50);
    assert.equal(duelWinner(t), null);
    let o = startDuel({ mode: "spins", a: "A", b: "B", bet: 1, kind: "online", you: 0 });
    for (let i = 0; i < 10; i++) o = tickDuel(o, 3);
    assert.equal(o.phase, "play");
    assert.equal(o.seats[0].have, 10);
    for (let i = 0; i < 10; i++) o = applyPeerTick(o, i + 1, (i + 1) * 2);
    assert.equal(o.phase, "done");
    assert.equal(duelWinner(o), 0);
    assert.equal(duelPot(o), 50);
    assert.equal(duelCreditDelta(o, 0), 50);
    assert.equal(duelCreditDelta(o, 1), 0);
    assert.equal(duelCreditDelta(t, 0), 50);
    assert.equal(duelCreditDelta(t, 1), 50);
    const ahead = tickDuel(startDuel({ mode: "spins", a: "A", b: "B", bet: 1, kind: "online", you: 0, need: 10 }), 5);
    assert.equal(canDuelSpin(ahead), true);
    assert.equal(duelView(ahead).waiting, false);
    assert.equal(duelView(ahead).k, 1);
    assert.equal(duelView(ahead).mine, 5);
    const caught = applyPeerTick(ahead, 1, 2);
    assert.equal(canDuelSpin(caught), true);
    assert.equal(duelView(caught).k, 1);
    assert.equal(duelView(caught).mine, 5);
    let finished = caught;
    for (let i = 0; i < 9; i++) finished = tickDuel(finished, 1);
    assert.equal(canDuelSpin(finished), false);
    assert.equal(duelView(finished).waiting, true);
    assert.equal(finished.phase, "play");
    const folded = forfeitDuel(caught, 0);
    assert.equal(duelCreditDelta(folded, 0), 0);
    assert.equal(duelCreditDelta(folded, 1), duelPot(folded));
  });
});

describe("desk tickets", () => {
  it("keeps ticket money off the machine turnover", () => {
    const day = emptyDesk();
    const spun = bumpLocalDesk(day, 2, 5);
    assert.equal(spun.wagered, 2);
    assert.equal(spun.paid, 5);
    assert.equal(spun.ticketWon, 0);
    assert.equal(spun.ticketLost, 0);
    const profit = ticketProfit(300, 100);
    assert.equal(profit.won, 200);
    assert.equal(profit.lost, 0);
    const fail = ticketProfit(0, 100);
    assert.equal(fail.won, 0);
    assert.equal(fail.lost, 100);
    const won = bumpTicketDesk(spun, profit.won, profit.lost);
    const lost = bumpTicketDesk(won, fail.won, fail.lost);
    assert.equal(lost.wagered, 2);
    assert.equal(lost.paid, 5);
    assert.equal(lost.ticketWon, 200);
    assert.equal(lost.ticketLost, 100);
    const again = bumpLocalDesk(lost, 1, 0);
    assert.equal(again.wagered, 3);
    assert.equal(again.ticketWon, 200);
    assert.equal(again.ticketLost, 100);
  });
});

describe("ULT-32 POT ticket at low bets", () => {
  const mk = () => {
    let s = 11;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 0x100000000;
    };
  };
  const hasPot = (c: JobCard) => c.template === "pot" || c.templateB === "pot";
  it("POT is dealt only from bet 50; below that a normal ticket replaces it", () => {
    assert.equal(POT_MIN_BET, 50);
    assert.equal(potOffered(40), false);
    assert.equal(potOffered(50), true);
    for (const bet of [1, 10, 40]) {
      const rng = mk();
      let cards = 0;
      for (let i = 0; i < 3000; i++) {
        const dealt = dealJobs(rng, 5000, bet);
        assert.equal(dealt.length, 4);
        for (const c of dealt) {
          cards++;
          assert.equal(hasPot(c), false, `POT dealt at bet ${bet}`);
        }
        assert.equal(jobNeedsPot(dealVeducko(rng, 5000, bet, "stred")), false, `Vedúcko POT at bet ${bet}`);
      }
      assert.ok(cards > 0);
    }
  });
  it("from bet 50 POT is dealt and its window grows by 100/bet for 50–99", () => {
    assert.equal(potLowBetScale(50), 2);
    assert.equal(potLowBetScale(80), 1.25);
    assert.equal(potLowBetScale(100), 1);
    assert.equal(potLowBetScale(500), 1);
    for (const bet of [50, 80, 100]) {
      const rng = mk();
      let seen = 0;
      for (let i = 0; i < 3000; i++) {
        for (const c of dealJobs(rng, 5000, bet)) {
          if (!hasPot(c)) continue;
          seen++;
          if (c.templateB) continue;
          const k = Math.max(1, 100 / bet);
          assert.ok(c.limit >= 280 * k - 5 && c.limit <= 850 * k + 5, `bet ${bet} ${c.floor} limit ${c.limit}`);
        }
      }
      assert.ok(seen > 0, `POT dealt at bet ${bet}`);
    }
  });
  it("an unplayed daily POT card is swapped once the bet drops below 50", () => {
    const rng = mk();
    let board = freshDaily(rng, 5000, 100, "2026-12-15");
    for (let i = 0; i < 500 && !board.cards.some(hasPot); i++) board = freshDaily(rng, 5000, 100, "2026-12-15");
    assert.ok(board.cards.some(hasPot));
    assert.equal(dropUnplayablePot(board, 5000, 80, rng), board);
    const fixed = dropUnplayablePot(board, 5000, 10, rng);
    assert.equal(fixed.cards.some(hasPot), false);
    assert.equal(fixed.cards.length, 3);
    board.cards.forEach((c, i) => {
      if (!hasPot(c)) assert.equal(fixed.cards[i], c);
      else assert.equal(fixed.cards[i].floor, c.floor);
    });
  });
});
