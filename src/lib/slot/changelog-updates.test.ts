import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CHANGELOG, updateHistory, updateLabel, type ChangeNote } from "./changelog.ts";

const note = (day: string, at: string | undefined, text: string): ChangeNote => ({ day, at, short: [text], text });

describe("8-hour updates", () => {
  it("merges changes within 8 hours of the update start and starts a new one after", () => {
    const groups = updateHistory([
      note("2026-12-24", "2026-12-24T13:41", "c"),
      note("2026-12-24", "2026-12-24T13:29", "b"),
      note("2026-12-23", "2026-12-23T22:30", "a2"),
      note("2026-12-23", "2026-12-23T22:19", "a1"),
      note("2026-12-23", "2026-12-23T14:19", "x"),
    ]);
    assert.deepEqual(
      groups.map((g) => [g.day, g.time, g.items.map((i) => i.text)]),
      [
        ["2026-12-24", "13:29", ["c", "b"]],
        ["2026-12-23", "22:19", ["a2", "a1"]],
        ["2026-12-23", "14:19", ["x"]],
      ],
    );
  });

  it("keeps the whole history and groups notes without time by day", () => {
    const groups = updateHistory();
    const total = groups.reduce((s, g) => s + g.items.length, 0);
    assert.equal(total, CHANGELOG.length);
    assert.ok(groups.some((g) => g.day === "2026-10-03"));
    const newest = groups[0];
    assert.ok(newest);
    assert.equal(newest.day, "2026-12-24");
    const lines = newest.items.flatMap((i) => i.lines).join(" | ");
    for (const want of ["úvodný návod", "rebríček", "Informácie o hre", "poty podľa tvojho tieru", "FUP POT"]) {
      assert.ok(lines.includes(want), want);
    }
  });

  it("every note has a short list", () => {
    for (const n of CHANGELOG) assert.ok(n.short.length >= 1 && n.short.every((s) => s.length > 0));
  });

  it("labels updates with time", () => {
    const now = Date.parse("2026-12-24T15:00:00+01:00");
    assert.equal(updateLabel({ day: "2026-12-24", time: "13:29" }, now), "Dnes · 24. 12. 2026 · 13:29");
    assert.equal(updateLabel({ day: "2026-12-23", time: "22:19" }, now), "Včera · 23. 12. 2026 · 22:19");
    assert.equal(updateLabel({ day: "2026-10-03", time: null }, now), "sobota · 3. 10. 2026");
  });
});
