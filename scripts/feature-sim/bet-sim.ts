/**
 * ULT-33: base-game outcome per paid spin (natural 4KA TV folded into its trigger spin), in × bet.
 * Prints the dead-spin rate and a 48-bin equal-probability table of the paying spins (bin means keep the RTP),
 * which src/lib/slot/bet-ticket.ts embeds as BET_SPIN_DIST.
 * Run: node --experimental-strip-types scripts/feature-sim/bet-sim.ts [spins]
 */
import { FS_RETRIGGER, FS_SPINS, MAX_WIN_X } from "../../src/lib/slot/symbols.ts";
import { createRng, resolvePaidSpin } from "../../src/lib/slot/engine.ts";

const N = Number(process.argv[2] ?? 300_000);
const rng = createRng(20261215);
const wins: number[] = [];
let dead = 0;
let total = 0;
for (let i = 0; i < N; i++) {
  const s = resolvePaidSpin(rng, { ante: false, free: false, globalMult: 0 });
  let paid = s.paidX;
  if (s.paidX <= 0) dead += 1;
  if (s.triggeredFs && !s.hitMax) {
    let left = FS_SPINS;
    let gm = 0;
    while (left > 0) {
      left -= 1;
      const fs = resolvePaidSpin(rng, { ante: false, free: true, globalMult: gm, capRemain: MAX_WIN_X - paid });
      gm = fs.globalMult;
      paid += fs.paidX;
      if (fs.retrigger) left += FS_RETRIGGER;
      if (fs.hitMax || paid >= MAX_WIN_X) break;
    }
  }
  total += paid;
  if (paid > 0) wins.push(paid);
}
wins.sort((a, b) => a - b);
const BINS = 48;
const bins: number[] = [];
for (let b = 0; b < BINS; b++) {
  const lo = Math.floor((b * wins.length) / BINS);
  const hi = Math.floor(((b + 1) * wins.length) / BINS);
  let s = 0;
  for (let i = lo; i < hi; i++) s += wins[i];
  bins.push(+(s / Math.max(1, hi - lo)).toFixed(3));
}
console.log(JSON.stringify({ n: N, rtp: +(total / N).toFixed(4), deadRate: +(dead / N).toFixed(4), payRate: +(wins.length / N).toFixed(4), bins }));
