/**
 * ULT-36 · Kontraband na ráme: ekonomika sa nemení. Čistý test, žiadna sieť, žiadny Supabase.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createRng } from "./engine.ts";
import { PART_IDS, applyDrop, emptyParts, loadDeck, rollTicketPart, type DeckState, type PartBag } from "./deck.ts";
import { collectKontra } from "./kontra-can.ts";
import type { Cell } from "./symbols.ts";
import { bagTotal, parseRail, railDropIds, railLayout, railSlots, railTotals, serializeRail, type RailDrop } from "./kontra-rail.ts";

const sum = (p: PartBag) => PART_IDS.reduce((a, id) => a + p[id], 0);

/** Simulácia bonusu: náhodné spiny, časť vyhrá, nosiče na ploche. Vracia zoznam zozbieraných balíkov. */
function simulateBonus(rng: () => number): { bag: PartBag; tokens: number }[] {
  const out: { bag: PartBag; tokens: number }[] = [];
  const spins = 8 + Math.floor(rng() * 20);
  for (let s = 0; s < spins; s++) {
    const grid: Cell[][] = [];
    for (let r = 0; r < 5; r++) {
      const row: Cell[] = [];
      for (let c = 0; c < 6; c++) {
        const uid = s * 100 + r * 6 + c;
        if (rng() < 0.12) {
          const cell: Cell = { uid, kind: "mult", mult: 2 };
          if (rng() < 0.18) cell.kontra = rollTicketPart(rng);
          row.push(cell);
        } else row.push({ uid, kind: "pay", payId: "router" });
      }
      grid.push(row);
    }
    const won = rng() < 0.45;
    const k = collectKontra(grid, won);
    if (k.n > 0) out.push({ bag: k.bag, tokens: 0 });
    // tiket splnený počas bonusu
    if (rng() < 0.08) {
      const bag = emptyParts();
      bag[rollTicketPart(rng)] += 1;
      if (rng() < 0.25) bag[rollTicketPart(rng)] += 1;
      out.push({ bag, tokens: rng() < 0.18 ? 1 : 0 });
    }
  }
  return out;
}

const fresh = (): DeckState => loadDeck({ getItem: () => null, setItem: () => {} } as never);

describe("ULT-36 Kontraband na ráme", () => {
  it("súčty po bonuse sú rovnaké ako pri starom správaní (pripísanie hneď pri zbere)", () => {
    const rng = createRng(2026);
    for (let b = 0; b < 2000; b++) {
      const grants = simulateBonus(rng);
      // staré: každý zber hneď do Zostavy
      let oldDeck = fresh();
      for (const g of grants) oldDeck = applyDrop(oldDeck, { parts: g.bag, tokens: g.tokens });
      // nové: rovnaké pripísanie hneď + zrkadlo na policu (len prezentácia)
      let newDeck = fresh();
      const rail: RailDrop[] = [];
      grants.forEach((g, i) => {
        newDeck = applyDrop(newDeck, { parts: g.bag, tokens: g.tokens });
        rail.push({ key: i + 1, parts: g.bag, tokens: g.tokens, source: "katv" });
      });
      // koniec bonusu: zber z police nič nepripisuje znova
      const shown = railTotals(rail);
      assert.deepEqual(newDeck.parts, oldDeck.parts);
      assert.equal(newDeck.tokens, oldDeck.tokens);
      const base = fresh();
      for (const id of PART_IDS) assert.equal(shown.parts[id], oldDeck.parts[id] - base.parts[id], "polica = pripísané " + id);
      assert.equal(shown.tokens, oldDeck.tokens - base.tokens);
      assert.equal(shown.n, sum(shown.parts) + shown.tokens);
      // sloty sedia so súčtom
      assert.equal(railSlots(rail).reduce((a, s) => a + s.n, 0), shown.n);
    }
  });

  it("hook pripisuje kusy rovnako ako predtým a polica je len prezentácia", () => {
    const src = readFileSync(new URL("../../hooks/use-slot-game.ts", import.meta.url), "utf8");
    // nosič: updateDeck + applyDrop ostáva, mení sa len pushDeckDrop → parkOnRail
    assert.match(src, /const playDrop = useCallback\([^\n]*\n(?:\s*const before = getDeck\(\)\.tokens;\n\s*const after = )?\s*updateDeck\(\(st\) => applyDrop\(st, d\)\);/);
    assert.match(src, /playDrop\(\{ parts: kontra\.bag, tokens: 0 \}\);\s*\/\/[^\n]*\n\s*parkOnRail\(/);
    // tiket: updateDeck ostáva pred rozhodnutím o prezentácii
    assert.match(src, /updateDeck\(\(st\) => applyDrop\(st, d\)\);\s*dropVersusTokenForPredpis\(after\.tokens - before\);\s*\}\s*else playDrop\(d\);\s*\/\/[^\n]*\n\s*if \(inFsRef\.current\) parkOnRail\(d\);\s*else pushDeckDrop\(d\);/);
    // zber na konci bonusu nevolá updateDeck ani applyDrop
    const sweep = src.slice(src.indexOf("const sweepRail = useCallback"), src.indexOf("const endSweep"));
    assert.ok(!/updateDeck|applyDrop|setDeck/.test(sweep), "sweepRail nesmie meniť Zostavu");
  });

  it("zrkadlo police prežije reload a odmietne poškodené dáta", () => {
    const rail: RailDrop[] = [
      { key: 1, parts: { ...emptyParts(), cip: 2 }, tokens: 0, source: "katv" },
      { key: 2, parts: { ...emptyParts(), pervitin: 1 }, tokens: 1, source: "ticket" },
    ];
    assert.deepEqual(parseRail(serializeRail(rail)), rail);
    assert.deepEqual(parseRail("nope"), []);
    assert.deepEqual(parseRail(null), []);
    assert.deepEqual(parseRail('{"v":2,"drops":[]}'), []);
  });

  it("pretečenie ukáže +N za skryté kusy", () => {
    const slots = PART_IDS.map((id, i) => ({ id, n: i + 1 }));
    assert.deepEqual(railLayout(slots, 7), { shown: slots, overflow: 0 });
    const l = railLayout(slots, 4);
    assert.equal(l.shown.length, 3);
    assert.equal(l.overflow, 4 + 5 + 6);
    assert.equal(bagTotal({ ...emptyParts(), cip: 2 }, 1), 3);
  });
});

describe("railDropIds (regresia: e.parts is not iterable)", () => {
  it("PartBag objekt, null, undefined aj pole nehádžu", () => {
    const bag = { ...emptyParts(), [PART_IDS[0]]: 2 };
    assert.deepEqual(railDropIds({ key: 1, parts: bag, tokens: 1, source: "x" }), [PART_IDS[0], "token"]);
    assert.deepEqual(railDropIds({ key: 2, parts: null as never, tokens: 0, source: "x" }), []);
    assert.deepEqual(railDropIds({ key: 3, parts: undefined as never, tokens: 0, source: "x" }), []);
    assert.deepEqual(railDropIds({ key: 4, parts: [PART_IDS[1]] as never, tokens: 0, source: "x" }), [PART_IDS[1]]);
    assert.deepEqual(railDropIds(null), []);
  });
});
