import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { DECK_TIERS, SLOT_PAY_IDS, starterDeck } from "./deck.ts";
import { applyHpBoardStep, commitHpSpin, startDuel } from "./duel.ts";
import { newEntryFee, sanitizeDeposit, settleDeposit } from "./duel-deposit.ts";
import { calcMachineHp, combatStep, deckSlotPower, emptySlotMeters } from "./duel-hp.ts";
import { createRng, listOrbs, type LineWin } from "./engine.ts";
import { braDay } from "./server-day.ts";
import type { Cell } from "./symbols.ts";
import { HEAL_TABLE, MAX_SLOT_MULT, combatFields, healTier, hitUnits, markHealCans, newSpinBudget, rollHeal, shortHp, slotMultiplier } from "./versus-combat.ts";
import { TOKEN_DROPS, TOKEN_SOURCES, addTokens, emptyWallet, entryQuote, grantStartTokens, refundToken, rollTokens, sanitizeWallet, spendToken, versusEntryPrice } from "./versus-tokens.ts";

const SQL = readFileSync(new URL("../../../supabase/migrations/20261229_ult191_versus_tokens.sql", import.meta.url), "utf8");
const D1 = "2026-12-29", D2 = "2026-12-30";

describe("VERSUS tokeny", () => {
  it("max bet 200: 2000, 4000, 6000", () => {
    assert.deepEqual([1, 2, 3].map((n) => versusEntryPrice(200, n)), [2000, 4000, 6000]);
  });
  it("cena nemá strop", () => {
    assert.equal(versusEntryPrice(200, 20), 40000);
    const w = sanitizeWallet({ tokens: 1, day: D1, entries: 5000 });
    assert.equal(entryQuote(w, 16000, D1).price, 5001 * 160000);
    const dep = sanitizeDeposit(newEntryFee({ kind: "online", price: 2e9, day: D1, now: 5, started: true }))!;
    assert.equal(dep.seats[0], 2e9);
  });
  it("štartovacie tokeny raz doplnia na 5", () => {
    const w = grantStartTokens(emptyWallet());
    assert.equal(w.tokens, 5);
    assert.equal(grantStartTokens({ ...emptyWallet(), tokens: 8 }).tokens, 8);
    const after = sanitizeWallet(JSON.parse(JSON.stringify(spendToken(w, D1))));
    assert.equal(grantStartTokens(after).tokens, 4);
    assert.ok(SQL.includes("tokens int not null default 5"));
  });
  it("drží najviac 10 tokenov", () => {
    assert.equal(addTokens(emptyWallet(), 25).tokens, 10);
    assert.equal(sanitizeWallet({ tokens: 99 }).tokens, 10);
    assert.equal(sanitizeWallet({ tokens: -3 }).tokens, 0);
  });
  it("bez tokenu niet vstupu; cena rastie počas dňa a o polnoci sa resetuje", () => {
    assert.equal(spendToken(emptyWallet(), D1), null);
    let w = addTokens(emptyWallet(), 3);
    w = spendToken(w, D1)!;
    w = spendToken(w, D1)!;
    assert.equal(w.tokens, 1);
    assert.equal(entryQuote(w, 200, D1).price, 6000);
    assert.equal(entryQuote(w, 200, D2).price, 2000);
    assert.deepEqual(refundToken(w, D1), { tokens: 2, day: D1, entries: 1 });
  });
  it("počítadlo sa nuluje o polnoci Europe/Bratislava ako denný rebríček", () => {
    const w = { tokens: 5, day: D1, entries: 19 };
    assert.equal(entryQuote(w, 200, braDay(Date.parse("2026-12-29T22:59:59Z"))).mult, 200);
    assert.equal(entryQuote(w, 200, braDay(Date.parse("2026-12-29T23:00:00Z"))).mult, 10);
    assert.equal(entryQuote({ ...w, day: "2026-07-01" }, 200, braDay(Date.parse("2026-07-01T22:00:00Z"))).mult, 10);
    assert.ok(SQL.includes("today date := (now() at time zone 'Europe/Bratislava')::date"));
  });
  it("drop podľa šance", () => {
    const rng = createRng(11);
    for (const s of TOKEN_SOURCES) {
      let got = 0;
      for (let i = 0; i < 20000; i++) got += rollTokens(s, rng);
      assert.ok(Math.abs(got / 20000 - TOKEN_DROPS[s].chance) < 0.015, s);
    }
  });
  it("server má rovnaké šance a rebríček stávok", () => {
    for (const s of TOKEN_SOURCES) assert.ok(SQL.includes(`('${s}', ${TOKEN_DROPS[s].chance.toFixed(2)}`), s);
    assert.ok(SQL.includes(`array[${DECK_TIERS.map((t) => t.bet).join(", ")}]`));
  });
  it("vstup sa po dohraní nevracia, pri chybe áno", () => {
    const dep = sanitizeDeposit(JSON.parse(JSON.stringify(newEntryFee({ kind: "online", room: "ABCD", price: 2000, day: D1, now: 5, started: true }))))!;
    assert.equal(dep.feeDay, D1);
    for (const r of ["finish", "forfeit", "idle", "timeout", "userReload"] as const) assert.equal(settleDeposit(dep, r).burned, 2000);
    for (const r of ["peerLeft", "roomFailure", "appError", "notStarted"] as const) assert.equal(settleDeposit(dep, r).refund, 2000);
    assert.equal(settleDeposit({ ...dep, started: false }, "finish").refund, 2000);
  });
});

