import type { CSSProperties } from "react";
import { DECK_PARTS, PART_IDS, TOKEN, type PartBag } from "@/lib/slot/deck";
import { partColor } from "./deck-part-color";

const TOKEN_COLOR = "#ff4d6d";

export interface KontraIconsProps {
  drop: { parts: PartBag; tokens: number } | null | undefined;
  size?: number;
  className?: string;
  /** GPU-only vstupná animácia (pop/rise + glow ring + jemný lesk). Predvolene zapnutá. */
  animate?: boolean;
  /** Zobraziť názov dielika pod ikonou. */
  showNames?: boolean;
  /** Použiť "+N" namiesto "×N" (pre čerstvo získaný drop). */
  plusPrefix?: boolean;
}

/** Kontraband ako obrázky (dielik / Predpis) s počtom a prémiovou GPU animáciou — nikdy len text. */
export function KontraIcons({
  drop,
  size = 32,
  className = "",
  animate = true,
  showNames = false,
  plusPrefix = false,
}: KontraIconsProps) {
  if (!drop) return null;
  const items: { key: string; src: string; name: string; n: number; color: string }[] = [];
  for (const id of PART_IDS) {
    const n = drop.parts[id] ?? 0;
    if (n > 0) items.push({ key: id, src: DECK_PARTS[id].src, name: DECK_PARTS[id].name, n, color: partColor(id) });
  }
  if (drop.tokens > 0) items.push({ key: "token", src: TOKEN.src, name: TOKEN.name, n: drop.tokens, color: TOKEN_COLOR });
  if (!items.length) return null;

  return (
    <span
      className={`kx-icons${animate ? " is-anim" : ""}${showNames ? " has-names" : ""}${className ? ` ${className}` : ""}`}
      style={{ "--kx": `${size}px` } as CSSProperties}
    >
      {items.map((it, idx) => (
        <span
          key={it.key}
          className="kx-card"
          style={{ "--rar": it.color, "--kx-i": idx } as CSSProperties}
          title={`${plusPrefix ? "+" : ""}${it.n}${plusPrefix ? " " : "× "}${it.name}`}
        >
          <span className="kx-item">
            <i className="kx-ring" aria-hidden="true" />
            <i className="kx-sheen" aria-hidden="true" />
            <img src={it.src} alt={it.name} draggable={false} />
            <b className="kx-count">{plusPrefix ? `+${it.n}` : `×${it.n}`}</b>
          </span>
          {showNames ? <em className="kx-name">{it.name}</em> : null}
        </span>
      ))}
    </span>
  );
}
