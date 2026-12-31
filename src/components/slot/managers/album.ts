/**
 * Filtrovanie a radenie albumu manažérov. Iba zobrazenie, nemení pravidlá hry.
 *
 * Sila manažéra: najvyššia vlastnená verzia (tú istú používa hra), potom jej stupeň
 * BASE < PRO < PRO PLUS < PRO MAX < ULTRA, potom veľkosť jej efektu (percento + Versus damage).
 * Pri radení sú najatí manažéri pred zamknutými v oboch smeroch. Zamknutí sa medzi sebou
 * radia podľa základného efektu na 1. tieri. Pri zhode ostáva pôvodné poradie katalógu.
 */
export type AlbumSort = "default" | "strong" | "weak";
export type AlbumOwner = "all" | "mine";

export interface AlbumPrefs<C extends string = string> {
  category: C | "all";
  owner: AlbumOwner;
  sort: AlbumSort;
}

export interface AlbumStrength {
  owned: boolean;
  /** 1..9, 0 = zamknutý */
  tier: number;
  rank: number;
  effect: number;
}

export const ALBUM_STORAGE_KEY = "parkizmus.managers.album.v1";

export function defaultAlbumPrefs<C extends string>(): AlbumPrefs<C> {
  return { category: "all", owner: "all", sort: "default" };
}

type ReadStore = Pick<Storage, "getItem">;
type WriteStore = Pick<Storage, "setItem">;

export function readAlbumPrefs<C extends string>(
  categories: readonly C[],
  store?: ReadStore,
): AlbumPrefs<C> {
  const d = defaultAlbumPrefs<C>();
  try {
    const s = store ?? globalThis.localStorage;
    const raw = s?.getItem(ALBUM_STORAGE_KEY);
    if (!raw) return d;
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== "object") return d;
    const p = v as Record<string, unknown>;
    return {
      category:
        typeof p.category === "string" && (categories as readonly string[]).includes(p.category)
          ? (p.category as C)
          : "all",
      owner: p.owner === "mine" ? "mine" : "all",
      sort: p.sort === "strong" || p.sort === "weak" ? p.sort : "default",
    };
  } catch {
    return d;
  }
}

export function saveAlbumPrefs<C extends string>(prefs: AlbumPrefs<C>, store?: WriteStore): void {
  try {
    const s = store ?? globalThis.localStorage;
    s?.setItem(ALBUM_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* Bez úložiska platí výber iba do zavretia panela. */
  }
}

export function compareAlbumStrength(a: AlbumStrength, b: AlbumStrength): number {
  return a.tier - b.tier || a.rank - b.rank || a.effect - b.effect;
}

export function albumManagers<M extends { id: string; role: string }>(
  list: readonly M[],
  prefs: AlbumPrefs,
  strength: (m: M) => AlbumStrength,
): M[] {
  const rows = list
    .map((m, index) => ({ m, index, s: strength(m) }))
    .filter(
      ({ m, s }) =>
        (prefs.category === "all" || m.role === prefs.category) &&
        (prefs.owner === "all" || s.owned),
    );
  if (prefs.sort !== "default") {
    const dir = prefs.sort === "strong" ? -1 : 1;
    rows.sort((a, b) => {
      if (a.s.owned !== b.s.owned) return a.s.owned ? -1 : 1;
      return dir * compareAlbumStrength(a.s, b.s) || a.index - b.index;
    });
  }
  return rows.map((r) => r.m);
}
