import { describe, expect, it } from "vitest";
import { eraAllTime, eraBalance, eraWeekly, weekStart, type DayArchive } from "./board-era.ts";
import type { BoardRow } from "./board-api.ts";

const row = (id: string, best: number, wagered: number, paid: number): BoardRow => ({
  id, nick: id, best, how: "x", stake: 1, wagered, paid, recipe: null, power: null, deck: null,
});

describe("board-era", () => {
  const a: DayArchive = {
    "2026-12-20": [row("old", 999999, 1, 1)],
    "2026-12-24": [row("a", 100, 50, 80), row("b", 300, 90, 20)],
    "2026-12-25": [row("a", 200, 10, 5)],
  };
  it("week starts on Monday", () => {
    expect(weekStart("2026-12-24")).toBe("2026-12-21");
    expect(weekStart("2026-12-27")).toBe("2026-12-21");
    expect(weekStart("2026-12-28")).toBe("2026-12-28");
  });
  it("all time ignores days before era start and takes max", () => {
    const r = eraAllTime(a, "2026-12-25");
    expect(r.map((x) => x.id)).toEqual(["b", "a"]);
    expect(r[1]!.best).toBe(200);
  });
  it("weekly balance is paid - wagered summed over the week", () => {
    const b = eraBalance(a, "2026-12-25");
    expect(b.plus.map((x) => [x.id, x.balance])).toEqual([["a", 25]]);
    expect(b.minus.map((x) => [x.id, x.balance])).toEqual([["b", -70]]);
    expect(eraWeekly(a, "2026-12-25")[0]!.id).toBe("b");
  });
  it("new week drops previous week", () => {
    expect(eraWeekly(a, "2026-12-28")).toEqual([]);
    expect(eraAllTime(a, "2026-12-28").length).toBe(2);
  });
});
