import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRng } from "./engine.ts";
import { BONUS_MODES, BONUS_MODE_RESULT, drawBonusMode, sanitizePendingBonus, seededMode } from "./bonus-mode.ts";
import { hasKontraDrop } from "./deck.ts";
import {
  formatCompletedJoke,
  HUMOR_STYLES,
  ZVRATENE_BLACK_CARDS,
  ZVRATENE_JUDGES,
  ZVRATENE_WHITE_CARDS,
} from "./zvratene-cards.ts";
import {
  dealZvrateneShow,
  playZvratene,
  resolveZvrateneShow,
  ZVRATENE_CAP_X,
  ZVRATENE_HAND_SIZE,
  ZVRATENE_ROUNDS,
  evaluateCodeBreakerGuess,
  encodeZvratenePick,
  decodeZvratenePick,
  zvrateneSecretCode,
} from "./zvratene-bonus.ts";
import { dealFeature, featureGoal, tickJob, type JobCard } from "./spend.ts";
import { kindFromHow, pickHow } from "./win-label.ts";

describe("Zvrátené karty: cards & deck integrity", () => {
  it("has curated Slovak black cards (both _____ blanks and questions) and balanced white cards across all 4 humor styles", () => {
    assert.ok(ZVRATENE_BLACK_CARDS.length >= 40, "at least 40 black cards");
    assert.ok(ZVRATENE_WHITE_CARDS.length >= 80, "at least 80 white cards");

    const blanks = ZVRATENE_BLACK_CARDS.filter((c) => c.text.includes("_____"));
    const questions = ZVRATENE_BLACK_CARDS.filter((c) => !c.text.includes("_____"));
    assert.ok(blanks.length >= 20, "has fill-in-the-blank black cards");
    assert.ok(questions.length >= 15, "has question black cards");

    for (const style of HUMOR_STYLES) {
      const count = ZVRATENE_WHITE_CARDS.filter((c) => c.style === style).length;
      assert.ok(count >= 20, "style " + style + " has at least 20 white cards (got " + count + ")");
    }

    assert.equal(ZVRATENE_JUDGES.length, 3);
    assert.deepEqual(
      ZVRATENE_JUDGES.map((j) => j.id),
      ["pato", "marcipan", "lekarnik"],
    );
  });

  it("formatCompletedJoke slots white card text into _____ blank or displays beneath question card", () => {
    const blankCard = ZVRATENE_BLACK_CARDS.find((c) => c.kind === "blank")!;
    const questionCard = ZVRATENE_BLACK_CARDS.find((c) => c.kind === "question")!;
    const white = ZVRATENE_WHITE_CARDS[0];

    const fBlank = formatCompletedJoke(blankCard, white);
    assert.equal(fBlank.isBlank, true);
    assert.ok(!fBlank.before.includes("_____"));
    assert.ok(!fBlank.after.includes("_____"));
    assert.ok(fBlank.inserted.length > 0);
    assert.ok(!fBlank.inserted.endsWith("."));

    const fQ = formatCompletedJoke(questionCard, white);
    assert.equal(fQ.isBlank, false);
    assert.equal(fQ.before, questionCard.text);
    assert.equal(fQ.inserted, white.text);
  });
});

