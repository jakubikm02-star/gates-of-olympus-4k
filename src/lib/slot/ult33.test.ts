import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dealTemplate,
  dealVeducko,
  dealJobs,
  deadOdds,
  jobDifficulty,
  jobStatus,
  tickJob,
  VEDUCKO_TEMPLATES,
  type JobCard,
  type JobEvent,
  type JobFloor,
} from "./spend.ts";
import { BET_SPIN_DIST, FLOOR_RATE, betMeter, simBet, type BetMode } from "./bet-ticket.ts";
import { fillNick, freshVeducko, veduckoEffect, veduckoLead, veduckoLine, veduckoSpin, veduckoTicket, VEDUCKO_DONE, VEDUCKO_FAIL, VEDUCKO_GIFT, VEDUCKO_IDLE, VEDUCKO_SWAP, type VeduckoClock } from "./veducko.ts";
import { tiketSpinDecide, type TiketSpinInput } from "./tiket-spin.ts";
import { sanitizePlayerSave } from "./player-save.ts";

const lcg = (seed: number) => {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
};
const FLOORS: JobFloor[] = ["lacna", "stred", "draha"];
const PAY_X: Record<JobFloor, [number, number]> = { lacna: [1.55, 1.9], stred: [1.7, 2.05], draha: [1.85, 2.2] };
const E = (o: Partial<JobEvent> = {}): JobEvent => ({
  win: false, dead: true, tumbles: 0, live: false, ticket: null, pdf: false, signal: 0, clusters: 0, orbs: false, ...o,
});

// ---------- fairness ----------

test("MŔTVE SPINY: need is the floor's binomial quantile and the clear rate matches the floor", () => {
  const rng = lcg(7);
  for (const floor of FLOORS) {
    for (let i = 0; i < 60; i++) {
      const c = dealTemplate("mrtve", floor, rng, 5000, 1);
      assert.equal(c.kind, "deads");
      const p = deadOdds(c.need, c.limit);
      assert.ok(p >= FLOOR_RATE[floor] - 1e-9, `${floor} ${c.need}/${c.limit} odds ${p}`);
      // one more dead spin asked would already fall below the floor's rate
      assert.ok(deadOdds(c.need + 1, c.limit) < FLOOR_RATE[floor], "need is the hardest fair ask");
      assert.ok(c.need < c.limit);
    }
    // Monte Carlo on the engine's dead rate agrees with the binomial
    const c = dealTemplate("mrtve", floor, rng, 5000, 1);
    let ok = 0;
    const r = lcg(99);
    const N = 20000;
    for (let t = 0; t < N; t++) {
      let d = 0;
      for (let s = 0; s < c.limit; s++) if (r() < BET_SPIN_DIST.dead) d++;
      if (d >= c.need) ok++;
    }
    assert.ok(Math.abs(ok / N - deadOdds(c.need, c.limit)) < 0.02);
  }
});

test("BURZA: simulated clear rate matches the odds each card is priced on; € return per stake stays in the floor band", () => {
  const rng = lcg(2026);
  const sim = lcg(1215);
  for (const mode of ["tutovka", "poistka", "urok"] as BetMode[]) {
    for (const floor of FLOORS) {
      let ev = 0;
      const cards = 12;
      for (let i = 0; i < cards; i++) {
        const c = dealTemplate(mode, floor, rng, 5000, 1);
        assert.equal(c.kind, "bet");
        assert.ok(c.bet && c.bet.mode === mode);
        const trials = 4000;
        let ok = 0;
        for (let t = 0; t < trials; t++) if (simBet({ mode, n: c.limit, goalX: c.bet!.goalX }, sim)) ok++;
        const rate = ok / trials;
        assert.ok(Math.abs(rate - c.bet!.p) < 0.06, `${mode} ${floor} n=${c.limit} goal=${c.bet!.goalX} sim ${rate.toFixed(3)} vs ${c.bet!.p}`);
        ev += rate * (c.payout / c.stake);
      }
      ev /= cards;
      const [lo, hi] = PAY_X[floor];
      const r = FLOOR_RATE[floor];
      assert.ok(ev > r * lo * 0.8 && ev < r * hi * 1.2, `${mode} ${floor} return/€ ${ev.toFixed(3)} outside ${(r * lo).toFixed(2)}–${(r * hi).toFixed(2)}`);
    }
  }
});

