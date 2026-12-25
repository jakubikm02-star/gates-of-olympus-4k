import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRng } from "./engine.ts";
import { BONUS_MODES, BONUS_MODE_RESULT, drawBonusMode, sanitizePendingBonus, seededMode } from "./bonus-mode.ts";
import { hasKontraDrop } from "./deck.ts";
import {
  blackCardPickCount,
  formatCompletedJoke,
  formatCompletedJokeParts,
  HUMOR_STYLE_META,
  HUMOR_STYLES,
  isSentenceAnswerSlot,
  selectSentenceSlotCards,
  WHITE_CARD_MOD_META,
  ZVRATENE_BLACK_CARDS,
  ZVRATENE_JUDGES,
  ZVRATENE_MASTER_SENTENCES,
  ZVRATENE_WHITE_CARDS,
  type HumorStyle,
  type ZvrateneWhiteCard,
} from "./zvratene-cards.ts";
import {
  CHAOS_BONUS_MULT_X,
  CHAOS_BONUS_PATO_DELTA,
  CHAOS_RISK_PATO_DELTA,
  CODE_LEN,
  computeRoundSlotAssignments,
  computeStackState,
  dealZvrateneShow,
  decodeZvratenePick,
  decodeZvrateneRoundSubmission,
  defaultTargetPositions,
  encodeZvratenePick,
  encodeZvrateneRoundSubmission,
  evaluateCodeBreakerGuess,
  evaluateFinalRoundMatches,
  evaluatePartialCodeBreakerGuess,
  FINAL_CODE_PAY_X,
  LEKARNIK_ALL4_BONUS_X,
  LEKARNIK_NEW_ARROW_X,
  MARCIPAN_COMBO_PICK2_X,
  MARCIPAN_COMBO_PICK3_X,
  MARCIPAN_MOD_CARD_X,
  MODDED_PICK_OFFSET,
  PATO_POWER_BY_EXACT,
  MAX_PAID_CLUES,
  canUsePaidClue,
  pickPaidClueSlot,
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
  type ZvrateneShowDeal,
} from "./zvratene-bonus.ts";
import { dealFeature, featureGoal, tickJob, type JobCard } from "./spend.ts";
import { kindFromHow, pickHow } from "./win-label.ts";

