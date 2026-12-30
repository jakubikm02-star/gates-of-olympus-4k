import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_LEVEL,
  PRO_RANKS,
  SLOTS,
  deckDisplayPower,
  deckPower,
  starterDeck,
  symbolDef,
  symbolDisplayPower,
  symbolPayMult,
  symbolPower,
  symbolsForSlot,
  tierStats,
  type ProRank,
  type SymbolDef,
} from "./deck.ts";

function curveCard(slot: (typeof SLOTS)[number], tierIndex: number): SymbolDef {
  const src = symbolsForSlot(slot)[0]!;
  return { ...src, slot, tierIndex, ...tierStats(slot, tierIndex) };
}

describe("jediná sila karty", () => {
  it("zobrazená sila je tá istá sila ako sila pre tier", () => {
    for (const slot of SLOTS) {
      for (let t = 0; t < 12; t++) {
        const d = curveCard(slot, t);
        for (let l = 1; l <= MAX_LEVEL; l++) {
          for (const pr of PRO_RANKS) {
            assert.equal(symbolDisplayPower(d, l, pr), symbolPower(d, l, pr));
          }
        }
      }
    }
    const s = starterDeck();
    assert.equal(deckDisplayPower(s), deckPower(s));
    assert.equal(deckPower(s), 9000);
  });

  it("výplata PRO ostáva na pôvodnom násobiči, sila má vlastný násobič", () => {
    const hap = symbolDef("hap")!;
    assert.equal(symbolPayMult(hap, 10), 1.162);
    assert.equal(symbolPayMult(hap, 10, 1), 1.952);
    assert.equal(symbolPower(hap, 10), 1162);
    assert.equal(symbolPower(hap, 10, 1), 1604);
  });

  it("Lv 10 v každom slote: BASE(N+1) < PRO(N) < BASE(N+2), PRO+ < BASE(N+2), PRO MAX < BASE(N+3), ULTRA < PRO(N+1) a ULTRA < BASE(N+3)", () => {
    let checked = 0;
    for (const slot of SLOTS) {
      for (let t = 0; t < 9; t++) {
        const base = (k: number) => symbolPower(curveCard(slot, k), MAX_LEVEL, 0);
        const v = (r: ProRank) => symbolPower(curveCard(slot, t), MAX_LEVEL, r);
        const tag = `tier ${t + 1} slot ${slot}`;
        assert.ok(base(t + 1) < v(1), `${tag}: PRO ${v(1)} > BASE(N+1) ${base(t + 1)}`);
        assert.ok(v(1) < base(t + 2), `${tag}: PRO ${v(1)} < BASE(N+2) ${base(t + 2)}`);
        assert.ok(v(2) < base(t + 2), `${tag}: PRO+ ${v(2)} < BASE(N+2) ${base(t + 2)}`);
        assert.ok(v(3) < base(t + 3), `${tag}: PRO MAX ${v(3)} < BASE(N+3) ${base(t + 3)}`);
        assert.ok(v(4) < base(t + 3), `${tag}: ULTRA ${v(4)} < BASE(N+3) ${base(t + 3)}`);
        assert.ok(v(4) < symbolPower(curveCard(slot, t + 1), MAX_LEVEL, 1), `${tag}: ULTRA ${v(4)} < PRO(N+1)`);
        assert.ok(v(0) < v(1) && v(1) < v(2) && v(2) < v(3) && v(3) < v(4), `${tag}: varianty rastú`);
        checked++;
      }
    }
    assert.equal(checked, 81);
  });
});
