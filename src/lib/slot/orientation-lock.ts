/**
 * ZÁMOK OTOČENIA OBRAZOVKY (Nastavenia → Hra).
 * Automaticky (predvolené) / Na výšku / Na šírku, uložené v localStorage.
 * screen.orientation.lock() prehliadač dovolí len v nainštalovanej PWA alebo na celej obrazovke;
 * inak zlyhá – vtedy sa voľba uloží a ukáže sa krátka nápoveda, nič nespadne.
 */
export type OrientPref = "auto" | "portrait" | "landscape";
export type OrientStatus = "idle" | "ok" | "blocked" | "unsupported";

export const ORIENT_KEY = "parkizmus.orientLock.v1";
export const ORIENT_HINT = "Zámok funguje v nainštalovanej aplikácii alebo na celej obrazovke";
export const ORIENT_HINT_IOS = "iPhone a iPad zámok otočenia nepodporujú, obrazovka sa otáča automaticky";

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

/** Aplikuje uloženú (alebo zadanú) voľbu. Nikdy nevyhodí výnimku. */
export async function applyOrient(pref: OrientPref = readOrientPref()): Promise<OrientStatus> {
  const o = api();
  try {
    if (pref === "auto") {
      if (o && typeof o.unlock === "function") o.unlock();
      setStatus("ok");
      return "ok";
    }
    if (!o || typeof o.lock !== "function") {
      setStatus("unsupported");
      return "unsupported";
    }
    await o.lock(pref);
    setStatus("ok");
    return "ok";
  } catch {
    setStatus("blocked");
    return "blocked";
  }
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
 * Keď prehliadač vyžaduje gesto, zopakuje sa pri najbližšom ťuknutí.
 */
export function startOrientationKeeper(): () => void {
  if (typeof window === "undefined" || started) return () => {};
  started = true;
  let pendingGesture = false;

  const tryApply = async () => {
    const pref = readOrientPref();
    if (pref === "auto" && status === "idle") return; // nič nebolo zamknuté
    const r = await applyOrient(pref);
    pendingGesture = pref !== "auto" && r === "blocked";
  };

  const onGesture = () => {
    if (!pendingGesture) return;
    pendingGesture = false;
    void tryApply();
  };
  const onVisible = () => {
    if (document.visibilityState === "visible") void tryApply();
  };
  const onFs = () => {
    if (isFullscreen()) void tryApply();
  };

  void tryApply();
  document.addEventListener("visibilitychange", onVisible);
  document.addEventListener("fullscreenchange", onFs);
  window.addEventListener("pointerdown", onGesture, { capture: true, passive: true });
  window.addEventListener("keydown", onGesture, { capture: true });
  return () => {
    started = false;
    document.removeEventListener("visibilitychange", onVisible);
    document.removeEventListener("fullscreenchange", onFs);
    window.removeEventListener("pointerdown", onGesture, { capture: true } as EventListenerOptions);
    window.removeEventListener("keydown", onGesture, { capture: true } as EventListenerOptions);
  };
}
