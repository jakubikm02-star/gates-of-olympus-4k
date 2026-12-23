import { describe, expect, it } from "vitest";
import { betMeter, centerBar } from "./bet-ticket";

describe("centerBar (stredový bar pod automatom)", () => {
  it("štartuje v strede 50 %", () => {
    expect(centerBar(0)).toMatchObject({ left: 50, width: 0, needle: 50, side: "zero" });
  });
  it("pokrok ide doprava do zelenej", () => {
    expect(centerBar(0.4)).toMatchObject({ left: 50, width: 20, needle: 70, side: "good" });
  });
  it("pokles ide doľava do červenej", () => {
    expect(centerBar(-0.6)).toMatchObject({ left: 20, width: 30, needle: 20, side: "bad" });
  });
  it("orezáva mimo rozsah a NaN", () => {
    expect(centerBar(5).needle).toBe(100);
    expect(centerBar(-5).needle).toBe(0);
    expect(centerBar(NaN).side).toBe("zero");
  });
  it("POISTKA: limit je na červenej strane, výhra posúva do zelenej", () => {
    const m = betMeter("poistka", 0, 20);
    const cb = centerBar(m.pos, m.mark);
    expect(cb.needle).toBe(50);
    expect(cb.mark).toBeLessThan(50);
    expect(centerBar(betMeter("poistka", 5, 20).pos).side).toBe("good");
    expect(centerBar(betMeter("poistka", -5, 20).pos).side).toBe("bad");
  });
});
