import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, statSync } from "node:fs";
import { FLYOVER_MS, FLYOVER_WAIT_MS, flyoverAllowed, flyoverKind, flyoverMode, flyoverOrient, flyoverRect, flyoverSrc } from "./tax-flyover.ts";

const root = new URL("../../../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");
const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36";
const SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0 Mobile/15E148 Safari/604.1";
const FF = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0";

describe("prelet lietadla pri Preplatku na dani", () => {
  it("orientácia podľa okna", () => {
    assert.equal(flyoverOrient(390, 844), "port");
    assert.equal(flyoverOrient(673, 841), "port");
    assert.equal(flyoverOrient(844, 390), "land");
    assert.equal(flyoverOrient(832, 750), "land");
  });
  it("WebM s alfou, na WebKite a bez VP9 skladané MP4", () => {
    for (const ua of [CHROME, ANDROID, FF]) assert.equal(flyoverKind({ ua, vp9: true }), "webm");
    for (const ua of [SAFARI, IOS]) assert.equal(flyoverKind({ ua, vp9: true }), "stack");
    assert.equal(flyoverKind({ ua: CHROME, vp9: false }), "stack");
    assert.equal(flyoverKind({ ua: CHROME, vp9: true, search: "?flyover=stack" }), "stack");
  });
  it("obmedzený pohyb prelet vynechá", () => {
    assert.equal(flyoverAllowed({ reduced: false }), true);
    assert.equal(flyoverAllowed({ reduced: true }), false);
  });
  it("v gfxsafe beží WebM, WebGL skladanie nahradí ohňostroj", () => {
    assert.equal(flyoverMode("webm", true), "webm");
    assert.equal(flyoverMode("stack", true), null);
    assert.equal(flyoverMode("stack", false), "stack");
  });
  it("klip pokrýva celé okno od hrany po hranu", () => {
    for (const [w, h] of [[390, 844], [844, 390], [673, 841], [832, 750], [1024, 576], [1280, 720], [1440, 900], [768, 1024], [1920, 1200]]) {
      const r = flyoverRect(flyoverOrient(w, h), w, h);
      assert.ok(r.x <= 0.01 && r.x + r.w >= w - 0.01 && r.y === 0 && r.h >= h - 0.01, w + "x" + h);
    }
  });
  it("súbory existujú a sú úsporné", () => {
    for (const o of ["land", "port"] as const)
      for (const k of ["webm", "stack"] as const) {
        const size = statSync(new URL("public" + flyoverSrc(o, k).split("?")[0], root)).size;
        assert.ok(size > 100_000 && size < 1_600_000, o + k + " " + size);
      }
  });
  it("vrstva nechytá kliky a klip sa zmestí do času preplatku", () => {
    assert.match(read("src/components/slot/tax-fx.css"), /\.tfx-fly \{[^}]*position: absolute[^}]*pointer-events: none/);
    assert.ok(FLYOVER_MS <= 6200 && FLYOVER_WAIT_MS < 2000);
    assert.match(read("src/hooks/use-slot-game.ts"), /st\.preplatok \? 6200/);
  });
});
