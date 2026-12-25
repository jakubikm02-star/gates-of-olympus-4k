import { describe, expect, it } from "vitest";
import { detectProWinMilestones, PRO_WIN_MILESTONE_STEP, PRO_WINS_REQUIRED, starterDeck, type DeckState } from "./deck";

const ID = Object.keys(starterDeck().owned)[0]!;
function st(wins: number, bp = 1, proRank = 0): DeckState {
  const s = starterDeck();
  return { ...s, owned: { ...s.owned, [ID]: { level: 1, wins, proRank: proRank as 0 } }, blueprints: bp ? { [ID]: bp } : {} };
}
describe("detectProWinMilestones", () => {
  it("krok je 25 a PRO ostáva za 100 výhier", () => {
    expect(PRO_WIN_MILESTONE_STEP).toBe(25);
    expect(PRO_WINS_REQUIRED).toBe(100);
  });
  it("hlási 25/100, 50/100, 75/100 a 100/100 pri limite 100", () => {
    for (const m of [25, 50, 75, 100]) {
      const r = detectProWinMilestones(st(m - 1), st(m));
      expect(r).toEqual([{ id: ID, milestone: m, required: 100, ready: m === 100 }]);
    }
  });
  it("pri postupnom zbieraní výhier ohlási práve štyri míľniky", () => {
    const seen: number[] = [];
    for (let w = 1; w <= 110; w++) for (const x of detectProWinMilestones(st(w - 1), st(w))) seen.push(x.milestone);
    expect(seen).toEqual([25, 50, 75, 100]);
  });
  it("mimo míľnikov nehlási", () => {
    for (const w of [1, 23, 26, 48, 51, 73, 76, 98]) expect(detectProWinMilestones(st(w), st(w + 1))).toEqual([]);
  });
  it("150 a 200 už nie sú míľniky", () => {
    expect(detectProWinMilestones(st(149), st(150))).toEqual([]);
    expect(detectProWinMilestones(st(199), st(200))).toEqual([]);
  });
  it("neopakuje sa na 26", () => expect(detectProWinMilestones(st(25), st(26))).toEqual([]));
  it("bez duplikátu nehlási", () => expect(detectProWinMilestones(st(24, 0), st(25, 0))).toEqual([]));
  it("PRO symbolu nehlási", () => expect(detectProWinMilestones(st(24, 1, 1), st(25, 1, 1))).toEqual([]));
  it("skok cez hranicu 24 → 26", () => expect(detectProWinMilestones(st(24), st(26))[0]?.milestone).toBe(25));
  it("skok cez viac hraníc 20 → 80 vráti najvyšší míľnik 75", () => expect(detectProWinMilestones(st(20), st(80)).map((x) => x.milestone)).toEqual([75]));
  it("nad 100 už nehlási", () => expect(detectProWinMilestones(st(100), st(105))).toEqual([]));
});
