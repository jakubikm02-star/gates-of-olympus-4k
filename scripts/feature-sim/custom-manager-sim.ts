/**
 * Kalibrácia RTP odhadu pre vlastných manažérov z Ovládača (src/lib/slot/custom-managers.ts, RTP_MODEL).
 * Kontrola: presný výpočet nad doskou 9 státí + 3 ODŤAHY, overený simuláciou rovnako ako piker-parker-sim.
 * Spektrum: hodnoty z scripts/feature-sim/magda-sim.ts (2 000 000 točení, čistý dopad + odblokované 4KA TV).
 *   npx tsx scripts/feature-sim/custom-manager-sim.ts [kontrol=100000]
 */
import { createRng } from "../../src/lib/slot/engine.ts";
import { dealPickBoard } from "../../src/lib/slot/pick-bonus.ts";
import { kontrolaEv, RTP_MODEL } from "../../src/lib/slot/custom-managers.ts";
import { DECK_PARTS, DROP_RULES, PART_IDS, TOKEN_PUNISH_VALUE, partPunishValue } from "../../src/lib/slot/deck.ts";
import { BONUS_MODES } from "../../src/lib/slot/bonus-mode.ts";
import { FLOW } from "../../src/lib/slot/drmax-tasks.ts";
import { planFor, spinsPerZasah, tierSteps } from "../../src/lib/slot/ticket-tier.ts";
import { BONUS_KONTRA_PREDPIS_P } from "../../src/lib/slot/bonus-kontra.ts";

const N = Number(process.argv[2] ?? 100000);
const share = BONUS_MODES.find((m) => m.id === "kontrola")!.weight / BONUS_MODES.reduce((a, m) => a + m.weight, 0);
const wsum = PART_IDS.reduce((a, id) => a + DECK_PARTS[id].ticketWeight, 0);
const avgPart = PART_IDS.reduce((a, id) => a + (DECK_PARTS[id].ticketWeight / wsum) * partPunishValue(id), 0);
const piece = (1 - BONUS_KONTRA_PREDPIS_P) * avgPart + BONUS_KONTRA_PREDPIS_P * TOKEN_PUNISH_VALUE;
const perBonus = (partPunishValue("paas") + 2.25 * piece + partPunishValue("pokuta") + piece + partPunishValue("zlaty_rj45") + piece + piece) / 4;
const step = tierSteps().find((s) => s.tierIndex === 4)!.step;
const z = spinsPerZasah(planFor(step).factor);
console.log(JSON.stringify({ spinsPerBonus: FLOW.spinsPerBonus, spinsPerKontrola: FLOW.spinsPerBonus / share, token: TOKEN_PUNISH_VALUE,
  parts: Object.fromEntries(PART_IDS.map((id) => [id, partPunishValue(id)])), kontraPerBonus: perBonus, zasahPart: partPunishValue("pervitin"), zasahRoom: 1 - DROP_RULES.zasah.extraChance, spinsPerZasah: z, model: RTP_MODEL }));
for (const [p, max] of [[0, 1], [0.18, 1], [0.5, 2], [0.5, 3]] as const) {
  const rng = createRng(204), roll = createRng(7);
  let x = 0, used = 0;
  for (let i = 0; i < N; i++) {
    let s = 0, u = 0, v = 0;
    for (const t of dealPickBoard(rng)) {
      if (t.kind === "odtah") { if (u < max && roll() < p) { u++; continue; } break; }
      v += t.payX; if (++s === 9) { v *= 2; break; }
    }
    x += v; used += u;
  }
  const e = kontrolaEv(p, max);
  console.log(`p=${p} max=${max}: presne ${e.x.toFixed(3)}× / ${e.rescues.toFixed(3)} záchran, simulácia ${(x / N).toFixed(3)}× / ${(used / N).toFixed(3)}`);
}
