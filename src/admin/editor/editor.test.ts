import { test } from "node:test";
import assert from "node:assert/strict";
import { applyFades, applyGain, crossfadeLoop, curveAt, dbToLin, len, loudness, peak, silenceBounds, snapZero, timePitch, type Pcm } from "./dsp.ts";
import * as E from "./edl.ts";
import { assemble, encodeMp3, encodeWav, renderDoc, type Mp3Ctor } from "./render.ts";
import { BUILTIN_LUFS } from "./loudness-table.ts";
import { BUILTIN_DUR } from "../durations.ts";

const R = 44100;
const sine = (sec: number, hz = 440, amp = 0.3, ch = 1): Pcm => ({ rate: R, ch: Array.from({ length: ch }, () => Float32Array.from({ length: Math.round(sec * R) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / R))) });
const freq = (p: Pcm) => { const c = p.ch[0], a = c.length >> 2, b = a * 3; let z = 0; for (let i = a; i < b; i++) if (c[i] < 0 && c[i + 1] >= 0) z++; return (z * R) / (b - a); };
const near = (a: number, b: number, tol: number) => assert.ok(Math.abs(a - b) <= tol, a + " !~ " + b);

test("loudness follows BS.1770", () => {
  near(loudness(sine(3, 997, 0.1, 2)), -20, 0.2);
  near(loudness(sine(3, 997, 0.1, 1)), -20, 0.2);
  near(loudness(sine(3, 997, 0.1, 2), "short"), -20, 0.2);
  assert.equal(loudness({ rate: R, ch: [new Float32Array(R)] }), -Infinity);
});
test("stretch keeps pitch, speed moves it, pitch keeps length", () => {
  const p = sine(2);
  const s = timePitch(p, 1.5, 1, 0); assert.equal(len(s), 3 * R); near(freq(s), 440, 8);
  const f = timePitch(p, 1, 1.5, 0); near(len(f), (2 * R) / 1.5, 1); near(freq(f), 660, 8);
  const q = timePitch(p, 1, 1, -12); assert.equal(len(q), 2 * R); near(freq(q), 220, 6);
});
test("zero crossing, silence, fades, limiter, loop", () => {
  const p = sine(1); assert.ok(Math.abs(p.ch[0][snapZero(p, 1025)]) < 0.03);
  const q: Pcm = { rate: R, ch: [new Float32Array(3 * R)] }; q.ch[0].set(p.ch[0], R);
  const [a, b] = silenceBounds(q); near(a, R, 300); near(b, 2 * R, 1000);
  applyFades(p, 0.2, 0.2, "smooth"); assert.equal(p.ch[0][0], 0); assert.ok(p.ch[0][R - 1] === 0);
  for (const c of ["linear", "smooth", "soft", "fast"] as const) { near(curveAt(c, 0), 0, 1e-9); near(curveAt(c, 1), 1, 1e-9); }
  const l = sine(1); assert.ok(applyGain(l, dbToLin(20)) > 5); assert.ok(peak(l) <= dbToLin(-1) + 1e-4);
  const x = sine(1, 441.3), y = crossfadeLoop(x, 0.1);
  assert.equal(len(y), R - 4410); assert.ok(Math.abs(y.ch[0][0] - y.ch[0][len(y) - 1]) < 0.05);
});
test("edit list: trim, cut, reverse, split", () => {
  const d = E.newDoc(10000);
  assert.deepEqual(E.keep(d, R, 1000, 3000).clips[0].segs, [{ a: 1000, b: 3000 }]);
  assert.deepEqual(E.cut(d, R, 1000, 3000).clips[0].segs, [{ a: 0, b: 1000 }, { a: 3000, b: 10000 }]);
  assert.equal(E.cut(d, R, 0, 10000), d);
  const r = E.reverse(d, R);
  assert.deepEqual(E.keep(r, R, 0, 1000).clips[0].segs, [{ a: 9000, b: 10000, rev: true }]);
  assert.deepEqual(E.reverse(r, R).clips[0].segs, d.clips[0].segs);
  const s = E.split(d, R, 4000); assert.equal(s.clips.length, 2); assert.equal(E.split(d, R, 10), d);
  assert.deepEqual(E.merge(s, 1).clips[0].segs, d.clips[0].segs);
  assert.equal(E.dropClip(s, 1).clips.length, 1);
  const st = E.setFx(d, { stretch: 2 });
  assert.deepEqual(E.keep(st, R, 2000, 4000).clips[0].segs, [{ a: 1000, b: 2000 }]);
  const ramp: Pcm = { rate: R, ch: [Float32Array.from({ length: 100 }, (_, i) => i)] };
  assert.equal(assemble(ramp, [{ a: 0, b: 100, rev: true }]).ch[0][0], 99);
});
test("history", () => {
  const h = new E.History(0);
  h.push(1, "g", 0); h.push(2, "g", 100); h.push(3, "", 200);
  assert.equal(h.undo(), 2); assert.equal(h.undo(), 0); assert.equal(h.canUndo, false); assert.equal(h.redo(), 2);
  h.push(9); assert.equal(h.canRedo, false);
});
test("render matches layout and normalizes each clip", () => {
  const p = sine(2, 440, 0.05, 2);
  const d = E.setFx(E.split(E.newDoc(len(p)), R, R), { stretch: 1.2, norm: -16, xfade: 0.1 });
  const { info, pcm } = renderDoc(p, d.clips, "long");
  const l = E.layout(d, R);
  assert.equal(len(pcm), E.totalLen(l));
  info.clips.forEach((c, i) => { assert.equal(c.start, l[i].start); near(c.lufs!, -16, 0.5); });
});
test("target and warnings", () => {
  assert.equal(E.targetLufs([{ lufs: -20, cue: 1, file: 1 }], 1), -20);
  near(E.targetLufs([{ lufs: -20, cue: 0.5, file: 1 }], 1)!, -26, 0.05);
  assert.equal(E.targetLufs([{ lufs: -20, cue: 0, file: 1 }], 0), -20);
  assert.equal(E.targetLufs([], 1), null);
  assert.equal(E.lengthWarning(2, 1.8, 2.2), null);
  assert.equal(E.lengthWarning(6, 2, 2)?.level, "warn");
  assert.equal(E.lengthWarning(0.5, 2, 2)?.level, "warn");
  assert.equal(E.lengthWarning(0.3, 100, 100, { music: true })?.level, "block");
  for (const k of Object.keys(BUILTIN_DUR)) assert.ok(BUILTIN_LUFS[k], k);
});
test("encoders", async () => {
  assert.equal(encodeWav(sine(0.1)).length, 44 + 8820);
  const { Mp3Encoder } = await import("../../../admin-android/third_party/lamejs/lamejs.js");
  const m = encodeMp3(sine(1, 440, 0.3, 2), Mp3Encoder as Mp3Ctor);
  assert.equal(m[0], 0xff); near(m.length, 20000, 2500);
});
