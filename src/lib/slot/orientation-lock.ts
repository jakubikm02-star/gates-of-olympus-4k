import { nativeViewport, setFallbackMapping, type Rot } from "./orient-viewport";

let cssActive: "portrait" | "landscape" | null = null;
let nativeOk = false;
/** Po návrate do hry: pri prvom ťuknutí skús celú obrazovku + natívny zámok. */
let retryOnGesture = false;
/**
 * ZÁMOK OTOČENIA OBRAZOVKY (Nastavenia → Hra).
 * Automaticky (predvolené) / Na výšku / Na šírku, uložené v localStorage.
 * screen.orientation.lock() prehliadač dovolí len v nainštalovanej PWA alebo na celej obrazovke;
 * inak zlyhá – vtedy sa voľba uloží a ukáže sa krátka nápoveda, nič nespadne.
 */
export type OrientPref = "auto" | "portrait" | "landscape";
export type OrientStatus = "idle" | "ok" | "blocked" | "unsupported";

export const ORIENT_KEY = "parkizmus.orientLock.v1";
export const ORIENT_HINT = "Zámok je aktívny – hra ostane v zvolenej orientácii. Celá obrazovka je voliteľná.";
export const ORIENT_HINT_IOS = "Zámok je aktívny – hra ostane v zvolenej orientácii (iPhone a iPad ju držia otočením obrazu)." ;

const PREFS: readonly OrientPref[] = ["auto", "portrait", "landscape"];

export function isOrientPref(v: unknown): v is OrientPref {
  return typeof v === "string" && (PREFS as readonly string[]).includes(v);
}

export function readOrientPref(): OrientPref {
  try {
    const v = window.localStorage.getItem(ORIENT_KEY);
    return isOrientPref(v) ? v : "auto";
  } catch {
    return "auto";
  }
}

export function writeOrientPref(p: OrientPref): void {
  try {
    window.localStorage.setItem(ORIENT_KEY, p);
  } catch {
    /* private mode */
  }
}

function ua(): string {
  return typeof navigator === "undefined" ? "" : navigator.userAgent || "";
}

/** iPhone / iPad / iPod (aj iPadOS s desktop UA). */
export function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  if (/iPhone|iPad|iPod/i.test(ua())) return true;
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

/** Voľba sa ukazuje len na dotykových / mobilných zariadeniach. */
export function isTouchDevice(): boolean {
  if (typeof window === "undefined") return false;
  if ((navigator.maxTouchPoints || 0) > 0) return true;
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua())) return true;
  try {
    return window.matchMedia("(pointer: coarse)").matches;
  } catch {
    return false;
  }
}

type OrientApi = { lock?: (o: string) => Promise<void>; unlock?: () => void };

function api(): OrientApi | null {
  try {
    if (typeof screen === "undefined" || !screen.orientation) return null;
    return screen.orientation as unknown as OrientApi;
  } catch {
    return null;
  }
}

export function lockSupported(): boolean {
  const o = api();
  return Boolean(o && typeof o.lock === "function");
}

let status: OrientStatus = "idle";
const listeners = new Set<() => void>();

function setStatus(s: OrientStatus) {
  if (s === status) return;
  status = s;
  listeners.forEach((l) => l());
}

export function orientStatus(): OrientStatus {
  return status;
}

export function subscribeOrient(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Aplikuje uloženú (alebo zadanú) voľbu. Nikdy nevyhodí výnimku. Potom prepočíta CSS fallback. */
export async function applyOrient(pref: OrientPref = readOrientPref()): Promise<OrientStatus> {
  const o = api();
  let res: OrientStatus;
  try {
    if (pref === "auto") {
      if (o && typeof o.unlock === "function") o.unlock();
      nativeOk = false;
      res = "ok";
    } else if (!o || typeof o.lock !== "function") {
      nativeOk = false;
      res = "unsupported";
    } else {
      await o.lock(pref);
      nativeOk = true;
      res = "ok";
    }
  } catch {
    nativeOk = false;
    res = "blocked";
  }
  setStatus(res);
  reevaluateFallback();
  return res;
}

export function fullscreenSupported(): boolean {
  if (typeof document === "undefined") return false;
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: unknown };
  return Boolean(document.fullscreenEnabled && typeof el.requestFullscreen === "function") || typeof el.webkitRequestFullscreen === "function";
}

