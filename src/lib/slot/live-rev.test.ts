import { test } from "node:test";
import assert from "node:assert/strict";

const ls = new Map<string, string>();
const g = globalThis as Record<string, unknown>;
g.localStorage = { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) };
g.window = {};
let calls = 0;
const row = { vol: 1, fade: 1, cues: 1, titles: 1, names: 1, cfg: 1 };
g.fetch = async () => { calls += 1; return new Response(JSON.stringify([row])); };
const L = await import("./live-rev.ts");
const hit = { fresh: false, ageMs: 1000 };

test("one version read for all sections; data only when the version moved", async () => {
  const plans = await Promise.all(L.SECTIONS.map((s) => L.revPlan(s, hit)));
  assert.equal(calls, 1);
  for (const p of plans) { assert.equal(p.skip, false); p.done(); }
  assert.equal((await L.revPlan("vol", hit)).skip, true);
  assert.equal((await L.revPlan("vol", null)).skip, false);
  assert.equal((await L.revPlan("vol", hit, { force: true })).skip, false);
  assert.equal((await L.revPlan("vol", hit, { tag: "200" })).skip, false);
  L.noteRevs({ ...row, vol: 2 });
  assert.equal((await L.revPlan("vol", hit)).skip, false);
  assert.equal((await L.revPlan("fade", hit)).skip, true);
  assert.equal(L.parseRevs([{}]), null);
});