describe("Zvrátené karty: pure engine & uncapped win math", () => {
  it("deals 3 unique black cards, 4 unique white cards per round, and 1-2 mood matches per round", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const show = dealZvrateneShow(createRng(seed));
      assert.equal(show.rounds.length, ZVRATENE_ROUNDS);

      const blackIds = new Set(show.rounds.map((r) => r.black.id));
      assert.equal(blackIds.size, ZVRATENE_ROUNDS, "black cards are unique across rounds");

      const allWhiteIds = new Set<string>();
      for (const r of show.rounds) {
        assert.equal(r.hand.length, ZVRATENE_HAND_SIZE);
        const matches = r.hand.filter((o) => o.matchesMood).length;
        assert.ok(matches >= 1 && matches <= 2, "round has 1-2 mood matches (got " + matches + ")");
        for (const o of r.hand) {
          allWhiteIds.add(o.card.id);
          assert.equal(o.votes.length, 3);
          assert.equal(o.reactions.length, 3);
          assert.ok(o.multX > 0);
        }
      }
      assert.equal(allWhiteIds.size, ZVRATENE_ROUNDS * ZVRATENE_HAND_SIZE, "all 12 white cards unique");
    }
  });

  it("has ZERO artificial win cap and triggers Golden Buzzer + guaranteed Predpis on 3/3 mood hits", () => {
    assert.equal(ZVRATENE_CAP_X, Infinity);

    const show = dealZvrateneShow(createRng(777), { gold: false });
    const perfectPicks = show.rounds.map((r) => r.hand.findIndex((o) => o.matchesMood));
    const outcome = resolveZvrateneShow(show, perfectPicks);

    assert.equal(outcome.moodHits, 3);
    assert.equal(outcome.hits, 3);
    assert.equal(outcome.goldenBuzzer, true);
    assert.ok(outcome.buzzerBonusX >= 15, "Golden Buzzer adds >= 15x bonus");
    assert.ok(outcome.totalX > outcome.buzzerBonusX, "totalX equals sum of rounds + buzzerBonusX");
    assert.equal(outcome.kontraDrops.tokens, 1, "3/3 guarantees a Predpis token");
    assert.ok(hasKontraDrop(outcome.kontraDrops));
  });

  it("gold mode boosts multipliers and guarantees contraband on 2/3+ mood hits", () => {
    const regShow = dealZvrateneShow(createRng(12345), { gold: false });
    const goldShow = dealZvrateneShow(createRng(12345), { gold: true });

    const regPicks = regShow.rounds.map((r) => r.hand.findIndex((o) => o.matchesMood));
    const goldPicks = goldShow.rounds.map((r) => r.hand.findIndex((o) => o.matchesMood));

    const regOut = resolveZvrateneShow(regShow, regPicks);
    const goldOut = resolveZvrateneShow(goldShow, goldPicks);
    assert.ok(goldOut.totalX > regOut.totalX, "gold mode pays more than regular");
    assert.equal(goldOut.kontraDrops.tokens, 1);

    const twoOfThreePicks = goldShow.rounds.map((r, i) =>
      i < 2 ? r.hand.findIndex((o) => o.matchesMood) : r.hand.findIndex((o) => !o.matchesMood),
    );
    const twoOut = resolveZvrateneShow(goldShow, twoOfThreePicks);
    assert.equal(twoOut.moodHits, 2);
    assert.equal(twoOut.goldenBuzzer, false);
    assert.ok(hasKontraDrop(twoOut.kontraDrops), "gold mode 2/3 guarantees contraband");
  });

  it("is deterministic for identical seed and picks", () => {
    const a = playZvratene(createRng(999), { picks: [0, 2, 1] });
    const b = playZvratene(createRng(999), { picks: [0, 2, 1] });
    assert.deepEqual(a.outcome, b.outcome);
  });
});

