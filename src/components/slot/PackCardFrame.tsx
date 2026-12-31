import type { CSSProperties, ReactNode } from "react";
import { DECK_TIERS } from "@/lib/slot/deck";
import "./pack-opening-wwe.css";
import "./premium-cards.css";

const CARD_TIERS = ["kredit", "sloboda", "smart", "telka", "optika", "duo", "fiveg", "nekonecno", "fttb4"] as const;

/** Výtvarný materiál karty; nemení herné vlastnosti symbolu. */
export function cardTheme(tierIndex: number, pro = 0, shop = false) {
  const n = Math.min(CARD_TIERS.length - 1, Math.max(0, tierIndex || 0));
  const name = shop ? "shop" : CARD_TIERS[n]!;
  const accent = shop ? "#f472b6" : DECK_TIERS[n]!.color;
  const ultra = pro >= 4;
  return {
    "data-card-tier": name,
    "data-card-pro": String(pro),
    style: {
      "--card-acc": accent,
      "--card-bg": 'url("/deck/cards/bg-' + name + '.webp")',
      "--card-frame": 'url("/deck/cards/frame-' + (ultra ? "ultra" : name) + '.webp")',
    } as CSSProperties,
  };
}

/** Predná strana zberateľskej karty: spoločná pre otváranie balíčkov a Zostavu. */
export function PackCardFrame({ children, className = "", inline = false, tierIndex = 0, pro = 0, shop = false }: {
  children: ReactNode;
  className?: string;
  inline?: boolean;
  tierIndex?: number;
  pro?: number;
  shop?: boolean;
}) {
  const cls = "pk-solo-face pk-solo-front pc-card" + (className ? " " + className : "");
  const theme = cardTheme(tierIndex, pro, shop);
  const content = (
    <>
      <span className="pc-backdrop" aria-hidden="true" />
      {children}
      <span className="pc-holo" aria-hidden="true"><span className="pc-sheen" /></span>
      <span className="pc-frame" aria-hidden="true" />
    </>
  );
  return inline ? <span className={cls} {...theme}>{content}</span> : <div className={cls} {...theme}>{content}</div>;
}
