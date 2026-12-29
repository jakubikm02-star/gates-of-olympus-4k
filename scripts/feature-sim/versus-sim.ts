/**
 * VERSUS: simulácia dĺžky súboja so skutočným enginom, kartami a pravidlami damage.
 * node --experimental-strip-types scripts/feature-sim/versus-sim.ts [počet súbojov na riadok]
 * Počty kusov zbierky sú predpoklad (skutočné zbierky hráčov nie sú k dispozícii).
 */
import { DECK_SYMBOLS, DECK_TIERS, SLOT_PAY_IDS, deckTier, starterDeck, type ProRank } from "../../src/lib/slot/deck.ts";
import { createRng, evaluate, generateGrid, tumble, zeusDrop } from "../../src/lib/slot/engine.ts";
import { HP_MULTIPLIER, combatStep, deckSlotPower, emptySlotMeters } from "../../src/lib/slot/duel-hp.ts";
import { healDropCount, markHealCans, newSpinBudget } from "../../src/lib/slot/versus-combat.ts";

const N = Number(process.argv[2]) || 600;
const rng = createRng(20261229);
const CAP = 200;

type Trace = { hits: [number, number][]; heal: number }[];
function trace(): Trace {
  let m = emptySlotMeters();
  const out: Trace = [];
  for (let i = 0; i < CAP; i++) {
    const budget = newSpinBudget();
    const sp: Trace[number] = { hits: [], heal: 0 };
    const drop = (g: ReturnType<typeof generateGrid>) => { const d = zeusDrop(g, rng, healDropCount(rng)); return markHealCans(d.grid, d.drops, rng); };
    let b = drop(generateGrid(rng, false));
    for (;;) {
      const ev = evaluate(b);
      const st = combatStep(budget, m, b, ev.wins, 1);
      m = st.meters;
      sp.heal += st.healPct;
      for (const h of st.hits) sp.hits.push([h.slotIndex, h.damage]);
      if (!st.hits.length) break;
      b = drop(tumble(b, ev.winMask.map((row, r) => row.map((v, c) => (b[r]![c]!.kind === "scatter" ? false : v))), rng, false));
    }
    out.push(sp);
  }
  return out;
}
const traces = Array.from({ length: N * 2 }, trace);

interface F { name: string; power: number[]; hp: number; bet: number }
/** hp v jednotkách tier stávky; absolútne = hp × bet. */
function deck(name: string, cardTier: number, level: number, pro: ProRank, pieces: number, mgr = 1): F {
  const d = starterDeck();
  d.equipped = SLOT_PAY_IDS.map((id) => {
    for (let t = cardTier; t >= 0; t--) { const s = DECK_SYMBOLS.find((x) => x.payId === id && x.tierIndex === t); if (s) return s.id; }
    return id;
  });
  for (const id of d.equipped) d.owned[id] = { level, proRank: pro };
  const t = deckTier(d).tier;
  return { name: `${t.name}${name ? " " + name : ""}`, power: deckSlotPower(d), hp: pieces * HP_MULTIPLIER * mgr, bet: t.bet };
}

const T = [
  deck("", 0, 2, 0, 12), deck("", 1, 3, 0, 16), deck("", 2, 4, 0, 20), deck("", 3, 5, 0, 25),
  deck("", 4, 6, 0, 30), deck("", 5, 9, 0, 35), deck("", 5, 8, 1, 48), deck("", 5, 10, 2, 54),
];
T.forEach((f, i) => { if (f.name !== DECK_TIERS[i]!.name) throw new Error("bad deck " + f.name); });
const avg = (f: F) => Math.round((f.power.reduce((a, b) => a + b, 0) / 9) * 1000);
const fmt = (n: number) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");

function row(A: F, B: F) {
  const len: number[] = [];
  let wins = 0, ko = 0, hits = 0;
  for (let i = 0; i < N; i++) {
    const f = i % 2 ? [B, A] : [A, B];
    const hp = f.map((x) => x.hp);
    let n = 0;
    outer: while (n < CAP) {
      n++;
      for (const s of [0, 1]) {
        const sp = traces[i * 2 + s]![n - 1]!;
        hp[s] = Math.min(f[s]!.hp, hp[s]! + (f[s]!.hp * sp.heal) / 100);
        for (const [slot, u] of sp.hits) {
          const d = u * f[s]!.power[slot]!;
          hits++; if (d >= f[1 - s]!.hp) ko++;
          hp[1 - s]! -= d;
        }
        if (hp[1 - s]! <= 0) { if (s === i % 2) wins++; break outer; }
      }
    }
    len.push(n);
  }
  len.sort((a, b) => a - b);
  const q = (p: number) => len[Math.floor(N * p)];
  const side = (f: F) => `${f.name} (sila ${avg(f)}, ${fmt(f.hp * f.bet)} HP)`;
  console.log(`| ${side(A)} | ${side(B)} | ${q(0.5)} | ${q(0.1)}–${q(0.9)} | ${Math.round((wins / N) * 100)} % | ${((ko / hits) * 100).toFixed(1)} % |`);
}

console.log("| A | B | medián | 10–90 % | výhry A | zásahy ≥ 100 % HP |\n|---|---|---|---|---|---|");
for (const i of [0, 1, 2, 3, 4, 5, 7]) row(T[i]!, T[i]!);
for (const [a, b] of [[1, 0], [2, 1], [3, 2], [4, 3], [5, 4], [3, 1], [4, 0]]) row(T[a!]!, T[b!]!);
row(deck("rovnaká zbierka", 3, 5, 0, 20), deck("rovnaká zbierka", 2, 4, 0, 20));
row(deck("silná", 4, 1, 4, 25), deck("slabá", 1, 10, 0, 25));
row(deck("silná+zbierka", 4, 1, 4, 35), deck("slabá", 1, 10, 0, 20));
row({ ...T[3]!, name: T[3]!.name + " manažér +10 %", hp: T[3]!.hp * 1.1 }, T[3]!);
row(deck("nováčik", 0, 1, 0, 9), deck("nováčik", 0, 1, 0, 9));
row(deck("hromadič", 3, 5, 0, 50), deck("hromadič", 3, 5, 0, 50));
