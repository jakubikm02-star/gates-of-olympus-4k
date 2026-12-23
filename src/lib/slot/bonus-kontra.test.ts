import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createRng } from "./engine.ts";
import {
  BONUS_KONTRA_PREDPIS_P,
  KOLESO_EXTRA_KONTRA_P,
  KOLESO_GOLD_EXTRA_KONTRA_P,
  KONTROLA_MAX_BONUS_TILES,
  KONTROLA_TILE_KONTRA_P,
  ZBOX_EXTRA_KONTRA_P,
  ZBOX_GOLD_EXTRA_KONTRA_P,
  ZVRATENE_EXTRA_KONTRA_P,
  ZVRATENE_GOLD_EXTRA_KONTRA_P,
  rollSingleBonusKontra,
  subtractKontraDrop,
} from "./bonus-kontra.ts";
import { PART_IDS, applyDrop, hasKontraDrop, starterDeck } from "./deck.ts";
import { collectPickedBonusKontra, dealPickBoard } from "./pick-bonus.ts";
import { playKoleso } from "./koleso.ts";
import { playZbox } from "./zbox.ts";
import { dealZvrateneShow, playZvratene } from "./zvratene-bonus.ts";

function dropCount(d: { parts: Record<string, number>; tokens: number }): number {
  return PART_IDS.reduce((s, id) => s + (d.parts[id] ?? 0), 0) + (d.tokens ?? 0);
}