describe("Zvrátené karty: cards, mods, judges & Master sentences integrity", () => {
  it("has curated Slovak black cards, balanced white cards, 4 arrows, 3 mods, 3 distinct judge roles & Master sentences", () => {
    assert.ok(ZVRATENE_BLACK_CARDS.length >= 40);
    assert.ok(ZVRATENE_WHITE_CARDS.length >= 80);

    const symbols = new Set(HUMOR_STYLES.map((st) => HUMOR_STYLE_META[st].symbol));
    assert.deepEqual(symbols, new Set(["●", "▲", "◆", "★"]));
    const arrows = new Set(HUMOR_STYLES.map((st) => HUMOR_STYLE_META[st].arrow));
    assert.deepEqual(arrows, new Set(["●", "▲", "◆", "★"]));
    const accents = new Set(HUMOR_STYLES.map((st) => HUMOR_STYLE_META[st].accent));
    assert.deepEqual(accents, new Set(["#ff4757", "#18dcff", "#2ed573", "#ffd32a"]));

    assert.equal(WHITE_CARD_MOD_META.scanner.icon, "📡");
    assert.equal(WHITE_CARD_MOD_META.chaos.icon, "🃏");
    assert.equal(WHITE_CARD_MOD_META.overload.icon, "⚡");

    assert.equal(ZVRATENE_JUDGES.length, 3);
    assert.deepEqual(ZVRATENE_JUDGES.map((j) => j.id), ["pato", "marcipan", "lekarnik"]);
    assert.ok(ZVRATENE_JUDGES[0].role.toLowerCase().includes("odpor"));
    assert.ok(ZVRATENE_JUDGES[1].role.toLowerCase().includes("kombo"));
    assert.ok(ZVRATENE_JUDGES[2].role.toLowerCase().includes("diverzit"));

    assert.ok(ZVRATENE_MASTER_SENTENCES.length >= 8);
    for (const ms of ZVRATENE_MASTER_SENTENCES) {
      assert.equal(ms.segments.length, 5);
    }
  });

  it("has ≥30 trending Master sentences with exactly 4 golden slots", async () => {
    const { ZVRATENE_TRENDING_MASTER_SENTENCES } = await import("./zvratene-master-sentences.ts");
    const { ZVRATENE_ALL_MASTER_SENTENCES } = await import("./zvratene-bonus.ts");
    assert.ok(ZVRATENE_TRENDING_MASTER_SENTENCES.length >= 30);
    const ids = new Set<string>();
    for (const ms of ZVRATENE_ALL_MASTER_SENTENCES) {
      assert.equal(ms.segments.length, 5, ms.id);
      assert.ok(ms.title.trim().length > 0, ms.id);
      assert.ok(ms.segments.join("").trim().length > 0, ms.id);
      assert.ok(ms.segments.slice(1).every((x) => x.trim().length > 0), ms.id);
      assert.ok(ms.segments.join("").length <= 140, ms.id);
      assert.ok(!ids.has(ms.id), ms.id);
      ids.add(ms.id);
    }
  });

  it("supports 1×, 2× and 3× answers on black cards without ever leaking extra cards", () => {
    const singleBlank = ZVRATENE_BLACK_CARDS.find((c) => c.kind === "blank" && c.pick === 1)!;
    const doubleBlank = ZVRATENE_BLACK_CARDS.find((c) => c.kind === "blank" && c.pick === 2)!;
    const tripleBlank = ZVRATENE_BLACK_CARDS.find((c) => c.kind === "blank" && c.pick === 3)!;
    const fourWhites = ZVRATENE_WHITE_CARDS.slice(0, 4);

    assert.equal(blackCardPickCount(singleBlank), 1);
    assert.equal(blackCardPickCount(doubleBlank), 2);
    assert.equal(blackCardPickCount(tripleBlank), 3);
    assert.equal(blackCardPickCount({ text: "Jedna medzera _____.", pick: 4 }), 1);

    assert.equal(isSentenceAnswerSlot(singleBlank, 0), true);
    assert.equal(isSentenceAnswerSlot(singleBlank, 1), false);
    assert.equal(isSentenceAnswerSlot(doubleBlank, 1), true);
    assert.equal(isSentenceAnswerSlot(doubleBlank, 2), false);

    assert.equal(selectSentenceSlotCards(singleBlank, fourWhites).length, 1);
    assert.equal(selectSentenceSlotCards(doubleBlank, fourWhites).length, 2);
    assert.equal(selectSentenceSlotCards(tripleBlank, fourWhites).length, 3);

    const f2 = formatCompletedJokeParts(doubleBlank, [fourWhites[0], fourWhites[1]]);
    assert.equal(f2.segments.filter((s) => s.kind === "answer").length, 2);

    const fSingle = formatCompletedJoke(singleBlank, fourWhites[0]);
    assert.equal(fSingle.isBlank, true);
  });
});

