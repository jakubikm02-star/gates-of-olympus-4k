/**
 * ULT-36 · KONTRABAND NA RÁME (16. 12. 2026).
 *
 * Počas 4KA TV sa kusy Kontrabandu z nosičov (a dropy z tiketov splnených v bonuse) ukladajú na spodný rám
 * automatu a na konci bonusu sa „vysypú“ do kufra naraz. Toto je LEN prezentácia: do Zostavy sa kusy
 * pripisujú presne ako doteraz, hneď pri zbere (updateDeck + applyDrop), takže zatvorenie hry uprostred
 * bonusu nič nestratí a ekonomika sa nemení.
 *
 * Obsah police sa zrkadlí do localStorage, aby po obnovení stránky uprostred bonusu polica ukázala to isté.
 */
import { PART_IDS, emptyParts, type PartBag, type PartId } from "./deck.ts";

export interface RailDrop {
  key: number;
  parts: PartBag;
  tokens: number;
  /** Odkiaľ prišiel drop (na ladenie / popis). */
  source: string;
}

export interface RailSlot {
  id: PartId | "token";
  n: number;
}

export const RAIL_STORAGE_KEY = "parkizmus.kontraRail.v1";

const clean = (n: unknown) => Math.max(0, Math.floor(Number(n) || 0));

export function normalizeBag(parts: Partial<PartBag> | null | undefined): PartBag {
  const out = emptyParts();
  for (const id of PART_IDS) out[id] = clean(parts?.[id]);
  return out;
}

export function bagTotal(parts: Partial<PartBag> | null | undefined, tokens = 0): number {
  return PART_IDS.reduce((a, id) => a + clean(parts?.[id]), 0) + clean(tokens);
}

/**
 * Kusy jedného dropu ako zoznam id pre animáciu pádu. RailDrop.parts je PartBag (objekt {id: počet}),
 * NIE pole – priame for…of nad ním hádzalo „e.parts is not iterable“. Bezpečné aj pre null/undefined/pole.
 */
export function railDropIds(d: Partial<RailDrop> | null | undefined): (PartId | "token")[] {
  const ids: (PartId | "token")[] = [];
  if (!d) return ids;
  const raw = d.parts as unknown;
  const bag: Partial<PartBag> = Array.isArray(raw)
    ? raw.reduce<Partial<PartBag>>((a, id) => {
        if ((PART_IDS as readonly unknown[]).includes(id)) a[id as PartId] = (a[id as PartId] ?? 0) + 1;
        return a;
      }, {})
    : raw && typeof raw === "object"
      ? (raw as Partial<PartBag>)
      : {};
  for (const id of PART_IDS) if (clean(bag[id]) > 0) ids.push(id);
  if (clean(d.tokens) > 0) ids.push("token");
  return ids;
}

/** Súčet všetkých dropov na polici. */
export function railTotals(drops: readonly RailDrop[]): { parts: PartBag; tokens: number; n: number } {
  const parts = emptyParts();
  let tokens = 0;
  for (const d of drops) {
    for (const id of PART_IDS) parts[id] += clean(d.parts?.[id]);
    tokens += clean(d.tokens);
  }
  return { parts, tokens, n: bagTotal(parts, tokens) };
}

/** Sloty police: jeden slot na druh kusu (poradie podľa PART_IDS, Jebalgin na konci), s počtom. */
export function railSlots(drops: readonly RailDrop[]): RailSlot[] {
  const t = railTotals(drops);
  const out: RailSlot[] = [];
  for (const id of PART_IDS) if (t.parts[id] > 0) out.push({ id, n: t.parts[id] });
  if (t.tokens > 0) out.push({ id: "token", n: t.tokens });
  return out;
}

/** Viditeľné sloty + pretečenie „+N“ (N = počet kusov v skrytých slotoch). */
export function railLayout(slots: readonly RailSlot[], maxVisible: number): { shown: RailSlot[]; overflow: number } {
  const max = Math.max(1, Math.floor(maxVisible));
  if (slots.length <= max) return { shown: slots.slice(), overflow: 0 };
  const shown = slots.slice(0, max - 1 > 0 ? max - 1 : 1);
  const overflow = slots.slice(shown.length).reduce((a, s) => a + s.n, 0);
  return { shown, overflow };
}

export function serializeRail(drops: readonly RailDrop[]): string {
  return JSON.stringify({ v: 1, drops: drops.map((d) => ({ key: d.key, parts: normalizeBag(d.parts), tokens: clean(d.tokens), source: d.source })) });
}

export function parseRail(raw: string | null | undefined): RailDrop[] {
  if (!raw) return [];
  try {
    const o = JSON.parse(raw) as { v?: number; drops?: unknown[] };
    if (!o || o.v !== 1 || !Array.isArray(o.drops)) return [];
    return o.drops
      .filter((d): d is Record<string, unknown> => !!d && typeof d === "object")
      .map((d, i) => ({
        key: clean(d.key) || i + 1,
        parts: normalizeBag(d.parts as Partial<PartBag>),
        tokens: clean(d.tokens),
        source: typeof d.source === "string" ? d.source : "katv",
      }))
      .filter((d) => bagTotal(d.parts, d.tokens) > 0)
      .slice(-40);
  } catch {
    return [];
  }
}
