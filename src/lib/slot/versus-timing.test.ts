import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { QUICK_CASCADE_MS, QUICK_REELS_MS, QUICK_SPIN_MS, VERSUS_T, effectiveSpinSpeed, speedDuration, versusAutoDelay } from "./versus-timing.ts";
import { VersusHitQueue, type HitClock } from "./versus-hit-queue.ts";
import { blankStep, canDuelSpin, commitHpSpin, duelBannerMs, startDuel, type Duel } from "./duel.ts";
import { emptySlotMeters } from "./duel-hp.ts";

const prefs = [
  { turbo: false, quick: false },
  { turbo: false, quick: true },
  { turbo: true, quick: false },
  { turbo: true, quick: true },
];

describe("VERSUS pevne QUICK", () => {
  it("obe strany majú v súboji QUICK bez ohľadu na nastavenie", () => {
    for (const a of prefs) for (const b of prefs) {
      const ea = effectiveSpinSpeed(a, true), eb = effectiveSpinSpeed(b, true);
      assert.deepEqual(ea, { turbo: false, quick: true });
      assert.equal(speedDuration(1180, ea), speedDuration(1180, eb));
      assert.equal(speedDuration(1180, ea), 732);
    }
  });

  it("po odchode ostáva pôvodné nastavenie hráča", () => {
    for (const p of prefs) {
      const copy = { ...p };
      effectiveSpinSpeed(p, true);
      assert.deepEqual(p, copy);
      assert.deepEqual(effectiveSpinSpeed(p, false), copy);
    }
    assert.equal(speedDuration(1000, prefs[0]!), 1000);
    assert.equal(speedDuration(1000, prefs[1]!), 620);
    assert.equal(speedDuration(1000, prefs[2]!), 340);
  });

  it("efekty a časové limity vychádzajú z dĺžky QUICK spinu", () => {
    assert.equal(QUICK_REELS_MS, 731);
    assert.equal(QUICK_SPIN_MS, 1035);
    assert.ok(QUICK_CASCADE_MS > 0 && QUICK_CASCADE_MS < QUICK_SPIN_MS);
    assert.ok(VERSUS_T.hpFill <= VERSUS_T.hpDelta);
    assert.ok(VERSUS_T.hpGhostDelay + VERSUS_T.hpGhost <= VERSUS_T.hit);
    assert.ok(VERSUS_T.hpDelta <= VERSUS_T.hit);
    assert.ok(VERSUS_T.managerFlash < VERSUS_T.hit);
    assert.ok(VERSUS_T.hit < VERSUS_T.hitBig && VERSUS_T.hitBig < 2 * QUICK_SPIN_MS);
    assert.ok(VERSUS_T.localOpponent >= QUICK_SPIN_MS + QUICK_CASCADE_MS);
    assert.ok(VERSUS_T.turnTimeout >= 10 * QUICK_SPIN_MS && VERSUS_T.turnTimeout <= 20_000);
    assert.ok(VERSUS_T.durableEvery * VERSUS_T.sync <= 5000);
    for (const k of ["big", "massive", "max", "fsTotal", null]) assert.ok(duelBannerMs(k) >= QUICK_SPIN_MS);
  });

  it("AUTO počká na koniec zásahu, bez zásahu čaká len krátku pauzu", () => {
    assert.equal(versusAutoDelay(1000, 0), VERSUS_T.autoGap);
    assert.equal(versusAutoDelay(1000, 1800), 800);
    assert.equal(versusAutoDelay(2000, 1800), VERSUS_T.autoGap);
  });

  it("spiny sa striedajú vo fronte bez limitu až do 0 HP", () => {
    let d: Duel = startDuel({ mode: "hp", names: ["A", "B"], bet: 1, kind: "online", you: 0, room: "AB12", seatHp: [1000, 1000] });
    const sp = (damage: number) => ({ steps: [{ meters: emptySlotMeters(), damage }] });
    d = commitHpSpin(d, 1, sp(1), false);
    assert.equal(d.seats[0]!.hp, 1000);
    assert.equal(d.seats[1]!.queue?.length, 1);
    d = commitHpSpin(d, 0, sp(1), false);
    assert.deepEqual(d.seats.map((s) => s.have), [1, 1]);
    for (let i = 0; i < 60; i++) {
      assert.equal(canDuelSpin(d), true);
      d = commitHpSpin(d, 0, sp(1), false);
      d = commitHpSpin(d, 1, sp(1), false);
    }
    assert.equal(d.phase, "play");
    d = commitHpSpin(d, 0, sp(2000), false);
    d = commitHpSpin(d, 1, sp(0), false);
    assert.equal(d.phase, "done");
    assert.equal(d.seats[1]!.hp, 0);
    assert.deepEqual(blankStep(2), { blanks: 3, forfeit: true });
  });

});

describe("VERSUS rad zásahov", () => {
  function setup() {
    let now = 0, id = 0;
    const timers = new Map<number, { at: number; fn: () => void }>();
    const clock: HitClock = {
      now: () => now,
      set: (fn, ms) => { timers.set(++id, { at: now + ms, fn }); return id; },
      clear: (i) => { timers.delete(i as number); },
    };
    const shown: (string | null)[] = [];
    const q = new VersusHitQueue<{ id: string; attacker: number; severity: string; durationMs?: number }>((h) => shown.push(h ? h.id : null), clock);
    const advance = (ms: number) => {
      const end = now + ms;
      for (;;) {
        const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > end) break;
        now = next[1].at;
        timers.delete(next[0]);
        next[1].fn();
      }
      now = end;
    };
    return { q, shown, advance };
  }
  const h = (id: string, attacker: number, severity = "hit") => ({ id, attacker, severity });

  it("zásahy oboch hráčov sa ukážu za sebou v poradí ťahov", () => {
    const { q, shown, advance } = setup();
    q.resolved(h("a", 0));
    q.resolved(h("b", 1));
    assert.deepEqual(shown, ["a"]);
    advance(VERSUS_T.hitQueued);
    assert.deepEqual(shown, ["a", "b"]);
    advance(VERSUS_T.hit);
    assert.deepEqual(shown, ["a", "b", null]);
    assert.equal(q.until(), 0);
  });

  it("kaskáda toho istého hráča pokračuje hneď a rad nezaostáva za HP", () => {
    const { q, shown, advance } = setup();
    q.live(h("a1", 0));
    q.live(h("a2", 0));
    assert.deepEqual(shown, ["a1", "a2"]);
    q.resolved(h("b1", 1));
    q.resolved(h("a3", 0));
    q.resolved(h("b2", 1));
    advance(10_000);
    assert.deepEqual(shown, ["a1", "a2", "b1", "b2", null]);
  });

  it("odchod z Versus zruší zobrazené aj čakajúce zásahy", () => {
    const { q, shown, advance } = setup();
    q.resolved(h("a", 0));
    q.resolved(h("b", 1));
    q.clear();
    advance(10_000);
    assert.deepEqual(shown, ["a", null]);
  });
});
