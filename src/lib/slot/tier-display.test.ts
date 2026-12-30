import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DECK_TIERS,
  SLOTS,
  deckDisplayPower,
  formatTierPowerK,
  deckPower,
  deckTier,
  equippedDefs,
  levelOf,
  proRankOf,
  starterDeck,
  symbolDisplayPower,
  symbolsForSlot,
  tierPowerOnDisplayScale,
  type DeckState,
  type ProRank,
} from "./deck.ts";

let seed = 11;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

function randomDeck(maxTier: number): DeckState {
  const base = starterDeck();
  const owned: DeckState["owned"] = { ...base.owned };
  const equipped = SLOTS.map((s) => {
    const opts = symbolsForSlot(s).filter((d) => d.tierIndex <= maxTier);
    const d = opts[Math.floor(rnd() * opts.length)]!;
    owned[d.id] = { level: 1 + Math.floor(rnd() * 10), proRank: Math.floor(rnd() * 5) as ProRank };
    return d.id;
  });
  return { ...base, owned, equipped };
}

describe("texty tieru na škále zobrazenej sily symbolov", () => {
  it("štart: zobrazená sila zostavy je súčet síl symbolov (9 000), dock cieľ namiesto 235 / 368", () => {
    const s = starterDeck();
    assert.equal(deckPower(s), 9000);
    assert.equal(deckTier(s).subNextAt, 10226); // ULT-217: štart 9000 je už v KREDIT+, ďalší cieľ je KREDIT++ 10226
    assert.equal(deckDisplayPower(s), 9000);
    assert.equal(tierPowerOnDisplayScale(10226, s), 10226);
  });

  it("pre rôzne zostavy sedí súčet, pomer postupu a poradie prahov; interná sila a tier ostávajú", () => {
    const decks = [starterDeck(), ...Array.from({ length: 40 }, (_, i) => randomDeck(i % 9))];
    for (const s of decks) {
      const info = deckTier(s);
      const internal = deckPower(s);
      const sum = equippedDefs(s).reduce((a, d) => a + symbolDisplayPower(d, levelOf(s, d.id) || 1, proRankOf(s, d.id)), 0);
      assert.equal(deckDisplayPower(s), sum);
      assert.equal(deckPower(s), internal);
      assert.equal(deckTier(s).tier.index, info.tier.index);
      if (info.subNextAt !== null) {
        const shownNext = tierPowerOnDisplayScale(info.subNextAt, s);
        assert.ok(Math.abs(deckDisplayPower(s) / shownNext - internal / info.subNextAt) <= 1 / shownNext + 1e-9);
        assert.ok(shownNext > deckDisplayPower(s));
      }
      const th = DECK_TIERS.map((t) => tierPowerOnDisplayScale(t.minPower, s));
      assert.equal(th[0], 0);
      for (let i = 1; i < th.length; i++) assert.ok(th[i]! > th[i - 1]!);
      assert.ok(deckDisplayPower(s) >= th[info.tier.index]!);
      if (info.next) assert.ok(deckDisplayPower(s) < th[info.next.index]!);
    }
  });
});

describe("skratka k pre zobrazenú silu tieru", () => {
  it("pod 1 000 celé, od 1 000 tisíce so slovenskou čiarkou", () => {
    assert.equal(formatTierPowerK(0), "0");
    assert.equal(formatTierPowerK(650), "650");
    assert.equal(formatTierPowerK(999), "999");
    assert.equal(formatTierPowerK(1000), "1k");
    assert.equal(formatTierPowerK(9000), "9k");
    assert.equal(formatTierPowerK(10226), "10,2k");
    assert.equal(formatTierPowerK(1226), "1,2k");
    assert.equal(formatTierPowerK(15319), "15,3k");
    assert.equal(formatTierPowerK(157021), "157k");
  });
});
