/**
 * Which tax-period sound slot a paid win plays (lib/slot/audio playTaxMod). Pure, node:test covers it.
 * DAŇOVÝ ÚRAD took from the win → "taxDebuff"; BEZ DANE added to it → "taxBuff"; no change → none.
 */
export const TAX_DEBUFF_CUE = "taxDebuff";
export const TAX_BUFF_CUE = "taxBuff";

export function taxCueFor(delta: number): typeof TAX_DEBUFF_CUE | typeof TAX_BUFF_CUE | null {
  if (!Number.isFinite(delta) || Math.abs(delta) < 0.01) return null;
  return delta < 0 ? TAX_DEBUFF_CUE : TAX_BUFF_CUE;
}
