/**
 * "Dnes v automate" popover text: built from the real Spektrum HUD state, short, nothing invented.
 * No network: Supabase (xgpnmxkquxzbhgktjipa) is stubbed and must never be reached.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, describe, it } from "node:test";
import { spectrumHud, emptySpectrum } from "./spectrum.ts";
import { COLOR_SHORT, spektrumSummary, spinsSk, timerChips } from "./spektrum-summary.ts";

before(() => {
  globalThis.fetch = (async (input: unknown) => {
    throw new Error(`network blocked in spektrum-summary test: ${String(input)}`);
  }) as typeof fetch;
});

function hud(over: Partial<ReturnType<typeof emptySpectrum>> = {}) {
  return spectrumHud({ ...emptySpectrum(), mood: 5, support: 6, opponent: 0, ...over }, true);
}

describe("Dnes v automate", () => {
  it("one line per day colour with its remaining lamp spins from state", () => {
    const s = spektrumSummary(hud({ lit: [9, 0, 0, 0, 0, 4, 0] }));
    const [a, b, c] = s.lines;
    assert.equal(a!.lead, "SOLIDARITA");
    assert.match(a!.text, /padá najčastejšie/);
    assert.match(a!.text, /Svieti ešte 4 spiny\./);
    assert.equal(b!.lead, "VERNOSŤ");
    assert.match(b!.text, /Teraz nesvieti\./);
    assert.equal(c!.lead, "REKLAMÁCIA");
    assert.match(c!.text, /Svieti ešte 9 spinov\./);
  });

  it("weather always, 1-FTTB and parked credits only when they exist", () => {
    const plain = spektrumSummary(hud());
    assert.deepEqual(plain.lines.map((l) => l.key), ["c5", "c6", "c0", "w"]);
    const busy = spektrumSummary(hud({ fttb: 6, pending: 12.5, weather: 2 }));
    assert.deepEqual(busy.lines.map((l) => l.key), ["c5", "c6", "c0", "w", "f", "p"]);
    assert.match(busy.lines[4]!.text, /ešte 6 spinov/);
    assert.match(busy.lines[3]!.lead, /Búrka/);
  });

  it("stays short: one sentence-ish per line", () => {
    const s = spektrumSummary(hud({ fttb: 1, pending: 3, lit: [12, 12, 12, 12, 12, 12, 12] }));
    for (const l of s.lines) assert.ok(`${l.lead} ${l.text}`.length <= 110, l.text);
    assert.ok(s.foot.length <= 110);
  });

  it("Slovak spin plurals", () => {
    assert.deepEqual([1, 2, 4, 5, 12].map(spinsSk), ["1 spin", "2 spiny", "4 spiny", "5 spinov", "12 spinov"]);
  });

  it("carton labels are short and never ellipsised", () => {
    for (const v of Object.values(COLOR_SHORT)) assert.ok(v.length <= 7 && !v.includes("…"), v);
    const css = readFileSync(new URL("../../components/slot/spektrum-carton.css", import.meta.url), "utf8");
    assert.doesNotMatch(css, /text-overflow:\s*ellipsis/);
    // The carton is absolute in .head-rank: no layout space, the reels keep their size.
    assert.match(css, /\.spk-wrap\s*\{[^}]*position:\s*absolute/);
    const pop = /\.spk-pop\s*\{([^}]*)\}/.exec(css)![1]!;
    assert.match(pop, /position:\s*fixed/);
    assert.ok(Number(/z-index:\s*(\d+)/.exec(pop)![1]) < 500, "below the ribbon toast");
  });

  it("every countdown is named: chips say what counts and how many spins; flags have no number", () => {
    const h = hud({ fttb: 10, sinceCombo: 1, lock: { val: 5, spins: 4, r: 0, c: 0, color: 3 }, mirror: 2, yellowArm: 1, bonusBlock: 1 });
    const chips = timerChips(h);
    assert.deepEqual(chips.map((c) => c.key), ["lock", "fttb", "pause", "mirror", "yellow", "block"]);
    assert.deepEqual(chips.slice(0, 3).map((c) => [c.label, c.spins]), [["Zámok ×5", 4], ["2–4 FTTB ×2 šanca", 10], ["Pauza kombá", 3]]);
    for (const c of chips) assert.ok(c.label.length > 3 && c.hint.length > 10, c.key);
    assert.ok(chips.slice(3).every((c) => c.spins === null));
    assert.match(chips[2]!.hint, /ešte 3 spiny/);
    assert.deepEqual(timerChips(hud({ sinceCombo: 50 })), []);
  });

  it("the popover explains the pause, the lamp numbers and keeps the last combo", () => {
    const s = spektrumSummary(hud({ sinceCombo: 2, lit: [3, 0, 0, 0, 0, 0, 0] }), { name: "SKRAT! ČIERNA DIERA", text: "Násobiče zhltnuté, spin platí bez násobiča", good: false });
    const pz = s.lines.find((l) => l.key === "pz");
    assert.ok(pz);
    assert.match(pz!.text, /ešte 2 spiny/);
    assert.match(s.legend, /koľko spinov farba ešte svieti/);
    assert.equal(s.last?.name, "SKRAT! ČIERNA DIERA");
    for (const l of s.lines) assert.ok(`${l.lead} ${l.text}`.length <= 110, l.text);
    assert.equal(spektrumSummary(hud()).last, null);
  });

  it("the banner shows the explanation and stays long enough to read; reduced motion keeps it readable", () => {
    const grid = readFileSync(new URL("../../components/slot/Grid.tsx", import.meta.url), "utf8");
    assert.match(grid, /spec-banner-sub/);
    const css = readFileSync(new URL("../../styles.css", import.meta.url), "utf8");
    assert.match(css, /\.spec-banner\.has-sub \{ animation: spec-banner-hold 3\.6s/);
    assert.match(css, /@keyframes spec-banner-fade/);
    const carton = readFileSync(new URL("../../components/slot/SpektrumCarton.tsx", import.meta.url), "utf8");
    assert.doesNotMatch(carton, /<b className="spec-fttb">\{hud\.fttb\}/, "no naked 1-FTTB number on the ring");
  });
});

describe("ČIERNA DIERA boost labels say 2–4 FTTB, not 1-FTTB", () => {
  it("chip and popover name 2-FTTB, 3-FTTB and 4-FTTB", () => {
    const h = hud({ fttb: 6 });
    const chip = timerChips(h).find((c) => c.key === "fttb");
    assert.ok(chip);
    assert.equal(chip!.label, "2–4 FTTB ×2 šanca");
    assert.match(chip!.hint, /2-FTTB, 3-FTTB a 4-FTTB/);
    assert.match(chip!.hint, /1-FTTB ostáva bez zmeny/);
    const line = spektrumSummary(h).lines.find((l) => l.key === "f");
    assert.ok(line);
    assert.equal(line!.lead, "2–4 FTTB");
    assert.match(line!.text, /2-FTTB, 3-FTTB a 4-FTTB: dvojnásobná šanca ešte 6 spinov/);
  });
});
