/** VERSUS: pevná rýchlosť QUICK a z nej odvodené tempo súboja na oboch obrazovkách. ULT-206. */
export const TURBO_FACTOR = 0.34;
export const QUICK_FACTOR = 0.62;
export const SPIN_STOPS = [520, 620, 730, 850, 990, 1180] as const;
export const SPIN_LAND_MS = 90;
export const SPIN_TAIL_MS = 400;
export const CASCADE_SMALL_MS = [160, 240, 280, 80, 240, 50, 80] as const;

export interface SpinSpeed {
  turbo: boolean;
  quick: boolean;
}

/** V súboji vždy QUICK. Uložené nastavenie hráča sa tým nemení. */
export function effectiveSpinSpeed(pref: SpinSpeed, versus: boolean): SpinSpeed {
  return versus ? { turbo: false, quick: true } : { turbo: pref.turbo, quick: pref.quick };
}

export function speedDuration(base: number, speed: SpinSpeed): number {
  if (speed.turbo) return Math.round(base * TURBO_FACTOR);
  if (speed.quick) return Math.round(base * QUICK_FACTOR);
  return base;
}

export const quickMs = (base: number) => Math.round(base * QUICK_FACTOR);

export const QUICK_REELS_MS = SPIN_STOPS.reduce<number>((sum, stop, i) => sum + quickMs(stop - (i ? SPIN_STOPS[i - 1]! : 0)), 0);
/** QUICK spin bez kaskád: zastavenie valcov + dosadnutie + záverečná pauza. */
export const QUICK_SPIN_MS = QUICK_REELS_MS + quickMs(SPIN_LAND_MS) + quickMs(SPIN_TAIL_MS);
export const QUICK_CASCADE_MS = CASCADE_SMALL_MS.reduce<number>((sum, ms) => sum + quickMs(ms), 0);

const part = (f: number) => Math.round(QUICK_SPIN_MS * f);

export const VERSUS_T = {
  spin: QUICK_SPIN_MS,
  /** Poškodenie jedného bežného zásahu trvá jeden QUICK spin. */
  hit: part(1),
  hitBig: part(1.5),
  /** Keď čakajú ďalšie zásahy, každý sa skráti, aby sa obraz nezdržal za skutočnými HP. */
  hitQueued: part(0.5),
  hpDelta: part(0.75),
  hpFill: part(0.15),
  hpGhostDelay: part(0.25),
  hpGhost: part(0.5),
  meters: QUICK_CASCADE_MS,
  shake: part(0.25),
  shakeBig: part(0.4),
  heal: part(1),
  managerFlash: part(0.75),
  /** Najkratšia pauza AUTO medzi spinmi vo Versus. */
  autoGap: part(0.25),
  banner: part(1.5),
  bannerBig: part(3),
  bannerFs: part(2),
  /** Miestny tréningový súper: dve výmeny po jednom spine s kaskádou. */
  localOpponent: 2 * (QUICK_SPIN_MS + QUICK_CASCADE_MS),
  /** Hráč má po skončení efektov čas na rozmyslenie: 15 celých sekúnd pri QUICK 1035 ms. */
  turnTimeout: Math.floor((QUICK_SPIN_MS * 15) / 1000) * 1000,
  /** Záložný heartbeat a synchronizácia HP: jedenkrát za QUICK spin. */
  sync: QUICK_SPIN_MS,
  /** Každý 4. heartbeat zapíše kontrolu do databázy (približne ako predtým 3 × 1500 ms). */
  durableEvery: 4,
} as const;

export function versusHitMs(severity: string): number {
  return severity === "finish" || severity === "brutal" ? VERSUS_T.hitBig : VERSUS_T.hit;
}

/** AUTO počká, kým doznie zobrazený zásah, aby ďalší spin neprekrýval predchádzajúci ťah. */
export function versusAutoDelay(now: number, effectUntil: number): number {
  return Math.max(VERSUS_T.autoGap, effectUntil - now);
}

/** CSS dostane tie isté časy ako časovače, takže animácia neskončí skôr ani neskôr. */
export function versusCssVars(): Record<string, string> {
  const ms = (n: number) => n + "ms";
  return {
    "--vt-hit": ms(VERSUS_T.hit),
    "--vt-hit-big": ms(VERSUS_T.hitBig),
    "--vt-delta": ms(VERSUS_T.hpDelta),
    "--vt-fill": ms(VERSUS_T.hpFill),
    "--vt-ghost-delay": ms(VERSUS_T.hpGhostDelay),
    "--vt-ghost": ms(VERSUS_T.hpGhost),
    "--vt-shake": ms(VERSUS_T.shake),
  };
}

let activeCheck: (() => boolean) | null = null;
export function bindVersusTiming(check: () => boolean): void {
  activeCheck = check;
}
export function versusTimingActive(): boolean {
  return activeCheck ? activeCheck() : false;
}
