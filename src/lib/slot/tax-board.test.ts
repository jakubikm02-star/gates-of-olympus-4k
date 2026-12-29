import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LED_COLS, LED_RIGHT_COL, LED_ROWS, TAX_BOARD, ledAmount, ledDots, taxBoardRows, taxBoardState, textWidth } from "./tax-board.ts";

describe("ULT-51 DAŇOVÝ ÚRAD tabuľa", () => {
  it("sa ukáže len počas daňového obdobia", () => {
    assert.equal(taxBoardRows(null, 15, null), null);
    assert.equal(taxBoardRows({ kind: "bezDane", left: 0 }, 15, null), null);
    assert.equal(taxBoardRows({ kind: "danUrad", left: 0 }, 15, null), null);
    assert.ok(taxBoardRows({ kind: "danUrad", left: 1 }, 15, null));
    it("BEZ DANE má zelenú tabuľu B.. > .. a text BEZ DANE, po prídavku +suma", () => {
    const s = taxBoardState({ kind: "bezDane", left: 12 }, 15, null);
    assert.equal(s?.tone, "green");
    assert.deepEqual(s?.rows, [
      { left: "B04", arrow: true, right: "12" },
      { left: "BONUS", arrow: false, right: "" },
    ]);
    assert.deepEqual(taxBoardState({ kind: "bezDane", left: 12, pot: 2.3 }, 15, null)?.rows[1], { left: "+2,30", arrow: false, right: "€" });
    assert.equal(taxBoardState({ kind: "danUrad", left: 3 }, 15, null)?.tone, "red");
    assert.equal(2 + textWidth("BEZ DANE") < LED_COLS, true);
    assert.ok(ledDots("BEZ DANE+", 2).length > 20);
  });
});
  it("poradové číslo a zostávajúce spiny idú zo skutočného počítadla", () => {
    assert.deepEqual(taxBoardRows({ kind: "danUrad", left: 15 }, 15, null)?.[0], { left: "D01", arrow: true, right: "15" });
    assert.deepEqual(taxBoardRows({ kind: "danUrad", left: 11 }, 15, null)?.[0], { left: "D05", arrow: true, right: "11" });
    assert.deepEqual(taxBoardRows({ kind: "danUrad", left: 1 }, 15, null)?.[0], { left: "D15", arrow: true, right: "01" });
  });
  it("druhý riadok: sadzba, potom posledná odvedená daň", () => {
    assert.deepEqual(taxBoardRows({ kind: "danUrad", left: 7 }, 15, null)?.[1], { left: "-23", arrow: false, right: "%" });
    assert.deepEqual(taxBoardRows({ kind: "danUrad", left: 7 }, 15, -2.3)?.[1], { left: "-2,30", arrow: false, right: "€" });
    assert.equal(ledAmount(-230.4), "230");
    assert.equal(ledAmount(-23456), "23K");
  });
  it("text sa zmestí do LED mriežky", () => {
    assert.ok(2 + textWidth("D15") + 2 + textWidth(">") < LED_RIGHT_COL);
    assert.ok(2 + textWidth("-9999") < LED_RIGHT_COL);
    assert.ok(LED_RIGHT_COL + textWidth("15") < LED_COLS);
    for (const [c, r] of ledDots("D05>11", 0)) assert.ok(r >= 1 && r < LED_ROWS - 1 && c >= 0);
    const ratio = (TAX_BOARD.windows[0].w * TAX_BOARD.aspect) / TAX_BOARD.windows[0].h;
    assert.ok(Math.abs(ratio - LED_COLS / LED_ROWS) < 0.2, String(ratio));
  });
});
