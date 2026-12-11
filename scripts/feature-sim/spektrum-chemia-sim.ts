/**
 * PARKVOLT SPEKTRUM — CHÉMIA PLECHOVIEK, CRN sim. Same engine stream with and without the colour layer
 * (the colours use their own side seed), so the base spins match 1:1. Direct base-game pay only
 * (ZÁSAH heat / bar from colours are counted, not valued). No network.
 *   node --experimental-strip-types scripts/feature-sim/spektrum-chemia-sim.ts <spins> <seed>
 */
import { createRng, listOrbs, resolvePaidSpin } from "../../src/lib/slot/engine.ts";
import { RANK_PERKS } from "../../src/lib/slot/ranks.ts";
import { SPECTRUM_TUNE, applySpectrum, emptySpectrum, hash32 } from "../../src/lib/slot/spectrum.ts";
// SPEK_P="a,b,…" / SPEK_REACT / SPEK_HOLE override the shipped tune for tuning runs.
const tune = {
  ...SPECTRUM_TUNE,
  ...(process.env.SPEK_P ? { p: process.env.SPEK_P.split(",").map(Number) } : {}),
  ...(process.env.SPEK_REACT ? { reactP: Number(process.env.SPEK_REACT) } : {}),
  ...(process.env.SPEK_HOLE ? { holeP: Number(process.env.SPEK_HOLE) } : {}),
};

const n = Number(process.argv[2] ?? 10_000);
const seed = Number(process.argv[3] ?? 1);
const perk = RANK_PERKS.find((p) => p.id === "nekonecno") ?? RANK_PERKS[0];
const rng = createRng(seed * 7919 + 17);
const spec = emptySpectrum();
const playerId = "sim-park";
let paidB = 0;
let paidS = 0;
let wins = 0;
let coloredWins = 0;
let pos = 0;
let neg = 0;
let heat = 0;
let pity = 0;
let parked = 0;
let carryUsed = 0;
const combos: Record<string, number> = { fusion: 0, reaction: 0, backfire: 0, clash: 0, hole: 0, triad: 0 };
const faces = { good: 0, bad: 0 };
let maxS = 0;
let fsB = 0;
let fsBlocked = 0;
let yellowArms = 0;
let siphon = 0;
let locks = 0;
let lockUsed = 0;
let morphs = 0;
let drains = 0;
for (let i = 0; i < n; i++) {
  const day = new Date(Date.UTC(2026, 0, 1) + Math.floor(i / 1000) * 86_400_000).toISOString().slice(0, 10);
  const sp = resolvePaidSpin(rng, { ante: false, globalMult: 0, orbBonus: perk.orbBonus });
  const fx = applySpectrum(
    spec,
    {
      sequenceX: sp.sequenceX,
      orbSum: sp.orbSum,
      tumbles: sp.tumbles,
      orbs: listOrbs(sp.board).map((o) => ({ uid: o.uid, mult: o.mult })),
      hitMax: sp.hitMax,
      basePaidX: sp.paidX,
      grid: sp.board,
      fsTrigger: sp.triggeredFs,
    },
    createRng(hash32(`${playerId}|${i}|${seed}|sp`)),
    { day, playerId },
    undefined,
    tune,
  );
  paidB += sp.paidX;
  paidS += fx.paidX;
  maxS = Math.max(maxS, fx.paidX);
  if (sp.sequenceX > 0) wins += 1;
  if (fx.touched) {
    coloredWins += 1;
    if (fx.tone === "good") pos += 1;
    else if (fx.tone === "bad") neg += 1;
  }
  for (const c of fx.cans) if (c.good === true) faces.good += 1; else if (c.good === false) faces.bad += 1;
  if (fx.combo) combos[fx.combo.kind] += 1;
  if (sp.triggeredFs) {
    fsB += 1;
    if (fx.blockBonus) fsBlocked += 1;
  }
  if (fx.yellowArm) yellowArms += 1;
  if (fx.ulicaX > 0 && fx.paidX === 0) siphon += 1;
  if (fx.cans.some((c) => c.good && c.color === 3 && c.label.startsWith("ZÁMOK"))) locks += 1;
  lockUsed += fx.lockUsed;
  if (fx.morph) morphs += 1;
  if (fx.drain > 0) drains += 1;
  heat += fx.heat;
  pity += fx.pity;
  parked += fx.ulicaX;
  carryUsed += fx.carryUsed;
}
const per100 = (x: number) => +((x / n) * 100).toFixed(3);
const totalCombos = Object.values(combos).reduce((s, v) => s + v, 0);
console.log(
  JSON.stringify({
    spins: n,
    seed,
    rtpBaseOff: +(paidB / n).toFixed(5),
    rtpBaseOn: +(paidS / n).toFixed(5),
    deltaPp: +(((paidS - paidB) / n) * 100).toFixed(3),
    parkedTo1FttbPp: +((parked / n) * 100).toFixed(3),
    winsPer100: per100(wins),
    touchedPer100: per100(coloredWins),
    positivePct: coloredWins ? +((pos / coloredWins) * 100).toFixed(1) : 0,
    negativePct: coloredWins ? +((neg / coloredWins) * 100).toFixed(1) : 0,
    faceGood: faces.good,
    faceBad: faces.bad,
    combosPer100: per100(totalCombos),
    combosPer100By: Object.fromEntries(Object.entries(combos).map(([k, v]) => [k, per100(v)])),
    heatPer100: per100(heat),
    pityPer100: per100(pity),
    carryUsedPer100: per100(carryUsed),
    maxPaidOn: +maxS.toFixed(1),
    fsTriggersPer100: per100(fsB),
    fsBlockedPer100: per100(fsBlocked),
    fsBlockedShare: fsB ? +((fsBlocked / fsB) * 100).toFixed(2) : 0,
    yellowArmsPer100: per100(yellowArms),
    siphonPer100: per100(siphon),
    locksPer100: per100(locks),
    lockUsedPer100: per100(lockUsed),
    morphsPer100: per100(morphs),
    drainsPer100: per100(drains),
  }),
);
