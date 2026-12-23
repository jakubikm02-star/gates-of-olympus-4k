import { describe, expect, it } from "vitest";
import { detectProWinMilestones, starterDeck, type DeckState } from "./deck";

const ID = Object.keys(starterDeck().owned)[0]!;
function st(wins: number, bp = 1, proRank = 0): DeckState {
  const s = starterDeck();
  return { ...s, owned: { ...s.owned, [ID]: { level: 1, wins, proRank: proRank as 0 } }, blueprints: bp ? { [ID]: bp } : {} };
}
describe("detectProWinMilestones", () => {
  it("hlási 50/100/150/200", () => {
    for (const m of [50, 100, 150, 200]) {
      const r = detectProWinMilestones(st(m - 1), st(m));
      expect(r).toEqual([{ id: ID, milestone: m, required: 200, ready: m === 200 }]);
    }
  });
  it("neopakuje sa na 51", () => expect(detectProWinMilestones(st(50), st(51))).toEqual([]));
  it("bez duplikátu nehlási", () => expect(detectProWinMilestones(st(49, 0), st(50, 0))).toEqual([]));
  it("PRO symbolu nehlási", () => expect(detectProWinMilestones(st(49, 1, 1), st(50, 1, 1))).toEqual([]));
  it("skok cez hranicu 49 → 52", () => expect(detectProWinMilestones(st(49), st(52))[0]?.milestone).toBe(50));
  it("nad 200 už nehlási", () => expect(detectProWinMilestones(st(200), st(205))).toEqual([]));
});
