/**
 * Rozšírenie tierov 30. 12. 2026: dopad 4 kariet 5G NA DOMA:
 * - Firewall Intense (slot 3, hap-firewall-intense)
 * - Nádrž Anna (slot 6, case-nadrz-anna)
 * - VYJEBANÝ MOZOG (slot 7, meter-vyjebany-mozog)
 * - COVID-27-PREMIUM (slot 8, pdf-covid-27-premium)
 *   node --experimental-strip-types scripts/feature-sim/tier-expansion-sim.ts [spins] [seed]
 */
import { createRng, resolvePaidSpin } from "../../src/lib/slot/engine.ts";
import { FS_RETRIGGER, FS_SPINS, setDeckPayBoost, type PayId } from "../../src/lib/slot/symbols.ts";
import { DECK_TIERS, SLOTS, deckPayBoost, deckPower, deckTier, starterDeck, symbolsForSlot, type DeckState, type ProRank } from "../../src/lib/slot/deck.ts";
import { reelFactor } from "../../src/lib/slot/ticket-tier.ts";

const FIREWALL = "hap-firewall-intense";
const NADRZ = "case-nadrz-anna";
const MOZOG = "meter-vyjebany-mozog";
const COVID = "pdf-covid-27-premium";
const NEW = [FIREWALL, NADRZ, MOZOG, COVID];
const n = Number(process.argv[2] ?? 100000);
const seed = Number(process.argv[3] ?? 209);

function deckFor(t: number, level: number, proRank: ProRank, swap: { fw?: boolean; na?: boolean; mozog?: boolean; covid?: boolean }): DeckState {
  const s = starterDeck();
  const equipped = SLOTS.map((slot) => {
    if (swap.fw && slot === 3) return FIREWALL;
    if (swap.na && slot === 6) return NADRZ;
    if (swap.mozog && slot === 7) return MOZOG;
    if (swap.covid && slot === 8) return COVID;
    return symbolsForSlot(slot).filter((d) => !NEW.includes(d.id) && d.tierIndex <= t).at(-1)!.id;
  });
  const owned = { ...s.owned };
  equipped.forEach((id) => { owned[id] = { level, proRank }; });
  return { ...s, owned, equipped };
}

function sim(boost: Partial<Record<PayId, number>> | null) {
  setDeckPayBoost(boost);
  const rng = createRng(seed);
  let paid = 0;
  for (let i = 0; i < n; i++) {
    const spin = resolvePaidSpin(rng, { ante: false, free: false, globalMult: 0 });
    paid += spin.paidX;
    if (!spin.triggeredFs || spin.hitMax) continue;
    let left = FS_SPINS, gm = 0;
    while (left > 0) {
      left--;
      const fs = resolvePaidSpin(rng, { ante: false, free: true, globalMult: gm, capRemain: Infinity });
      gm = fs.globalMult;
      paid += fs.paidX;
      if (fs.retrigger) left += FS_RETRIGGER;
    }
  }
  setDeckPayBoost(null);
  return paid / n;
}

const variants = [
  ["before", {}],
  ["firewall", { fw: true }],
  ["nadrz", { na: true }],
  ["mozog", { mozog: true }],
  ["covid", { covid: true }],
  ["all4", { fw: true, na: true, mozog: true, covid: true }],
] as const;

for (const [lvName, lv, pr] of [["Lv 1", 1, 0], ["Lv 10", 10, 0]] as const) {
  for (const t of [5, 6]) {
    const row: Record<string, unknown> = { level: lvName, cardTier: DECK_TIERS[t]!.name };
    let base = 0;
    for (const [name, swap] of variants) {
      const d = deckFor(t, lv, pr, swap);
      const b = deckPayBoost(d);
      const rtp = sim(b);
      if (name === "before") base = rtp;
      row[name] = { tier: deckTier(d).displayName, power: deckPower(d), factor: +reelFactor(b).toFixed(3), rtp: +rtp.toFixed(4), deltaPct: +((rtp / base - 1) * 100).toFixed(2) };
    }
    console.log(JSON.stringify(row));
  }
}
