import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { applyHpBoardStep, commitHpSpin, duelWinner, startDuel, type Duel } from "./duel.ts";
import { emptySlotMeters } from "./duel-hp.ts";
import { rowToSnap } from "./duel-api.ts";
import { applyHpResult, buildStrip, commitLogged, fromWire, lobbyStatus, makeHpResult, parseHpResult, parseLive, resultFromRoom, toWire } from "./versus-live.ts";

const mk = (you: number) => startDuel({ mode: "hp", names: ["A", "B"], bet: 5, kind: "online", you, room: "D7D8", need: 100000, round: 1, seatHp: [100, 100] });
const sp = (damage: number) => ({ steps: [{ meters: emptySlotMeters(), damage }] });
const row = (o: Record<string, unknown>) => rowToSnap({ code: "D7D8", host_name: "A|0|0|1", guest_name: "B|0|0|1", mode: "hp", bet: 5, phase: "play", host_score: 0, host_have: 0, guest_score: 0, guest_have: 0, need: 100000, round: 1, ...o });

describe("versus authoritative result", () => {
  it("a lagging client adopts the stored K.O.", () => {
    let w: Duel = commitHpSpin(commitHpSpin(mk(1), 0, sp(10)), 1, sp(150));
    assert.equal(w.phase, "done");
    const res = makeHpResult(w);
    const snap = row({ phase: "done", hp_result: JSON.parse(JSON.stringify(res)) });
    assert.equal(snap.phase, "done");
    const l = applyHpResult(mk(0), resultFromRoom(mk(0), snap)!);
    assert.equal(duelWinner(l), 1);
    assert.equal(l.forfeit, null);
    assert.deepEqual(l.seats.map((s) => [s.hp, s.score, s.have]), w.seats.map((s) => [s.hp, s.score, s.have]));
    w = applyHpResult(w, res);
    assert.equal(duelWinner(w), 1);
  });
  it("reads the pre-migration fallback and legacy forfeits", () => {
    const res = makeHpResult(mk(0), "abort");
    const snap = row({ phase: "done", p4_name: JSON.stringify(res) });
    assert.equal(applyHpResult(mk(1), resultFromRoom(mk(1), snap)!).aborted, true);
    const f = applyHpResult(mk(0), resultFromRoom(mk(0), row({ phase: "guest_out" }))!);
    assert.equal(f.forfeit, 1);
    assert.equal(duelWinner(f), 0);
  });
  it("ignores other rounds and running rooms", () => {
    assert.equal(resultFromRoom(mk(0), row({})), null);
    assert.equal(resultFromRoom(mk(0), row({ phase: "done", round: 2 })), null);
    assert.equal(parseHpResult("{bad"), null);
  });
});

describe("versus strip", () => {
  it("logs each turn separately, including live spins", () => {
    let d = mk(0);
    d = commitHpSpin(d, 1, sp(5));
    d = commitHpSpin(d, 1, sp(7));
    d = commitHpSpin(d, 0, sp(1));
    const base = d;
    const live = applyHpBoardStep(d, emptySlotMeters(), 20, 0);
    const r = commitLogged(live, base, 0, sp(20), true);
    assert.deepEqual(r.turns.map((t) => [t.t, t.seat, t.dmg]), [[3, 0, 20], [4, 1, 7]]);
    let e = commitHpSpin(commitHpSpin(mk(0), 1, sp(5)), 1, sp(7));
    e = { ...e, seats: e.seats.map((s, i) => (i === 0 ? { ...s, queue: [sp(3)] } : s)) };
    assert.deepEqual(commitLogged(e, e, 0, sp(4), false).turns.map((t) => t.dmg), [3, 5, 4, 7]);
  });
  it("fills queued and spinning slots on one strip", () => {
    const d = commitHpSpin(mk(0), 1, sp(5));
    const c = buildStrip(d, [], [true, true], 5);
    assert.deepEqual(c.map((x) => x.seat + x.state), ["0spinning", "1queued", "0next", "1spinning", "0next"]);
  });
  it("keeps extra numeric fields on the wire", () => {
    const s = fromWire([{ meters: [1], damage: 2, healPct: 10, junk: "x" }]);
    assert.deepEqual(toWire(s), [{ healPct: 10, meters: [1], damage: 2 }]);
  });
  it("lobby status", () => {
    assert.equal(lobbyStatus(null, 1000), "here");
    assert.equal(lobbyStatus("rematch", 1000), "vote");
    assert.equal(lobbyStatus("port", 99999), "left");
    assert.equal(lobbyStatus(null, 99999), "away");
    assert.equal(parseLive({ rev: 2, packs: [{ id: "<x>" }], opening: 5 })!.opening, -1);
    assert.equal(parseLive({ rev: 2, tierBet: 4 })!.tierBet, 4);
  });
});
