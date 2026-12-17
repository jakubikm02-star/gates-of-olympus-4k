/**
 * Parkizmus pre PC: the Windows app (Electron shell in desktop/) loads the live web.
 * The web detects it by the user-agent tag the shell appends, hides its own download
 * button there and offers the app to desktop browser players once.
 */

/** Stable asset URL of the latest GitHub release (fixed asset name). */
export const DESKTOP_DOWNLOAD_URL =
  "https://github.com/jakubikm02-star/gates-of-olympus-4k/releases/latest/download/Parkizmus-Setup.exe";

/** Appended to the user agent by desktop/main.js. */
export const DESKTOP_UA_TAG = "ParkizmusDesktop/";

export const DESKTOP_PROMO_KEY = "parkizmus.desktopPromo.v1";

export function isDesktopAppUa(ua: string | undefined | null): boolean {
  return Boolean(ua && ua.includes(DESKTOP_UA_TAG));
}

export interface PromoEnv {
  ua: string;
  /** navigator.maxTouchPoints */
  touch: number;
  /** matchMedia("(pointer: fine)") */
  finePointer: boolean;
  width: number;
  height: number;
  standalone: boolean;
}

const MOBILE_UA = /Android|iPhone|iPad|iPod|Mobile|CrOS/i;

/** A PC browser where the Windows app makes sense. Windows is required: the exe runs nowhere else. */
export function canOfferDesktop(env: Pick<PromoEnv, "ua" | "touch" | "finePointer" | "width">): boolean {
  if (isDesktopAppUa(env.ua)) return false;
  if (!/Windows NT/i.test(env.ua)) return false;
  if (MOBILE_UA.test(env.ua)) return false;
  // Touch laptops are fine as long as they have a mouse/trackpad.
  if (env.touch > 0 && !env.finePointer) return false;
  return env.width >= 900;
}

/** The one-time NOVINKA dialog: desktop browser, wide window, not installed PWA, not yet dismissed. */
export function shouldShowDesktopPromo(env: PromoEnv, dismissed: boolean): boolean {
  if (dismissed || env.standalone) return false;
  if (!canOfferDesktop(env)) return false;
  return env.width >= 1000 && env.height >= 520;
}

export function readPromoDismissed(store: Pick<Storage, "getItem"> | null): boolean {
  try {
    return Boolean(store?.getItem(DESKTOP_PROMO_KEY));
  } catch {
    return false;
  }
}

export function markPromoDismissed(store: Pick<Storage, "setItem"> | null, how: "download" | "later", now: number): void {
  try {
    store?.setItem(DESKTOP_PROMO_KEY, JSON.stringify({ how, at: now }));
  } catch {
    /* private mode */
  }
}
