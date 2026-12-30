
/** ULT-207: simulácia pomeru VERSUS tokenov a Predpisov. Bez stropu peňaženky a bez hodinového limitu.
 * Frekvencie udalostí sú modelové (drmax-tasks.ts, bonus-kontra.ts); pre Zásah je použitý predpoklad 1 na 150 spinov. */
import assert from "node:assert/strict";
import { DROP_RULES, rollDrop } from "../../src/lib/slot/deck.ts";
import { FLOW } from "../../src/lib/slot/drmax-tasks.ts";
import { createRng } from "../../src/lib/slot/engine.ts";
import { playKoleso } from "../../src/lib/slot/koleso.ts";
import { playZbox } from "../../src/lib/slot/zbox.ts";
import { playZvratene } from "../../src/lib/slot/zvratene-bonus.ts";
import { collectPickedBonusKontra, dealPickBoard } from "../../src/lib/slot/pick-bonus.ts";
import { zasahPredpisy } from "../../src/lib/slot/zasah.ts";
import { MAX_ROLLS, rollTokens } from "../../src/lib/slot/versus-tokens.ts";

const SPINS = 200_000;
const rng = createRng(207);

for (const scenario of ["default", "admin-overrides"] as const) {
  if (scenario === "admin-overrides") {
    DROP_RULES.ticket.tokenChance = 0.6;
    DROP_RULES.kontrola.tokenChance = 0.5;
  }
  const by: Record<string, { events: number; predpisy: number; tokens: number; max: number }> = {};
  let predpisy = 0, tokens = 0, oldTokens = 0, maxPerCall = 0;
  const award = (name: string, n: number) => {
    const b = (by[name] ??= { events: 0, predpisy: 0, tokens: 0, max: 0 });
    b.events++;
    b.predpisy += n;
    b.max = Math.max(b.max, n);
    predpisy += n;
    for (let left = n; left > 0; left -= MAX_ROLLS) {
      const got = rollTokens("predpis", rng, Math.min(MAX_ROLLS, left));
      b.tokens += got;
      tokens += got;
    }
    if (n > maxPerCall) maxPerCall = n;
  };
  for (let s = 0; s < SPINS; s++) {
    if (rng() < 5.6 / 1000) {
      award("ticket", rollDrop("ticket", rng).tokens);
      if (rng() < 0.25) oldTokens++;
    }
    if (rng() < 1 / FLOW.spinsPerBonus) {
      const m = Math.floor(rng() * 4);
      if (m === 0) {
        const a = rollDrop("kontrola", rng);
        const board = dealPickBoard(rng);
        const extra = collectPickedBonusKontra(board, board.filter((t) => t.payX > 0).slice(0, 3).map((t) => t.id));
        award("kontrola", a.tokens + (extra?.tokens ?? 0));
      } else if (m === 1) award("koleso", playKoleso(rng).kontraDrops.tokens);
      else if (m === 2) award("zbox", playZbox(rng).kontraDrops.tokens);
      else {
        const z = playZvratene(rng);
        award("zvratene", z.outcome.kontraDrops.tokens);
        if (z.outcome.masterSentence.complete && rng() < 0.5) oldTokens++;
      }
    }
    if (rng() < 1 / 150) {
      const u = rng();
      const outcome = u < 0.35 ? "escape" : u < 0.7 ? "neutral" : "unik";
      award("zasah", rollDrop("zasah", rng, 0, zasahPredpisy(outcome)).tokens);
      if (outcome === "escape" && rng() < 0.4) oldTokens++;
    }
    if (rng() < 2.53 / 1000) {
      for (let c = 0; c < 3; c++) if (rng() < 0.1) oldTokens++;
    }
    if (rng() < 0.001) award("versus-loser", rollDrop("ticket", rng).tokens);
  }
  console.log(JSON.stringify({
    scenario, spins: SPINS, predpisy, tokens, expectedTokens: predpisy / 2,
    predpisyPerSpin: predpisy / SPINS, tokensPerSpin: tokens / SPINS,
    ratio: tokens / (predpisy / 2), spinsPerToken: SPINS / tokens, spinsPerTwoPredpisy: SPINS / (predpisy / 2),
    oldTokens, maxPredpisyInOneAward: maxPerCall, by,
  }));
  assert.ok(Math.abs(tokens - predpisy / 2) < 5 * Math.sqrt(predpisy / 4) + 1, scenario);
}
