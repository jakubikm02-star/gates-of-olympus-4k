/**
 * ULT-61: voliteľná kvalita grafiky pozadia 4KA TV bonusu (Nastavenia → Hra → Kvalita grafiky).
 *
 * - Voľba hráča: auto | high | medium | low, uložená lokálne (localStorage).
 * - Automaticky vyberie úroveň podľa zariadenia: počet logických jadier (hardwareConcurrency),
 *   pamäť (deviceMemory, ak ju prehliadač hlási) a prefers-reduced-motion. Krátka vzorka času snímok
 *   počas bonusu môže Automaticky ešte znížiť (nikdy nezvýšiť) a výsledok si zapamätá pre ďalšie otvorenie.
 * - Každá úroveň má vlastné (menšie) obrázky, takže nižšia úroveň nenačíta ani nedekóduje plné textúry.
 * Iba zobrazenie: nemení pravidlá, šance ani symboly.
 */
export type GfxChoice = "auto" | "high" | "medium" | "low";
export type GfxLevel = "high" | "medium" | "low";

export const GFX_KEY = "parkizmus-gfx-quality";
export const GFX_AUTO_KEY = "parkizmus-gfx-auto";

export const GFX_LABEL: Record<GfxChoice, string> = {
  auto: "Automaticky",
  high: "Vysoká",
  medium: "Stredná",
  low: "Nízka",
};
export const GFX_LEVEL_LABEL: Record<GfxLevel, string> = { high: "Vysoká", medium: "Stredná", low: "Nízka" };

const RANK: Record<GfxLevel, number> = { low: 0, medium: 1, high: 2 };
export const lowerLevel = (a: GfxLevel, b: GfxLevel): GfxLevel => (RANK[a] <= RANK[b] ? a : b);

export function isGfxChoice(v: unknown): v is GfxChoice {
  return v === "auto" || v === "high" || v === "medium" || v === "low";
}
export function isGfxLevel(v: unknown): v is GfxLevel {
  return v === "high" || v === "medium" || v === "low";
}

export type DeviceSignals = {
  /** navigator.hardwareConcurrency (logické jadrá), 0 = neznáme. */
  cores: number;
  /** navigator.deviceMemory v GB, 0 = neznáme. */
  memory: number;
  reducedMotion: boolean;
  /** ULT-186: Android tablet (veľká dotyková plocha, často slabšie GPU a málo grafickej pamäte). */
  tablet?: boolean;
};

/** Doplnkové znaky pre rozpoznanie tabletu v desktopovom režime prehliadača. */
export type TabletHints = {
  /** navigator.platform, na Androide často „Linux armv81“ / „Linux aarch64“. */
  platform?: string;
  /** navigator.userAgentData.platform. */
  uaPlatform?: string;
  /** Značky z navigator.userAgentData.brands. */
  brands?: string;
  /** (any-pointer: coarse): dotyk je k dispozícii, aj keď je pripojená klávesnica s touchpadom. */
  anyCoarse?: boolean;
};

/**
 * ULT-186: Android tablety hlásia 8 jadier a 8 GB, takže Automaticky volil Vysokú, hoci ich GPU
 * nezvláda desiatky veľkých vrstiev s filtrami. Chrome aj Samsung Internet sa na tabletoch často hlásia
 * ako desktop Linux. S pripojenou klávesnicou a touchpadom už hlavný ukazovateľ nemusí byť dotykový.
 */
export function isAndroidTablet(ua: string, touchPoints: number, coarse: boolean, shortSide: number, hints: TabletHints = {}): boolean {
  const touch = touchPoints > 0 || coarse || Boolean(hints.anyCoarse);
  const samsung = /SamsungBrowser|Samsung Internet/i.test(ua + " " + (hints.brands ?? ""));
  const android = /Android/i.test(ua) || /Android/i.test(hints.uaPlatform ?? "");
  const phoneUa = /\bMobile\b/i.test(ua);
  if (android) {
    if (shortSide >= 600) return true;
    // Tabletový UA bez „Mobile“ platí aj pri väčšom zväčšení displeja.
    return !phoneUa && shortSide >= 480;
  }
  if (shortSide < 480 || /Windows|Macintosh|CrOS/i.test(ua)) return false;
  if (samsung) return touch || shortSide >= 600;
  if (!/Linux/i.test(ua) || !touch) return false;
  if (coarse || /arm|aarch64/i.test(hints.platform ?? "")) return true;
  return touchPoints >= 5 && Boolean(hints.anyCoarse);
}

/**
 * Úroveň pre Automaticky podľa zariadenia.
 * - obmedzený pohyb → Nízka (pozadie je aj tak statické),
 * - ≤ 4 logické jadrá alebo ≤ 4 GB → Nízka (napr. 2-jadrový notebook so 4 vláknami, slabšie telefóny),
 * - ≤ 6 jadier alebo ≤ 6 GB → Stredná,
 * - inak Vysoká.
 */