test("difficulty: every dealt card shows 1–5 triangles and drahá is never easier than lacná on average", () => {
  const rng = lcg(5);
  const sum: Record<JobFloor, number> = { lacna: 0, stred: 0, draha: 0 };
  const n: Record<JobFloor, number> = { lacna: 0, stred: 0, draha: 0 };
  for (let i = 0; i < 400; i++) {
    for (const c of dealJobs(rng, 5000, 1)) {
      const d = jobDifficulty(c);
      assert.ok(d >= 1 && d <= 5);
      sum[c.floor] += d;
      n[c.floor] += 1;
    }
  }
  assert.ok(sum.lacna / n.lacna < sum.stred / n.stred);
  assert.ok(sum.stred / n.stred < sum.draha / n.draha);
  assert.equal(jobDifficulty({ floor: "stred" }), 3, "old saves fall back to the floor");
});

// ---------- dead-spin counter ----------

test("MŔTVE SPINY counts every base dead spin (not in a row), skips wins and 4KA TV spins", () => {
  let c: JobCard = { ...dealTemplate("mrtve", "lacna", lcg(1), 5000, 1), need: 3, limit: 10, have: 0, spun: 0 };
  c = tickJob(c, E());
  assert.equal(c.have, 1);
  c = tickJob(c, E({ win: true, dead: false }));
  assert.equal(c.have, 1, "a win does not reset it (unlike SUCHO)");
  assert.equal(c.spun, 2);
  c = tickJob(c, E({ liveSpin: true }));
  assert.equal(c.have, 1, "4KA TV spins do not count");
  assert.equal(c.spun, 2);
  c = tickJob(c, E());
  c = tickJob(c, E());
  assert.equal(c.have, 3);
  assert.equal(jobStatus(c), "ok");
  // hopeless: 3 needed with 2 spins left → fail right away
  let d: JobCard = { ...c, have: 0, spun: 7, limit: 10 };
  d = tickJob(d, E({ win: true, dead: false }));
  assert.equal(jobStatus(d), "fail");
});

// ---------- BURZA meter ----------

const bet = (mode: BetMode, goal: number, limit = 10): JobCard => ({
  ...dealTemplate(mode, "stred", lcg(3), 5000, 1),
  limit,
  spun: 0,
  have: 0,
  need: 1,
  lockBet: 1,
  bet: { mode, goal, goalX: goal, net: 0, low: 0, prev: 0, p: 0.5 },
});

test("BURZA meter: 0 in the middle, needle right when closer to the goal, left when drifting away", () => {
  const m0 = betMeter("tutovka", 0, 5);
  assert.equal(m0.pos, 0);
  assert.ok(m0.mark > 0, "TUTOVKA goal is right of 0");
  const up = betMeter("tutovka", 3, 5, 1);
  assert.ok(up.pos > 0 && up.trend === 1);
  const down = betMeter("tutovka", -2, 5, 1);
  assert.ok(down.pos < 0 && down.trend === -1);
  const p = betMeter("poistka", -4, 10, -1);
  assert.ok(p.mark < 0, "POISTKA limit sits on the left");
  assert.ok(p.pos < 0 && p.pos > p.mark && p.trend === -1);
  const u = betMeter("urok", 1, -5, 0);
  assert.ok(u.mark < 0 && u.pos > 0 && u.trend === 1);
  assert.ok(Math.abs(betMeter("tutovka", 999, 5).pos) <= 1, "clamped to the scale");
});

