import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  baseDeckDamage,
  computeSlotHitDamage,
  CRIT_CHANCE,
  CRIT_MULT,
  DAMAGE_SCALE,
  isLastBreath,
  LAST_BREATH_BONUS,
  POWER_RATIO_CAP,
  STARTER_DECK_POWER,
  symbolFeelMultiplier,
} from "./versus-combat.ts";
import {
  aggregateVersusPassives,
  MAX_MANAGER_VERSUS_EV,
  VERSUS_MANAGER_PASSIVES,
  versusPassiveFor,
} from "./versus-managers.ts";
import { MANAGER_CHARACTERS } from "./managers.ts";
import { SOUND_EVENT_IDS } from "./sound-events.ts";
import { applyHpBoardStep, startDuel } from "./duel.ts";
import { combatStep, emptySlotMeters } from "./duel-hp.ts";
import { newSpinBudget } from "./versus-combat.ts";
import type { Cell } from "./symbols.ts";
import type { LineWin } from "./engine.ts";

function makeWinBoard(payId: "rj45" | "pdf", count = 8): { board: Cell[][]; wins: LineWin[] } {
  const flat: Cell[] = [];
  let uid = 1;
  for (let i = 0; i < count; i++) flat.push({ uid: uid++, kind: "pay", payId });
  while (flat.length < 30) flat.push({ uid: uid++, kind: "pay", payId: payId === "rj45" ? "router" : "rj45" });
  const board: Cell[][] = [];
  for (let r = 0; r < 5; r++) board.push(flat.slice(r * 6, (r + 1) * 6));
  const winMask = board.map((row) => row.map((c) => c.payId === payId));
  return { board, wins: [{ payId, count, payX: 1, winMask }] as unknown as LineWin[] };
}

describe("ULT-217: nový Versus damage model", () => {
  it("štartovacia zostava (9000) dáva základ DAMAGE_SCALE (96) a silnejšia zostava rastie plynulo", () => {
    assert.equal(Math.round(baseDeckDamage(STARTER_DECK_POWER).base), DAMAGE_SCALE);
    const t1 = baseDeckDamage(11115).base;
    const t2 = baseDeckDamage(13561).base;
    const pro = baseDeckDamage(15339).base;
    assert.ok(t2 / t1 > 1.12 && t2 / t1 < 1.16, "tier krok ≈ +13,8 %");
    assert.ok(pro / t1 > 1.21 && pro / t1 < 1.26, "PRO krok ≈ +23 %");
  });

  it("anti-imbalance strop 2,5× zastropuje základ silnejšieho hráča voči slabšiemu", () => {
    const weak = baseDeckDamage(9000).base;
    const capped = baseDeckDamage(86569, 9000);
    assert.equal(capped.capped, true);
    assert.ok(Math.abs(capped.base - weak * POWER_RATIO_CAP) < 1e-6);
  });

  it("mám symbol pocit: karta nad priemerom zostavy udiera silnejšie než karta pod priemerom", () => {
    assert.equal(symbolFeelMultiplier(1000, 1000), 1);
    assert.ok(symbolFeelMultiplier(1400, 1000) > 1.18);
    assert.ok(symbolFeelMultiplier(700, 1000) < 0.85);
  });

  it("kritický zásah (8 % ×1,5) a posledný dych (+15 % pod 25 % HP)", () => {
    assert.equal(CRIT_CHANCE, 0.08);
    assert.equal(CRIT_MULT, 1.5);
    assert.equal(isLastBreath(599, 2400), true);
    assert.equal(isLastBreath(600, 2400), false);
    assert.equal(isLastBreath(0, 2400), false);

    const normal = computeSlotHitDamage({ collected: 0, cardPower: 1000, deckPower: 9000, rng: () => 0.99 });
    const crit = computeSlotHitDamage({ collected: 0, cardPower: 1000, deckPower: 9000, rng: () => 0.01 });
    const lb = computeSlotHitDamage({ collected: 0, cardPower: 1000, deckPower: 9000, lastBreath: true, rng: () => 0.99 });

    assert.equal(normal.crit, false);
    assert.equal(crit.crit, true);
    assert.ok(Math.abs(crit.damage / normal.damage - CRIT_MULT) < 0.01);
    assert.ok(Math.abs(lb.damage / normal.damage - (1 + LAST_BREATH_BONUS)) < 0.01);
  });

  it("všetci vstavaní manažéri okrem Magdy majú pasív ≤ +8 % EV; Magda nemá žiaden efekt", () => {
    assert.equal(versusPassiveFor("magda"), null);
    for (const c of MANAGER_CHARACTERS) {
      if (c.id === "magda") continue;
      const p = versusPassiveFor(c.id);
      assert.ok(p, "chýba Versus pasív pre " + c.id);
      assert.ok(p.ev > 0 && p.ev <= MAX_MANAGER_VERSUS_EV, c.id + " EV mimo 0..0.08: " + p.ev);
      assert.ok(p.desc.length > 5, c.id + " bez popisu");
    }
    const piker = versusPassiveFor("cmpikerparker01");
    assert.ok(piker && (piker.towChance ?? 0) > 0, "PIKER PARKER musí mať towChance");

    // Skladanie viacerých manažérov nikdy neprekročí +8 % EV
    const allIds = VERSUS_MANAGER_PASSIVES.map((p) => p.id);
    const agg = aggregateVersusPassives(allIds);
    assert.ok(agg.totalEv <= MAX_MANAGER_VERSUS_EV + 1e-9);
    assert.equal(aggregateVersusPassives(["magda"]).totalEv, 0);
  });

  it("PIKER PARKER odtiahne súperovi 1 kus z najplnšieho metra", () => {
    let duel = startDuel({ mode: "hp", a: "A", b: "B", bet: 1, seatHp: [2400, 2400], seatPower: [9000, 9000] });
    duel.seats[1]!.meters = [0, 3, 0, 7, 0, 2, 0, 0, 0];
    const { board, wins } = makeWinBoard("rj45", 8);
    const step = combatStep(newSpinBudget(), emptySlotMeters(), board, wins, 1, Array(9).fill(1), 1, {
      deckPower: 9000,
      opponentDeckPower: 9000,
      passives: aggregateVersusPassives(["cmpikerparker01"]),
      rng: () => 0.05, // < 0.18 towChance
    });
    assert.equal(step.towed, 1);
    duel = applyHpBoardStep(duel, step.meters, step.damage, 0, step.step);
    assert.equal(duel.seats[1]!.meters![3], 6, "najplnší meter (7) klesol na 6");
  });

  it("zvukový slot ev_versus_crit je zaregistrovaný v SOUND_EVENTS", () => {
    assert.ok(SOUND_EVENT_IDS.includes("ev_versus_crit"));
  });
});
