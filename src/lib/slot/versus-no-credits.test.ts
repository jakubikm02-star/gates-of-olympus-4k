import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createContext, runInContext } from "node:vm";
import ts from "typescript";
import * as duel from "./duel.ts";
import type { Duel, DuelMode } from "./duel.ts";
import { starterDeck, type DeckState } from "./deck.ts";
import { forfeitReason, newEntryFee, settleOnce, type DepositReason, type DuelDeposit } from "./duel-deposit.ts";
import { grantVersusRewards } from "./versus-rewards.ts";

const hook = readFileSync(new URL("../../hooks/use-slot-game.ts", import.meta.url), "utf8");
const sheet = readFileSync(new URL("../../components/slot/DuelSheet.tsx", import.meta.url), "utf8");

function between(text: string, from: string, to: string): string {
  const a = text.indexOf(from);
  assert.ok(a >= 0, "missing " + from);
  const b = text.indexOf(to, a + from.length);
  assert.ok(b > a, "missing " + to);
  return text.slice(a, b);
}
const js = (code: string) => ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;

function finished(mode: DuelMode, kind: "online" | "hotseat", you: number, scores: number[]): Duel {
  const names = scores.map((_, i) => "P" + i);
  const d = duel.startDuel({ mode, names, bet: 1, kind, you, room: "AB12", seatHp: scores.map(() => 20000) });
  return { ...d, phase: "done", seats: d.seats.map((s, i) => ({ ...s, score: scores[i]!, have: 10 })) };
}

function harness(abortReason: DepositReason = "roomFailure") {
  let balance = 1000;
  let deck: DeckState = starterDeck();
  let deposit: DuelDeposit | null = newEntryFee({ kind: "online", room: "AB12", price: 10, day: "2026-12-31", now: 1, started: true });
  const board: number[] = [];
  const messages: string[] = [];
  let grants = 0;
  const ctx = createContext({
    ...duel,
    useCallback: (f: unknown) => f,
    window: { setTimeout: () => 0 },
    duelStartedAtRef: { current: 1 },
    settledKeysRef: { current: new Set<string>() },
    duelPaidRef: { current: false },
    reloadDeferredRef: { current: false },
    checkReleaseRef: { current: () => {} },
    duelBlankTotal: { current: 0 },
    abortReasonRef: { current: abortReason },
    forfeitCauseRef: { current: null },
    depositRef: { current: deposit },
    rematchFlushRef: { current: () => {} },
    setBalance: (v: number | ((b: number) => number)) => { balance = typeof v === "function" ? v(balance) : v; },
    balanceRef: { current: balance },
    bumpToday: (_cost: number, win: number) => { board.push(win); },
    setTopLine: (m: string) => messages.push(m),
    setJobToast: (m: string) => messages.push(m),
    setSpinTape: () => {},
    noteStat: () => {},
    formatMoney: String,
    BETS: [1],
    betIndexRef: { current: 0 },
    winHow: () => "",
    forfeitReason,
    settleDeposit: (reason: DepositReason, opts?: { burnSeats?: number[] }) => {
      const r = settleOnce(deposit, reason, opts);
      deposit = r.pending;
      if (r.settlement) balance += r.settlement.refund;
    },
    getDeck: () => deck,
    setDeck: (d: DeckState) => { deck = d; },
    grantVersusRewards: (...args: Parameters<typeof grantVersusRewards>) => { grants += 1; return grantVersusRewards(...args); },
    dropVersusTokenForPredpis: () => {},
    setDuelRewards: () => {},
    isLiveHp: () => false,
    sharePacks: () => {},
  });
  // The original code also used these helpers; keep the harness usable against either implementation.
  const code = between(hook, "  const payDuel = useCallback(", "  /** Online HP: show and pay only the result stored in the room. */");
  runInContext(js(code + "\nglobalThis.__pay = payDuel;"), ctx);
  return {
    pay: (d: Duel) => (ctx.__pay as (d: Duel) => void)(d),
    get balance() { return balance; },
    get grants() { return grants; },
    board,
    messages,
  };
}

const MODES: DuelMode[] = ["hp", "spins", "live"];