test("BURZA tick: TUTOVKA pays on touch, POISTKA fails on breach, ÚROK decides at the end and waits for 4KA TV", () => {
  let t = bet("tutovka", 3);
  t = tickJob(t, E({ cash: 0, cost: 1 }));
  assert.equal(t.bet!.net, -1);
  assert.equal(t.bet!.prev, 0);
  t = tickJob(t, E({ win: true, dead: false, cash: 5, cost: 1 }));
  assert.equal(t.bet!.net, 3);
  assert.equal(jobStatus(t), "ok");

  let p = bet("poistka", 2.5, 5);
  p = tickJob(p, E({ cost: 1 }));
  p = tickJob(p, E({ cost: 1 }));
  assert.equal(jobStatus(p), "run");
  p = tickJob(p, E({ cost: 1 }));
  assert.equal(jobStatus(p), "fail", "−3 broke the −2.5 limit");
  let p2 = bet("poistka", 10, 3);
  for (let i = 0; i < 3; i++) p2 = tickJob(p2, E({ cost: 1 }));
  assert.equal(jobStatus(p2), "ok", "survived the window");

  let u = bet("urok", -1, 2);
  u = tickJob(u, E({ cost: 1 }));
  assert.equal(jobStatus(u), "run");
  // last spin triggers 4KA TV: verdict waits for the 4KA TV cash
  u = tickJob(u, E({ cost: 1, live: true }));
  assert.equal(u.seal, true);
  assert.equal(jobStatus(u), "run");
  u = tickJob(u, E({ liveSpin: true, cash: 4, win: true, dead: false }));
  u = tickJob(u, E({ spun: false, featureOver: true, live: true }));
  assert.equal(u.bet!.net, 2);
  assert.equal(jobStatus(u), "ok");
  // a bought 4KA TV is outside the bet
  let b = bet("tutovka", 3);
  b = tickJob(b, E({ bought: true, liveSpin: true, cash: 50 }));
  assert.equal(b.bet!.net, 0);
});

// ---------- Vedúcko ----------

function runClock(seed: number, lenSeed: number, tickets: number, outcomeSeed = 1) {
  const rng = lcg(seed);
  const lens = lcg(lenSeed);
  const out = lcg(outcomeSeed);
  let c: VeduckoClock = freshVeducko(rng);
  const fires: number[] = [];
  const gaps: number[] = [];
  let since = 0;
  let spin = 0;
  let fuseSpins = 0;
  const fuseSeen = new Set<number>();
  for (let t = 0; t < tickets; t++) {
    c = veduckoTicket(c);
    since += 1;
    const len = 2 + Math.floor(lens() * 40); // ticket lengths (short ones too)
    for (let s = 0; s < len; s++) {
      spin++;
      if (c.seen >= c.gap) fuseSpins++;
      const step = veduckoSpin(c, rng, true);
      c = step.clock;
      if (step.fire) {
        fires.push(spin);
        gaps.push(since);
        fuseSeen.add(fuseSpins);
        since = 0;
        fuseSpins = 0;
      }
      // a spin outcome happens here; nothing of it reaches the clock
      void out();
    }
  }
  return { fires, gaps, fuseSeen };
}

test("Vedúcko fires once every 10–20 taken tickets, on a random spin", () => {
  const { gaps, fuseSeen } = runClock(42, 1, 3000);
  assert.ok(gaps.length > 120, `fired ${gaps.length}×`);
  for (const g of gaps) assert.ok(g >= 10 && g <= 21, `gap ${g} tickets`);
  const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  assert.ok(avg > 13 && avg < 18.5, `avg gap ${avg}`);
  assert.ok(fuseSeen.size >= 15, "the firing spin is spread over many offsets");
});

test("Vedúcko is not coupled to tickets, payouts or results: taking tickets never fires and outcomes do not move it", () => {
  let c = freshVeducko(lcg(9));
  for (let i = 0; i < 100; i++) c = veduckoTicket(c);
  assert.equal(c.fuse, null, "tickets alone only arm the clock");
  // Same clock seed and ticket lengths, two different outcome streams → the same firing spins.
  const a = runClock(77, 5, 800, 111);
  const b = runClock(77, 5, 800, 999);
  assert.deepEqual(a.fires, b.fires);
  // The API takes no spin result at all: only the clock, the rng and whether a ticket is running.
  assert.equal(veduckoSpin.length, 3);
  // Not ready (no ticket / duel / 4KA TV): it waits and fires on the first ready spin.
  let w: VeduckoClock = { gap: 10, seen: 10, fuse: 1 };
  let s = veduckoSpin(w, lcg(1), false);
  assert.equal(s.fire, false);
  w = s.clock;
  s = veduckoSpin(w, lcg(1), true);
  assert.equal(s.fire, true);
  assert.equal(s.clock.seen, 0);
  assert.ok(s.clock.gap >= 10 && s.clock.gap <= 20);
});