export function isFullscreen(): boolean {
  if (typeof document === "undefined") return false;
  const d = document as Document & { webkitFullscreenElement?: Element | null };
  return Boolean(d.fullscreenElement || d.webkitFullscreenElement);
}

/** Volá sa z kliknutia používateľa: celá obrazovka a potom zámok. */
export async function fullscreenThenLock(): Promise<OrientStatus> {
  try {
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    if (!isFullscreen()) {
      if (typeof el.requestFullscreen === "function") await el.requestFullscreen({ navigationUI: "hide" } as FullscreenOptions);
      else if (typeof el.webkitRequestFullscreen === "function") el.webkitRequestFullscreen();
    }
  } catch {
    /* fullscreen odmietnutý – skúsime zámok aj tak */
  }
  return applyOrient();
}

let started = false;

/**
 * Pri štarte a po návrate do aplikácie / celej obrazovky znova použije uložený zámok.
 * Keď natívny zámok nejde, hneď nastúpi CSS otočenie; pri najbližšom ťuknutí sa potichu
 * skúsi celá obrazovka + natívny zámok.
 */
export function startOrientationKeeper(): () => void {
  if (typeof window === "undefined" || started) return () => {};
  started = true;
  installMatchMediaPatch();

  const tryApply = async () => {
    const pref = readOrientPref();
    if (pref === "auto") {
      reevaluateFallback();
      return;
    }
    await applyOrient(pref);
  };

  const onGesture = () => {
    if (!retryOnGesture) return;
    retryOnGesture = false;
    const pref = readOrientPref();
    if (pref === "auto" || !cssFallbackActive()) return;
    void (async () => {
      try {
        if (fullscreenSupported() && !isFullscreen()) {
          const el = document.documentElement;
          if (typeof el.requestFullscreen === "function") await el.requestFullscreen({ navigationUI: "hide" } as FullscreenOptions);
        }
      } catch {
        /* bez celej obrazovky ostáva CSS fallback */
      }
      await applyOrient(pref);
    })();
  };
  const onVisible = () => {
    if (document.visibilityState !== "visible") return;
    const pref = readOrientPref();
    if (pref === "auto") return;
    nativeOk = false; // odchod z karty / celej obrazovky zámok ruší
    reevaluateFallback(); // CSS fallback okamžite
    retryOnGesture = true;
    // v nainštalovanej PWA môže natívny zámok prejsť aj bez gesta
    void applyOrient(pref);
  };
  const onFs = () => {
    if (!isFullscreen()) nativeOk = false;
    void tryApply();
  };
  const onResize = () => reevaluateFallback();

  void tryApply();
  document.addEventListener("visibilitychange", onVisible);
  document.addEventListener("fullscreenchange", onFs);
  window.addEventListener("resize", onResize);
  window.addEventListener("orientationchange", onResize);
  window.addEventListener("pageshow", onResize);
  window.visualViewport?.addEventListener("resize", onResize);
  try { screen.orientation?.addEventListener?.("change", onResize); } catch { /* ignore */ }
  window.addEventListener("pointerdown", onGesture, { capture: true, passive: true });
  window.addEventListener("touchend", onGesture, { capture: true, passive: true });
  return () => {
    started = false;
  };
}

/** matchMedia("(orientation: …)") a rozmerové dotazy podľa efektívneho viewportu. */
function installMatchMediaPatch() {
  const natMM = window.matchMedia.bind(window);
  const patched = (q: string): MediaQueryList => {
    const mql = natMM(q);
    if (!/(orientation|width|height)/.test(q) || /device-|segments/.test(q)) return mql;
    const compute = () => {
      const force = document.documentElement.dataset.olockCss;
      if (force !== "portrait" && force !== "landscape") return mql.matches;
      const w = window.innerWidth;
      const h = window.innerHeight;
      return evalMedia(q, force, w, h);
    };
    return new Proxy(mql, {
      get(t, prop) {
        if (prop === "matches") return compute();
        const v = Reflect.get(t, prop);
        return typeof v === "function" ? v.bind(t) : v;
      },
    });
  };
  try {
    window.matchMedia = patched as typeof window.matchMedia;
  } catch { /* ignore */ }
}

