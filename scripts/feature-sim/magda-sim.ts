/**
 * MAGDA OD VEDĽA: dopad premeny negatívnych Spektrum plechoviek na RTP základnej hry.
 * Rovnaký prúd enginu pre všetky šance (CRN), každá šanca má vlastný stav Spektra.
 *   node --experimental-strip-types scripts/feature-sim/magda-sim.ts <spins> <seed> [0,0.05,0.1]
 * Priama výplata základných spinov + hodnota odblokovaných 4KA TV. ZÁSAH, cashback a zámok vo free spinoch sa neoceňujú.
 */
import { createRng, listOrbs, resolvePaidSpin } from "../../src/lib/slot/engine.ts";
import { applySpectrum, emptySpectrum, hash32 } from "../../src/lib/slot/spectrum.ts";
import { FS_SPINS, FS_RETRIGGER, MAX_WIN_X } from "../../src/lib/slot/symbols.ts";

const n = Number(process.argv[2] ?? 100_000);
const seed = Number(process.argv[3] ?? 1);
const chances = (process.argv[4] ?? "0,0.08,0.16,0.24,0.48").split(",").map(Number);

const fsRng = createRng(seed * 31 + 5);
let fsSum = 0;
const FS_N = 400;
for (let k = 0; k < FS_N; k++) {
  let left = FS_SPINS, gm = 0, tot = 0;
  while (left-- > 0) {
    const fs = resolvePaidSpin(fsRng, { ante: false, free: true, globalMult: gm, capRemain: MAX_WIN_X - tot });
    gm = fs.globalMult;
    tot += fs.paidX;
    if (fs.retrigger) left += FS_RETRIGGER;
    if (fs.hitMax || tot >= MAX_WIN_X) break;
  }
  fsSum += tot;
}
const fsEv = fsSum / FS_N;

const rng = createRng(seed * 7919 + 17);
const playerId = "sim-magda";
const arms = chances.map((p) => ({ p, spec: emptySpectrum(), r: createRng(seed * 104729 + 3), paid: 0, parked: 0, rolls: 0, saved: 0, savedSpins: 0, blocked: 0, pity: 0, cash: 0, drain: 0 }));
let classic = 0, triggers = 0;
for (let i = 0; i < n; i++) {
  const day = new Date(Date.UTC(2026, 0, 1) + Math.floor(i / 500) * 86_400_000).toISOString().slice(0, 10);
  const sp = resolvePaidSpin(rng, { ante: false, globalMult: 0 });
  classic += sp.paidX;
  if (sp.triggeredFs) triggers++;
  const input = {
    sequenceX: sp.sequenceX, orbSum: sp.orbSum, tumbles: sp.tumbles,
    orbs: listOrbs(sp.board).map((o) => ({ uid: o.uid, mult: o.mult })),
    hitMax: sp.hitMax, basePaidX: sp.paidX, grid: sp.board, fsTrigger: sp.triggeredFs,
  };
  const h = hash32(`${playerId}|${i}|${seed}|sp`);
  for (const a of arms) {
    const u = a.r();
    let k = 0;
    const fx = applySpectrum(a.spec, input, createRng(h), { day, playerId }, {
      rescue: () => { a.rolls++; const hit = ((u + 0.6180339887 * k++) % 1) < a.p; if (hit) a.saved++; return hit; },
    });
    a.paid += fx.paidX;
    a.parked += fx.ulicaX;
    a.pity += fx.pity;
    a.cash += fx.cashbackDelta;
    a.drain += fx.drain;
    if (fx.cans.some((c) => c.rescued)) a.savedSpins++;
    if (sp.triggeredFs && fx.blockBonus) a.blocked++;
  }
}
console.log(JSON.stringify({ n, seed, classic, triggers, fsEv, arms: arms.map(({ spec: _s, r: _r, ...a }) => a) }));
