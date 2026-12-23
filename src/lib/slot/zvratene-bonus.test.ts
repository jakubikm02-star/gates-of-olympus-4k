import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRng } from "./engine.ts";
import { BONUS_MODES, BONUS_MODE_RESULT, drawBonusMode, sanitizePendingBonus, seededMode } from "./bonus-mode.ts";
import { hasKontraDrop } from "./deck.ts";
import {
  blackCardPickCount,
  formatCompletedJoke,
  formatCompletedJokeParts,
  isSentenceAnswerSlot,
  selectSentenceSlotCards,
  HUMOR_STYLE_META,
  HUMOR_STYLES,
  ZVRATENE_BLACK_CARDS,
  ZVRATENE_JUDGES,
  ZVRATENE_WHITE_CARDS,
} from "./zvratene-cards.ts";
import {
  CODE_LEN,
  computeRoundSlotAssignments,
  computeStackState,
  dealZvrateneShow,
  decodeZvratenePick,
  encodeZvratenePick,
  evaluateCodeBreakerGuess,
  evaluateFinalRoundMatches,
  FINAL_CODE_PAY_X,
  PATO_POWER_BY_EXACT,
  pickUnrevealedHintSlot,
  playZvratene,
  resolveZvrateneShow,
  ZVRATENE_CAP_X,
  ZVRATENE_CLUE_ROUNDS,
  ZVRATENE_HAND_SIZE,
  ZVRATENE_ROUNDS,
  ZVRATENE_STACK_DEPTH,
  zvrateneHintCost,
  zvrateneSecretCode,
} from "./zvratene-bonus.ts";
import { dealFeature, featureGoal, tickJob, type JobCard } from "./spend.ts";
import { kindFromHow, pickHow } from "./win-label.ts";

