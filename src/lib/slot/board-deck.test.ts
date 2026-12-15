import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanDeckSnap, snapArtFor, snapshotDeck } from "./board-deck.ts";
import { starterDeck } from "./deck.ts";

test("ULT-35: snímka štartovacej Zostavy je platná a základné karty nechajú pôvodný art", () => {
  const snap = snapshotDeck(starterDeck());
  assert.equal(snap.ids.length, 9);
  assert.deepEqual(cleanDeckSnap(snap), snap);
  assert.equal(snapArtFor(snap, "rj45"), null);
});

test("ULT-35: karta vyššieho tieru vráti svoj art", () => {
  const snap = cleanDeckSnap({ ids: ["rj45-sc-patchcord", "router-sfp-modul", "hap-securoserv", "roof-pozostalost-komoda", "arris-santa-wolt", "case-santa-mikulas", "meter-zvaracka-fx39", "pdf-doktor-magneto", "dacia-lambo-777"], lv: [3, 1, 1, 1, 1, 1, 1, 1, 1] });
  assert.ok(snap);
  assert.ok(snapArtFor(snap, "rj45"));
});

test("ULT-35: neplatné snímky sa zahodia", () => {
  assert.equal(cleanDeckSnap(null), null);
  assert.equal(cleanDeckSnap({ ids: ["rj45"] }), null);
  // karta v cudzom slote
  assert.equal(cleanDeckSnap({ ids: ["router", "rj45", "hap", "roof", "arris", "case", "meter", "pdf", "dacia"] }), null);
  assert.equal(cleanDeckSnap({ ids: ["x", "router", "hap", "roof", "arris", "case", "meter", "pdf", "dacia"] }), null);
});