test("Vedúcko effect and lines: swap or gift (only swap when two already run), many lines, no phone numbers", () => {
  const r = lcg(4);
  let swap = 0;
  for (let i = 0; i < 2000; i++) if (veduckoEffect(r, false) === "swap") swap++;
  assert.ok(swap > 850 && swap < 1150);
  for (let i = 0; i < 50; i++) assert.equal(veduckoEffect(r, true), "swap");
  const lines = [...VEDUCKO_SWAP, ...VEDUCKO_GIFT, ...VEDUCKO_DONE, ...VEDUCKO_FAIL, ...VEDUCKO_IDLE];
  assert.ok(lines.length >= 25 && lines.length <= 40);
  for (const pool of [VEDUCKO_SWAP, VEDUCKO_GIFT, VEDUCKO_DONE, VEDUCKO_FAIL, VEDUCKO_IDLE]) assert.ok(pool.length >= 5);
  assert.equal(new Set(lines).size, lines.length);
  for (const l of lines) {
    assert.doesNotMatch(l, /\d{6,}|\+421|@|\d{3} ?\d{3} ?\d{3}/);
    assert.ok(l.length <= 80, l);
  }
  assert.ok(VEDUCKO_DONE.includes(veduckoLine("done", r)));
  assert.ok(VEDUCKO_FAIL.includes(veduckoLine("fail", r)));
  assert.ok(VEDUCKO_GIFT.includes(veduckoLine("gift", r)));
  let leads = 0;
  for (let i = 0; i < 2000; i++) {
    const l = veduckoLead(r);
    if (l) {
      leads++;
      assert.ok(VEDUCKO_IDLE.includes(l));
    }
  }
  assert.ok(leads > 550 && leads < 850);
});

test("Vedúcko deals only base single tickets and never the one being replaced", () => {
  const rng = lcg(31);
  for (let i = 0; i < 300; i++) {
    const c = dealVeducko(rng, 5000, 1, "stred", ["zber"]);
    assert.ok(VEDUCKO_TEMPLATES.includes(c.template));
    assert.notEqual(c.template, "zber");
    assert.notEqual(c.scope, "live");
    assert.equal(c.kindB, undefined);
  }
});

// ---------- two tickets ----------

const ts = (o: Partial<TiketSpinInput>): TiketSpinInput => ({
  trackedId: "A", activeId: "A", sealed: null, balance: 1000, stake: 1, freeSpin: false, minBet: 0.1, ...o,
});

test("Tiket spin with two tickets stops as soon as either one resolves", () => {
  assert.deepEqual(tiketSpinDecide(ts({ trackedB: "B", activeB: "B" })), { go: true });
  // B won, A still runs
  assert.deepEqual(
    tiketSpinDecide(ts({ trackedB: "B", activeB: null, sealedB: { id: "B", verdict: "ok" } })),
    { go: false, stop: "ticket_won" },
  );
  // A failed, B moved up into the first slot
  assert.deepEqual(
    tiketSpinDecide(ts({ trackedB: "B", activeId: "B", activeB: null, sealed: { id: "A", verdict: "fail" } })),
    { go: false, stop: "ticket_lost" },
  );
  // B is now in slot A (promoted) but A is gone without a seal → still a stop
  assert.equal(tiketSpinDecide(ts({ trackedB: "B", activeId: "B", activeB: null })).go, false);
  // single ticket unchanged
  assert.deepEqual(tiketSpinDecide(ts({})), { go: true });
  assert.equal(tiketSpinDecide(ts({ balance: 1.5 })).go, false);
});