function evalMedia(q: string, force: string, w: number, h: number): boolean {
  return q.split(",").some((part) => {
    let c = part.trim().toLowerCase();
    let neg = false;
    if (c.startsWith("not ")) { neg = true; c = c.slice(4); }
    const feats = c.split(/\band\b/).map((x) => x.trim().replace(/^\(|\)$/g, "").trim());
    let res = true;
    for (const p of feats) {
      let m: RegExpExecArray | null;
      if ((m = /^orientation\s*:\s*(portrait|landscape)$/.exec(p))) res = res && m[1] === force;
      else if ((m = /^(min-|max-)?(width|height)\s*:\s*([\d.]+)px$/.exec(p))) {
        const size = m[2] === "width" ? w : h;
        const val = parseFloat(m[3]);
        res = res && (m[1] === "min-" ? size >= val : m[1] === "max-" ? size <= val : size === val);
      }
    }
    return neg ? !res : res;
  });
}

/* ───────────── CSS fallback ───────────── */

function screenAngle(): number {
  try {
    const a = screen.orientation?.angle;
    if (typeof a === "number") return ((a % 360) + 360) % 360;
  } catch { /* ignore */ }
  const w = (window as Window & { orientation?: number }).orientation;
  if (typeof w === "number") return ((w % 360) + 360) % 360;
  return 0;
}

function deviceOrient(): "portrait" | "landscape" {
  const { w, h } = nativeViewport();
  return h >= w ? "portrait" : "landscape";
}

let lastKey = "";
let applying = false;

function clearCss() {
  if (!cssActive) return;
  lastKey = "";
  cssActive = null;
  const html = document.documentElement;
  html.removeAttribute("data-olock-css");
  html.style.removeProperty("--ol-w");
  html.style.removeProperty("--ol-h");
  document.body.style.transform = "";
  setFallbackMapping(0, 0, 0);
  window.dispatchEvent(new Event("resize"));
}

function applyCss(pref: "portrait" | "landscape") {
  const { w, h } = nativeViewport();
  const pw = w;
  const ph = h;
  const effW = ph;
  const effH = pw;
  const angle = screenAngle();
  let rot: Rot;
  if (angle === 90) rot = -90;
  else if (angle === 270 || angle === -270) rot = 90;
  else rot = pref === "landscape" ? -90 : 90;
  const key = [pref, pw, ph, rot].join("|");
  if (cssActive === pref && key === lastKey) return; // nič sa nezmenilo – žiadny ďalší resize
  lastKey = key;
  const html = document.documentElement;
  cssActive = pref;
  html.dataset.olockCss = pref;
  html.style.setProperty("--ol-w", effW + "px");
  html.style.setProperty("--ol-h", effH + "px");
  const t = rot === 90
    ? "translate(" + pw + "px, 0) rotate(90deg)"
    : "translate(0, " + ph + "px) rotate(-90deg)";
  const b = document.body.style;
  b.transformOrigin = "0 0";
  b.transform = t;
  setFallbackMapping(rot, effW, effH);
  window.dispatchEvent(new Event("resize"));
}

/** Prepočíta, či treba CSS otočenie. */
export function reevaluateFallback(): void {
  if (typeof document === "undefined" || applying) return;
  applying = true;
  try {
    reevaluateInner();
  } finally {
    applying = false;
  }
}

function reevaluateInner(): void {
  const pref = readOrientPref();
  if (pref === "auto") {
    retryOnGesture = false;
    clearCss();
    return;
  }
  if (deviceOrient() === pref) {
    clearCss();
    return;
  }
  applyCss(pref);
}

export function cssFallbackActive(): boolean {
  return cssActive !== null;
}