describe("Zvrátené karty: cards, arrows & 2× answers integrity", () => {
  it("has curated Slovak black cards, balanced white cards and 4 arrows (← → ↑ ↓)", () => {
    assert.ok(ZVRATENE_BLACK_CARDS.length >= 40, "at least 40 black cards");
    assert.ok(ZVRATENE_WHITE_CARDS.length >= 80, "at least 80 white cards");

    const blanks = ZVRATENE_BLACK_CARDS.filter((c) => c.kind === "blank");
    const questions = ZVRATENE_BLACK_CARDS.filter((c) => c.kind === "question");
    assert.ok(blanks.length >= 20, "has fill-in-the-blank black cards");
    assert.ok(questions.length >= 15, "has question black cards");

    const arrows = new Set(HUMOR_STYLES.map((st) => HUMOR_STYLE_META[st].arrow));
    assert.deepEqual(arrows, new Set(["←", "→", "↑", "↓"]));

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

  it("supports 1×, 2× and 3× answers on black cards (both _____ blanks and pick:2 questions)", () => {
    const singleBlank = ZVRATENE_BLACK_CARDS.find((c) => c.kind === "blank" && c.pick === 1)!;
    const doubleBlank = ZVRATENE_BLACK_CARDS.find((c) => c.kind === "blank" && c.pick === 2)!;
    const doubleQuestion = ZVRATENE_BLACK_CARDS.find((c) => c.kind === "question" && c.pick === 2)!;
    const w1 = ZVRATENE_WHITE_CARDS[0];
    const w2 = ZVRATENE_WHITE_CARDS[1];

    assert.equal(blackCardPickCount(singleBlank), 1);
    assert.equal(blackCardPickCount(doubleBlank), 2);
    assert.equal(blackCardPickCount(doubleQuestion), 2);
    // Cross-checks _____ count even if pick metadata were missing
    assert.equal(blackCardPickCount({ text: "Prvý _____ a druhý _____.", pick: 1 }), 2);

    // 2× blank card fills BOTH blanks with 2 distinct white cards
    const f2 = formatCompletedJokeParts(doubleBlank, [w1, w2]);
    assert.equal(f2.isBlank, true);
    assert.equal(f2.requiredAnswers, 2);
    const ansSegs = f2.segments.filter((s) => s.kind === "answer");
    assert.equal(ansSegs.length, 2);
    assert.notEqual(ansSegs[0].text, ansSegs[1].text);
    assert.equal(f2.segments.filter((s) => s.kind === "blank").length, 0);

    // Partial live fill: 1st card filled, 2nd still placeholder
    const f2Partial = formatCompletedJokeParts(doubleBlank, [w1, null]);
    assert.equal(f2Partial.segments.filter((s) => s.kind === "answer").length, 1);
    assert.equal(f2Partial.segments.filter((s) => s.kind === "blank").length, 1);

    // 2× question card holds both answers separately
    const fQ2 = formatCompletedJokeParts(doubleQuestion, [w1, w2]);
    assert.equal(fQ2.isBlank, false);
    assert.equal(fQ2.requiredAnswers, 2);
    assert.deepEqual(fQ2.answers, [w1.text, w2.text]);

    // Legacy single-card helper still works
    const fSingle = formatCompletedJoke(singleBlank, w1);
    assert.equal(fSingle.isBlank, true);
    assert.ok(fSingle.inserted.length > 0);
  });
});

describe("Zvrátené karty: 16-card 4-stack pool & 4-round Code Breaker engine", () => {
  it("deals 4 unique black cards (3 clue + 1 Final) and 16 unique white cards across 4 arrow stacks", () => {
    assert.equal(ZVRATENE_CLUE_ROUNDS, 3);
    assert.equal(ZVRATENE_ROUNDS, 4);
    assert.equal(ZVRATENE_STACK_DEPTH, 4);

    for (let seed = 1; seed <= 25; seed++) {
      const show = dealZvrateneShow(createRng(seed));
      assert.equal(show.rounds.length, 4);
      assert.equal(show.rounds[0].isFinal, false);
      assert.equal(show.rounds[1].isFinal, false);
      assert.equal(show.rounds[2].isFinal, false);
      assert.equal(show.rounds[3].isFinal, true);

      const blackIds = new Set(show.rounds.map((r) => r.black.id));
      assert.equal(blackIds.size, 4, "4 unique black cards");

      const allWhiteIds = new Set<string>();
      for (const st of HUMOR_STYLES) {
        assert.equal(show.stacks[st].length, 4, "4 cards in stack " + st);
        for (const c of show.stacks[st]) {
          assert.equal(c.style, st);
          allWhiteIds.add(c.id);
        }
      }
      assert.equal(allWhiteIds.size, 16, "all 16 stack cards unique");
    }
  });

  it("4-stack rotation sends played cards to the bottom and supports repeated arrows like ← ← ← ←", () => {
    const show = dealZvrateneShow(createRng(42));
    const allLeft = ["cierny", "cierny", "cierny", "cierny"] as const;
    const st1 = computeStackState(show.stacks, [allLeft], ["cierny", null, null, null]);
    // 4 distinct cards were played in round 1
    assert.equal(new Set(st1.pastCards[0].map((c) => c.id)).size, 4);
    // After 4 plays, stack wrapped around to index 0, so draft slot 0 plays stacks.cierny[0]
    assert.equal(st1.draftCards[0]?.id, show.stacks.cierny[0].id);
    // And top of stack is now stacks.cierny[1]
    assert.equal(st1.topCards.cierny.card.id, show.stacks.cierny[1].id);
  });

  it("rounds 1–3 give only ✓/◯ clues with ZERO codeX payout and 4× ✓ in K1–K3 does NOT end or crack the show", () => {
    const show = dealZvrateneShow(createRng(777), { gold: false });
    const code = zvrateneSecretCode(show);
    const exactPick = encodeZvratenePick(code);

    // Even if player nails 4/4 in K1, K2, K3, show is NOT cracked until Round 4!
    const after3 = resolveZvrateneShow(show, [exactPick, exactPick, exactPick]);
    assert.equal(after3.rounds.length, 3);
    for (const rr of after3.rounds) {
      assert.equal(rr.isFinal, false);
      assert.equal(rr.feedback.exact, 4);
      assert.equal(rr.feedback.partial, 0);
      assert.equal(rr.finalMatches, null);
      assert.equal(rr.codeX, 0, "no partial code payout in clue rounds 1–3");
    }
    assert.equal(after3.cracked, false);
    assert.equal(after3.goldenBuzzer, false);
    assert.equal(after3.buzzerBonusX, 0);
  });

  it("mandatory 4th FINÁLNE KOLO reveals ✓/✕ per position, crushes PAŤO −90% on 4/4, and triggers ZLATÝ BZUČIAK", () => {
    assert.equal(ZVRATENE_CAP_X, Infinity);
    const show = dealZvrateneShow(createRng(777), { gold: false });
    const code = zvrateneSecretCode(show);
    const exactPick = encodeZvratenePick(code);
    const wrongCode = code.map((st) => HUMOR_STYLES[(HUMOR_STYLES.indexOf(st) + 1) % 4]);
    const wrongPick = encodeZvratenePick(wrongCode);

    // 4/4 in Final Round
    const win = resolveZvrateneShow(show, [wrongPick, wrongPick, wrongPick, exactPick]);
    assert.equal(win.rounds.length, 4);
    assert.equal(win.finalExact, 4);
    assert.deepEqual(win.finalMatches, [true, true, true, true]);
    assert.equal(win.patoPowerPct, 10);
    assert.equal(win.patoDeltaPct, -90);
    assert.equal(win.cracked, true);
    assert.equal(win.goldenBuzzer, true);
    assert.equal(win.rounds[3].codeX, FINAL_CODE_PAY_X[4]);
    assert.ok(win.buzzerBonusX >= 15);
    assert.equal(win.kontraDrops.tokens, 1, "4/4 Final Round guarantees Predpis");
    assert.ok(hasKontraDrop(win.kontraDrops));

    // 0/4 in Final Round boosts PAŤO (+50%, power 150%) and pays 0 codeX
    const miss = resolveZvrateneShow(show, [exactPick, exactPick, exactPick, wrongPick]);
    assert.equal(miss.finalExact, 0);
    assert.deepEqual(miss.finalMatches, [false, false, false, false]);
    assert.equal(miss.patoPowerPct, PATO_POWER_BY_EXACT[0]);
    assert.equal(miss.patoDeltaPct, 50);
    assert.equal(miss.cracked, false);
    assert.equal(miss.goldenBuzzer, false);
    assert.equal(miss.rounds[3].codeX, 0);

    // 2/4 in Final Round scales codeX & PAŤO power smoothly
    const halfCode = [code[0], code[1], wrongCode[2], wrongCode[3]];
    const half = resolveZvrateneShow(show, [wrongPick, wrongPick, wrongPick, encodeZvratenePick(halfCode)]);
    assert.equal(half.finalExact, 2);
    assert.deepEqual(half.finalMatches, [true, true, false, false]);
    assert.equal(half.patoPowerPct, PATO_POWER_BY_EXACT[2]);
    assert.equal(half.rounds[3].codeX, FINAL_CODE_PAY_X[2]);
    assert.equal(half.cracked, false);
  });

  it("gold mode boosts Final Round payout and multipliers, and is deterministic", () => {
    const regShow = dealZvrateneShow(createRng(12345), { gold: false });
    const goldShow = dealZvrateneShow(createRng(12345), { gold: true });
    const code = zvrateneSecretCode(regShow);
    const p = [0, 1, 2, encodeZvratenePick(code)];

    const regOut = resolveZvrateneShow(regShow, p);
    const goldOut = resolveZvrateneShow(goldShow, p);
    assert.ok(goldOut.totalX > regOut.totalX);
    assert.equal(goldOut.kontraDrops.tokens, 1);

    const a = playZvratene(createRng(999), { picks: [0, 12, 44, 255] });
    const b = playZvratene(createRng(999), { picks: [0, 12, 44, 255] });
    assert.deepEqual(a.outcome, b.outcome);
  });
});

describe("Zvrátené karty: Code Breaker helpers & ? Nápoveda", () => {
  it("evaluateCodeBreakerGuess handles exact, partial, and duplicates without double counting", () => {
    assert.deepEqual(evaluateCodeBreakerGuess([1, 2, 3, 0], [1, 2, 3, 0]), { exact: 4, partial: 0, miss: 0 });
    assert.deepEqual(evaluateCodeBreakerGuess([0, 0, 1, 1], [2, 3, 2, 3]), { exact: 0, partial: 0, miss: 4 });
    assert.deepEqual(evaluateCodeBreakerGuess([0, 1, 2, 3], [3, 2, 1, 0]), { exact: 0, partial: 4, miss: 0 });
    assert.deepEqual(evaluateCodeBreakerGuess([0, 1, 2, 3], [0, 0, 0, 0]), { exact: 1, partial: 0, miss: 3 });
    assert.deepEqual(evaluateCodeBreakerGuess([0, 0, 1, 1], [0, 1, 1, 0]), { exact: 2, partial: 2, miss: 0 });
  });

  it("evaluateFinalRoundMatches evaluates each of the 4 positions independently", () => {
    assert.deepEqual(
      evaluateFinalRoundMatches(["cierny", "cierny", "politika", "absurd"], ["cierny", "absurd", "politika", "drzost"]),
      [true, false, true, false],
    );
  });

  it("encodeZvratenePick / decodeZvratenePick round-trip all 256 4-arrow codes", () => {
    for (let v = 0; v < 256; v++) {
      const g = decodeZvratenePick(v);
      assert.equal(g.length, CODE_LEN);
      assert.equal(encodeZvratenePick(g), v);
    }
  });

  it("? Nápoveda picks only unrevealed slots and scales cost with bet", () => {
    const rng = createRng(13);
    const rev = [false, false, false, false];
    const picked = new Set<number>();
    for (let i = 0; i < 4; i++) {
      const s = pickUnrevealedHintSlot(rev, rng);
      assert.notEqual(s, null);
      assert.equal(rev[s!], false);
      rev[s!] = true;
      picked.add(s!);
    }
    assert.equal(picked.size, 4);
    assert.equal(pickUnrevealedHintSlot(rev, rng), null);

    assert.equal(zvrateneHintCost(0.2), 0.5);
    assert.equal(zvrateneHintCost(1), 0.5);
    assert.equal(zvrateneHintCost(2), 1);
    assert.equal(zvrateneHintCost(10), 5);
  });
});

describe("Zvrátené karty: Cashback rotation, persistence (4 rounds) & tickets", () => {
  it("is registered as the 4th Cashback mode with 4-round zpicks persistence", () => {
    assert.deepEqual(
      BONUS_MODES.map((m) => m.id),
      ["kontrola", "zbox", "koleso", "zvratene"],
    );
    assert.equal(seededMode("zvratene"), true);
    assert.ok(BONUS_MODE_RESULT.zvratene.includes("ZVRÁTENÉ"));
    assert.deepEqual(kindFromHow(pickHow("zvratene", false)), { kind: "zvratene", gold: false });
    assert.deepEqual(kindFromHow(pickHow("zvratene", true)), { kind: "zvratene", gold: true });

    const pend = sanitizePendingBonus({ mode: "zvratene", bet: 2, mod: null, modLeft: 0, at: 5, seed: 42, zpicks: [1, 3, 25, 255] });
    assert.deepEqual(pend, { mode: "zvratene", bet: 2, mod: null, modLeft: 0, at: 5, seed: 42, zpicks: [1, 3, 25, 255] });

    const seen = new Set<string>();
    const rng = createRng(101);
    for (let i = 0; i < 60; i++) seen.add(drawBonusMode(rng));
    assert.ok(seen.has("zvratene"));
  });

  it("all 4 Zvrátené karty tickets progress and complete accurately", () => {
    const rng = createRng(55);

    const t1: JobCard = dealFeature("ciernyStol", "stred", rng, 100, 1);
    assert.ok(featureGoal("ciernyStol", t1.need).includes("Zvrátené karty"));
    const t1Done = tickJob(t1, { spun: false, win: 0, bonus: { mode: "zvratene", x: 6, safes: 1, cleared: false, canSum: 0, rounds: 1 } });
    assert.equal(t1Done.have, t1.need);

    const t2: JobCard = dealFeature("porotaVsoku", "stred", rng, 100, 1);
    const t2Hit = tickJob(t2, { spun: false, win: 0, bonus: { mode: "zvratene", x: 25, safes: 3, cleared: true, canSum: 0, rounds: 3 } });
    assert.equal(t2Hit.have, t2.need);

    const t3: JobCard = dealFeature("bezCenzury", "stred", rng, 100, 1);
    const t3Done = tickJob(t3, { spun: false, win: 0, bonus: { mode: "zvratene", x: 32.4, safes: 3, cleared: true, canSum: 0, rounds: 3 } });
    assert.equal(t3Done.have, t3.need);

    const t4: JobCard = dealFeature("zvratenyKomediant", "stred", rng, 100, 1);
    const t4Run1 = tickJob(t4, { spun: false, win: 0, bonus: { mode: "zvratene", x: 8, safes: 2, cleared: false, canSum: 0, rounds: 3 } });
    const t4Run2 = tickJob(t4Run1, { spun: false, win: 0, bonus: { mode: "zvratene", x: 9, safes: 2, cleared: false, canSum: 0, rounds: 3 } });
    assert.equal(t4Run2.have, 6);
  });
});

describe("Zvrátené karty: strict slot-only sentence filling (no extra cards leaked into sentences)", () => {
  it("restricts sentence filling strictly to black card slots (1, 2, or 3) even when 4 Code Breaker cards are played", () => {
    const singleBlank = ZVRATENE_BLACK_CARDS.find((c) => c.kind === "blank" && c.pick === 1)!;
    const doubleBlank = ZVRATENE_BLACK_CARDS.find((c) => c.kind === "blank" && c.pick === 2)!;
    const tripleBlank = ZVRATENE_BLACK_CARDS.find((c) => c.kind === "blank" && c.pick === 3)!;
    const fourWhites = ZVRATENE_WHITE_CARDS.slice(0, 4);

    // Even if pick metadata were corrupted to 4 on a 1-blank card, actual blank count (1) governs
    assert.equal(blackCardPickCount({ text: "Jedna medzera _____.", pick: 4 }), 1);

    // isSentenceAnswerSlot strictly allows only 0..pickCount-1
    assert.equal(isSentenceAnswerSlot(singleBlank, 0), true);
    assert.equal(isSentenceAnswerSlot(singleBlank, 1), false);
    assert.equal(isSentenceAnswerSlot(singleBlank, 2), false);
    assert.equal(isSentenceAnswerSlot(singleBlank, 3), false);
    assert.equal(isSentenceAnswerSlot(singleBlank, -1), false);

    assert.equal(isSentenceAnswerSlot(doubleBlank, 0), true);
    assert.equal(isSentenceAnswerSlot(doubleBlank, 1), true);
    assert.equal(isSentenceAnswerSlot(doubleBlank, 2), false);
    assert.equal(isSentenceAnswerSlot(doubleBlank, 3), false);

    // selectSentenceSlotCards drops all non-sentence Code Breaker slots
    assert.deepEqual(
      selectSentenceSlotCards(singleBlank, fourWhites).map((c) => c?.id),
      [fourWhites[0].id],
    );
    assert.deepEqual(
      selectSentenceSlotCards(doubleBlank, fourWhites).map((c) => c?.id),
      [fourWhites[0].id, fourWhites[1].id],
    );
    assert.deepEqual(
      selectSentenceSlotCards(tripleBlank, fourWhites).map((c) => c?.id),
      [fourWhites[0].id, fourWhites[1].id, fourWhites[2].id],
    );

    // formatCompletedJokeParts NEVER leaks 4th (or 2nd/3rd on 1-blank) card into segments or answers
    const f1 = formatCompletedJokeParts(singleBlank, fourWhites);
    assert.equal(f1.requiredAnswers, 1);
    assert.equal(f1.answers.length, 1);
    assert.equal(f1.segments.filter((s) => s.kind === "answer").length, 1);

    const f2 = formatCompletedJokeParts(doubleBlank, fourWhites);
    assert.equal(f2.requiredAnswers, 2);
    assert.equal(f2.answers.length, 2);
    assert.equal(f2.segments.filter((s) => s.kind === "answer").length, 2);

    // computeRoundSlotAssignments keeps card text ONLY on sentence slots; Code-only slots have card === null
    const styles = ["cierny", "absurd", "politika", "drzost"] as const;
    const assign1 = computeRoundSlotAssignments(singleBlank, styles, fourWhites);
    assert.equal(assign1.length, CODE_LEN);
    assert.equal(assign1[0].isSentenceSlot, true);
    assert.equal(assign1[0].card?.id, fourWhites[0].id);
    for (let i = 1; i < CODE_LEN; i++) {
      assert.equal(assign1[i].isSentenceSlot, false);
      assert.equal(assign1[i].sentenceIndex, null);
      assert.equal(assign1[i].card, null, "non-sentence Code Breaker slot must never carry sentence card text");
      assert.equal(assign1[i].style, styles[i]);
    }

    const assign2 = computeRoundSlotAssignments(doubleBlank, styles, fourWhites);
    assert.equal(assign2[0].isSentenceSlot, true);
    assert.equal(assign2[1].isSentenceSlot, true);
    assert.equal(assign2[0].card?.id, fourWhites[0].id);
    assert.equal(assign2[1].card?.id, fourWhites[1].id);
    assert.equal(assign2[2].isSentenceSlot, false);
    assert.equal(assign2[2].card, null);
    assert.equal(assign2[3].isSentenceSlot, false);
    assert.equal(assign2[3].card, null);
  });

  it("resolveZvrateneShow never assigns more answerCards than each round's blackCardPickCount", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { outcome } = playZvratene(createRng(seed), { picks: [0, 85, 170, 255] });
      for (const rr of outcome.rounds) {
        const expected = blackCardPickCount(rr.black);
        assert.equal(rr.answerCards.length, expected);
        assert.ok(rr.answerCards.length <= 3, "never puts all 4 Code Breaker cards into sentence answers");
      }
    }
  });
});
