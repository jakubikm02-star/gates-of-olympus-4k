
import { createRng, resolvePaidSpin } from "../../src/lib/slot/engine.ts";
import { FS_RETRIGGER, FS_SPINS, setDeckPayBoost, type PayId } from "../../src/lib/slot/symbols.ts";
import { DECK_TIERS, SLOTS, deckPayBoost, deckPower, deckTier, starterDeck, symbolsForSlot, packTierDropTable, DECK_SYMBOLS, symbolDef, symbolTierPayouts, type DeckState, type ProRank } from "../../src/lib/slot/deck.ts";
import { reelFactor } from "../../src/lib/slot/ticket-tier.ts";

const K = "router-varila-mysicka-babicku";
const PREV = ["hap-firewall-intense", "arris-khokooo", "case-nadrz-anna", "meter-vyjebany-mozog", "pdf-covid-27-premium"];
const n = Number(process.argv[2] ?? 200000);
const seed = Number(process.argv[3] ?? 211);

function deckFor(level: number, proRank: ProRank, mode: "before" | "mysicka" | "prev5" | "all6"): DeckState {
  const s = starterDeck();
  const equipped = SLOTS.map((slot) => {
    if (mode === "mysicka" && slot === 2) return K;
    if ((mode === "prev5" || mode === "all6") && slot === 3) return "hap-firewall-intense";
    if ((mode === "prev5" || mode === "all6") && slot === 6) return "case-nadrz-anna";
    if ((mode === "prev5" || mode === "all6") && slot === 7) return "meter-vyjebany-mozog";
    if ((mode === "prev5" || mode === "all6") && slot === 8) return "pdf-covid-27-premium";
    if ((mode === "prev5" || mode === "all6") && slot === 5) return "arris-khokooo";
    if (mode === "all6" && slot === 2) return K;
    const banned = new Set([K, ...PREV]);
    return symbolsForSlot(slot).filter((d) => !banned.has(d.id) && d.tierIndex <= 6).at(-1)!.id;
  });
  const owned = { ...s.owned };
  equipped.forEach((id) => { owned[id] = { level, proRank }; });
  return { ...s, owned, equipped };
}

function simRtp(boost: Partial<Record<PayId, number>> | null) {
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

const d = symbolDef(K)!;
console.log("payouts lv1", JSON.stringify(symbolTierPayouts(d, 1, 4000).rows.map(r => r.x)));
console.log("payouts lv10", JSON.stringify(symbolTierPayouts(d, 10, 4000).rows.map(r => +r.x.toFixed(2))));

const tierCards = DECK_SYMBOLS.filter(c => c.tierIndex === 6);
console.log("tier6 count", tierCards.length, tierCards.map(c => c.id).join(","));
for (const pt of [5, 6, 7, 8]) {
  const row = packTierDropTable(pt).find(r => r.tierIndex === 6)!;
  console.log("pack", pt, DECK_TIERS[pt]!.name, "tier%", row.pct, "per card%", +(row.pct / tierCards.length).toFixed(3));
}

for (const [lvName, lv, pr] of [["Lv 1", 1, 0], ["Lv 10", 10, 0]] as const) {
  const baseDeck = deckFor(lv, pr, "before");
  const base = simRtp(deckPayBoost(baseDeck));
  for (const mode of ["before", "mysicka", "prev5", "all6"] as const) {
    const dd = deckFor(lv, pr, mode);
    const rtp = mode === "before" ? base : simRtp(deckPayBoost(dd));
    console.log(JSON.stringify({ level: lvName, mode, tier: deckTier(dd).displayName, power: deckPower(dd), rtp: +rtp.toFixed(4), deltaPct: +((rtp / base - 1) * 100).toFixed(2) }));
  }
}
