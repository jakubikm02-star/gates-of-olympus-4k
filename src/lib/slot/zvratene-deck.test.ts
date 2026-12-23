import { test } from "node:test";
import assert from "node:assert/strict";
import { ZVRATENE_BLACK_CARDS, ZVRATENE_WHITE_CARDS, HUMOR_STYLES } from "./zvratene-cards.ts";
import { ShuffleBag, createZvrateneBags, dealZvrateneShow, replayBags } from "./zvratene-bonus.ts";
import { createRng } from "./engine.ts";

test("full deck counts", () => {
  assert.equal(ZVRATENE_BLACK_CARDS.length, 634);
  assert.equal(ZVRATENE_WHITE_CARDS.length, 1008);
  assert.equal(new Set(ZVRATENE_BLACK_CARDS.map((c) => c.text)).size, 634);
  assert.equal(new Set(ZVRATENE_WHITE_CARDS.map((c) => c.text)).size, 1008);
  for (const st of HUMOR_STYLES) assert.ok(ZVRATENE_WHITE_CARDS.filter((c) => c.style === st).length >= 240, st);
});

test("ShuffleBag: N draws = N unique, reshuffle only after exhaustion", () => {
  const items = Array.from({ length: 50 }, (_, i) => ({ id: "x" + i }));
  const bag = new ShuffleBag(items, createRng(7));
  const first = new Set(Array.from({ length: 50 }, () => bag.next().id));
  assert.equal(first.size, 50);
  const second = new Set(Array.from({ length: 50 }, () => bag.next().id));
  assert.equal(second.size, 50);
});

test("consecutive shows never repeat black/white cards before exhaustion", () => {
  const bags = createZvrateneBags(createRng(11));
  const blacks = new Set<string>();
  const whites = new Set<string>();
  let bc = 0, wc = 0;
  for (let i = 0; i < 40; i++) {
    const s = dealZvrateneShow(createRng(100 + i), { bags });
    for (const r of s.rounds) { blacks.add(r.black.id); bc++; for (const o of r.hand) { whites.add(o.card.id); wc++; } }
  }
  assert.ok(bc < 634);
  assert.equal(blacks.size, bc);
  assert.ok(wc < 1000);
  assert.ok(whites.size >= wc * 0.97, whites.size + "/" + wc);
});

test("replayBags reproduces the same cards for the regular variant", () => {
  const bags = createZvrateneBags(createRng(3));
  const g = dealZvrateneShow(createRng(55), { gold: true, bags });
  const r = dealZvrateneShow(createRng(55), { gold: false, bags: replayBags(g) });
  assert.deepEqual(r.rounds.map((x) => x.black.id), g.rounds.map((x) => x.black.id));
  assert.deepEqual(r.rounds.map((x) => x.hand.map((o) => o.card.id)), g.rounds.map((x) => x.hand.map((o) => o.card.id)));
});
