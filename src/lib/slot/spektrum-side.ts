/**
 * ULT-45: šípka na svietiacej plechovke v kartóne PARKVOLT (set 3 ks vľavo hore).
 *
 * Plechovka v kartóne „svieti“, keď jej farba má zapálenú lampu kruhu (lit > 0, najviac 12 spinov
 * od dopadu). Lampa si pamätá, na ktorej strane farba naposledy skončila:
 *  - DOBRÁ strana (▲): lampa môže so susednou farbou z ďalšieho spinu spraviť REAKCIU (výhra ×1,15 / ×1,3),
 *    ODRAZ nedáva → zelená šípka hore.
 *  - ZLÁ strana (▼): „svietiaca zlá strana“ = ODRAZ, ďalšia aktivovaná plechovka dostane 45 % jej zlého
 *    účinku → červená šípka dole.
 * Smer je zvislý, lebo Spektrum nemá vlastné počítadlo s ľavou/pravou stranou a hra dobrú/zlú stranu
 * označuje ▲ / ▼ (ULT-34: štítky na valcoch, kartón, Pravidlá). CASHBACK BONUS bar aj HLÁSENIE sa plnia
 * zľava doprava a nemajú zelenú/červenú stranu.
 * Plechovka, ktorá svieti bez vyriešenej strany (padla na mŕtvom spine), ani zhasnutá plechovka šípku nemá.
 */
export type CanSideArrow = { side: "good" | "bad"; dir: "up" | "down"; tone: "green" | "red"; label: string } | null;

export function canSideArrow(lit: number, side: number | undefined, echo = false): CanSideArrow {
  if (!(lit > 0)) return null;
  if (echo || side === -1) return { side: "bad", dir: "down", tone: "red", label: "svieti zlá strana ▼: ODRAZ, ďalšia plechovka dostane 45 % zlého účinku" };
  if (side === 1) return { side: "good", dir: "up", tone: "green", label: "svieti dobrá strana ▲: ODRAZ nedáva" };
  return null;
}