describe("Zvrátené karty Modded: zero dead slots (pick 1/2/3) & sparse encoding", () => {
  it("encodes and decodes sparse 1/2/3-slot submissions cleanly within sanitizePendingBonus bounds (0..1027)", () => {
    const cases: (HumorStyle | null)[][] = [
      ["cierny", null, null, null],
      [null, "absurd", null, null],
      [null, null, "politika", "drzost"],
      ["drzost", null, "cierny", "absurd"],
      ["cierny", "absurd", "politika", "drzost"],
    ];
    for (const c of cases) {
      const enc = encodeZvrateneRoundSubmission(c);
      assert.ok(enc >= 0 && enc <= 1027, `encoded ${enc} must fit sanitizeZvratenePicks 0..1027`);
      if (c.some((s) => s === null)) {
        assert.ok(enc >= MODDED_PICK_OFFSET);
      } else {
        assert.ok(enc < 256);
      }
      assert.deepEqual(decodeZvrateneRoundSubmission(enc), c);
    }

    // Legacy 0..255 picks remain 100% compatible
    for (const full of [
      ["cierny", "cierny", "cierny", "cierny"],
      ["drzost", "politika", "absurd", "cierny"],
    ] as HumorStyle[][]) {
      const enc = encodeZvratenePick(full);
      assert.deepEqual(decodeZvratenePick(enc), full);
      assert.deepEqual(decodeZvrateneRoundSubmission(enc), full);
    }
  });

  it("defaultTargetPositions picks unlocked & unrevealed slots first", () => {
    assert.deepEqual(defaultTargetPositions(2, [false, false, false, false], [false, false, false, false]), [0, 1]);
    assert.deepEqual(defaultTargetPositions(2, [true, false, false, false], [false, true, false, false]), [2, 3]);
    assert.deepEqual(defaultTargetPositions(3, [false, true, false, false], [false, false, false, false]), [0, 2, 3]);
  });

  it("in K1–K3 tests strictly pickCount positions (zero dead slots) and never wastes stack cards on untested positions", () => {
    for (let seed = 1; seed <= 25; seed++) {
      const show = dealZvrateneShow(createRng(seed));
      const picks: number[] = [];
      for (let r = 0; r < ZVRATENE_ROUNDS; r++) {
        const deal = show.rounds[r];
        if (deal.isFinal) {
          picks.push(encodeZvratenePick(zvrateneSecretCode(show)));
        } else {
          const need = blackCardPickCount(deal.black);
          const slots: (HumorStyle | null)[] = [null, null, null, null];
          // Choose the last `need` positions to verify arbitrary target selection
          for (let k = 0; k < need; k++) {
            slots[CODE_LEN - 1 - k] = HUMOR_STYLES[(r + k) % 4];
          }
          picks.push(encodeZvrateneRoundSubmission(slots));
        }
      }

      const outcome = resolveZvrateneShow(show, picks);
      for (let r = 0; r < ZVRATENE_CLUE_ROUNDS; r++) {
        const rr = outcome.rounds[r];
        const expectedPick = blackCardPickCount(rr.black);
        assert.equal(rr.pickCount, expectedPick);
        assert.equal(rr.playedCards.length, expectedPick, "playedCards must equal pickCount (zero dead slots)");
        assert.equal(rr.answerCards.length, expectedPick, "answerCards must equal pickCount");
        assert.equal(rr.testedPositions.length, expectedPick);
        // ULT-154: ◯ už nie je počet kolíkov, ale súčet výskytov, preto súčet nemusí dať expectedPick.
        assert.ok(rr.feedback.exact + rr.feedback.miss <= expectedPick);
        assert.equal(rr.codeX, 0, "no code payout in clue rounds K1–K3");
        assert.equal(rr.finalMatches, null);
      }

      // Final round has all 4 slots filled
      const fin = outcome.rounds[3];
      assert.equal(fin.pickCount, 4);
      assert.equal(fin.playedCards.length, 4);
      assert.equal(fin.finalMatches?.length, 4);
    }
  });

  it("computeRoundSlotAssignments binds ONLY active target slots to sentence answers (zero dead slots)", () => {
    const doubleBlank = ZVRATENE_BLACK_CARDS.find((c) => c.kind === "blank" && c.pick === 2)!;
    const w0 = ZVRATENE_WHITE_CARDS[0];
    const w2 = ZVRATENE_WHITE_CARDS[2];
    const assignments = computeRoundSlotAssignments(
      doubleBlank,
      ["cierny", null, "politika", null],
      [w0, null, w2, null],
      [0, 2],
      false,
    );
    assert.equal(assignments[0].isSentenceSlot, true);
    assert.equal(assignments[0].sentenceIndex, 0);
    assert.equal(assignments[0].card?.id, w0.id);

    assert.equal(assignments[1].isSentenceSlot, false);
    assert.equal(assignments[1].card, null);

    assert.equal(assignments[2].isSentenceSlot, true);
    assert.equal(assignments[2].sentenceIndex, 1);
    assert.equal(assignments[2].card?.id, w2.id);

    assert.equal(assignments[3].isSentenceSlot, false);
    assert.equal(assignments[3].card, null);
  });
});

