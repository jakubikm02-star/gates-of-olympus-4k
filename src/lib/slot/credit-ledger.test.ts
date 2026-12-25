import { beforeEach, describe, expect, it } from "vitest";
import { ensureLedger, noteBoardDelta, noteCreditDelta, readLedger, weekOffBoard } from "./credit-ledger.ts";
import { eraAllTime, eraBalance, eraWeekly, withOwnLocalExtra, withOwnOffBoard, type DayArchive } from "./board-era.ts";
import type { BoardRow } from "./board-api.ts";

const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: () => null,
  length: 0,
} as Storage;

beforeEach(() => store.clear());

const row = (id: string, wagered: number, paid: number, best = paid): BoardRow => ({
  id, nick: id, wagered, paid, best, how: "", stake: 1, recipe: null, power: null, deck: null,
});

describe("credit ledger", () => {
  it("off-board = all credit moves minus what the board already counts", () => {
    ensureLedger("2026-12-25");
    noteCreditDelta(-10, "2026-12-25"); // spin stake
    noteBoardDelta(10, 0, "2026-12-25");
    noteCreditDelta(4, "2026-12-25"); // spin win
    noteBoardDelta(0, 4, "2026-12-25");
    noteCreditDelta(-50, "2026-12-25"); // upgrade
    noteCreditDelta(-20, "2026-12-25"); // ticket stake
    noteCreditDelta(35, "2026-12-25"); // ticket payout
    expect(weekOffBoard("2026-12-21", "2026-12-25")).toBe(-35);
  });

  it("ignores days before the ledger started and before Monday", () => {
    ensureLedger("2026-12-25");
    noteCreditDelta(-7, "2026-12-24");
    noteCreditDelta(-3, "2026-12-25");
    expect(weekOffBoard("2026-12-21", "2026-12-25")).toBe(-3);
    expect(readLedger()?.since).toBe("2026-12-25");
  });

  it("returns null before the ledger exists", () => {
    expect(weekOffBoard("2026-12-21", "2026-12-25")).toBeNull();
  });
});

describe("own row in DO VÝPLATY ĎALEKO", () => {
  const a: DayArchive = { "2026-12-25": [row("me", 100, 80), row("other", 10, 60)] };
  const isMine = (r: { id: string }) => r.id === "me";

  it("adds own off-board moves and leaves others and ALL TIME / WEEKLY unchanged", () => {
    const base = eraBalance(a, "2026-12-25");
    expect(base.minus.map((x) => [x.id, x.balance])).toEqual([["me", -20]]);
    const next = withOwnOffBoard(base, -35, { id: "me", nick: "me", isMine }, "2026-12-25");
    expect(next.minus.map((x) => [x.id, x.balance])).toEqual([["me", -55]]);
    expect(next.plus.map((x) => [x.id, x.balance])).toEqual([["other", 50]]);
    expect(eraAllTime(a, "2026-12-25").map((x) => x.best)).toEqual([80, 60]);
    expect(eraWeekly(a, "2026-12-25").map((x) => x.best)).toEqual([80, 60]);
  });

  it("moves own row from minus to plus when off-board gains are larger", () => {
    const next = withOwnOffBoard(eraBalance(a, "2026-12-25"), 90, { id: "me", nick: "me", isMine }, "2026-12-25");
    expect(next.plus.map((x) => [x.id, x.balance])).toEqual([["me", 70], ["other", 50]]);
    expect(next.minus).toEqual([]);
  });

  it("adds own row when the player is not on the board", () => {
    const b: DayArchive = { "2026-12-25": [row("other", 10, 60)] };
    const next = withOwnOffBoard(eraBalance(b, "2026-12-25"), -12, { id: "", nick: "Ja", isMine }, "2026-12-25");
    expect(next.minus.map((x) => [x.nick, x.balance])).toEqual([["Ja", -12]]);
  });
});

describe("shared extra after migration", () => {
  it("adds extra for every player and keeps a zero board row that has extra", () => {
    const a: DayArchive = {
      "2026-12-25": [
        { ...row("me", 100, 80), extra: -20 },
        { ...row("other", 10, 60), extra: -15 },
        { ...row("gift", 0, 0), extra: 12 },
      ],
    };
    const base = eraBalance(a, "2026-12-25");
    expect(base.plus.map((x) => [x.id, x.balance])).toEqual([["other", 35], ["gift", 12]]);
    expect(base.minus.map((x) => [x.id, x.balance])).toEqual([["me", -40]]);
    expect(base.even ?? []).toEqual([]);
  });

  it("replaces own server extra with the local ledger instead of adding twice", () => {
    const a: DayArchive = {
      "2026-12-25": [
        { ...row("me", 50, 50), extra: -20 },
        { ...row("other", 10, 40), extra: 5 },
      ],
    };
    const isMine = (r: { id: string }) => r.id === "me";
    const base = eraBalance(a, "2026-12-25");
    expect(base.minus.map((x) => [x.id, x.balance])).toEqual([["me", -20]]);
    const next = withOwnLocalExtra(base, -35, { id: "me", nick: "me", isMine }, "2026-12-25");
    expect(next.minus.map((x) => [x.id, x.balance])).toEqual([["me", -35]]);
    expect(next.plus.map((x) => [x.id, x.balance])).toEqual([["other", 35]]);
  });

  it("keeps a zero paid-minus-wagered own row and adds the ticket stake", () => {
    const a: DayArchive = { "2026-12-25": [row("me", 40, 40), row("other", 10, 60)] };
    const isMine = (r: { id: string }) => r.id === "me";
    const next = withOwnOffBoard(eraBalance(a, "2026-12-25"), -20, { id: "me", nick: "me", isMine }, "2026-12-25");
    expect(next.minus.map((x) => [x.id, x.balance])).toEqual([["me", -20]]);
    expect(next.minus.filter((x) => x.id === "me")).toHaveLength(1);
  });
});
