import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canOfferDesktop,
  isDesktopAppUa,
  markPromoDismissed,
  readPromoDismissed,
  shouldShowDesktopPromo,
  DESKTOP_PROMO_KEY,
} from "./desktop-app.ts";

const WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const APP = WIN + " ParkizmusDesktop/1.0.0";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const pc = { ua: WIN, touch: 0, finePointer: true, width: 1440, height: 900, standalone: false };

test("desktop app UA is detected", () => {
  assert.equal(isDesktopAppUa(APP), true);
  assert.equal(isDesktopAppUa(WIN), false);
  assert.equal(isDesktopAppUa(undefined), false);
});

test("promo shows on a Windows PC browser only", () => {
  assert.equal(shouldShowDesktopPromo(pc, false), true);
  assert.equal(shouldShowDesktopPromo({ ...pc, width: 1024, height: 576 }, false), true);
  assert.equal(shouldShowDesktopPromo(pc, true), false);
  assert.equal(shouldShowDesktopPromo({ ...pc, ua: APP }, false), false);
  assert.equal(shouldShowDesktopPromo({ ...pc, ua: MAC }, false), false);
  assert.equal(shouldShowDesktopPromo({ ...pc, ua: ANDROID, touch: 5, finePointer: false, width: 390, height: 844 }, false), false);
  assert.equal(shouldShowDesktopPromo({ ...pc, width: 390, height: 844 }, false), false);
  assert.equal(shouldShowDesktopPromo({ ...pc, standalone: true }, false), false);
  assert.equal(shouldShowDesktopPromo({ ...pc, touch: 10, finePointer: false }, false), false);
  assert.equal(shouldShowDesktopPromo({ ...pc, touch: 10, finePointer: true }, false), true);
});

test("button is offered on Windows PC but not in the app", () => {
  assert.equal(canOfferDesktop(pc), true);
  assert.equal(canOfferDesktop({ ...pc, ua: APP }), false);
});

test("dismissal is remembered", () => {
  const m = new Map<string, string>();
  const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  assert.equal(readPromoDismissed(s), false);
  markPromoDismissed(s, "later", 1);
  assert.equal(readPromoDismissed(s), true);
  assert.ok(m.get(DESKTOP_PROMO_KEY)?.includes("later"));
  assert.equal(readPromoDismissed(null), false);
});