describe("Zvrátené karty: Cashback rotation, win-label & 4 meaningful tickets", () => {
  it("is registered as the 4th Cashback mode with seeded persistence and win-label support", () => {
    assert.deepEqual(
      BONUS_MODES.map((m) => m.id),
      ["kontrola", "zbox", "koleso", "zvratene"],
    );
    assert.equal(seededMode("zvratene"), true);
    assert.ok(BONUS_MODE_RESULT.zvratene.includes("ZVRÁTENÉ"));
    assert.deepEqual(kindFromHow(pickHow("zvratene", false)), { kind: "zvratene", gold: false });
    assert.deepEqual(kindFromHow(pickHow("zvratene", true)), { kind: "zvratene", gold: true });

    const pend = sanitizePendingBonus({ mode: "zvratene", bet: 2, mod: null, modLeft: 0, at: 5, seed: 42, zpicks: [1, 3] });
    assert.deepEqual(pend, { mode: "zvratene", bet: 2, mod: null, modLeft: 0, at: 5, seed: 42, zpicks: [1, 3] });

    const seen = new Set<string>();
    const rng = createRng(101);
    for (let i = 0; i < 60; i++) seen.add(drawBonusMode(rng));
    assert.ok(seen.has("zvratene"));
  });

  it("all 4 Zvrátené karty tickets progress and complete accurately", () => {
    const rng = createRng(55);

    const t1: JobCard = dealFeature("ciernyStol", "stred", rng, 100, 1);
    assert.ok(featureGoal("ciernyStol", t1.need).includes("Zvrátené karty"));
    const t1Other = tickJob(t1, { spun: false, win: 0, bonus: { mode: "koleso", x: 10, safes: 3, cleared: true, canSum: 0, rounds: 3 } });
    assert.equal(t1Other.have, 0);
    const t1Done = tickJob(t1, { spun: false, win: 0, bonus: { mode: "zvratene", x: 6, safes: 1, cleared: false, canSum: 0, rounds: 1 } });
    assert.equal(t1Done.have, t1.need);

    const t2: JobCard = dealFeature("porotaVsoku", "stred", rng, 100, 1);
    const t2Miss = tickJob(t2, { spun: false, win: 0, bonus: { mode: "zvratene", x: 4, safes: 1, cleared: false, canSum: 0, rounds: 1 } });
    assert.equal(t2Miss.have, 1);
    const t2Hit = tickJob(t2Miss, { spun: false, win: 0, bonus: { mode: "zvratene", x: 25, safes: 3, cleared: true, canSum: 0, rounds: 3 } });
    assert.equal(t2Hit.have, t2.need);

    const t3: JobCard = dealFeature("bezCenzury", "stred", rng, 100, 1);
    const t3Low = tickJob(t3, { spun: false, win: 0, bonus: { mode: "zvratene", x: 4.5, safes: 1, cleared: false, canSum: 0, rounds: 1 } });
    assert.equal(t3Low.have, 4);
    const t3Done = tickJob(t3Low, { spun: false, win: 0, bonus: { mode: "zvratene", x: 32.4, safes: 3, cleared: true, canSum: 0, rounds: 3 } });
    assert.equal(t3Done.have, t3.need);

    const t4: JobCard = dealFeature("zvratenyKomediant", "stred", rng, 100, 1);
    assert.equal(t4.need, 6);
    const t4Run1 = tickJob(t4, { spun: false, win: 0, bonus: { mode: "zvratene", x: 8, safes: 2, cleared: false, canSum: 0, rounds: 3 } });
    assert.equal(t4Run1.have, 3);
    const t4Run2 = tickJob(t4Run1, { spun: false, win: 0, bonus: { mode: "zvratene", x: 9, safes: 2, cleared: false, canSum: 0, rounds: 3 } });
    assert.equal(t4Run2.have, 6);
  });
});

describe("Zvrátené karty: Code Breaker (Mastermind)", () => {
  it("all 4 exact", () => assert.deepEqual(evaluateCodeBreakerGuess([1, 2, 3, 0], [1, 2, 3, 0]), { exact: 4, partial: 0, miss: 0 }));
  it("no matches", () => assert.deepEqual(evaluateCodeBreakerGuess([0, 0, 1, 1], [2, 3, 2, 3]), { exact: 0, partial: 0, miss: 4 }));
  it("partials only", () => assert.deepEqual(evaluateCodeBreakerGuess([0, 1, 2, 3], [3, 2, 1, 0]), { exact: 0, partial: 4, miss: 0 }));
  it("duplicates in guess are not double counted", () => {
    assert.deepEqual(evaluateCodeBreakerGuess([0, 1, 2, 3], [0, 0, 0, 0]), { exact: 1, partial: 0, miss: 3 });
    assert.deepEqual(evaluateCodeBreakerGuess([1, 0, 2, 3], [0, 0, 0, 2]), { exact: 1, partial: 1, miss: 2 });
  });
  it("duplicates in secret are not double counted", () => {
    assert.deepEqual(evaluateCodeBreakerGuess([0, 0, 1, 1], [1, 2, 0, 3]), { exact: 0, partial: 2, miss: 2 });
    assert.deepEqual(evaluateCodeBreakerGuess([0, 0, 1, 1], [0, 1, 1, 0]), { exact: 2, partial: 2, miss: 0 });
  });
  it("pick encoding round-trips and legacy picks have no guess", () => {
    const g = ["politika", "cierny", "drzost", "absurd"] as const;
    for (let c = 0; c < 4; c++) assert.deepEqual(decodeZvratenePick(encodeZvratenePick(c, [...g])), { cardIdx: c, guess: [...g] });
    assert.deepEqual(decodeZvratenePick(2), { cardIdx: 2, guess: null });
  });
  it("cracking the code triggers the golden buzzer and pays code X", () => {
    const show = dealZvrateneShow(createRng(77));
    const code = zvrateneSecretCode(show);
    const o = resolveZvrateneShow(show, [encodeZvratenePick(0, code), 0, 0]);
    assert.equal(o.cracked, true);
    assert.equal(o.goldenBuzzer, true);
    assert.ok(o.rounds[0].codeX > 0);
    assert.equal(resolveZvrateneShow(show, [0, 0, 0]).rounds[0].codeX, 0);
  });
});
