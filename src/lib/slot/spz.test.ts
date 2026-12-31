import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { generateSpz, nextRoundSpz, SPZ_BLOCKED, SPZ_DISTRICTS } from "./spz.ts";

function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

describe("KONTROLA · náhodné slovenské EČV", () => {
  it("vytvára platný formát s existujúcim okresom", () => {
    const random = seeded(42);
    assert.equal(new Set(SPZ_DISTRICTS).size, SPZ_DISTRICTS.length);
    for (let i = 0; i < 10000; i++) {
      const plate = generateSpz(random);
      assert.match(plate, /^[A-Z]{2} [0-9]{3} [A-Z]{2}$/);
      const [district, digits, letters] = plate.split(" ");
      assert.ok((SPZ_DISTRICTS as readonly string[]).includes(district), plate);
      assert.ok(Number(digits) >= 1 && Number(digits) <= 999, plate);
      assert.doesNotMatch(letters, /[QWXY]/);
      assert.ok(!SPZ_BLOCKED.has(letters), plate);
    }
  });

  it("používa krajné hodnoty 001 a 999", () => {
    assert.equal(generateSpz(() => 0), "BA 001 AA");
    assert.equal(generateSpz(() => 0.999999), "ZV 999 ZZ");
  });

  it("približne 60 % značiek je z Bratislavy BA alebo BL", () => {
    const random = seeded(2026);
    let bratislava = 0;
    const seen = new Set<string>();
    const n = 20000;
    for (let i = 0; i < n; i++) {
      const d = generateSpz(random).slice(0, 2);
      seen.add(d);
      if (d === "BA" || d === "BL") bratislava++;
    }
    assert.ok(Math.abs(bratislava / n - 0.6) < 0.02, String(bratislava / n));
    assert.equal(seen.size, SPZ_DISTRICTS.length);
  });

  it("po sebe idúce kolá majú odlišné značky", () => {
    let previous = nextRoundSpz();
    for (let i = 0; i < 100; i++) {
      const current = nextRoundSpz();
      assert.notEqual(current, previous);
      previous = current;
    }
  });
});
