import { test } from "node:test";
import assert from "node:assert/strict";
import { fileGain, setGain, trimGain, createSetRotation, emptySetup, isVariantKey, newVariantKey, parseSetup, pickFrom, playableSets, rollSet, setAntiSlot, slotPool, slotTouched } from "./sound-sets.ts";

const v = (key: string, slot: string, set = 1) => ({ key, slot, set, label: "", dur: 3 });
const two = parseSetup({ sets: [{ id: 1, name: "Set 1", active: true }, { id: 2, name: "Set 2", active: true }, { id: 3, name: "Set 3", active: true }, { id: 4, name: "Set 4", active: false }],
  variants: [v("xv_aaaaaaaa", "bed", 2), v("xv_bbbbbbbb", "bed", 4), v("xv_cccccccc", "land2"), v("bad", "bed")], slots: [{ key: "land", off: true }] })!;

test("empty setup changes nothing and uses no randomness", () => {
  const s = emptySetup();
  assert.equal(slotTouched(s, "land2"), false);
  assert.deepEqual(playableSets(s), [1]);
  assert.equal(rollSet([1], () => { throw new Error("rand"); }), 1);
  assert.equal(parseSetup({}), null);
  assert.equal(parseSetup([]), null);
});
test("parse and pools", () => {
  assert.equal(two.variants.length, 3);
  assert.deepEqual(parseSetup(JSON.parse(JSON.stringify(two))), two);
  assert.deepEqual(playableSets(two), [1, 2]);
  assert.ok(slotTouched(two, "land3"));
  assert.deepEqual(slotPool(two, "land3").map((p) => p.src + ">" + p.bus), ["land2>land2", "land3>land3", "xv_cccccccc>land"]);
  assert.deepEqual(slotPool(two, "bed", 2).map((p) => p.src), ["xv_aaaaaaaa"]);
  assert.deepEqual(playableSets({ ...two, sets: two.sets.map((s) => ({ ...s, active: false })) }), [1]);
  assert.ok(isVariantKey(newVariantKey()));
});
test("rotation keeps the set until the bonus ends, then rerolls uniformly", () => {
  let saved: number | null = null, r = 0.9;
  const rot = createSetRotation({ load: () => saved, save: (i) => (saved = i), rand: () => r });
  assert.equal(rot.update([1, 2]), 2);
  r = 0.1;
  assert.equal(rot.update([1, 2]), 2);
  assert.equal(createSetRotation({ load: () => saved }).update([1, 2]), 2);
  assert.equal(rot.reroll(), 1);
  assert.equal(rot.update([2]), 2);
  let seed = 7; const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let n = 0; for (let i = 0; i < 10000; i++) if (rollSet([1, 2], rand) === 2) n++;
  assert.ok(n > 4700 && n < 5300, String(n));
});
test("pick and anticipation chain", () => {
  const p = [{ src: "a" }, { src: "b" }];
  assert.equal(pickFrom(p, "a", () => 0)!.src, "b");
  assert.equal(pickFrom([], undefined), null);
  assert.equal(setAntiSlot("anticipation3", (k) => k === "anticipate"), "anticipate");
  assert.equal(setAntiSlot("anticipate", (k) => k === "anticipation2"), null);
});

test("set and file gain", () => {
  assert.equal(trimGain(0.69, 1, 1), 1);
  assert.equal(trimGain(2, 1, 1), 1);
  assert.ok(Math.abs(trimGain(0.5, 0.5, 1.5) - 0.75) < 1e-9);
  assert.equal(trimGain(0.5, 1.5, 2), 3);
  assert.equal(trimGain(1, 1.5, 2), 2);
  assert.equal(trimGain(2, 1.5, 1), 1);
  assert.equal(trimGain(1, 1, 0), 0);
  const s = parseSetup({ sets: [{ id: 1, active: true, gain: 5 }], variants: [{ ...v("xv_aaaaaaaa", "coin"), gain: 0.4 }], slots: [{ key: "win", gain: 1.2 }] })!;
  assert.deepEqual([setGain(s, 1), setGain(s, 9), fileGain(s, "xv_aaaaaaaa"), fileGain(s, "win"), fileGain(s, "coin")], [1.5, 1, 0.4, 1.2, 1]);
  assert.equal(slotTouched(s, "win"), false);
});
