import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveEffects, effectsOf, isLayerKey, musicStart, parseFxMap, pickEffect, defaultMusic, type FxEffect } from "./sound-fx.ts";
import { emptySetup } from "./sound-sets.ts";

const fx = (id: string, weight = 1, layers = 1): FxEffect => ({ id, label: "", weight, layers: Array.from({ length: layers }, (_, i) => ({ id: id + i, src: "s" + i, label: "", gain: 1, offsetMs: 0 })) });

test("existujúci slot sa bez uloženia odvodí ako Efekt 1..N, každý s jednou vrstvou", () => {
  const pool = [{ src: "hit", label: "Pôvodný zvuk" }, { src: "xv_abcd1234", label: "Druhý" }, { src: "xv_ffff0000", label: "Tretí" }];
  const d = deriveEffects(emptySetup(), "hit", 1, pool);
  assert.equal(d.length, 3);
  d.forEach((e, i) => { assert.equal(e.layers.length, 1); assert.equal(e.layers[0].src, pool[i].src); assert.equal(e.layers[0].gain, 1); assert.equal(e.layers[0].offsetMs, 0); assert.equal(e.weight, 1); });
  const one = effectsOf({}, emptySetup(), "solo", 1, [{ src: "solo", label: "Pôvodný zvuk" }]);
  assert.equal(one.stored, false);
  assert.equal(one.effects.length, 1);
  assert.equal(one.effects[0].layers[0].src, "solo");
});

test("náhodný výber je vážený a neopakuje posledný efekt, ak je z čoho vyberať", () => {
  const list = [fx("a", 1), fx("b", 4), fx("c", 1), fx("d", 0)];
  const seq: number[] = [];
  let last: string | undefined;
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 400; i++) {
    const e = pickEffect(list, last)!;
    const n = list.indexOf(e) + 1;
    if (seq.length) assert.notEqual(n, seq[seq.length - 1]);
    assert.notEqual(n, 4);
    seq.push(n);
    last = e.id;
  }
  const count = (n: number) => seq.filter((x) => x === n).length;
  assert.ok(count(2) > count(1), `váha 3 má padať častejšie: ${count(1)} vs ${count(2)}`);
  console.log("demo poradie:", seq.slice(0, 24).map((n) => "Efekt " + n).join(" → "));
  assert.equal(pickEffect([fx("only")], "only")!.id, "only");
  assert.equal(pickEffect([fx("empty", 1, 0)], undefined), null);
});

test("uložený záznam sa načíta a oreže na limity", () => {
  const map = parseFxMap([{ slot: "ev_versus_crit", set: 1, effects: [{ id: "e1", weight: 2, layers: [{ id: "l1", src: "xl_0123456789abcdef", gain: 5, offsetMs: 99999 }, { src: "bad key!" }] }], music: null }]);
  const s = map["1:ev_versus_crit"];
  assert.equal(s.effects[0].layers.length, 1);
  assert.equal(s.effects[0].layers[0].gain, 2);
  assert.equal(s.effects[0].layers[0].offsetMs, 10000);
  assert.ok(isLayerKey("xl_0123456789abcdef"));
  assert.ok(!isLayerKey("xv_0123456789abcdef"));
});

test("náhodný štart hudby rešpektuje rozsah", () => {
  const m = { ...defaultMusic("bed", true), randomStart: true, startMin: 60, startMax: 120 };
  for (let i = 0; i < 50; i++) { const t = musicStart(m, 300, () => i / 49); assert.ok(t >= 60 && t <= 120, String(t)); }
  assert.equal(musicStart({ ...m, randomStart: false }, 300), 0);
  assert.equal(defaultMusic("bed", true).randomStart, true);
  assert.equal(defaultMusic("bed", true).loop, true);
});
