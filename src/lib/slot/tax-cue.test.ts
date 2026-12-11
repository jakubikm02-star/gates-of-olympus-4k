/** Tax-period sound slots (Daňový debuff / Bez dane buff). Pure: reads sources as text, no network. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { TAX_BUFF_CUE, TAX_DEBUFF_CUE, taxCueFor } from "./tax-cue.ts";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");

describe("tax sound slots", () => {
  it("DAŇOVÝ ÚRAD took from the win → debuff, BEZ DANE added → buff, no change → silence", () => {
    assert.equal(taxCueFor(-2.3), TAX_DEBUFF_CUE);
    assert.equal(taxCueFor(0.23), TAX_BUFF_CUE);
    assert.equal(taxCueFor(0), null);
    assert.equal(taxCueFor(0.004), null);
    assert.equal(taxCueFor(Number.NaN), null);
  });

  it("both slots exist with no default file, are in the admin sound list and fire at every tax chip", () => {
    const audio = read("./audio.ts");
    assert.match(audio, /taxDebuff: ""/);
    assert.match(audio, /taxBuff: ""/);
    assert.match(audio, /export function playTaxMod/);
    const settings = read("../../components/slot/Settings.tsx");
    assert.match(settings, /id: "taxDebuff", name: "Daňový debuff \(−23 %\)"/);
    assert.match(settings, /id: "taxBuff", name: "Bez dane buff \(\+23 %\)"/);
    const hook = read("../../hooks/use-slot-game.ts");
    const chips = hook.match(/setTaxFly\(\{ kind: \w+ < 0 \? "danUrad" : "bezDane"[^\n]*\n\s*playTaxCue\(/g) ?? [];
    const all = hook.match(/setTaxFly\(\{ kind: \w+ < 0 \? "danUrad"/g) ?? [];
    assert.ok(all.length >= 3);
    assert.equal(chips.length, all.length);
  });
});
