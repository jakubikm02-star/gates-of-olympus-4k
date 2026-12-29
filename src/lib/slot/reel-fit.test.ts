import { test } from "node:test";
import assert from "node:assert/strict";
import { fitReel, REEL_RATIO_MOBILE, REEL_RATIO_PC } from "./reel-fit.ts";
import { isAndroidTablet } from "./gfx-quality.ts";

test("automat drží pomer na každej obrazovke", () => {
  assert.ok(Math.abs(REEL_RATIO_MOBILE - 404 / 320.81) < 0.002);
  for (const [w, h] of [[410, 330], [388, 360], [661, 344], [1000, 500]]) {
    for (const r of [REEL_RATIO_MOBILE, REEL_RATIO_PC]) {
      const f = fitReel(w, h, r);
      assert.ok(Math.abs(f.w / f.h - r) < 0.001);
      assert.ok(f.w <= w + 0.01 && f.h <= h + 0.01);
    }
  }
});

const K = "AppleWebKit/537.36 (KHTML, like Gecko)";
const SAMSUNG_TAB = "Mozilla/5.0 (Linux; Android 14; TB370FU) " + K + " SamsungBrowser/28.0 Chrome/130.0.0.0 Safari/537.36";
const SAMSUNG_DESK = "Mozilla/5.0 (X11; Linux x86_64) " + K + " SamsungBrowser/28.0 Chrome/130.0.0.0 Safari/537.36";
const SAMSUNG_PHONE = "Mozilla/5.0 (Linux; Android 14; SM-S928B) " + K + " SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36";
const LINUX = "Mozilla/5.0 (X11; Linux x86_64) " + K + " Chrome/130.0.0.0 Safari/537.36";
const WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) " + K + " SamsungBrowser/29.0 Chrome/136.0.0.0 Safari/537.36";

test("Android tablet sa rozpozná aj v Samsung Internet a s klávesnicou", () => {
  assert.equal(isAndroidTablet(SAMSUNG_TAB, 10, true, 800), true);
  assert.equal(isAndroidTablet(SAMSUNG_TAB, 10, false, 560), true);
  assert.equal(isAndroidTablet(SAMSUNG_DESK, 10, false, 800), true);
  assert.equal(isAndroidTablet(LINUX, 10, false, 800, { brands: "Samsung Internet Chromium" }), true);
  assert.equal(isAndroidTablet(LINUX, 10, false, 800, { uaPlatform: "Android" }), true);
  assert.equal(isAndroidTablet(LINUX, 10, false, 800, { platform: "Linux armv81" }), true);
  assert.equal(isAndroidTablet(LINUX, 10, false, 800, { platform: "Linux x86_64", anyCoarse: true }), true);
  assert.equal(isAndroidTablet(LINUX, 5, true, 800), true);
});

test("telefón a bežné PC sa za tablet nepovažujú", () => {
  assert.equal(isAndroidTablet(SAMSUNG_PHONE, 5, true, 412), false);
  assert.equal(isAndroidTablet(SAMSUNG_PHONE, 5, true, 500), false);
  assert.equal(isAndroidTablet(LINUX, 0, false, 1080, { platform: "Linux x86_64" }), false);
  assert.equal(isAndroidTablet(WIN, 10, true, 1080), false);
});
