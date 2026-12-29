import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { describe, it } from "node:test";
import { LIVE_CLIPS, LIVE_SCENES, LIVE_SHARD, coverBox, glide, liveClip, liveIndex, liveOrient } from "./tier-live.ts";

const pub = (u: string) => new URL("../../../public" + u.split("?")[0], import.meta.url);

describe("živé bonusové pozadie tieru", () => {
  it("každý z 9 tierov má vlastnú scénu a kotvy v obrázku", () => {
    assert.equal(LIVE_SCENES.length, 9);
    assert.equal(new Set(LIVE_SCENES.map((s) => s.kind)).size, 9);
    for (const s of LIVE_SCENES) for (const o of ["land", "port"] as const) {
      const k = s[o];
      assert.ok(k.emit.length > 0);
      for (const [x, y] of [...k.glow, ...(k.glow2 ?? []), ...k.emit]) assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1);
    }
  });
  it("klipy existujú v oboch formátoch a sú ľahké", () => {
    for (const k of LIVE_CLIPS) {
      const [n, o] = k.split("-");
      const c = liveClip(Number(n) - 1, o as "land" | "port")!;
      for (const u of [c.webm, c.mp4]) {
        assert.ok(existsSync(pub(u)), u);
        assert.ok(statSync(pub(u)).size < 1_200_000, u);
      }
    }
    assert.ok(existsSync(pub(LIVE_SHARD)));
    assert.ok(liveClip(8, "land"));
    assert.equal(LIVE_CLIPS.size, 18);
  });
  it("orez, orientácia a vyhladenie", () => {
    assert.equal(liveIndex(20), 8);
    assert.equal(liveOrient("fold-port"), "port");
    assert.equal(liveOrient("fold-land"), "land");
    const b = coverBox(390, 844, "port");
    assert.ok(b.w >= 390 && Math.abs(b.h - 844) < 0.01);
    assert.ok(glide(0, 1, 16) < 0.15);
    assert.ok(1 - glide(1, 0, 16) < glide(0, 1, 16));
  });
});
