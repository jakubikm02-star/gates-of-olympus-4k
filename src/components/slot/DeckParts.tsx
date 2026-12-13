import type { CSSProperties } from "react";
import { DECK_PARTS, bagEntries, type PartBag, type PartId } from "@/lib/slot/deck";
import { partColor } from "./deck-part-color";

export type PartIconSize = "xs" | "sm" | "md" | "lg";

/**
 * Dielik ako obrázkový symbol (/deck/part-*.webp), nikdy ako text. `n` pridá výrazný odznak ×N.
 * Názov je len v title/aria-label (prístupnosť), na obrazovke ho nevidno.
 */
export function PartIcon({ id, n, size = "md", index = 0 }: { id: PartId; n?: number; size?: PartIconSize; index?: number }) {
  const p = DECK_PARTS[id];
  const label = n === undefined ? p.name : p.name + " ×" + n;
  return (
    <span className={"cpd-pi is-" + size} role="img" aria-label={label} title={label} style={{ "--rar": partColor(id), "--k": index } as CSSProperties}>
      <img src={p.src} alt="" draggable={false} />
      {n !== undefined ? (
        <b className="cpd-pi-n" aria-hidden="true">
          ×{n}
        </b>
      ) : null}
    </span>
  );
}

/** Zoznam dielikov z tašky ako rad obrázkových symbolov s ×N. */
export function PartChips({ bag, size = "sm" }: { bag: PartBag; size?: PartIconSize }) {
  const list = bagEntries(bag);
  if (!list.length) return null;
  return (
    <span className="cpd-pis">
      {list.map((e, i) => (
        <PartIcon key={e.id} id={e.id} n={e.n} size={size} index={i} />
      ))}
    </span>
  );
}

/** Cena dielika pri vylepšení: ikona + pilulka máš/treba. */
export function PartNeed({ id, have, need }: { id: PartId; have: number; need: number }) {
  const short = need > have;
  const label = DECK_PARTS[id].name + ": máš " + have + ", treba " + need;
  return (
    <div className={"cpd-part" + (short ? " is-short" : need > 0 ? " is-ok" : "")} role="img" aria-label={label} title={label} style={{ "--rar": partColor(id) } as CSSProperties}>
      <img src={DECK_PARTS[id].src} alt="" draggable={false} />
      <b className="cpd-part-pill" aria-hidden="true">
        <strong>{have}</strong>
        <i>/</i>
        <strong>{need}</strong>
      </b>
    </div>
  );
}
