import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRng } from "./engine.ts";
import { blackCardPickCount, type HumorStyle } from "./zvratene-cards.ts";
import {
  dealZvrateneShow,
  encodeZvratenePick,
  encodeZvrateneRoundSubmission,
  evaluatePartialCodeBreakerGuess,
  resolveZvrateneShow,
  zvrateneSecretCode,
} from "./zvratene-bonus.ts";

// Snímka Martina z 25. 12. 2026 15:06: tajný kód ◆ ★ ★ ★
const SECRET: HumorStyle[] = ["politika", "drzost", "drzost", "drzost"];

describe("ULT-154 stopy ◯ pri viacerých výskytoch", () => {
  it("K2 zo snímky: ★ na pozícii 1 dá ◯ 3", () => {
    const r = evaluatePartialCodeBreakerGuess(SECRET, [null, "cierny", null, null]);
    assert.equal(r.feedback.exact, 0);
    assert.equal(r.feedback.partial, 0); // K1: ● na pozícii 2, ● v kóde nie je
    const k2 = evaluatePartialCodeBreakerGuess(SECRET, ["drzost", null, null, null]);
    assert.equal(k2.feedback.exact, 0);
    assert.equal(k2.feedback.partial, 3);
    const k3 = evaluatePartialCodeBreakerGuess(SECRET, [null, null, "absurd", null]);
    assert.equal(k3.feedback.exact, 0);
    assert.equal(k3.feedback.partial, 0); // K3: ▲ na pozícii 3, ▲ v kóde nie je
  });

  it("rovnaký symbol testovaný viackrát v jednom kole sa nezapočíta duplicitne", () => {
    const r = evaluatePartialCodeBreakerGuess(SECRET, ["drzost", "drzost", null, null]);
    // ★ na pozícii 1 nie je presne, ★ na pozícii 2 je presne ✓
    assert.equal(r.feedback.exact, 1);
    assert.equal(r.feedback.partial, 3);
    const two = evaluatePartialCodeBreakerGuess(["drzost", "drzost", "politika", "politika"], [null, null, "drzost", "drzost"]);
    assert.equal(two.feedback.exact, 0);
    assert.equal(two.feedback.partial, 2);
  });

  it("dva rôzne zle umiestnené symboly sa sčítajú, symbol mimo kódu nepridá nič", () => {
    const r = evaluatePartialCodeBreakerGuess(["drzost", "drzost", "politika", "cierny"], ["politika", null, "drzost", "absurd"]);
    assert.equal(r.feedback.exact, 0);
    assert.equal(r.feedback.partial, 3); // ◆ 1× + ★ 2×
    assert.equal(r.feedback.miss, 1);
  });

  it("presný zásah ✓ ostáva počet presných zásahov a sám nepridáva ◯", () => {
    const r = evaluatePartialCodeBreakerGuess(SECRET, ["politika", "drzost", null, null]);
    assert.equal(r.feedback.exact, 2);
    assert.equal(r.feedback.partial, 0);
  });

  it("celá hra zo snímky cez resolveZvrateneShow", () => {
    let found: { seed: number; show: ReturnType<typeof dealZvrateneShow> } | null = null;
    for (let seed = 1; seed < 200000 && !found; seed++) {
      const show = dealZvrateneShow(createRng(seed));
      const code = zvrateneSecretCode(show);
      if (code.join(",") !== SECRET.join(",")) continue;
      const clue = show.rounds.slice(0, 3);
      if (!clue.every((d) => blackCardPickCount(d.black) === 1)) continue;
      const mods = Object.values(show.stacks).flat().some((c) => c.mod);
      if (mods) continue;
      found = { seed, show };
    }
    assert.ok(found, "nenašiel sa rozdaný balík so kódom ◆ ★ ★ ★ a tromi kolami po 1 teste");
    const picks = [
      encodeZvrateneRoundSubmission([null, "cierny", null, null]),
      encodeZvrateneRoundSubmission(["drzost", null, null, null]),
      encodeZvrateneRoundSubmission([null, null, "absurd", null]),
      encodeZvratenePick(["politika", "politika", "politika", "drzost"]),
    ];
    const out = resolveZvrateneShow(found!.show, picks);
    const fb = out.rounds.slice(0, 3).map((r) => [r.feedback.exact, r.feedback.partial]);
    assert.deepEqual(out.rounds[0].testedSlots, [null, "cierny", null, null]);
    assert.deepEqual(out.rounds[1].testedSlots, ["drzost", null, null, null]);
    assert.deepEqual(out.rounds[2].testedSlots, [null, null, "absurd", null]);
    assert.deepEqual(fb, [
      [0, 0],
      [0, 3],
      [0, 0],
    ]);
    assert.deepEqual(out.rounds[3].finalMatches, [true, false, false, true]);
    console.log("seed", found!.seed);
  });
});
