/** Tax-period sound slots (Daňový debuff / Bez dane buff): files, random pick, strict no-overlap. Pure, no network. */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  armTaxCueBudget,
  noteTaxCuePlayed,
  shouldPlayTaxCue,
  TAX_BUFF_CUE,
  TAX_DEBUFF_CUE,
  TAX_VARIANTS,
  createTaxPlayer,
  pickTaxVariant,
  taxCueFor,
  type TaxSlot,
} from "./tax-cue.ts";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const SLOTS: TaxSlot[] = [TAX_DEBUFF_CUE, TAX_BUFF_CUE];

/** Manual clock + audio: `finish(key)` fires the `ended` callback of the playing file. */
function rig(rng: () => number = () => 0.1, loaded: (k: string) => boolean = () => true) {
  const started: string[] = [];
  const ends = new Map<string, () => void>();
  const timers: { fn: () => void; ms: number; live: boolean }[] = [];
  const player = createTaxPlayer({
    rng,
    start: (key, done) => {
      if (!loaded(key)) return null;
      started.push(key);
      ends.set(key, done);
      return 5000;
    },
    setTimer: (fn, ms) => {
      const t = { fn, ms, live: true };
      timers.push(t);
      return t;
    },
    clearTimer: (id) => {
      (id as { live: boolean }).live = false;
    },
  });
  return { player, started, ends, finish: (k: string) => ends.get(k)?.(), timers };
}

