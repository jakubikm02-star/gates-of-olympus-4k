import { test } from "node:test";
import assert from "node:assert/strict";
import { missTally, tickJob, type JobCard, type JobEvent } from "./spend.ts";
import { createRng, evaluate, generateGrid, tumble } from "./engine.ts";
import type { Cell, PayId } from "./symbols.ts";

let uid = 1;
const pay = (payId: PayId): Cell => ({ uid: uid++, kind: "pay", payId });
const can = (): Cell => ({ uid: uid++, kind: "mult", mult: 2 });

/** Rows top → bottom, written as pay ids ("." = can). */
const board = (rows: string[][]): Cell[][] => rows.map((row) => row.map((x) => (x === "." ? can() : pay(x as PayId))));

const job = (o: Partial<JobCard> = {}): JobCard => ({
  id: "miss", floor: "stred", template: "nevyherne", title: "NEVÝHERNÝ ZBER", detail: "",
  stake: 50, payout: 120, kind: "collect", scope: "base",
  need: 500, have: 0, limit: 200, spun: 0, lockBet: 1, payId: "meter", ...o,
});

const ev = (shownBy: Partial<Record<PayId, number>>, o: Partial<JobEvent> = {}): JobEvent => ({
  win: false, dead: true, tumbles: 0, live: false, ticket: null, pdf: false, signal: 0, clusters: 0, orbs: false,
  pays: [], liveSpin: false, shownBy, ...o,
});

const count = (g: Cell[][], id: PayId) => g.flat().filter((c) => c.kind === "pay" && c.payId === id).length;

/** Gravity + refill exactly like tumble(): survivors keep their uid and fall, new cells get the given symbols per column. */
function refill(g: Cell[][], mask: boolean[][], fresh: PayId[][]): Cell[][] {
  const out: Cell[][] = Array.from({ length: 5 }, () => Array<Cell>(6).fill(null as unknown as Cell));
  for (let c = 0; c < 6; c++) {
    const keep: Cell[] = [];
    for (let r = 4; r >= 0; r--) if (!mask[r][c]) keep.push(g[r][c]);
    const holes = 5 - keep.length;
    for (let i = 0; i < keep.length; i++) out[4 - i][c] = keep[i];
    for (let i = 0; i < holes; i++) out[holes - 1 - i][c] = pay(fresh[c][i]);
  }
  return out;
}

test("spin without tumble: non-winning matching symbols on the reel stop count", () => {
  const g = board([
    ["meter", "rj45", "router", "hap", "roof", "arris"],
    ["meter", "case", "dacia", "pdf", "rj45", "router"],
    ["meter", "hap", "roof", "arris", "case", "dacia"],
    ["pdf", "rj45", "router", "hap", "roof", "arris"],
    ["case", "dacia", "pdf", "rj45", "router", "hap"],
  ]);
  const e = evaluate(g);
  assert.equal(e.winX, 0);
  const t = missTally();
  t.note(g, e.winMask);
  assert.equal(t.result().meter, 3);
  assert.equal(tickJob(job(), ev(t.result())).have, 3);
});

test("spin without tumble: a symbol that won on the reel stop is not non-winning", () => {
  const rows = Array.from({ length: 5 }, () => ["rj45", "router", "hap", "roof", "arris", "case"]);
  for (let i = 0; i < 8; i++) rows[i % 5][Math.floor(i / 5)] = "meter";
  const g = board(rows);
  const e = evaluate(g);
  assert.ok(e.wins.some((w) => w.payId === "meter"));
  const t = missTally();
  t.note(g, e.winMask);
  assert.equal(t.result().meter ?? 0, 0);
});

test("tumble: newly dropped matching non-winning symbols add on top of the reel stop", () => {
  const g0 = board([
    ["rj45", "rj45", "meter", "hap", "roof", "arris"],
    ["rj45", "rj45", "case", "dacia", "pdf", "meter"],
    ["rj45", "rj45", "router", "hap", "roof", "arris"],
    ["rj45", "rj45", "case", "dacia", "pdf", "router"],
    ["hap", "roof", "arris", "case", "dacia", "pdf"],
  ]);
  const e0 = evaluate(g0);
  assert.ok(e0.wins.some((w) => w.payId === "rj45"));
  const t = missTally();
  t.note(g0, e0.winMask);
  assert.equal(t.result().meter, 2);
  // Columns 0 and 1 lose 4 cells each: 3 new meter + 5 other symbols fall in.
  const g1 = refill(g0, e0.winMask, [
    ["meter", "meter", "hap", "roof"],
    ["meter", "router", "case", "pdf"],
    [], [], [], [],
  ]);
  const e1 = evaluate(g1);
  assert.equal(e1.winX, 0);
  t.note(g1, e1.winMask);
  assert.equal(count(g1, "meter"), 5, "2 old + 3 new meter on the board");
  assert.equal(t.result().meter, 5, "2 from the reel stop + 3 newly dropped");
  assert.equal(tickJob(job(), ev(t.result(), { win: true, dead: false, tumbles: 1, pays: ["rj45"] })).have, 5);
});

