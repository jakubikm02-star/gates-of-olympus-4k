import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_LEVEL,
  PRO_RANKS,
  SLOTS,
  compareSlotSymbol,
  deckPower,
  potentialAttentionIds,
  starterDeck,
  swapAttentionIds,
  symbolDef,
  symbolDisplayPower,
  symbolPayMult,
  symbolPower,
  symbolTierPayouts,
  symbolsForSlot,
  type DeckState,
  type ProRank,
  type SlotNo,
} from "./deck.ts";

function withSlot(slot: SlotNo, equippedId: string, owned: Record<string, { level: number; proRank?: ProRank }>): DeckState {
  const base = starterDeck();
  return {
    ...base,
    owned: { ...base.owned, ...owned },
    equipped: base.equipped.map((x, i) => (i === slot - 1 ? equippedId : x)),
  };
}

describe("zobrazená sila symbolu sleduje výplatu", () => {
  it("slot 3: hAP ac² Lv 10 už nie je silnejší než nasadená 9mm PRO Lv 1", () => {
    const hap = symbolDef("hap")!;
    const mm = symbolDef("hap-9mm-pro")!;
    // Interná sila (tier) ostáva pôvodná.
    assert.equal(symbolPower(hap, 10), 54);
    assert.equal(symbolPower(mm, 1), 40);
    assert.equal(symbolPayMult(hap, 10), 1.162);
    assert.equal(symbolPayMult(mm, 1), 1.36);
    assert.equal(symbolDisplayPower(hap, 10), 1162);
    assert.equal(symbolDisplayPower(mm, 1), 1360);

    const s = withSlot(3, "hap-9mm-pro", { hap: { level: 10 }, "hap-9mm-pro": { level: 1 } });
    const cmp = compareSlotSymbol(s, 3, "hap", 0);
    assert.equal(cmp.relation, "weaker");
    assert.equal(cmp.currentPower, 1162);
    assert.equal(cmp.equippedPower, 1360);
    assert.deepEqual(swapAttentionIds(s, 3), []);
    assert.deepEqual(potentialAttentionIds(s, 3), []);

    const rev = withSlot(3, "hap", { hap: { level: 10 }, "hap-9mm-pro": { level: 1 } });
    assert.equal(compareSlotSymbol(rev, 3, "hap-9mm-pro", 0).relation, "stronger_now");
    assert.deepEqual(swapAttentionIds(rev, 3), ["hap-9mm-pro"]);
  });

  it("vo všetkých slotoch, leveloch a PRO stupňoch vyššia zobrazená sila nemá nižšiu výplatu a Silnejší teraz ju nezníži", () => {
    let checked = 0;
    for (const slot of SLOTS) {
      const variants = symbolsForSlot(slot).flatMap((d) =>
        Array.from({ length: MAX_LEVEL }, (_, i) => i + 1).flatMap((l) =>
          PRO_RANKS.map((pr) => ({
            d,
            l,
            pr,
            dp: symbolDisplayPower(d, l, pr),
            mult: symbolPayMult(d, l, pr),
            pay: symbolTierPayouts(d, l, 40, pr),
          })),
        ),
      );
      for (const a of variants) {
        for (const b of variants) {
          checked++;
          if (a.dp > b.dp) {
            assert.ok(a.mult > b.mult, `${a.mult} > ${b.mult}`);
            assert.ok(a.pay.min >= b.pay.min);
            assert.ok(a.pay.max >= b.pay.max);
          }
        }
      }
      for (const eq of variants) {
        for (const cd of variants) {
          if (eq.d.id === cd.d.id) continue;
          const s = withSlot(slot, eq.d.id, {
            [eq.d.id]: { level: eq.l, proRank: eq.pr },
            [cd.d.id]: { level: cd.l, proRank: cd.pr },
          });
          const cmp = compareSlotSymbol(s, slot, cd.d.id, 0);
          if (cmp.relation === "stronger_now") {
            assert.ok(cd.mult > eq.mult, `${cd.mult} > ${eq.mult}`);
            assert.ok(cd.pay.min >= eq.pay.min);
          }
        }
      }
    }
    assert.ok(checked > 100000);
  });

  it("interná sila zostavy pre tier sa nemení", () => {
    const s = starterDeck();
    assert.equal(deckPower(s), SLOTS.reduce((a, slot) => a + symbolPower(symbolDef(s.equipped[slot - 1]!)!, 1), 0));
    assert.equal(deckPower(s), 235);
  });
});