describe("Zvrátené karty Modded: SCANNER, CHAOS & OVERLOAD mechanics", () => {
  it("deals ~25% modded white cards across the 16-card pool deterministically", () => {
    let total = 0;
    let modded = 0;
    const counts = { scanner: 0, chaos: 0, overload: 0 };
    for (let seed = 1; seed <= 120; seed++) {
      const show = dealZvrateneShow(createRng(seed));
      for (const st of HUMOR_STYLES) {
        for (const c of show.stacks[st]) {
          total++;
          if (c.mod) {
            modded++;
            counts[c.mod]++;
          }
        }
      }
    }
    const rate = modded / total;
    assert.ok(rate >= 0.19 && rate <= 0.31, `mod rate expected ~0.25, got ${rate.toFixed(3)}`);
    assert.ok(counts.scanner > 20 && counts.chaos > 20 && counts.overload > 20, "all 3 mod types appear");
  });

  it("SCANNER (📡) reveals 1 unrevealed secret code position for free on ✓ or ◯ hit, and nothing on miss", () => {
    const baseShow = dealZvrateneShow(createRng(10));
    const singleBlack = ZVRATENE_BLACK_CARDS.find((c) => c.kind === "blank" && c.pick === 1)!;
    const preShow: ZvrateneShowDeal = {
      ...baseShow,
      rounds: baseShow.rounds.map((r, i) => (i === 0 ? { ...r, black: singleBlack } : r)),
    };
    const code = zvrateneSecretCode(preShow);

    // Put a SCANNER card at top of code[0]'s stack
    const hitStyle = code[0];
    const missStyle = HUMOR_STYLES.find((st) => !code.includes(st)) ?? HUMOR_STYLES.find((st) => st !== code[0])!;
    const stacks = {
      ...preShow.stacks,
      [hitStyle]: [{ ...preShow.stacks[hitStyle][0], mod: "scanner" as const }, ...preShow.stacks[hitStyle].slice(1)],
      [missStyle]: [{ ...preShow.stacks[missStyle][0], mod: "scanner" as const }, ...preShow.stacks[missStyle].slice(1)],
    };
    const show: ZvrateneShowDeal = { ...preShow, stacks };

    // Hit on slot 0 -> SCANNER triggers and reveals 1 position
    const hitPick = encodeZvrateneRoundSubmission([hitStyle, null, null, null]);
    const hitOut = resolveZvrateneShow(show, [hitPick]);
    assert.equal(hitOut.rounds[0].modTriggers.scannerRevealed.length, 1);
    assert.equal(hitOut.scannerRevealedSlots.filter(Boolean).length, 1);

    // If we have a style completely absent from the secret code, miss must NOT trigger SCANNER
    if (!code.includes(missStyle)) {
      const missPick = encodeZvrateneRoundSubmission([missStyle, null, null, null]);
      const missOut = resolveZvrateneShow(show, [missPick]);
      assert.equal(missOut.rounds[0].modTriggers.scannerRevealed.length, 0);
      assert.equal(missOut.scannerRevealedSlots.filter(Boolean).length, 0);
    }
  });

  it("CHAOS (🃏) does NOT turn a wrong symbol into ✓, but still triggers deterministic risk/bonus vs PAŤO", () => {
    const baseShow = dealZvrateneShow(createRng(42));
    const code = zvrateneSecretCode(baseShow);
    const singleBlack = ZVRATENE_BLACK_CARDS.find((c) => c.kind === "blank" && c.pick === 1)!;

    const stacks = { ...baseShow.stacks };
    const show: ZvrateneShowDeal = {
      ...baseShow,
      stacks,
      rounds: baseShow.rounds.map((r, i) => (i === 0 ? { ...r, black: singleBlack } : r)),
    };
    // Kód závisí od čiernych kariet, preto nesprávny symbol vyberáme až z upraveného rozdania
    const wrongStyle = HUMOR_STYLES.find((st) => st !== zvrateneSecretCode(show)[0])!;
    stacks[wrongStyle] = [{ ...stacks[wrongStyle][0], mod: "chaos" as const }, ...stacks[wrongStyle].slice(1)];

    const pick = encodeZvrateneRoundSubmission([wrongStyle, null, null, null]);
    const out = resolveZvrateneShow(show, [pick]);

    // ULT-178: wrongStyle !== code[0], so CHAOS must not be scored as exact ✓
    assert.equal(out.rounds[0].feedback.exact, 0);
    assert.deepEqual(out.rounds[0].exactPositions, []);

    // Deterministic CHAOS risk/bonus event recorded
    assert.equal(out.rounds[0].modTriggers.chaosEvents.length, 1);
    const ev = out.rounds[0].modTriggers.chaosEvents[0];
    if (ev.outcome === "bonus") {
      assert.equal(ev.patoDeltaPct, CHAOS_BONUS_PATO_DELTA);
      assert.equal(ev.bonusX, CHAOS_BONUS_MULT_X);
      assert.equal(out.patoPowerPct, 100 + CHAOS_BONUS_PATO_DELTA);
    } else {
      assert.equal(ev.patoDeltaPct, CHAOS_RISK_PATO_DELTA);
      assert.equal(ev.bonusX, 0);
      assert.equal(out.patoPowerPct, 100 + CHAOS_RISK_PATO_DELTA);
    }
  });

  it("CHAOS (🃏) on a matching symbol still counts ✓, and a wrong CHAOS in FINÁLNE KOLO is ✕", () => {
    const baseShow = dealZvrateneShow(createRng(42));
    const code = zvrateneSecretCode(baseShow);
    const singleBlack = ZVRATENE_BLACK_CARDS.find((c) => c.kind === "blank" && c.pick === 1)!;
    const show: ZvrateneShowDeal = {
      ...baseShow,
      rounds: baseShow.rounds.map((r, i) => (i === 0 ? { ...r, black: singleBlack } : r)),
    };
    const right = zvrateneSecretCode(show)[0];
    const stacks = {
      ...baseShow.stacks,
      [right]: [{ ...baseShow.stacks[right][0], mod: "chaos" as const }, ...baseShow.stacks[right].slice(1)],
    };
    const modShow: ZvrateneShowDeal = { ...show, stacks };
    const out = resolveZvrateneShow(modShow, [encodeZvrateneRoundSubmission([right, null, null, null])]);
    assert.equal(out.rounds[0].playedCardsBySlot[0]?.mod, "chaos");
    assert.equal(out.rounds[0].feedback.exact, 1);

    const chaosCard = { ...baseShow.stacks[right][0], mod: "chaos" as const };
    const wrongFinal = code.map((c) => HUMOR_STYLES.find((st) => st !== c)!);
    assert.deepEqual(
      evaluateFinalRoundMatches(code, wrongFinal, [chaosCard, chaosCard, chaosCard, chaosCard]),
      [false, false, false, false],
    );
    assert.deepEqual(evaluateFinalRoundMatches(code, code, [chaosCard, null, null, null]), [true, true, true, true]);
    // OVERLOAD lock still keeps its slot ✓
    assert.deepEqual(
      evaluateFinalRoundMatches(code, wrongFinal, [chaosCard, null, null, null], [true, false, false, false]),
      [true, false, false, false],
    );
  });

  it("OVERLOAD (⚡) does not lock a position where a wrong CHAOS symbol was played", () => {
    const baseShow = dealZvrateneShow(createRng(77));
    const doubleBlack = ZVRATENE_BLACK_CARDS.find((c) => c.kind === "blank" && c.pick === 2)!;
    const preShow: ZvrateneShowDeal = {
      ...baseShow,
      rounds: baseShow.rounds.map((r, i) => (i === 0 ? { ...r, black: doubleBlack } : r)),
    };
    const code = zvrateneSecretCode(preShow);
    const s0 = code[0];
    const wrong1 = HUMOR_STYLES.find((st) => st !== code[1] && st !== s0)!;
    const stacks = {
      ...baseShow.stacks,
      [s0]: [{ ...baseShow.stacks[s0][0], mod: "overload" as const }, ...baseShow.stacks[s0].slice(1)],
      [wrong1]: [{ ...baseShow.stacks[wrong1][0], mod: "chaos" as const }, ...baseShow.stacks[wrong1].slice(1)],
    };
    const show: ZvrateneShowDeal = { ...preShow, stacks };
    const out = resolveZvrateneShow(show, [encodeZvrateneRoundSubmission([s0, wrong1, null, null])]);
    assert.equal(out.rounds[0].playedCardsBySlot[1]?.mod, "chaos");
    assert.deepEqual(out.rounds[0].exactPositions, [0]);
    assert.deepEqual(out.rounds[0].modTriggers.overloadLocked, [0]);
    assert.equal(out.overloadLockedSlots[1], false);
  });

  it("OVERLOAD (⚡) in pick 2–3 combo permanently locks exact ✓ positions all the way into Round 4 Final", () => {
    const baseShow = dealZvrateneShow(createRng(77));
    const doubleBlack = ZVRATENE_BLACK_CARDS.find((c) => c.kind === "blank" && c.pick === 2)!;
    const singleBlack = ZVRATENE_BLACK_CARDS.find((c) => c.kind === "blank" && c.pick === 1)!;

    const preShow: ZvrateneShowDeal = {
      ...baseShow,
      rounds: baseShow.rounds.map((r, i) => (i === 0 ? { ...r, black: doubleBlack } : i < 3 ? { ...r, black: singleBlack } : r)),
    };
    const code = zvrateneSecretCode(preShow);

    const s0 = code[0];
    const wrong1 = HUMOR_STYLES.find((st) => st !== code[1])!;
    const stacks = {
      ...preShow.stacks,
      [s0]: [{ ...preShow.stacks[s0][0], mod: "overload" as const }, ...preShow.stacks[s0].slice(1)],
    };
    const showPick2: ZvrateneShowDeal = { ...preShow, stacks };

    // Round 0 (pick 2): slot 0 = code[0] (OVERLOAD, exact ✓), slot 1 = wrong1 (not exact)
    const r0Pick = encodeZvrateneRoundSubmission([s0, wrong1, null, null]);
    const r1Pick = encodeZvrateneRoundSubmission([wrong1, null, null, null]);
    const r2Pick = encodeZvrateneRoundSubmission([wrong1, null, null, null]);
    // In Round 4 Final, player deliberately submits wrong style on slot 0 — OVERLOAD lock must STILL keep slot 0 as ✓!
    const allWrong = code.map((c) => HUMOR_STYLES.find((st) => st !== c)!);
    const r3Pick = encodeZvratenePick(allWrong);

    const out = resolveZvrateneShow(showPick2, [r0Pick, r1Pick, r2Pick, r3Pick]);
    assert.deepEqual(out.rounds[0].modTriggers.overloadLocked, [0]);
    assert.equal(out.overloadLockedSlots[0], true);
    assert.equal(out.overloadLockedSlots[1], false);
    // In Final Round, slot 0 is forced to ✓ by OVERLOAD lock!
    assert.equal(out.finalMatches?.[0], true);
    assert.equal(out.masterSentence.slots[0].golden, true);
    assert.equal(out.masterSentence.slots[0].lockedByOverload, true);

    // On a pick 1 card, OVERLOAD must NOT lock
    const showPick1: ZvrateneShowDeal = {
      ...baseShow,
      stacks,
      rounds: baseShow.rounds.map((r, i) => (i === 0 ? { ...r, black: singleBlack } : r)),
    };
    const outPick1 = resolveZvrateneShow(showPick1, [encodeZvrateneRoundSubmission([s0, null, null, null])]);
    assert.equal(outPick1.rounds[0].modTriggers.overloadLocked.length, 0);
    assert.equal(outPick1.overloadLockedSlots[0], false);
  });
});