describe("VERSUS: free spins never pay KREDIT", () => {
  it("every mode, win, loss, tie, forfeit, abort and rematch gives zero credit", () => {
    for (const mode of MODES) {
      for (const kind of ["online", "hotseat"] as const) {
        for (const scores of [[19766.37, 9375.66], [100, 100], [10, 30, 20], [10, 30, 20, 40]]) {
          for (let you = 0; you < scores.length; you++) {
            const base = finished(mode, kind, you, scores);
            const playing = { ...base, phase: "play" as const };
            const cases = [
              base,
              { ...base, round: 2 },
              duel.abortDuel(playing),
              duel.forfeitDuel(playing, 0),
              duel.forfeitDuel(playing, 1),
            ];
            for (const d of cases) {
              assert.equal(duel.duelOutcome(d).credit, 0);
              assert.equal(duel.duelCreditDelta(d, you), 0);
            }
          }
        }
      }
    }
  });

  it("the actual end of a duel keeps the balance, writes no win to the board and still grants packs once", () => {
    for (const kind of ["online", "hotseat"] as const) {
      for (const you of [0, 1]) {
        const h = harness();
        const d = finished("hp", kind, you, [19766.37, 9375.66]);
        h.pay(d);
        h.pay(d);
        assert.equal(h.balance, 1000);
        assert.deepEqual(h.board, []);
        assert.equal(h.grants, 1);
        assert.ok(h.messages.every((m) => !/BANK/i.test(m)));
      }
    }
  });

  it("a game failure still refunds exactly the entry fee, nothing more", () => {
    const h = harness("roomFailure");
    const d = duel.abortDuel({ ...finished("hp", "online", 0, [5000, 3000]), phase: "play" });
    h.pay(d);
    h.pay(d);
    assert.equal(h.balance, 1010);
    assert.deepEqual(h.board, []);
  });

  it("HP battle keeps its damage and the winner still gets packs including extra packs", () => {
    let d = duel.startDuel({ mode: "hp", a: "A", b: "B", bet: 1, kind: "hotseat", seatHp: [2400, 2400] });
    d = duel.applyHpBoardStep(d, [0, 0, 0, 0, 0, 0, 0, 0, 0], 2400, 0);
    d = duel.finishHpSpin(d, 0);
    assert.equal(d.phase, "done");
    assert.equal(duel.duelOutcome(d).result, "win");
    assert.equal(duel.duelOutcome(d).pot, 2400);
    assert.equal(duel.duelOutcome(d).credit, 0);
    d = { ...d, seats: d.seats.map((s, i) => (i === 0 && s.fx ? { ...s, fx: { ...s.fx, extraPacks: 1 } } : s)) };
    const got = grantVersusRewards(d, starterDeck(), () => 0.5);
    assert.equal(got.rewards.seats.find((s) => s.seat === 0)?.packs.length, 4);
    assert.equal(got.rewards.seats.find((s) => s.seat === 1)?.role, "loser");
  });

  it("a round that ends after the duel ended pays no credit in any mode", () => {
    const end = hook.indexOf('      if (roundEscrowRef.current && live?.phase === "play" && !skipDuelTick.current) {');
    const start = hook.lastIndexOf("      const live = duelRef.current;", end);
    assert.ok(start >= 0 && end > start);
    const code = hook.slice(start, end);
    for (const mode of MODES) {
      const writes: unknown[] = [];
      const live = finished(mode, "online", 0, [100, 50]);
      runInContext(js(code), createContext({
        ...duel,
        duelRef: { current: live },
        roundEscrowRef: { current: true },
        roundHpRef: { current: mode === "hp" },
        roundCashRef: { current: 500 },
        skipDuelTick: { current: false },
        setBalance: (v: unknown) => writes.push(v),
        bumpToday: (...v: unknown[]) => writes.push(v),
        winHow: () => "",
        BETS: [1],
        betIndexRef: { current: 0 },
      }));
      assert.deepEqual(writes, []);
    }
  });

  it("spins, cascades and free spins inside a duel stay behind the escrow guard; base game still pays", () => {
    assert.ok(hook.includes("roundEscrowRef.current = Boolean(roundDuel);"));
    assert.ok(hook.includes("if (cash > 0 && !isFree && !inFsRef.current && !escrow) {"));
    assert.ok(hook.includes("if (fsPaid > 0 && !escrow) {"));
    assert.ok(!hook.includes('mode: "duel"'));
    // The result screen and the settlement use the same amount.
    assert.ok(sheet.includes("const gain = duelOutcome(duel).credit;"));
  });
});
