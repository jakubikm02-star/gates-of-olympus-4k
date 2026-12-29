import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { PART_IDS, grantJackpotPack, jackpotPack, rollDrop, starterDeck } from "./deck.ts";
import { createRng, evaluate, withZeroPay } from "./engine.ts";
import { TIERS } from "./jackpot.ts";
import { sanitizePlayerSave } from "./player-save.ts";
import { cleanTumble, morphChain } from "./spectrum.ts";
import { PAY_SYMBOLS, type Cell } from "./symbols.ts";
import { LED_COLS, LED_RIGHT_COL, taxBoardState, textWidth } from "./tax-board.ts";
import { ZASAH, isTaxFinalPhase, newTaxBonus, newTaxCobra, noteTaxBonusWin, settleTaxBonus, stepMod, taxBonusTopUp, taxSpinNo, zasahPredpisy, zeroPaySym, type ChaseMod } from "./zasah.ts";
import { evaluatePartialCodeBreakerGuess } from "./zvratene-bonus.ts";
import { ZVRATENE_JUDGES } from "./zvratene-cards.ts";

function run(wins: number[]) {
  let m: ChaseMod | null = newTaxBonus();
  let last: ChaseMod = m;
  for (const w of wins) {
    m = noteTaxBonusWin(m, w, "base");
    last = m!;
    m = stepMod(m, "base").next;
  }
  assert.equal(m, null);
  return settleTaxBonus(last);
}

function board(n: number): Cell[][] {
  let k = 0;
  return Array.from({ length: 5 }, () =>
    Array.from({ length: 6 }, () => {
      const i = k++;
      return { uid: i + 1, kind: "pay" as const, payId: i < n ? PAY_SYMBOLS[0].id : PAY_SYMBOLS[1 + (i % 8)].id };
    }),
  );
}

describe("Daňový Bonus", () => {
  it("každá výhra dopíše 23 % a 3 výhry v závere vyplatia celý pot", () => {
    const r = run([10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10, 10, 0, 0, 10]);
    assert.deepEqual(r, { preplatok: true, paid: 9.2, pot: 9.2, finalWins: 3 });
  });
  it("menej ako 3 výhry v závere = Top-Up prepadne", () => {
    const r = run([...Array(10).fill(10), 10, 10, 0, 0, 0]);
    assert.equal(r.preplatok, false);
    assert.equal(r.paid, 0);
    assert.equal(r.pot, 27.6);
  });
  it("fázy: 1–10 Čistý zisk, 11–15 Záverečné zúčtovanie", () => {
    assert.equal(taxSpinNo(newTaxBonus()), 1);
    assert.equal(isTaxFinalPhase({ kind: "bezDane", left: 6 }), false);
    assert.equal(taxSpinNo({ kind: "bezDane", left: 5 }), 11);
    assert.equal(isTaxFinalPhase({ kind: "bezDane", left: 5 }), true);
  });
  it("bonus z baru pridá len Top-Up, ZÁSAH a duel nič", () => {
    const m = noteTaxBonusWin({ kind: "bezDane", left: 3 }, 10, "pick")!;
    assert.equal(m.pot, 2.3);
    assert.equal(m.finalWins, 0);
    assert.equal(taxBonusTopUp(10, m, "chase"), 0);
    assert.equal(taxBonusTopUp(10, m, "duel"), 0);
  });
  it("tabuľa ukazuje pot a skóre záveru", () => {
    const s = taxBoardState({ kind: "bezDane", left: 3, pot: 12.5, finalWins: 2 }, 15, null)!;
    assert.deepEqual(s.rows[1], { left: "+12,50", arrow: false, right: "2/3" });
    assert.equal(s.phase, "UZAVIERKA");
    assert.equal(taxBoardState({ kind: "bezDane", left: 11, pot: 4 }, 15, null)!.phase, "CISTY ZISK");
    assert.equal(taxBoardState({ kind: "bezDane", left: 5, pot: 4 }, 15, null)!.phase, "UZAVIERKA");
    assert.equal(taxBoardState({ kind: "danUrad", left: 5 }, 15, null)!.phase, undefined);
    assert.ok(textWidth("CISTY ZISK") <= LED_COLS && textWidth("UZAVIERKA") <= LED_COLS);
    assert.ok(LED_RIGHT_COL + textWidth("3/3") <= LED_COLS);
    assert.ok(2 + textWidth(taxBoardState({ kind: "bezDane", left: 3, pot: 1234.5 }, 15, null)!.rows[1].left) < LED_RIGHT_COL);
    assert.ok(2 + textWidth("BONUS") < LED_COLS);
  });
  it("uloženie zachová pot, výhry aj symbol Kobry", () => {
    const s = sanitizePlayerSave({ chaseMod: "bezDane", chaseModLeft: 3, chaseModPot: 12.5, chaseModWins: 6, chaseModFinal: 2 });
    assert.deepEqual([s.chaseModPot, s.chaseModWins, s.chaseModFinal], [12.5, 6, 2]);
    const c = sanitizePlayerSave({ chaseMod: "danUrad", chaseModLeft: 3, chaseModSym: PAY_SYMBOLS[2].id });
    assert.equal(c.chaseModSym, PAY_SYMBOLS[2].id);
    assert.equal(sanitizePlayerSave({ chaseMod: "danUrad", chaseModLeft: 3, chaseModSym: "x" }).chaseModSym, null);
  });
});