describe("Zvrátené karty Modded: 3 Judge roles & Round 4 Master veta", () => {
  it("awards Peter Marcipán combo/mod × and Lekárnik arrow diversity × without conflicting with PAŤO", () => {
    const baseShow = dealZvrateneShow(createRng(123));
    const doubleBlack = ZVRATENE_BLACK_CARDS.find((c) => c.kind === "blank" && c.pick === 2)!;
    const singleBlack = ZVRATENE_BLACK_CARDS.find((c) => c.kind === "blank" && c.pick === 1)!;

    // Strip all mods first so we can assert exact deterministic math, then add 1 scanner mod on cierny[0]
    const cleanStacks = {} as Record<HumorStyle, ZvrateneWhiteCard[]>;
    for (const st of HUMOR_STYLES) {
      cleanStacks[st] = baseShow.stacks[st].map((c) => ({ id: c.id, text: c.text, style: c.style }));
    }
    cleanStacks.cierny[0] = { ...cleanStacks.cierny[0], mod: "scanner" };

    const show: ZvrateneShowDeal = {
      ...baseShow,
      gold: false,
      stacks: cleanStacks,
      rounds: [
        { ...baseShow.rounds[0], black: doubleBlack },
        { ...baseShow.rounds[1], black: singleBlack },
        { ...baseShow.rounds[2], black: singleBlack },
        baseShow.rounds[3],
      ],
    };
    const code = zvrateneSecretCode(show);

    // K1 (pick 2): cierny (modded) + absurd -> 2 new arrows, 1 mod card, pick 2 combo
    const p0 = encodeZvrateneRoundSubmission(["cierny", "absurd", null, null]);
    // K2 (pick 1): politika -> 3rd unique arrow
    const p1 = encodeZvrateneRoundSubmission([null, null, "politika", null]);
    // K3 (pick 1): drzost -> 4th unique arrow -> triggers ALL 4 diversity bonus!
    const p2 = encodeZvrateneRoundSubmission([null, null, null, "drzost"]);
    // Final: exact 4/4 code -> Master veta complete + Zlatý bzučiak
    const p3 = encodeZvratenePick(code);

    const out = resolveZvrateneShow(show, [p0, p1, p2, p3]);

    // Marcipán: K1 had pick 2 (0.6×) + 1 mod card (0.8×) = 1.4×
    assert.equal(out.rounds[0].judgeBonuses.marcipanX, +(MARCIPAN_COMBO_PICK2_X + MARCIPAN_MOD_CARD_X).toFixed(2));
    assert.equal(out.judgeSummary.marcipan.modCardsPlayed, 1);
    assert.equal(out.judgeSummary.marcipan.comboRounds, 1);

    // Lekárnik: 4 unique arrows across K1–K3 -> 4 * 0.5× + 1.5× all-four bonus = 3.5×
    assert.equal(out.judgeSummary.lekarnik.uniqueArrowsCount, 4);
    assert.equal(out.judgeSummary.lekarnik.allFourBonus, true);
    assert.equal(
      out.judgeSummary.lekarnik.multX,
      +(4 * LEKARNIK_NEW_ARROW_X + LEKARNIK_ALL4_BONUS_X).toFixed(2),
    );

    // PAŤO & Master veta on 4/4
    assert.equal(out.finalExact, 4);
    assert.equal(out.cracked, true);
    assert.equal(out.goldenBuzzer, true);
    assert.equal(out.patoPowerPct, 10);
    assert.equal(out.patoDeltaPct, -90);
    assert.equal(out.judgeSummary.pato.codeX, FINAL_CODE_PAY_X[4]);
    assert.equal(out.masterSentence.complete, true);
    assert.equal(out.masterSentence.unlockedCount, 4);
    assert.ok(out.masterSentence.slots.every((s) => s.golden && Boolean(s.text)));
    assert.equal(out.kontraDrops.tokens, 1, "4/4 Master veta guarantees 1 Predpis");
    assert.ok(hasKontraDrop(out.kontraDrops));
  });

  it("scales Master veta golden slots & payout for 0..3/4 matches in Final Round", () => {
    const show = dealZvrateneShow(createRng(33));
    const code = zvrateneSecretCode(show);
    const wrong = (st: HumorStyle) => HUMOR_STYLES.find((x) => x !== st)!;

    // Strip mods so CHAOS doesn't alter exact counts
    const cleanStacks = {} as Record<HumorStyle, ZvrateneWhiteCard[]>;
    for (const st of HUMOR_STYLES) {
      cleanStacks[st] = show.stacks[st].map((c) => ({ id: c.id, text: c.text, style: c.style }));
    }
    const cleanShow: ZvrateneShowDeal = { ...show, stacks: cleanStacks };

    const cluePicks = [0, 1, 2].map((r) => {
      const need = blackCardPickCount(cleanShow.rounds[r].black);
      const slots: (HumorStyle | null)[] = [null, null, null, null];
      for (let k = 0; k < need; k++) slots[k] = HUMOR_STYLES[k];
      return encodeZvrateneRoundSubmission(slots);
    });

    for (let exactTarget = 0; exactTarget <= 4; exactTarget++) {
      const guess = code.map((st, idx) => (idx < exactTarget ? st : wrong(st)));
      const out = resolveZvrateneShow(cleanShow, [...cluePicks, encodeZvratenePick(guess)]);
      assert.equal(out.finalExact, exactTarget);
      assert.equal(out.masterSentence.unlockedCount, exactTarget);
      assert.equal(out.masterSentence.complete, exactTarget === 4);
      assert.equal(out.goldenBuzzer, exactTarget === 4);
      assert.equal(out.patoPowerPct, PATO_POWER_BY_EXACT[exactTarget]);
      assert.equal(out.rounds[3].codeX, FINAL_CODE_PAY_X[exactTarget]);
    }
  });

  it("respects hint cost, unrevealed hint selection, ZERO cap and Cashback rotation/tickets", () => {
    assert.equal(ZVRATENE_CAP_X, Infinity);
    assert.equal(zvrateneHintCost(0.2), 1);
    assert.equal(zvrateneHintCost(2), 10);
    assert.equal(zvrateneHintCost(10), 50);

    assert.equal(pickUnrevealedHintSlot([true, true, true, true]), null);
    assert.equal(pickUnrevealedHintSlot([true, false, true, true]), 1);

    assert.deepEqual(evaluateCodeBreakerGuess(["a", "b", "c", "d"], ["a", "c", "b", "x"]), { exact: 1, partial: 2, miss: 1 });
    assert.deepEqual(evaluateFinalRoundMatches(["a", "b", "c", "d"], ["a", "x", "c", "y"]), [true, false, true, false]);

    assert.deepEqual(BONUS_MODES.map((m) => m.id), ["kontrola", "zbox", "koleso", "zvratene"]);
    assert.equal(seededMode("zvratene"), true);
    assert.ok(BONUS_MODE_RESULT.zvratene.includes("ZVRÁTENÉ"));
    assert.deepEqual(kindFromHow(pickHow("zvratene", false)), { kind: "zvratene", gold: false });
    assert.deepEqual(kindFromHow(pickHow("zvratene", true)), { kind: "zvratene", gold: true });

    const pend = sanitizePendingBonus({ mode: "zvratene", bet: 2, mod: null, modLeft: 0, at: 5, seed: 42, zpicks: [256 + 1, 256 + 31, 256 + 125, 255] });
    assert.deepEqual(pend?.zpicks, [257, 287, 381, 255]);

    const seen = new Set<string>();
    const rng = createRng(101);
    for (let i = 0; i < 60; i++) seen.add(drawBonusMode(rng));
    assert.ok(seen.has("zvratene"));

    // All 4 tickets still work
    const t1: JobCard = dealFeature("ciernyStol", "stred", createRng(55), 100, 1);
    assert.ok(featureGoal("ciernyStol", t1.need).includes("Zvrátené karty"));
    assert.equal(tickJob(t1, { spun: false, win: false, dead: false, tumbles: 0, live: false, ticket: null, pdf: false, signal: 0, clusters: 0, orbs: false, bonus: { mode: "zvratene", x: 6, safes: 1, cleared: false, canSum: 0, rounds: 1 } }).have, t1.need);
  });

  it("legacy playZvratene helper remains deterministic and works end-to-end", () => {
    const a = playZvratene(createRng(99), { picks: [0, 85, 170, 255] });
    const b = playZvratene(createRng(99), { picks: [0, 85, 170, 255] });
    assert.deepEqual(a.outcome, b.outcome);
  });

  it("enforces MAX_PAID_CLUES = 1 while keeping 📡 SCANNER free reveals independent", () => {
    assert.equal(MAX_PAID_CLUES, 1);
    assert.equal(canUsePaidClue(0, [false, false, false, false]), true);
    const firstSlot = pickPaidClueSlot(0, [false, false, false, false], () => 0.25);
    assert.notEqual(firstSlot, null);

    // After 1 paid clue, further paid clues are strictly blocked even with 3 hidden slots
    const afterOne = [false, false, false, false];
    afterOne[firstSlot!] = true;
    assert.equal(canUsePaidClue(1, afterOne), false);
    assert.equal(pickPaidClueSlot(1, afterOne, () => 0.5), null);
    assert.equal(canUsePaidClue(0, [true, true, true, true]), false);
    assert.equal(pickPaidClueSlot(0, [true, true, true, true]), null);

    // Free SCANNER reveal in resolveZvrateneShow works independently of paid clue cap
    for (let seed = 1; seed <= 80; seed++) {
      const show = dealZvrateneShow(createRng(seed));
      const secret = zvrateneSecretCode(show);
      const scannerStyle = HUMOR_STYLES.find((st) => show.stacks[st][0]?.mod === "scanner");
      if (!scannerStyle) continue;
      const secretIdx = secret.indexOf(scannerStyle);
      if (secretIdx === -1) continue;
      // Play a pick-1 or pick-n clue round putting scannerStyle on secretIdx (guaranteed ✓ hit)
      const slots: (typeof scannerStyle | null)[] = [null, null, null, null];
      slots[secretIdx] = scannerStyle;
      const need = blackCardPickCount(show.rounds[0].black);
      for (let i = 0; i < 4 && slots.filter(Boolean).length < need; i++) {
        if (!slots[i]) slots[i] = scannerStyle;
      }
      const out = resolveZvrateneShow(show, [encodeZvrateneRoundSubmission(slots)]);
      if (out.rounds[0].modTriggers.scannerRevealed.length > 0) {
        // Paid clue limit is exhausted (1), yet SCANNER still revealed a secret slot for free
        assert.equal(canUsePaidClue(MAX_PAID_CLUES, out.scannerRevealedSlots), false);
        assert.ok(out.scannerRevealedSlots.some(Boolean));
        return;
      }
    }
    assert.fail("Expected at least one deterministic SCANNER trigger in 80 seeds");
  });
});