test("both tickets tick on the same event; the save keeps the pair and drops a lone second ticket", () => {
  const a: JobCard = { ...dealTemplate("mrtve", "lacna", lcg(2), 5000, 1), need: 5, limit: 20 };
  const b: JobCard = { ...dealTemplate("zber", "lacna", lcg(3), 5000, 1), need: 5, limit: 20, veducko: "gift" };
  const ev = E();
  const a1 = tickJob(a, ev);
  const b1 = tickJob(b, ev);
  assert.equal(a1.have, 1);
  assert.equal(b1.have, 0);
  assert.equal(a1.spun, 1);
  assert.equal(b1.spun, 1);
  const tut = { ...bet("tutovka", 3), id: "t1" };
  const s = sanitizePlayerSave({ job: a1, job2: { ...tut, veducko: "gift" } });
  assert.equal(s.job?.id, a1.id);
  assert.equal(s.job2?.kind, "bet");
  assert.equal(s.job2?.bet?.mode, "tutovka");
  assert.equal(s.job2?.veducko, "gift");
  const lone = sanitizePlayerSave({ job: null, job2: b1 });
  assert.equal(lone.job2, null);
});

test("Vedúcko fills the board nick into his lines and drops it cleanly without one", () => {
  const all = [...VEDUCKO_SWAP, ...VEDUCKO_GIFT, ...VEDUCKO_DONE, ...VEDUCKO_FAIL, ...VEDUCKO_IDLE];
  assert.ok(all.filter((l) => l.includes("{nick}")).length >= 3);
  for (const l of all) assert.doesNotMatch(l, /matko/i);
  assert.equal(fillNick("ahoj {nick}, ako to ide?", "Daňovník"), "ahoj Daňovník, ako to ide?");
  assert.equal(fillNick("{nick}, jazdíte tak rýchlo? 😂", "  Kráľ   Parkoviska "), "Kráľ Parkoviska, jazdíte tak rýchlo? 😂");
  assert.equal(fillNick("ahoj {nick}, ako to ide?", ""), "ahoj, ako to ide?");
  assert.equal(fillNick("{nick}, nechaj to, toto je teraz dôležitejšie.", null), "Nechaj to, toto je teraz dôležitejšie.");
  assert.equal(fillNick("{nick}, jazdíte tak rýchlo? 😂", "   "), "Jazdíte tak rýchlo? 😂");
  assert.equal(fillNick("ok super 👍", "Daňovník"), "ok super 👍");
  for (const l of all) {
    for (const nick of [undefined, "", "Daňovník"]) {
      const out = fillNick(l, nick);
      assert.doesNotMatch(out, /\{nick\}|undefined|null|^[,\s]|\s,|,,/);
      assert.ok(out.length > 0);
    }
  }
});

test("BURZA meter: target mark stays fixed when net runs far off to either side", () => {
  const baseMark = betMeter("tutovka", 0, 10).mark;
  for (const net of [-999, -50, -10, 0, 5, 10, 50, 999]) {
    const m = betMeter("tutovka", net, 10);
    assert.equal(m.mark, baseMark, `tutovka mark moved at net=${net}`);
    assert.ok(m.pos >= -1 && m.pos <= 1);
  }
  const pMark = betMeter("poistka", 0, 10).mark;
  for (const net of [-500, -25, -5, 0, 10, 500]) {
    const m = betMeter("poistka", net, 10);
    assert.equal(m.mark, pMark, `poistka mark moved at net=${net}`);
  }
});

test("Vedúcko: no Malčik remains and fillNick substitutes user name or drops cleanly", () => {
  const all = [...VEDUCKO_SWAP, ...VEDUCKO_GIFT, ...VEDUCKO_DONE, ...VEDUCKO_FAIL, ...VEDUCKO_IDLE];
  assert.ok(!all.some((l) => /malčik/i.test(l)), "Malčik must be removed");
  assert.equal(fillNick("kde si, {nick}? 🤣", "Martin"), "kde si, Martin? 🤣");
  assert.equal(fillNick("kde si, {nick}? 🤣", ""), "kde si? 🤣");
  assert.equal(fillNick("kde si, {nick}? 🤣", null), "kde si? 🤣");
});
