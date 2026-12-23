import { DECK_PARTS, PART_IDS, TOKEN, type PartBag } from "@/lib/slot/deck";

/** Kontraband ako obrázky (dielik / Predpis) s počtom — nikdy len text. */
export function KontraIcons({ drop, size = 32, className = "" }: { drop: { parts: PartBag; tokens: number } | null | undefined; size?: number; className?: string }) {
  if (!drop) return null;
  const items: { key: string; src: string; name: string; n: number }[] = [];
  for (const id of PART_IDS) {
    const n = drop.parts[id] ?? 0;
    if (n > 0) items.push({ key: id, src: DECK_PARTS[id].src, name: DECK_PARTS[id].name, n });
  }
  if (drop.tokens > 0) items.push({ key: "token", src: TOKEN.src, name: TOKEN.name, n: drop.tokens });
  if (!items.length) return null;
  return (
    <span className={`kx-icons ${className}`} style={{ ["--kx" as string]: `${size}px` }}>
      {items.map((it) => (
        <span key={it.key} className="kx-item" title={`${it.n}× ${it.name}`}>
          <img src={it.src} alt={it.name} draggable={false} />
          <b>×{it.n}</b>
        </span>
      ))}
    </span>
  );
}
