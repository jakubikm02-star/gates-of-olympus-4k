/**
 * Simulácia tiketov podľa tieru (29. 12. 2026).
 * Pre každý z 27 stupňov rozdá skutočné tikety pri max. stávke tieru a kredite 400 stávok (najmenej 5 000).
 * Šanca cieľov v € (ODPIS, TUTOVKA, ÚROK, POISTKA) sa meria na točeniach skutočného enginu, vynásobených silou zostavy.
 * Spustenie: npx tsx scripts/feature-sim/ticket-tier-sim.ts [točení=200000] [výstup.md]
 * REC=prefix načíta vopred nahraté točenia (4 súbory po 150 000: Float32 base, Float32 fs, Uint8 pity).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createRng, resolvePaidSpin } from "../../src/lib/slot/engine.ts";
import { FS_RETRIGGER, FS_SPINS, MAX_WIN_X, fsTriggerSpins } from "../../src/lib/slot/symbols.ts";
import { FLOOR_RATE } from "../../src/lib/slot/bet-ticket.ts";
import { DECK_PARTS, PART_IDS } from "../../src/lib/slot/deck.ts";
import { PAY_RANGES, dailyPool, dealDrMax, dealFeature, dealJobs, dealTemplate, featureOf, type DealContext, type JobCard, type JobFloor } from "../../src/lib/slot/spend.ts";
import { ECON, avgUpgrade, goalOffered, planFor, plannedSteps, spinsPerZasah, tierSteps } from "../../src/lib/slot/ticket-tier.ts";
import { TASK_DROP, reqOdds, DRMAX_TASKS, gainOdds, isDrMaxTask, taskCatalog, taskGoal } from "../../src/lib/slot/drmax-tasks.ts";
import { CURVE_TIER_MAX, curveBet, upgradeBets } from "../../src/lib/slot/upgrade-curve.ts";

const base: number[] = [];
const tot: number[] = [];
if (process.env.REC) {
  const N = 150_000;
  for (const s of [1, 2, 3, 4]) {
    const b = readFileSync(process.env.REC + s + ".bin");
    const f = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), 0, 2 * N);
    for (let i = 0; i < N; i++) { base.push(f[i]!); tot.push(f[i]! + f[N + i]!); }
  }
} else {
  const N = Number(process.argv[2] ?? 200_000);
  const r = createRng(20261229);
  for (let i = 0; i < N; i++) {
    const s = resolvePaidSpin(r, { ante: false, globalMult: 0 });
    let t = 0;
    if (s.triggeredFs) {
      let left = fsTriggerSpins(s.scatterPeak, FS_SPINS), gm = 0;
      while (left > 0) {
        left--;
        const f = resolvePaidSpin(r, { ante: false, free: true, globalMult: gm, capRemain: MAX_WIN_X - t });
        gm = f.globalMult; t += f.paidX;
        if (f.retrigger) left += FS_RETRIGGER;
        if (f.hitMax) break;
      }
    }
    base.push(s.paidX); tot.push(s.paidX + t);
  }
}
const M = base.length;
const FL: JobFloor[] = ["lacna", "stred", "draha"];
const rng = createRng(188);
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const eur = (n: number) => Math.round(n).toLocaleString("sk-SK").replace(/\s/g, " ");
const pct = (n: number) => Math.round(n * 100) + " %";
const dec = (n: number, d = 2) => n.toFixed(d).replace(".", ",");

function clears(c: JobCard, k: number, start: number): boolean {
  let sum = 0;
  for (let i = 0; i < c.limit; i++) {
    const j = (start + i) % M;
    if (c.kind === "cash") { sum += Math.min(MAX_WIN_X, base[j]! * k); if (sum >= c.need / c.lockBet) return true; continue; }
    sum += Math.min(MAX_WIN_X, tot[j]! * k) - 1;
    const g = c.bet!.goalX;
    if (c.bet!.mode === "tutovka" && sum >= g) return true;
    if (c.bet!.mode === "poistka" && sum < -g) return false;
  }
  if (c.kind === "cash" || c.bet!.mode === "tutovka") return false;
  return c.bet!.mode === "poistka" || sum >= c.bet!.goalX;
}
function rate(id: string, f: JobFloor, bet: number, k: number, ctx?: DealContext): number {
  let ok = 0, n = 0;
  for (let d = 0; d < 30; d++) {
    const c = dealTemplate(id, f, rng, bet * 400, bet, ctx);
    for (let i = 0; i < 50; i++) { n++; if (clears(c, k, Math.floor(rng() * M))) ok++; }
  }
  return ok / n;
}

const out: string[] = [];
const hdr = (cols: string) => { const c = cols.split("|"); return ["| " + c.join(" | ") + " |", "|" + c.map(() => "---|").join("")]; };
const ln = (...c: (string | number)[]) => "| " + c.join(" | ") + " |";
const T0 = hdr("Tier|Max stávka|Krivka (slot 1, Lv 1→2, v stávkach)|Lv 1→2 pôvodne → teraz €|Lv 5→6 pôvodne → teraz €|Lv 1→10 spolu pôvodne → teraz €|Násobok");
const T0b = hdr("Stupeň|Referencia pôvodne €|V stávkach|Referencia teraz €|V stávkach");
const T1 = hdr("Tier|Max stávka|Násobič valcov|Vylepšenie €|Ľahký vklad → výplata|Stredný|Ťažký|Návratnosť Ľ/S/Ť|Limit klasických tiketov (priemer Ľ/S/Ť)|Zisk S / vylepšenie|Očak. zisk za deň €|Pôvodný S vklad → výplata");
const T2 = hdr("Tier|ODPIS S cieľ €|ODPIS Ľ/S/Ť pôvodne|ODPIS teraz|BURZA Ľ/S/Ť pôvodne|BURZA teraz|ZÁSAH S okno teraz (pôvodne)|LÚP S cieľ");
const T3 = hdr("Tier|Úloha|Pásmo|Príklad|Limit|Šanca od nuly|Vklad → výplata");
const NAMES: Record<string, string> = { drmaxKus: "konkrétny kus", drmaxMix: "zmiešaný výkup", drmaxPredpis: "Predpis", drmaxZber: "zber z hrania" };
const FN: Record<JobFloor, string> = { lacna: "ľahký", stred: "stredný", draha: "ťažký" };
const ar = (a: number, b: number) => eur(a) + " → " + eur(b);
const all = plannedSteps();
const sumLv = (t: number, old: boolean) => [1, 2, 3, 4, 5, 6, 7, 8, 9].reduce((a, l) => a + avgUpgrade(t, l, old), 0);
for (let t = 0; t < CURVE_TIER_MAX; t++) {
  const pair = (l: number) => ar(avgUpgrade(t, l, true), avgUpgrade(t, l));
  T0.push(ln(all[t * 3]!.name, eur(curveBet(t)), dec(upgradeBets(t), 1), pair(1), pair(5), ar(sumLv(t, true), sumLv(t, false)), "×" + dec(avgUpgrade(t, 5) / avgUpgrade(t, 5, true), 1)));
}
for (const s of all) T0b.push(ln(s.name, eur(s.oldUpgrade), dec(s.oldUpgrade / s.maxBet, 1), eur(s.upgrade), dec(s.upgrade / s.maxBet, 1)));
const totR: Record<string, number[]> = { lacna: [], stred: [], draha: [] };
const SAMPLE = [0, 13, 25];

for (const s of tierSteps()) {
  const plan = planFor(s.step);
  const ctx: DealContext = { tierIndex: s.tierIndex, plan };
  const credit = Math.max(5000, s.maxBet * 400);
  const now: Record<string, JobCard[]> = { lacna: [], stred: [], draha: [] };
  const old: JobCard[] = [];
  for (let i = 0; i < 600; i++) {
    for (const c of dealJobs(rng, credit, s.maxBet, ctx)) if (!c.mystery) now[c.floor]!.push(c);
    old.push(dealJobs(rng, credit, s.maxBet)[1]!);
  }
  const st = (f: JobFloor) => avg(now[f]!.map((c) => c.stake));
  const py = (f: JobFloor) => avg(now[f]!.map((c) => c.payout));
  // TUTOVKA má vlastnú šancu. Posun stredu náklonu výplaty vyrovnáva, že sa častejšie plnia ľahšie tikety.
  const back = (c: JobCard) => c.payout * (c.bet?.p ?? c.odds ?? FLOOR_RATE[c.floor]) / (c.kind === "drmax" ? 1 : 1 + PAY_RANGES.tilt * (0.5 - PAY_RANGES.center.single[c.floor]));
  const ret = (f: JobFloor) => avg(now[f]!.map(back)) / st(f);
  const ev = FL.reduce((a, f) => a + st(f) * (ret(f) - 1), 0);
  for (const f of FL) totR[f]!.push(ret(f));
  T1.push(ln(s.name, eur(s.maxBet), "×" + dec(plan.factor), eur(s.upgrade), ...FL.map((f) => ar(st(f), py(f))), FL.map((f) => dec(ret(f))).join(" / "),
    FL.map((f) => Math.round(avg(now[f]!.filter((c) => !featureOf(c.template) && c.template !== "pot").map((c) => c.limit)))).join("/"),
    dec((py("stred") - st("stred")) / s.upgrade, 2) + "×", eur(ev), ar(avg(old.map((c) => c.stake)), avg(old.map((c) => c.payout)))));

  const many = (fn: () => JobCard) => Array.from({ length: 200 }, fn);
  const k = plan.actual;
  const bets = (f: JobFloor, c?: DealContext) => avg(["tutovka", "urok", "poistka"].filter((id) => goalOffered(id, plan)).map((id) => rate(id, f, s.maxBet, k, c)));
  const row = (fn: (f: JobFloor) => number) => FL.map((f) => Math.round(fn(f) * 100)).join("/") + " %";
  T2.push(ln(s.name, eur(avg(many(() => dealTemplate("odpis", "stred", rng, credit, s.maxBet, ctx)).map((c) => c.need))),
    row((f) => rate("odpis", f, s.maxBet, k)), row((f) => rate("odpis", f, s.maxBet, k, ctx)), row((f) => bets(f)), row((f) => bets(f, ctx)),
    Math.round(avg(many(() => dealFeature("zasah", "stred", rng, credit, s.maxBet, ctx)).map((c) => c.limit))) + " (" + Math.round(avg(many(() => dealFeature("zasah", "stred", rng, credit, s.maxBet)).map((c) => c.limit))) + ")",
    Math.round(avg(many(() => dealFeature("lup", "stred", rng, credit, s.maxBet, ctx)).map((c) => c.need))) + "×"));

  if (SAMPLE.includes(s.step)) {
    for (const t of DRMAX_TASKS) for (const f of FL) {
      const cat = taskCatalog(t, spinsPerZasah(plan.factor)).filter((x) => x.floor === f);
      const seenShape = new Set<string>();
      for (const x of [...cat].sort((a, b) => Math.abs(a.p - FLOOR_RATE[f]) - Math.abs(b.p - FLOOR_RATE[f]))) {
        const shape = x.combo ?? "one";
        if (seenShape.has(shape)) continue;
        seenShape.add(shape);
        const c = dealDrMax(f, rng, credit, s.maxBet, ctx, t, x);
        T3.push(ln(s.name, NAMES[t]!, FN[f], taskGoal(x.task, x.need, x.partId, x.partB, x.combo).replace(" v DR. MAX BET", ""), x.limit, pct(x.p), ar(c.stake, c.payout)));
      }
    }
  }
  console.error(s.name, "zasah každých", Math.round(spinsPerZasah(k)));
}
const T4 = hdr("Stupeň|Typov v balíku|Jedna úloha DR. MAX BET za deň|Jeden bežný tiket za deň|Aspoň jedna úloha DR. MAX BET za deň");
for (const step of SAMPLE) {
  const s = tierSteps()[step]!;
  const ctx: DealContext = { tierIndex: s.tierIndex, plan: planFor(step) };
  const pool = dailyPool(s.maxBet, ctx);
  const classic = pool.filter((t) => !isDrMaxTask(t.id) && t.id !== "odpis").map((t) => t.id);
  const seen: Record<string, number> = {};
  let any = 0;
  const N = 20000;
  for (let i = 0; i < N; i++) {
    const day = dealJobs(rng, s.maxBet * 400, s.maxBet, ctx).filter((c) => !c.mystery);
    if (day.some((c) => isDrMaxTask(c.template))) any++;
    for (const c of day) seen[c.template] = (seen[c.template] ?? 0) + 1;
  }
  const p1 = (v: number) => dec((v / N) * 100, 1) + " %";
  T4.push(ln(s.name, pool.length, p1(avg(DRMAX_TASKS.map((id) => seen[id] ?? 0))), p1(avg(classic.map((id) => seen[id] ?? 0))), p1(any)));
}
const T5 = hdr("Tovar|" + SAMPLE.map((i) => tierSteps()[i]!.name).join("|"));
const per = (i: number) => spinsPerZasah(planFor(i).factor);
PART_IDS.forEach((id, i) => T5.push(ln(DECK_PARTS[id].name, ...SAMPLE.map((st) => pct(gainOdds(per(st), 100, (g) => g.parts[i]!, 1))))));
T5.push(ln("1 Predpis", ...SAMPLE.map((st) => pct(gainOdds(per(st), 100, (g) => g.tok, 1)))));
out.push("# Tikety podľa tieru – simulácia\n\n" + M + " točení enginu, RTP bez vylepšení " + dec(avg(tot), 3) + ". Max. stávka tieru, kredit 400 stávok (najmenej štartových 5 000). Cieľová šanca Ľ/S/Ť: 77/59/40 %.\n",
  "## Ceny vylepšení\n\nKrivka: 3 + 37 × 0,5^index tieru max. stávok tieru (slot 1, Lv 1→2). Cena = krivka × max. stávka × násobič slotu × level^1,4. Tabuľka ukazuje priemerný slot. Tiery 10–24 sú plán.\n", ...T0,
  "\n## Referenčná cena pre tikety\n\nPôvodne odhad podľa typickej zostavy. Teraz priemerná karta daného tieru na leveli 1,5; + a ++ stúpajú k ďalšiemu tieru.\n", ...T0b,
  "\n## Ekonomika\n\nZisk stredného tiketu = " + Math.round(ECON.upgradeShare * 100) + " % referenčnej ceny. Priemerná návratnosť na 1 €: " + FL.map((f) => dec(avg(totR[f]!), 3)).join(" / ") + ". Pri DR. MAX BET sa ráta so šancou konkrétnej požiadavky.\n", ...T1,
  "\n## Obtiažnosť\n", ...T2,
  "\n## DR. MAX BET – šanca v dennej ponuke\n\nBežný tiket = priemer klasických tiketov okrem ODPISU, ktorý má v hre vlastné zvýhodnenie.\n", ...T4,
  "\n## DR. MAX BET – úlohy\n\nPásmo podľa šance nazbierať požiadavku od nuly za 100 točení: od 70 % ľahký, 50–70 % stredný, pod 50 % ťažký. Limit sa potom v rámci pásma doladí (40–100). So zásobou sa predaj a Predpis dajú splniť hneď za rovnakú výplatu.\n", ...T3,
  "\n## Šanca získať 1 kus za 100 točení (bez dodávky tiketu)\n", ...T5);
const T6 = hdr("Tier|Požiadavka|Pásmo|Limit|Šanca od nuly|Vklad → výplata");
for (const step of SAMPLE) {
  const s = tierSteps()[step]!;
  const ctx: DealContext = { tierIndex: s.tierIndex, plan: planFor(step) };
  for (const x of taskCatalog("drmaxKus", per(step)).filter((x) => !x.combo && TASK_DROP[x.partId!])) {
    const c = dealDrMax(x.floor, rng, Math.max(5000, s.maxBet * 400), s.maxBet, ctx, x.task, x);
    T6.push(ln(s.name, taskGoal(x.task, x.need, x.partId).replace(" v DR. MAX BET", ""), FN[x.floor], x.limit, pct(x.p), ar(c.stake, c.payout)));
  }
}
for (const id of PART_IDS) if (TASK_DROP[id]) T6.push(ln("Šanca na 1 ks za 100 točení", DECK_PARTS[id].name + " (+" + dec(TASK_DROP[id]! * 100, 1) + " % na točenie)", "–", 100, SAMPLE.map((st) => pct(reqOdds({ task: "drmaxKus", need: 1, partId: id }, per(st)))).join(" / "), "–"));
out.push("\n## Dodávka počas tiketu\n\nLen požadovaný tovar, len počas aktívnej objednávky, najviac požadovaný počet kusov.\n", ...T6);
const md = out.join("\n") + "\n";
if (process.argv[3]) writeFileSync(process.argv[3], md); else console.log(md);