test("tumble: old non-winning symbols that stayed or fell down are not counted again", () => {
  const g0 = board([
    ["meter", "rj45", "rj45", "hap", "roof", "arris"],
    ["case", "rj45", "rj45", "dacia", "pdf", "meter"],
    ["meter", "rj45", "rj45", "hap", "roof", "arris"],
    ["dacia", "rj45", "rj45", "router", "hap", "meter"],
    ["roof", "arris", "case", "dacia", "pdf", "rj45"],
  ]);
  const e0 = evaluate(g0);
  assert.ok(e0.wins.some((w) => w.payId === "rj45"));
  const t = missTally();
  t.note(g0, e0.winMask);
  assert.equal(t.result().meter, 4);
  // Column 0 has no rj45 (its 2 meter stay), column 5 loses its bottom rj45 (its meter falls one row).
  const g1 = refill(g0, e0.winMask, [[], ["router", "hap", "roof", "case"], ["router", "hap", "roof", "case"], [], [], ["router"]]);
  assert.equal(count(g1, "meter"), 4);
  assert.notEqual(g1[2][5], g0[2][5]);
  t.note(g1, evaluate(g1).winMask);
  assert.equal(t.result().meter, 4, "same 4 pieces, no second count");
  t.note(g1, evaluate(g1).winMask);
  assert.equal(t.result().meter, 4, "same board noted again adds nothing");
});

test("tumble: a newly dropped matching symbol that wins in that step is not counted as non-winning", () => {
  const g0 = board([
    ["rj45", "meter", "rj45", "hap", "roof", "arris"],
    ["rj45", "rj45", "case", "dacia", "pdf", "meter"],
    ["rj45", "rj45", "router", "hap", "roof", "arris"],
    ["rj45", "rj45", "case", "dacia", "pdf", "router"],
    ["meter", "roof", "arris", "case", "dacia", "pdf"],
  ]);
  const e0 = evaluate(g0);
  assert.ok(e0.wins.some((w) => w.payId === "rj45"));
  const t = missTally();
  t.note(g0, e0.winMask);
  assert.equal(t.result().meter, 3);
  const g1 = refill(g0, e0.winMask, [
    ["meter", "meter", "roof"],
    ["meter", "meter"],
    ["meter", "hap"],
    [], [], [],
  ]);
  const e1 = evaluate(g1);
  assert.equal(count(g1, "meter"), 8);
  assert.ok(e1.wins.some((w) => w.payId === "meter"));
  t.note(g1, e1.winMask);
  assert.equal(t.result().meter, 3, "the 5 new meter won, only the 3 from the reel stop count");
  // Meter pops, refill brings 2 new meter that do not win: they count, even though meter paid earlier in the spin.
  const mask1 = e1.winMask.map((row, r) => row.map((v, c) => v && g1[r][c].kind !== "scatter"));
  const g2 = refill(g1, mask1, [["meter"], ["meter"], [], [], [], ["router"]]);
  const e2 = evaluate(g2);
  assert.equal(count(g2, "meter"), 2);
  assert.ok(!e2.wins.some((w) => w.payId === "meter"));
  t.note(g2, e2.winMask);
  assert.equal(t.result().meter, 5);
  assert.equal(tickJob(job(), ev(t.result(), { win: true, dead: false, tumbles: 2, pays: ["rj45", "meter"] })).have, 5);
});

test("OTRS second goal (payIdB) reads the same per-step tally", () => {
  const j = job({ template: "balik", templateB: "nevyherne", kind: "chain", kindB: "collect", payId: undefined, payIdB: "meter", need: 8, needB: 500 });
  const n = tickJob(j, ev({ meter: 6 }, { win: true, dead: false, tumbles: 1, pays: ["meter"] }));
  assert.equal(n.haveB, 6);
});

test("random spins through the real engine: tally = reel stop non-winning + new non-winning pieces per tumble", () => {
  let withTumble = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const rng = createRng(seed);
    let b = generateGrid(rng, false);
    const t = missTally();
    const expect: Partial<Record<PayId, number>> = {};
    const known = new Set<number>();
    for (let step = 0; step < 30; step++) {
      const e = evaluate(b);
      t.note(b, e.winMask);
      b.forEach((row, r) =>
        row.forEach((c, col) => {
          if (known.has(c.uid)) return;
          known.add(c.uid);
          if (c.kind === "pay" && c.payId && !e.winMask[r][col]) expect[c.payId] = (expect[c.payId] ?? 0) + 1;
        }),
      );
      const mask = e.winMask.map((row, r) => row.map((v, c) => v && b[r][c].kind !== "scatter" && b[r][c].kind !== "park"));
      if (e.winX <= 0 || !mask.some((row) => row.some(Boolean))) break;
      withTumble++;
      b = tumble(b, mask, rng, false);
    }
    assert.deepEqual(t.result(), expect, "seed " + seed);
  }
  assert.ok(withTumble > 50, "sample contains tumbles");
});
