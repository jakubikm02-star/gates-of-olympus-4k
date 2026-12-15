/**
 * ULT-34: 4KA TV Kontraband nosiče. Koľko plechoviek padne v 4KA TV a koľko z nich je na výhernom spine.
 * node --experimental-strip-types scripts/feature-sim/kontraband-can-sim.ts
 */
import { createRng, resolvePaidSpin } from "../../src/lib/slot/engine.ts";
import { FS_SPINS, FS_RETRIGGER } from "../../src/lib/slot/symbols.ts";
import { KONTRA_CAN_P } from "../../src/lib/slot/kontra-can.ts";

const rng = createRng(3434);
const BASE = 2_000_000;
let trig = 0;
for (let i = 0; i < BASE; i++) if (resolvePaidSpin(rng, { ante: false, globalMult: 0 }).triggeredFs) trig++;
const BONUSES = 40_000;
let spins = 0, cans = 0, liveCans = 0, deadCans = 0, winSpins = 0;
const perBonusAll: number[] = [], perBonusLive: number[] = [];
for (let b = 0; b < BONUSES; b++) {
  let left = FS_SPINS, gm = 0, all = 0, live = 0;
  while (left > 0) {
    left--; spins++;
    const s = resolvePaidSpin(rng, { ante: false, free: true, globalMult: gm });
    gm = s.globalMult;
    all += s.orbs;
    if (s.sequenceX > 0) { winSpins++; live += s.orbs; } else deadCans += s.orbs;
    if (s.retrigger) left += FS_RETRIGGER;
  }
  cans += all; liveCans += live; perBonusAll.push(all); perBonusLive.push(live);
}
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const out = {
  baseSpinsPerBonus: +(BASE / trig).toFixed(1),
  fsSpinsPerBonus: +(spins / BONUSES).toFixed(2),
  cansPerBonus: +mean(perBonusAll).toFixed(3),
  liveCansPerBonus: +mean(perBonusLive).toFixed(3),
  liveShare: +(liveCans / cans).toFixed(3),
  winSpinShare: +(winSpins / spins).toFixed(3),
  pBonusZeroLive: +(perBonusLive.filter((x) => x === 0).length / BONUSES).toFixed(3),
};
console.log(JSON.stringify(out, null, 1));
// Ekonomika nosiča: tikety ~7 kusov / 1 000 spinov (5,6 tiketu × 1,25 kusu, ULT-27).
const TICKET_PER_1K = 7;
const bonusPer1k = 1000 / out.baseSpinsPerBonus;
for (const p of [0.077, 0.12, KONTRA_CAN_P, 0.25]) {
  const live = out.liveCansPerBonus * p;
  const any = out.cansPerBonus * p;
  console.log(
    "p=" + p,
    "| zber pri výhre: " + live.toFixed(2) + "/bonus, " + (live * bonusPer1k).toFixed(2) + "/1000 spinov (+" + Math.round((live * bonusPer1k * 100) / TICKET_PER_1K) + " %)",
    "| zber vždy: " + any.toFixed(2) + "/bonus, " + (any * bonusPer1k).toFixed(2) + "/1000 spinov (+" + Math.round((any * bonusPer1k * 100) / TICKET_PER_1K) + " %)",
  );
}
