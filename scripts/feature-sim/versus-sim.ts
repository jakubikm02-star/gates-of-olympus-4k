/**
 * VERSUS: simulácia dĺžky súboja so skutočným enginom a pravidlami HP fronty.
 * node --experimental-strip-types scripts/feature-sim/versus-sim.ts [počet súbojov]
 */
import { createRng, evaluate, generateGrid, tumble, zeusDrop, zeusDropCount } from "../../src/lib/slot/engine.ts";
import { combatStep, emptySlotMeters, type SlotMeters } from "../../src/lib/slot/duel-hp.ts";
import { commitHpSpin, hpSpinBaseMeters, startDuel, type HpQueuedStep } from "../../src/lib/slot/duel.ts";
import { HEAL_TABLE, averageHealPct, healDropCount, markHealCans, newSpinBudget } from "../../src/lib/slot/versus-combat.ts";

const N = Number(process.argv[2]) || 1000;
const rng = createRng(20261229);
const HP = 10000;

interface Stats { spins: number; dmg: number; heal: number; healDrops: number; maxHit: number; maxSpin: number }
const fresh = (): Stats => ({ spins: 0, dmg: 0, heal: 0, healDrops: 0, maxHit: 0, maxSpin: 0 });

function mask(b: ReturnType<typeof generateGrid>, m: boolean[][]) {
  return m.map((row, r) => row.map((v, c) => (b[r]![c]!.kind === "scatter" ? false : v)));
}

function spin(meters: SlotMeters, heal: boolean, s: Stats): HpQueuedStep[] {
  const budget = newSpinBudget();
  const drop = (g: ReturnType<typeof generateGrid>) => {
    if (!heal) return g;
    const d = zeusDrop(g, rng, healDropCount(rng));
    return markHealCans(d.grid, d.drops, rng);
  };
  let b = drop(generateGrid(rng, false));
  const steps: HpQueuedStep[] = [];
  for (let i = 0; i < 30; i++) {
    const ev = evaluate(b);
    const st = combatStep(budget, meters, b, ev.wins, 1, HP);
    meters = st.meters;
    steps.push(st.step);
    s.healDrops += st.heals.length;
    for (const h of st.hits) s.maxHit = Math.max(s.maxHit, h.pct);
    if (!st.hits.length) break;
    b = drop(tumble(b, mask(b, ev.winMask), rng, false));
  }
  s.spins++; s.dmg += budget.dmg; s.heal += budget.heal; s.maxSpin = Math.max(s.maxSpin, budget.dmg);
  return steps;
}

const q = (a: number[], p: number) => a[Math.min(a.length - 1, Math.floor(a.length * p))]!;

function run(heal: boolean) {
  const s = fresh();
  const len: number[] = [];
  let healed = 0;
  for (let f = 0; f < N; f++) {
    let d = startDuel({ mode: "hp", kind: "online", bet: 1, seatHp: [HP, HP] });
    let k = 0;
    while (d.phase === "play" && k < 400) {
      for (const seat of [0, 1]) {
        if (d.phase !== "play") break;
        const steps = spin(hpSpinBaseMeters(d, seat), heal, s);
        let hp = d.seats[seat]!.hp!;
        for (const st of steps) { const h = Math.min(HP - hp, ((st.healPct ?? 0) / 100) * HP); if (hp > 0) { healed += h; hp += h; } }
        d = commitHpSpin(d, seat, { steps });
      }
      k++;
    }
    len.push(k);
  }
  len.sort((a, b) => a - b);
  console.log(`${heal ? "S liečením " : "Bez liečenia"}: spiny na hráča priemer ${(len.reduce((a, b) => a + b, 0) / N).toFixed(1)}, p10 ${q(len, 0.1)}, medián ${q(len, 0.5)}, p90 ${q(len, 0.9)}, min ${len[0]}, max ${len[N - 1]}`);
  console.log(`  damage/spin ${(s.dmg / s.spins).toFixed(2)} % HP, najväčší zásah ${s.maxHit.toFixed(1)} %, najväčší spin ${s.maxSpin.toFixed(1)} %` + (heal ? `, liek raz za ${(s.spins / s.healDrops).toFixed(1)} spinu, padnuté ${(s.heal / s.spins).toFixed(2)} %/spin, využité ${((healed / HP) * 100 / s.spins).toFixed(2)} %/spin` : ""));
}

/** Staré pravidlo: výhra × nazbieraný počet, HP = kusy × stávka × 10. */
function old(pieces: number) {
  const max = pieces * 10;
  const len: number[] = [];
  let ko = 0, hits = 0;
  for (let f = 0; f < Math.min(N, 300); f++) {
    const hp = [max, max]; const m = [emptySlotMeters(), emptySlotMeters()];
    let k = 0;
    outer: while (k < 400) {
      k++;
      for (const seat of [0, 1]) {
        let b = generateGrid(rng, false);
        b = zeusDrop(b, rng, zeusDropCount(rng, false, false)).grid;
        for (;;) {
          const ev = evaluate(b);
          const st = combatStep(newSpinBudget(), m[seat]!, b, ev.wins, 1, max);
          m[seat] = st.meters;
          for (const h of st.hits) { const dmg = h.winCredits * h.meterBefore; if (dmg > 0) { hits++; if (dmg >= max) ko++; } hp[1 - seat]! -= dmg; }
          if (hp[1 - seat]! <= 0) break outer;
          if (!st.hits.length) break;
          b = tumble(b, mask(b, ev.winMask), rng, false);
        }
      }
    }
    len.push(k);
  }
  len.sort((a, b) => a - b);
  console.log(`Staré pravidlo (${pieces} kusov): medián ${q(len, 0.5)} spinov, ${((ko / hits) * 100).toFixed(0)} % zásahov ≥ 100 % HP`);
}

console.log(`Priemerný liek ${averageHealPct().toFixed(2)} % HP, súčet váh ${HEAL_TABLE.reduce((a, r) => a + r.weight, 0)}`);
run(false);
run(true);
old(15);
old(60);