export function autoLevelFromDevice(s: DeviceSignals): GfxLevel {
  if (s.reducedMotion) return "low";
  if ((s.cores > 0 && s.cores <= 4) || (s.memory > 0 && s.memory <= 4)) return "low";
  if ((s.cores > 0 && s.cores <= 6) || (s.memory > 0 && s.memory <= 6)) return "medium";
  if (s.tablet) return "medium";
  return "high";
}

export function readDeviceSignals(): DeviceSignals {
  if (typeof navigator === "undefined") return { cores: 0, memory: 0, reducedMotion: false };
  const n = navigator as Navigator & { deviceMemory?: number; userAgentData?: { platform?: string; brands?: { brand: string }[] } };
  let reducedMotion = false;
  try {
    reducedMotion = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    /* no matchMedia */
  }
  let tablet = false;
  try {
    if (typeof screen !== "undefined" && typeof matchMedia === "function")
      tablet = isAndroidTablet(n.userAgent || "", n.maxTouchPoints || 0, matchMedia("(pointer: coarse)").matches, Math.min(screen.width, screen.height), {
        platform: n.platform || "",
        uaPlatform: n.userAgentData?.platform || "",
        brands: (n.userAgentData?.brands ?? []).map((b) => b.brand).join(" "),
        anyCoarse: matchMedia("(any-pointer: coarse)").matches,
      });
  } catch {
    /* no screen */
  }
  return { cores: Number(n.hardwareConcurrency) || 0, memory: Number(n.deviceMemory) || 0, reducedMotion, tablet };
}

const ls = (): Storage | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

let choice: GfxChoice | null = null;
/** Level picked by the frame-time sample in this session (Auto only). */
let sampled: GfxLevel | null = null;
const subs = new Set<() => void>();

export function getGfxChoice(): GfxChoice {
  if (choice) return choice;
  let v: string | null = null;
  try {
    v = ls()?.getItem(GFX_KEY) ?? null;
  } catch {
    v = null;
  }
  choice = isGfxChoice(v) ? v : "auto";
  return choice;
}

export function setGfxChoice(next: GfxChoice): void {
  choice = next;
  try {
    ls()?.setItem(GFX_KEY, next);
  } catch {
    /* private mode: the choice lasts for this page */
  }
  for (const fn of subs) fn();
}

function rememberedAuto(): GfxLevel | null {
  try {
    const v = ls()?.getItem(GFX_AUTO_KEY) ?? null;
    return isGfxLevel(v) ? v : null;
  } catch {
    return null;
  }
}

/** The Auto decision: device signals, lowered by a remembered or current frame-time sample. */
export function autoLevel(): GfxLevel {
  let lvl = autoLevelFromDevice(readDeviceSignals());
  const mem = rememberedAuto();
  if (mem) lvl = lowerLevel(lvl, mem);
  if (sampled) lvl = lowerLevel(lvl, sampled);
  return lvl;
}

/** Effective level the 4KA background renders at. */
export function getGfxLevel(): GfxLevel {
  const c = getGfxChoice();
  return c === "auto" ? autoLevel() : c;
}

/**
 * Frame-time sample result (Auto only): if the bonus background ran slowly, step down one level and
 * remember it. Never raises a level. Returns the new effective level or null when nothing changed.
 */
export function reportAutoSample(medianFrameMs: number): GfxLevel | null {
  if (getGfxChoice() !== "auto" || !(medianFrameMs > 0)) return null;
  const cur = autoLevel();
  let next: GfxLevel = cur;
  if (medianFrameMs >= AUTO_LOW_MS) next = "low";
  else if (medianFrameMs >= AUTO_MEDIUM_MS && cur === "high") next = "medium";
  if (next === cur) return null;
  sampled = next;
  try {
    ls()?.setItem(GFX_AUTO_KEY, next);
  } catch {
    /* ignore */
  }
  for (const fn of subs) fn();
  return next;
}

/** Median frame interval ≥ 34 ms (≈ under 30 fps) → Nízka; ≥ 22 ms (≈ under 45 fps) → from Vysoká to Stredná. */
export const AUTO_MEDIUM_MS = 22;
export const AUTO_LOW_MS = 34;

export function subscribeGfx(fn: () => void): () => void {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}

/**
 * Short RAF frame-time sampler (Auto mode only): measures `frames` animation frames on any heavy
 * surface (Pack Opening, Palubovka / Symbol Collection, etc.) and feeds the median frame interval
 * into `reportAutoSample`. Automatically stops if choice !== "auto" or level is already "low".
 */
