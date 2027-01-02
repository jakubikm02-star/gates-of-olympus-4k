import { test } from "node:test";
import assert from "node:assert/strict";
import { LAYER_TIME_MAX, layerEdited, layerEnvelope, layerGainAt, parseFxMap, parseLayerTiming, scheduleLayerEnvelope } from "./sound-fx.ts";

const parse = (extra: Record<string, unknown>) =>
  parseFxMap([{ slot: "birdsChirp", set: 1, effects: [{ id: "e1", weight: 1, layers: [{ id: "l1", src: "birdsChirp", gain: 1, offsetMs: 300, ...extra }] }] }])["1:birdsChirp"].effects[0].layers[0];

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, a + " != " + b);

test("staršia vrstva bez nových polí hrá celý súbor bez zmeny", () => {
  const l = parse({});
  assert.deepEqual(parseLayerTiming(l), { trimStartMs: 0, lengthMs: null, fadeInMs: 0, fadeOutMs: 0 });
  assert.equal(layerEdited(l), false);
  assert.equal(l.offsetMs, 300);
  assert.deepEqual(layerEnvelope(l, 5), { start: 0, end: 5, duration: 5, fadeIn: 0, fadeOut: 0 });
});

test("nové časové polia sa uložia a znova načítajú", () => {
  const t = { trimStartMs: 500, lengthMs: 2000, fadeInMs: 200, fadeOutMs: 600 };
  const l = parse(t);
  assert.deepEqual(parseLayerTiming(l), t);
  assert.deepEqual(parse(JSON.parse(JSON.stringify(l))), l);
  assert.equal(layerEdited(l), true);
});

test("časové polia sa orežú na povolené hodnoty", () => {
  assert.deepEqual(parseLayerTiming({ trimStartMs: -20, lengthMs: 0, fadeInMs: 99_999_999, fadeOutMs: -1 }),
    { trimStartMs: 0, lengthMs: 10, fadeInMs: LAYER_TIME_MAX, fadeOutMs: 0 });
  assert.deepEqual(parseLayerTiming({ trimStartMs: NaN, lengthMs: null, fadeInMs: Infinity, fadeOutMs: 12.6 }),
    { trimStartMs: 0, lengthMs: null, fadeInMs: 0, fadeOutMs: 13 });
  assert.deepEqual(parseLayerTiming({ trimStartMs: "abc", lengthMs: "", fadeInMs: "250", fadeOutMs: {} }),
    { trimStartMs: 0, lengthMs: null, fadeInMs: 250, fadeOutMs: 0 });
});

test("obálka vrstvy: nábeh, plná hlasitosť a dojazd", () => {
  const e = layerEnvelope({ trimStartMs: 1000, lengthMs: 2000, fadeInMs: 500, fadeOutMs: 1000 }, 5);
  assert.deepEqual(e, { start: 1, end: 3, duration: 2, fadeIn: 0.5, fadeOut: 1 });
  near(layerGainAt(e, -0.1), 0);
  near(layerGainAt(e, 0), 0);
  near(layerGainAt(e, 0.25), 0.5);
  near(layerGainAt(e, 0.5), 1);
  near(layerGainAt(e, 0.9), 1);
  near(layerGainAt(e, 1), 1);
  near(layerGainAt(e, 1.5), 0.5);
  near(layerGainAt(e, 2), 0);
  near(layerGainAt(e, 3), 0);

  const calls: [string, number, number][] = [];
  const stop = scheduleLayerEnvelope({
    setValueAtTime: (v, t) => calls.push(["set", v, t]),
    linearRampToValueAtTime: (v, t) => calls.push(["ramp", v, t]),
  }, e, 10);
  near(stop, 12);
  assert.deepEqual(calls, [["set", 0, 10], ["ramp", 1, 10.5], ["set", 1, 11], ["ramp", 0, 12]]);
});

test("orezanie za koncom súboru, dĺžka cez koniec a prekrývajúce sa fade", () => {
  const e = layerEnvelope({ trimStartMs: 4000, lengthMs: 3000, fadeInMs: 3000, fadeOutMs: 1000 }, 5);
  near(e.start, 4); near(e.end, 5); near(e.duration, 1);
  near(e.fadeIn, 0.75); near(e.fadeOut, 0.25);
  const beyond = layerEnvelope({ trimStartMs: 9000 }, 5);
  assert.ok(beyond.start < 5 && beyond.end === 5 && beyond.duration > 0);
  const fast = layerEnvelope({ trimStartMs: 1000, lengthMs: 2000 }, 5, 2);
  near(fast.duration, 1);
});

test("strih uprostred súboru má krátky nábeh a dobeh aj pri nulovom fade", () => {
  const e = layerEnvelope({ trimStartMs: 1000, lengthMs: 1000 }, 5);
  near(e.fadeIn, 0.01); near(e.fadeOut, 0.01);
  const loop = layerEnvelope({ trimStartMs: 1000, lengthMs: 1000, fadeInMs: 100, fadeOutMs: 500 }, 5, 1, true);
  near(loop.fadeIn, 0.1); near(loop.fadeOut, 0);
  near(layerGainAt(loop, 5, true), 1);
});