describe("tax sound slots: mapping and wiring", () => {
  it("DAŇOVÝ ÚRAD took from the win → debuff, BEZ DANE added → buff, no change → silence", () => {
    assert.equal(taxCueFor(-2.3), TAX_DEBUFF_CUE);
    assert.equal(taxCueFor(0.23), TAX_BUFF_CUE);
    assert.equal(taxCueFor(0), null);
    assert.equal(taxCueFor(0.004), null);
    assert.equal(taxCueFor(Number.NaN), null);
  });

  it("every variant ships as an mp3 in public/sfx/pack, is an audio slot, an admin row and fires at every tax chip", () => {
    const audio = read("./audio.ts");
    const settings = read("../../components/slot/Settings.tsx");
    for (const slot of SLOTS) {
      for (const key of TAX_VARIANTS[slot]) {
        assert.ok(existsSync(new URL(`../../../public/sfx/pack/${key}.mp3`, import.meta.url)), `${key}.mp3 shipped`);
        assert.match(audio, new RegExp(`${key}: "/sfx/pack/${key}\\.mp3\\?v=tax1"`));
        assert.match(settings, new RegExp(`id: "${key}", name:`));
      }
    }
    assert.match(audio, /export function playTaxMod/);
    assert.match(audio, /createTaxPlayer\(/);
    assert.match(audio, /onEnded: done/);
    const hook = read("../../hooks/use-slot-game.ts");
    const all = hook.match(/setTaxFly\(\{ kind: \w+ < 0 \? "danUrad"/g) ?? [];
    const chips = hook.match(/setTaxFly\(\{ kind: \w+ < 0 \? "danUrad" : "bezDane"[^\n]*\n\s*playTaxCue\(/g) ?? [];
    assert.ok(all.length >= 3);
    assert.equal(chips.length, all.length);
  });
});

describe("tax sound slots: random pick of 2", () => {
  it("rng < 0.5 → recording 1, otherwise recording 2, per slot", () => {
    assert.equal(pickTaxVariant("taxDebuff", () => 0.1), "taxDebuff");
    assert.equal(pickTaxVariant("taxDebuff", () => 0.9), "taxDebuff2");
    assert.equal(pickTaxVariant("taxBuff", () => 0.1), "taxBuff");
    assert.equal(pickTaxVariant("taxBuff", () => 0.9), "taxBuff2");
  });

  it("with the real random source both recordings come up, about half each", () => {
    for (const slot of SLOTS) {
      const hits = new Map<string, number>();
      for (let i = 0; i < 4000; i++) {
        const k = pickTaxVariant(slot);
        hits.set(k, (hits.get(k) ?? 0) + 1);
      }
      assert.equal(hits.size, 2, slot);
      for (const [k, n] of hits) assert.ok(n > 1700 && n < 2300, `${k} ${n}`);
    }
  });

  it("each trigger starts exactly the picked file; if that one has no sound the other plays", () => {
    const seq = [0.1, 0.9, 0.9];
    let i = 0;
    const r = rig(() => seq[i++ % seq.length]);
    assert.ok(r.player.play("taxDebuff"));
    assert.deepEqual(r.started, ["taxDebuff"]);
    r.finish("taxDebuff");
    assert.ok(r.player.play("taxDebuff"));
    assert.deepEqual(r.started, ["taxDebuff", "taxDebuff2"]);
    const only1 = rig(() => 0.9, (k) => k === "taxBuff");
    assert.ok(only1.player.play("taxBuff"));
    assert.deepEqual(only1.started, ["taxBuff"], "fell back to the loaded recording");
    const none = rig(() => 0.1, () => false);
    assert.equal(none.player.play("taxBuff"), false);
    assert.equal(none.player.isBusy("taxBuff"), false, "nothing uploaded: silent and never stuck busy");
  });
});

describe("tax sound slots: no overlay of the same slot while it plays", () => {
  for (const slot of SLOTS) {
    it(`${slot}: a second trigger during playback is skipped, either variant; next one works after it ended`, () => {
      const r = rig(() => 0.1);
      assert.equal(r.player.play(slot), true);
      assert.equal(r.player.isBusy(slot), true);
      assert.equal(r.player.play(slot), false);
      assert.equal(r.player.play(slot), false);
      assert.equal(r.started.length, 1, "no second instance");
      r.finish(TAX_VARIANTS[slot][0]);
      assert.equal(r.player.isBusy(slot), false);
      assert.equal(r.player.play(slot), true);
      assert.equal(r.started.length, 2);
    });

    it(`${slot}: a stale ended event of an older instance cannot free a newer one`, () => {
      const r = rig(() => 0.1);
      r.player.play(slot);
      const k = TAX_VARIANTS[slot][0];
      const oldDone = r.ends.get(k) as () => void;
      oldDone();
      assert.equal(r.player.play(slot), true);
      oldDone(); // duplicate / late end of the first instance
      assert.equal(r.player.isBusy(slot), true, "second instance still counts as playing");
      assert.equal(r.player.play(slot), false);
    });

    it(`${slot}: safety timer frees the slot when ended never arrives`, () => {
      const r = rig(() => 0.1);
      r.player.play(slot);
      assert.equal(r.timers.length, 1);
      assert.equal(r.timers[0].ms, 5000 + 1500);
      r.timers[0].fn();
      assert.equal(r.player.isBusy(slot), false);
      assert.equal(r.player.play(slot), true);
    });

    it(`${slot}: ended cancels the safety timer`, () => {
      const r = rig(() => 0.1);
      r.player.play(slot);
      r.finish(TAX_VARIANTS[slot][0]);
      assert.equal(r.timers[0].live, false);
    });
  }

  it("debuff and buff are independent slots: one playing does not block the other", () => {
    const r = rig(() => 0.1);
    assert.equal(r.player.play("taxDebuff"), true);
    assert.equal(r.player.play("taxBuff"), true);
    assert.equal(r.player.play("taxDebuff"), false);
    assert.equal(r.player.play("taxBuff"), false);
    assert.deepEqual(r.started, ["taxDebuff", "taxBuff"]);
  });
});

describe("tax sound slots: volume, mute and uploads stay on the shared audio path", () => {
  it("each recording plays through withCue(key) → playOwn, which honours cueBus volume, mute and custom uploads", () => {
    const audio = read("./audio.ts");
    assert.match(audio, /withCue\(key, \(\) => \{\s*if \(playOwn\(key, \{ gain: 0\.9, onEnded: done \}\)\)/);
    assert.match(audio, /if \(opts\.onEnded\) src\.addEventListener\("ended", opts\.onEnded, \{ once: true \}\)/);
  });
});

it("15-spin tax cue budget fires at least 1× and at most 2× per 15 spins across all win rates", () => {
  let seed = 1337;
  const rng = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (const winRate of [0, 0.1, 0.285, 0.6, 1]) {
    let totalFires = 0;
    for (let trial = 0; trial < 300; trial++) {
      let b = armTaxCueBudget(15, rng);
      let fires = 0;
      for (let left = 15; left >= 1; left--) {
        const isWin = rng() < winRate;
        if (shouldPlayTaxCue(b, left, isWin)) {
          b = noteTaxCuePlayed(b, left);
          fires++;
        }
      }
      assert.ok(fires >= 1 && fires <= 2, `winRate=${winRate} trial=${trial} fired ${fires}×`);
      totalFires += fires;
    }
    assert.ok(totalFires >= 300 && totalFires <= 600);
  }
});