export function startAutoFrameSample(frames = 28): () => void {
  if (typeof window === "undefined" || typeof requestAnimationFrame !== "function") return () => {};
  if (getGfxChoice() !== "auto" || getGfxLevel() === "low") return () => {};
  let raf = 0;
  let prev = 0;
  let dead = false;
  const dts: number[] = [];
  const step = (now: number) => {
    if (dead) return;
    if (prev > 0) {
      const dt = now - prev;
      // Ignore tab switches / background pauses (> 250 ms).
      if (dt > 0 && dt < 250) dts.push(dt);
    }
    prev = now;
    if (dts.length >= frames) {
      dts.sort((a, b) => a - b);
      const mid = dts[Math.floor(dts.length / 2)] ?? 0;
      reportAutoSample(mid);
      return;
    }
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => {
    dead = true;
    if (raf) cancelAnimationFrame(raf);
  };
}

/**
 * ULT-186: bezpečné skladanie vrstiev (bez masiek, backdrop rozmazania, miešania a veľkých animovaných vrstiev).
 * Zapnuté pri Nízkej a v Automaticky na Android tablete. ?gfxsafe=1 / 0 ho vynúti.
 */
export function isGfxSafe(): boolean {
  if (typeof location !== "undefined") {
    const m = /[?&]gfxsafe=([01])\b/.exec(location.search);
    if (m) return m[1] === "1";
  }
  if (getGfxLevel() === "low") return true;
  return getGfxChoice() === "auto" && Boolean(readDeviceSignals().tablet);
}

/** Trieda .gfx-safe na <html> pre gfx-safe.css. */
export function syncGfxClasses(onSafe?: () => void): () => void {
  if (typeof document === "undefined") return () => {};
  const apply = () => {
    const safe = isGfxSafe();
    document.documentElement.classList.toggle("gfx-safe", safe);
    if (safe) onSafe?.();
  };
  apply();
  return subscribeGfx(apply);
}

/** Snapshot string for useSyncExternalStore (choice + effective level). */
export function gfxSnapshot(): string {
  return getGfxChoice() + ":" + getGfxLevel();
}

/** Tests only. */
export function resetGfxForTest(): void {
  choice = null;
  sampled = null;
}

/* ── Assets per level ─────────────────────────────────────────────────────────────────────────── */

export const GFX_FULL_ART = [
  "/fx/fog-rainbow.webp",
  "/fx/smoke-layer-far.webp",
  "/fx/smoke-layer-mid.webp",
  "/fx/smoke-layer-near.webp",
] as const;
export const GFX_MD_ART = [
  "/fx/fog-rainbow-md.webp",
  "/fx/smoke-layer-far-md.webp",
  "/fx/smoke-layer-mid-md.webp",
  "/fx/smoke-layer-near-md.webp",
] as const;
/** Stredná: bez strednej vrstvy dymu. */
export const GFX_MD_USED = ["/fx/fog-rainbow-md.webp", "/fx/smoke-layer-far-md.webp", "/fx/smoke-layer-near-md.webp"] as const;
export const GFX_LO_ART = ["/fx/smoke-layer-far-lo.webp", "/fx/smoke-layer-near-lo.webp"] as const;

export type GfxArt = {
  fog: string | null;
  /** Fog sprite sheet cell size (sheet is 4×4 cells). */
  cell: number;
  smoke: readonly string[];
};

export function gfxArt(level: GfxLevel): GfxArt {
  if (level === "high") return { fog: GFX_FULL_ART[0], cell: 256, smoke: GFX_FULL_ART.slice(1) };
  // Stredná nekreslí strednú vrstvu dymu → far + near (druhá položka ide do indexu 2).
  if (level === "medium") return { fog: GFX_MD_ART[0], cell: 128, smoke: [GFX_MD_ART[1], GFX_MD_ART[3]] };
  return { fog: null, cell: 0, smoke: GFX_LO_ART };
}

/** Boot preloader: load only the 4KA background art of the effective level (the others are never decoded). */
export function filterGfxPreload(list: readonly string[], level: GfxLevel = getGfxLevel()): string[] {
  const keep = new Set<string>(level === "high" ? GFX_FULL_ART : level === "medium" ? GFX_MD_USED : GFX_LO_ART);
  const all = new Set<string>([...GFX_FULL_ART, ...GFX_MD_ART, ...GFX_LO_ART]);
  return list.filter((u) => !all.has(u) || keep.has(u));
}

/** ULT-186: mierka plátna obmedzená počtom pixelov, aby veľký tablet s vysokým DPR nevytvoril obrovské plátno. */
export function capCanvasScale(w: number, h: number, dpr: number, maxPx = 2_400_000): number {
  const area = Math.max(1, w * h);
  return Math.min(dpr, Math.sqrt(maxPx / area));
}
