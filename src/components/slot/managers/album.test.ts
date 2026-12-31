import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ALBUM_STORAGE_KEY,
  albumManagers,
  defaultAlbumPrefs,
  readAlbumPrefs,
  saveAlbumPrefs,
  type AlbumPrefs,
  type AlbumStrength,
} from "./album.ts";

const list = [
  { id: "locked", role: "peniaze" },
  { id: "a", role: "peniaze" },
  { id: "b", role: "bonusy" },
  { id: "c", role: "peniaze" },
  { id: "d", role: "peniaze" },
  { id: "e", role: "peniaze" },
];
const data: Record<string, AlbumStrength> = {
  locked: { owned: false, tier: 0, rank: 0, effect: 0.5 },
  a: { owned: true, tier: 2, rank: 0, effect: 0.02 },
  b: { owned: true, tier: 3, rank: 0, effect: 0.01 },
  c: { owned: true, tier: 2, rank: 2, effect: 0.01 },
  d: { owned: true, tier: 2, rank: 0, effect: 0.04 },
  e: { owned: true, tier: 2, rank: 0, effect: 0.04 },
};
const run = (p: Partial<AlbumPrefs>) =>
  albumManagers(list, { ...defaultAlbumPrefs(), ...p }, (m) => data[m.id]!).map((m) => m.id);

describe("album manažérov", () => {
  it("predvolené zobrazenie zachová poradie katalógu", () => {
    assert.deepEqual(run({}), ["locked", "a", "b", "c", "d", "e"]);
  });
  it("radí podľa tieru, stupňa a efektu; rovnaké ostávajú v pôvodnom poradí", () => {
    assert.deepEqual(run({ sort: "strong" }), ["b", "c", "d", "e", "a", "locked"]);
    assert.deepEqual(run({ sort: "weak" }), ["a", "d", "e", "c", "b", "locked"]);
  });
  it("kombinuje kategóriu, vlastníctvo a radenie", () => {
    assert.deepEqual(run({ category: "peniaze", owner: "mine", sort: "strong" }), [
      "c",
      "d",
      "e",
      "a",
    ]);
    assert.deepEqual(run({ category: "bonusy", owner: "mine", sort: "weak" }), ["b"]);
    assert.deepEqual(run({ category: "versus" }), []);
  });
  it("pamätá si výber a bezpečne zvládne neplatné alebo nedostupné úložisko", () => {
    const mem = new Map<string, string>();
    const store = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
    };
    const cats = ["peniaze", "bonusy"] as const;
    const p: AlbumPrefs<(typeof cats)[number]> = {
      category: "bonusy",
      owner: "mine",
      sort: "weak",
    };
    saveAlbumPrefs(p, store);
    assert.deepEqual(readAlbumPrefs(cats, store), p);
    mem.set(ALBUM_STORAGE_KEY, JSON.stringify({ category: "x", owner: "x", sort: "x" }));
    assert.deepEqual(readAlbumPrefs(cats, store), defaultAlbumPrefs());
    mem.set(ALBUM_STORAGE_KEY, "{");
    assert.deepEqual(readAlbumPrefs(cats, store), defaultAlbumPrefs());
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    assert.deepEqual(readAlbumPrefs(cats, blocked), defaultAlbumPrefs());
    assert.doesNotThrow(() => saveAlbumPrefs(p, blocked));
  });
});
