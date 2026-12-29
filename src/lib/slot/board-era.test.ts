import { describe, expect, it } from "vitest";
import { eraAllTime, eraBalance, eraToday, eraWeekly, weekStart, withLastKnownPower, type DayArchive } from "./board-era.ts";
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

describe("ULT-190 posledný známy tier", () => {
  const pw = (id: string, power: number | null): BoardRow => ({ ...row(id, 10, 1, 1), power });
  it("fills missing power from board_all, then from local archive, keeps existing", () => {
    const server: DayArchive = { "2026-12-28": [pw("a", null), pw("b", null), pw("c", 500)], "2026-12-29": [pw("d", null)] };
    const all = [pw("a", 319), pw("c", 900)];
    const local: DayArchive = { "2026-12-27": [pw("b", 235)], "2026-12-28": [pw("a", 100)] };
    const out = withLastKnownPower(server, all, local);
    expect(out["2026-12-28"]!.map((r) => r.power)).toEqual([319, 235, 500]);
    expect(out["2026-12-29"]![0]!.power).toBeNull();
  });
  it("daily board sorts like board_today", () => {
    const r = eraToday([row("z", 0, 5, 0), row("a", 50, 5, 5), row("b", 80, 5, 5)], "2026-12-29");
    expect(r.map((x) => x.id)).toEqual(["b", "a", "z"]);
    expect(r[0]!.day).toBe("2026-12-29");
  });
});