describe("ULT-105: negarantovaný náhodný bonusový kontraband naprieč 4 bonusmi", () => {
  it("rollSingleBonusKontra dáva vždy presne 1 kus (~90 % dielik, ~10 % Predpis)", () => {
    const rng = createRng(10501);
    let predpis = 0;
    const N = 4000;
    for (let i = 0; i < N; i++) {
      const d = rollSingleBonusKontra(rng);
      assert.equal(dropCount(d), 1);
      if (d.tokens === 1) predpis++;
    }
    const rate = predpis / N;
    assert.ok(Math.abs(rate - BONUS_KONTRA_PREDPIS_P) < 0.02, `Predpis rate ${rate} mimo rozsahu`);
  });

  it("1. KONTROLA: bonusový kontraband je len na peňažných políčkach, max 2/dosku, negarantovaný a pripíše sa len pri trafení", () => {
    const N = 2000;
    let boardsWithBonus = 0;
    let pickedHits = 0;
    let totalBonusPiecesWon = 0;
    for (let seed = 1; seed <= N; seed++) {
      const rng = createRng(seed);
      const tiles = dealPickBoard(rng);
      const withBonus = tiles.filter((t) => Boolean(t.bonusKontra));
      assert.ok(withBonus.length <= KONTROLA_MAX_BONUS_TILES, "Max 2 políčka s bonusom na dosku");
      for (const t of withBonus) {
        assert.ok(t.payX > 0 && t.kind !== "odtah", "Nikdy na ODŤAH");
        assert.equal(dropCount(t.bonusKontra!), 1);
      }
      if (withBonus.length > 0) boardsWithBonus++;

      // Simulácia náhodného klikania až do prvého ODŤAHu
      const order = tiles.map((t) => t.id);
      const picked = new Set<number>();
      for (const id of order) {
        const t = tiles[id]!;
        if (t.kind === "odtah") break;
        picked.add(id);
      }
      const won = collectPickedBonusKontra(tiles, picked);
      if (won) {
        pickedHits++;
        totalBonusPiecesWon += dropCount(won);
        // Overenie čistého pripočítania do decku
        const before = starterDeck();
        const after = applyDrop(before, won);
        const diff = PART_IDS.reduce((s, p) => s + (after.parts[p] - before.parts[p]), 0) + (after.tokens - before.tokens);
        assert.equal(diff, dropCount(won));
      }
    }
    // Negarantované: niekedy padne, niekedy nie
    assert.ok(boardsWithBonus > 0 && boardsWithBonus < N);
    assert.ok(pickedHits > 0 && pickedHits < N);
    // Očakávaný prínos na 1 Kontrolu ≈ 0.21 ks (ekonomická hranica 0.14–0.30)
    const avgWon = totalBonusPiecesWon / N;
    assert.ok(avgWon >= 0.14 && avgWon <= 0.30, `KONTROLA avg extra ${avgWon.toFixed(3)} mimo ekonomického pásma`);
    // Pripísanie len z trafených políčok (prázdna množina = null)
    const sampleTiles = dealPickBoard(createRng(77));
    assert.equal(collectPickedBonusKontra(sampleTiles, new Set()), null);
    assert.ok(KONTROLA_TILE_KONTRA_P === 0.10);
  });

  it("2. KOLESO: negarantovaný extra kontraband (~22 % bežné / ~28 % zlaté), zahrnutý v kontraDrops bez duplicity", () => {
    const N = 1200;
    let hits = 0;
    let eligible = 0;
    for (let seed = 1; seed <= N; seed++) {
      const p = playKoleso(createRng(seed));
      if (p.grossX > 0 || p.totalX > 0) eligible++;
      if (p.extraKontra) {
        hits++;
        assert.equal(dropCount(p.extraKontra), 1);
        const base = subtractKontraDrop(p.kontraDrops, p.extraKontra);
        assert.equal(dropCount(base) + 1, dropCount(p.kontraDrops), "extraKontra musí byť presne raz v kontraDrops");
      }
    }
    assert.ok(hits > 0 && hits < eligible, "Koleso extra musí byť negarantované");
    const rate = hits / eligible;
    assert.ok(Math.abs(rate - KOLESO_EXTRA_KONTRA_P) < 0.04, `Koleso extra rate ${rate.toFixed(3)} vs ${KOLESO_EXTRA_KONTRA_P}`);

    let goldHits = 0;
    for (let seed = 1; seed <= 600; seed++) {
      const p = playKoleso(createRng(seed + 5000), { gold: true });
      if (p.extraKontra) goldHits++;
    }
    const goldRate = goldHits / 600;
    assert.ok(Math.abs(goldRate - KOLESO_GOLD_EXTRA_KONTRA_P) < 0.05, `Zlaté koleso extra rate ${goldRate.toFixed(3)}`);
  });

  it("3. ZVRÁTENÉ KARTY: negarantovaný extra kontraband (~20 % bežné / ~26 % zlaté) zlúčený do kontraDrops", () => {
    const N = 800;
    let hits = 0;
    for (let seed = 1; seed <= N; seed++) {
      const { outcome: out } = playZvratene(createRng(seed), { gold: false });
      if (out.extraKontra) {
        hits++;
        assert.equal(dropCount(out.extraKontra), 1);
        assert.ok(hasKontraDrop(out.kontraDrops));
        const base = subtractKontraDrop(out.kontraDrops, out.extraKontra);
        assert.equal(dropCount(base) + 1, dropCount(out.kontraDrops));
      }
    }
    assert.ok(hits > 0 && hits < N, "Zvrátené karty extra musí byť negarantované");
    const rate = hits / N;
    assert.ok(Math.abs(rate - ZVRATENE_EXTRA_KONTRA_P) < 0.045, `Zvrátené extra rate ${rate.toFixed(3)} vs ${ZVRATENE_EXTRA_KONTRA_P}`);

    let goldHits = 0;
    for (let seed = 1; seed <= 500; seed++) {
      const show = dealZvrateneShow(createRng(seed + 9000), { gold: true });
      if (show.extraKontra) goldHits++;
    }
    const goldRate = goldHits / 500;
    assert.ok(Math.abs(goldRate - ZVRATENE_GOLD_EXTRA_KONTRA_P) < 0.055, `Zlaté Zvrátené extra rate ${goldRate.toFixed(3)}`);
  });

  it("4. Ž-BOX: negarantovaný extra kontraband (~18 % bežný / ~24 % zlatý), nikdy na start[0] s bundledKontra", () => {
    const N = 1200;
    let hits = 0;
    for (let seed = 1; seed <= N; seed++) {
      const p = playZbox(createRng(seed));
      if (p.start[0]) {
        assert.equal(p.start[0].extraKontra, undefined, "start[0] s bundledKontra nesmie dostať extraKontra (zachovanie ULT-94 / e9e3db6)");
      }
      if (p.extraKontra) {
        hits++;
        assert.equal(dropCount(p.extraKontra), 1);
        const base = subtractKontraDrop(p.kontraDrops, p.extraKontra);
        assert.equal(dropCount(base) + 1, dropCount(p.kontraDrops));
      }
    }
    assert.ok(hits > 0 && hits < N, "Ž-BOX extra musí byť negarantované");
    const rate = hits / N;
    assert.ok(Math.abs(rate - ZBOX_EXTRA_KONTRA_P) < 0.04, `Ž-BOX extra rate ${rate.toFixed(3)} vs ${ZBOX_EXTRA_KONTRA_P}`);

    let goldHits = 0;
    for (let seed = 1; seed <= 600; seed++) {
      const p = playZbox(createRng(seed + 7000), { gold: true });
      if (p.extraKontra) goldHits++;
    }
    const goldRate = goldHits / 600;
    assert.ok(Math.abs(goldRate - ZBOX_GOLD_EXTRA_KONTRA_P) < 0.05, `Zlatý Ž-BOX extra rate ${goldRate.toFixed(3)}`);
  });
});
