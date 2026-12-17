import { test } from "node:test";
import assert from "node:assert/strict";
import { canSideArrow } from "./spektrum-side.ts";
import { applySpectrum, emptySpectrum, sanitizeSpectrum, spectrumHud, type SpectrumInput } from "./spectrum.ts";

test("ULT-45: šípka len na svietiacej plechovke so známou stranou", () => {
  assert.equal(canSideArrow(0, 1), null);
  assert.equal(canSideArrow(0, -1, true), null);
  assert.equal(canSideArrow(5, 0), null);
  assert.deepEqual([canSideArrow(5, 1)?.dir, canSideArrow(5, 1)?.tone], ["up", "green"]);
  assert.deepEqual([canSideArrow(5, -1)?.dir, canSideArrow(5, -1)?.tone], ["down", "red"]);
  assert.equal(canSideArrow(5, 1, true)?.tone, "red");
});

const inp = (win: boolean): SpectrumInput => ({ sequenceX: win ? 2 : 0, basePaidX: win ? 2 : 0, tumbles: win ? 1 : 0, orbs: [{ uid: 7, mult: 5 }], hitMax: false } as unknown as SpectrumInput);

test("ULT-45: stav si pamätá stranu vyriešenej plechovky a staré savy ju odvodia z echo", () => {
  for (const face of ["good", "bad"] as const) {
    const st = emptySpectrum();
    st.day = "2026-12-17";
    applySpectrum(st, { ...inp(true), orbSum: 5, colors: [4] }, () => 0.5, { day: "2026-12-17", playerId: "t" }, { forceColor: 4, forceFace: face });
    const hud = spectrumHud(st, true);
    assert.equal(st.side[4], face === "good" ? 1 : -1);
    assert.equal(hud.side[4], face === "good" ? 1 : -1);
    assert.equal(canSideArrow(hud.lit[4]!, hud.side[4], hud.echo.includes(4))?.tone, face === "good" ? "green" : "red");
    assert.equal(hud.side.length, 7);
  }
  const old = sanitizeSpectrum({ ...emptySpectrum(), lit: [0, 0, 0, 0, 6, 0, 3], echo: [0, 0, 0, 0, 1, 0, 0] });
  assert.deepEqual(old.side, [0, 0, 0, 0, -1, 0, 0]);
  const round = sanitizeSpectrum({ ...emptySpectrum(), lit: [4, 0, 0, 0, 0, 0, 0], side: [1, 0, 0, 0, 0, 0, -1] });
  assert.deepEqual(round.side, [1, 0, 0, 0, 0, 0, 0]);
});
