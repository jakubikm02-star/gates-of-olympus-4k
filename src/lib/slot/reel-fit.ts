/**
 * ULT-186: pevný pomer strán automatu (rám .reel-frame, šírka / výška).
 * - MOBIL 1,26 – rozloženie na výšku (telefón a tablet na výšku). Je to pomer, ktorý mal automat
 *   na Martinovom Galaxy S24 Ultra (PWA 412×807, rám 404×320,8).
 * - PC 3:2 – rozloženie na šírku s bočnými stĺpcami (PC, tablet na šírku, telefón na šírku) a rozložený Fold.
 * Automat sa len rovnomerne zväčší alebo zmenší tak, aby sa celý zmestil do voľného miesta.
 */
export const REEL_RATIO_MOBILE = 1.26;
export const REEL_RATIO_PC = 3 / 2;

export function reelRatio(mobile: boolean): number {
  return mobile ? REEL_RATIO_MOBILE : REEL_RATIO_PC;
}

/** Najväčší obdĺžnik daného pomeru, ktorý sa zmestí do availW × availH. */
export function fitReel(availW: number, availH: number, ratio: number): { w: number; h: number } {
  if (!(availW > 0) || !(availH > 0) || !(ratio > 0)) return { w: 0, h: 0 };
  const w = Math.min(availW, availH * ratio);
  return { w: Math.round(w * 100) / 100, h: Math.round((w / ratio) * 100) / 100 };
}