describe("Daňová Kobra", () => {
  const sym = PAY_SYMBOLS[0].id;
  it("symbol platí 0 € celých 15 spinov", () => {
    let m: ChaseMod | null = newTaxCobra(sym);
    for (let i = 0; i < ZASAH.MOD_SPINS; i++) {
      assert.equal(zeroPaySym(m, "base"), sym);
      assert.equal(zeroPaySym(m, "duel"), null);
      m = stepMod(m, "base").next;
    }
    assert.equal(zeroPaySym(m, "base"), null);
  });
  it("výhra symbolu sa vyradí a bunky idú do overlayu", () => {
    const ev = withZeroPay(evaluate(board(9)), sym);
    assert.equal(ev.winX, 0);
    assert.equal(ev.wins.length, 0);
    assert.equal(ev.zeroed.length, 9);
    assert.ok(ev.winMask.every((r) => r.every((v) => !v)));
  });
  it("ani ČISTIČ a REŤAZOVKA ho nevyplatia", () => {
    const c = cleanTumble(board(9), createRng(1), 1, sym)!;
    assert.ok(c.frames.every((f) => !f.ids.includes(sym)));
    const ch = morphChain(board(9), { cells: [], payId: sym }, createRng(1), { zeroSym: sym });
    assert.equal(ch.winX, 0);
  });
});

describe("odmeny a Zvrátené karty", () => {
  it("Predpisy zo ZÁSAHU 2 / 1 / 0, kontraband vždy", () => {
    assert.deepEqual((["escape", "neutral", "unik"] as const).map(zasahPredpisy), [2, 1, 0]);
    const d = rollDrop("zasah", createRng(3), 0, 0);
    assert.equal(d.tokens, 0);
    assert.ok(d.parts.pervitin >= 1);
    assert.equal(rollDrop("zasah", createRng(3), 0, 2).tokens, 2);
  });
  it("jackpoty od najmenšieho: Novalgin, Novocaine, Lexaurin, Morfium", () => {
    assert.deepEqual(TIERS.map((t) => jackpotPack(t.id).slug), ["novalgin", "novocaine", "lexaurin", "morfium"]);
    const st = starterDeck();
    const r = grantJackpotPack(st, "stat", createRng(5));
    assert.equal(PART_IDS.reduce((s, id) => s + r.state.parts[id] - st.parts[id], 0), r.pack.parts);
  });
  it("pri ✓ ukáže počet ďalších výskytov", () => {
    const r = evaluatePartialCodeBreakerGuess(["politika", "drzost", "drzost", "drzost"], [null, "drzost", null, null]);
    assert.deepEqual(r.exactElsewhere, [0, 2, 0, 0]);
    const two = evaluatePartialCodeBreakerGuess(["politika", "drzost", "drzost", "drzost"], ["politika", "drzost", "drzost", null]);
    assert.deepEqual(two.exactElsewhere, [0, 1, 1, 0]);
  });
  it("Paťo hovorí len nových 7 hlášok", () => {
    const j = ZVRATENE_JUDGES[0];
    assert.deepEqual([...new Set([...j.yesLines, ...j.noLines, j.goldLine])].sort(), [
      "Nechápem, čo sa tu deje, ty kokot...", "Vyjebané hlavy", "Zkurvení hejteri.", "Čo ti jebe?!", "Daj si facku, ty kokot.",
      "Toto je realita, žiadne prijebané rozprávky.", "Mám v piči, čo si o mne myslíte.",
    ].sort());
  });
  it("staré názvy v UI nezostali", () => {
    for (const f of ["Paytable", "SlotGame", "StatsSheet", "TaxChip", "MassiveWin", "FsReveal", "TaxBoard"]) {
      const t = readFileSync(new URL(`../../components/slot/${f}.tsx`, import.meta.url), "utf8");
      assert.ok(!/["'>][^"'<\n]*(DAŇOVÝ ÚNIK|BEZ DANE)/.test(t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")), f);
    }
  });
});