describe("VERSUS damage a liečenie", () => {
  const m = emptySlotMeters();
  const duel = () => startDuel({ mode: "hp", kind: "online", bet: 1, seatHp: [1000, 500000], seatBet: [1, 200] });

  it("násobič rastie s počtom a má strop", () => {
    assert.equal(slotMultiplier(0), 1);
    assert.equal(slotMultiplier(40), 2);
    assert.equal(slotMultiplier(100000), MAX_SLOT_MULT);
    assert.equal(hitUnits(1, 40), 2 * hitUnits(1, 0));
  });
  it("sila karty pôsobí priamo, drahší symbol bije silnejšie", () => {
    assert.equal(hitUnits(1, 0, 2), 2 * hitUnits(1, 0, 1));
    assert.ok(hitUnits(10, 0) > 5 * hitUnits(0.25, 0));
    const d = starterDeck();
    assert.equal(deckSlotPower(d)[0], 1);
    d.owned[SLOT_PAY_IDS[0]!] = { level: 10, proRank: 1 };
    assert.ok(deckSlotPower(d)[0]! > 1.5);
  });
  it("HP určuje zbierka", () => {
    const d = starterDeck();
    assert.equal(calcMachineHp(d).maxHp, 90);
    d.parts.cip = 11;
    assert.equal(calcMachineHp(d).maxHp, 200);
  });
  it("damage je absolútne číslo nezávislé od HP cieľa", () => {
    const d = applyHpBoardStep(duel(), m, 1, 0, { dmgU: 10 });
    assert.equal(d.seats[1]!.hp, 498000);
    assert.equal(d.seats[0]!.score, 2000);
    const big = startDuel({ mode: "hp", kind: "online", bet: 1, seatHp: [1000, 900000], seatBet: [1, 200] });
    assert.equal(applyHpBoardStep(big, m, 1, 0, { dmgU: 10 }).seats[0]!.score, 2000);
    assert.equal(applyHpBoardStep(duel(), m, 1, 1, { dmgU: 5000 }).seats[0]!.hp, 0);
  });
  it("liečenie neprekročí max HP a neoživí K.O.", () => {
    let d = applyHpBoardStep(duel(), m, 0, 1, { dmgU: 300 });
    d = applyHpBoardStep(d, m, 0, 0, { healPct: 20 });
    assert.equal(d.seats[0]!.hp, 900);
    d = applyHpBoardStep(d, m, 0, 0, { healPct: 50 });
    assert.equal(d.seats[0]!.hp, 1000);
    d = applyHpBoardStep(applyHpBoardStep(d, m, 1000, 1), m, 0, 0, { healPct: 50 });
    assert.equal(d.seats[0]!.hp, 0);
  });
  it("liečenie prežije frontu ťahov", () => {
    let d = duel();
    d = commitHpSpin(d, 1, { steps: [{ meters: m, damage: 0, healPct: 10 }] });
    d = commitHpSpin(d, 0, { steps: [{ meters: m, damage: 0, dmgU: 625 }] });
    assert.equal(d.seats[1]!.hp, 425000);
  });
  it("tabuľka liečenia", () => {
    assert.deepEqual(HEAL_TABLE.map((r) => r.pct), [5, 10, 15, 20, 25, 30, 35, 40, 50]);
    assert.equal(HEAL_TABLE.reduce((a, r) => a + r.weight, 0), 100);
    for (const r of HEAL_TABLE) assert.equal(healTier(r.pct), r.tier);
    const rng = createRng(3);
    let small = 0;
    for (let i = 0; i < 20000; i++) if (healTier(rollHeal(rng)) === "small") small++;
    assert.ok(Math.abs(small / 20000 - 0.72) < 0.02);
  });
  it("liečivý symbol nenásobí a započíta sa raz", () => {
    const g: Cell[][] = Array.from({ length: 5 }, (_, r) => Array.from({ length: 6 }, (_, c) => ({ uid: 100 + r * 6 + c, kind: "scatter" as const })));
    g[0]![0] = { uid: 1, kind: "mult", mult: 10 };
    const b = markHealCans(g, [{ r: 0, c: 0 }], () => 0.999, 1000);
    assert.equal(b[0]![0]!.healHp, 500);
    assert.equal(b[0]![0]!.heal, 50);
    assert.equal(listOrbs(b).length, 0);
    const budget = newSpinBudget();
    const wins: LineWin[] = [{ payId: SLOT_PAY_IDS[0]!, count: 8, payX: 1, cells: [] }];
    const s1 = combatStep(budget, m, b, wins, 1, undefined, 200);
    assert.equal(s1.step.healPct, 50);
    assert.equal(s1.step.dmgU, 10);
    assert.equal(s1.step.damage, 2000);
    assert.equal(combatStep(budget, m, b, [], 1).step.healPct, undefined);
  });
  it("zahodí nezmyselné hodnoty zo siete", () => {
    assert.deepEqual(combatFields({ dmgU: 999, healPct: 999 }), { dmgU: 999, healPct: 50 });
    assert.deepEqual(combatFields({ dmgU: -5 }), {});
    assert.equal(shortHp(12500), "12,5k");
  });
});
