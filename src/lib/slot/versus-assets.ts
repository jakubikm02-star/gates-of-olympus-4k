/**
 * VERSUS grafika na jednom mieste. Výmena obrázka = prepísať súbor v public/versus/ alebo cestu tu.
 */
export type HealTier = "small" | "medium" | "large";

/** Zástupná ikona VERSUS tokenu. Martin dodá vlastný dizajn: stačí zmeniť túto cestu. */
export const VERSUS_TOKEN_ICON = "/versus/token.svg?v=1";

/** Liečivé symboly (návrhy z Google Drive / PARKIZMUS). */
export const VERSUS_HEAL_ART: Readonly<Record<HealTier, string>> = {
  small: "/versus/heal-small.webp?v=1",
  medium: "/versus/heal-medium.webp?v=1",
  large: "/versus/heal-large.webp?v=1",
};

/** Bonusová 4KA TV plechovka pre Versus efekt Poison (Lakársky Toluén Energy). */
export const VERSUS_TOLUEN_ART = "/versus/toluen-can.webp?v=1";
