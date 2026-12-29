/**
 * Načítanie vlastných manažérov zo servera. Metadáta sú v localStorage, obrázky podľa md5 v IndexedDB.
 * Bez migrácie (chýba live_rev.mgrs) sa nič nesťahuje.
 */
import { SUPA_ANON, SUPA_URL } from "./game-config-api";
import { readCache, writeCache } from "./local-cache.ts";
import { fetchRevs, noteRevs, revPlan, revs } from "./live-rev.ts";
import { attachCustomManagers } from "./managers";
import { missingArt, sanitizeCustom, setCustomRegistry, type ArtSlot, type CustomManager, type LiveCustom } from "./custom-managers.ts";

const KEY = "parkizmus-custom-managers-v1";

async function rpc<T>(fn: string, body: object = {}): Promise<T> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 15000);
  try {
    const res = await fetch(`${SUPA_URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: SUPA_ANON, Authorization: `Bearer ${SUPA_ANON}`, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ac.signal });
    if (!res.ok) throw new Error(fn);
    return (await res.json()) as T;
  } finally { clearTimeout(t); }
}

let dbp: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  return (dbp ??= new Promise((ok) => {
    try {
      const r = indexedDB.open("parkizmus-mgr-art", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("art");
      r.onsuccess = () => ok(r.result);
      r.onerror = r.onblocked = () => ok(null);
    } catch { ok(null); }
  }));
}
async function idb<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  const d = await db();
  if (!d) return undefined;
  return new Promise((ok) => {
    try { const r = f(d.transaction("art", mode).objectStore("art")); r.onsuccess = () => ok(r.result); r.onerror = () => ok(undefined); } catch { ok(undefined); }
  });
}

const urls = new Map<string, string>();
async function image(id: string, slot: string, md5: string, online: boolean): Promise<string | null> {
  const have = urls.get(md5);
  if (have) return have;
  let blob = await idb<Blob>("readonly", (s) => s.get(md5));
  if (!blob) {
    if (!online) return null;
    const r = await rpc<{ mime: string; md5: string; b64: string } | null>("mgr_image", { p_id: id, p_slot: slot });
    if (!r?.b64) return null;
    blob = new Blob([Uint8Array.from(atob(r.b64), (c) => c.charCodeAt(0))], { type: r.mime });
    const keep = blob;
    void idb("readwrite", (s) => s.put(keep, r.md5));
  }
  const u = URL.createObjectURL(blob);
  urls.set(md5, u);
  return u;
}

const parse = (raw: unknown): CustomManager[] => (Array.isArray(raw) ? raw.map(sanitizeCustom).filter((m): m is CustomManager => !!m && m.status === "on" && !missingArt(m).length) : []);

let shown = "[]";
async function apply(list: CustomManager[], online: boolean): Promise<boolean> {
  const sig = JSON.stringify(list);
  if (sig === shown) return true;
  let complete = true;
  const live: LiveCustom[] = [];
  for (const def of list) {
    const src: LiveCustom["src"] = {};
    await Promise.all(Object.entries(def.art).map(async ([slot, md5]) => {
      const u = await image(def.id, slot, md5!, online).catch(() => null);
      if (u) src[slot as ArtSlot] = u; else complete = false;
    }));
    if (src.card) live.push({ def, src });
  }
  shown = complete ? sig : "";
  attachCustomManagers(live);
  setCustomRegistry(live);
  return complete;
}

let running: Promise<void> | null = null;
export function loadCustomManagers(): Promise<void> {
  return (running ??= (async () => {
    const cached = readCache<unknown>(KEY, Infinity);
    if (cached) await apply(parse(cached.value), false);
    let r = await revs();
    if (!r) { r = await fetchRevs(); if (r) noteRevs(r); }
    if (!r) throw new Error("rev");
    if (!r.mgrs) return;
    const plan = await revPlan("mgrs", shown === "" ? null : cached, { tag: "1" });
    if (plan.skip) return;
    const raw = await rpc<unknown>("mgr_setup");
    if (!Array.isArray(raw)) return;
    writeCache(KEY, raw);
    const list = parse(raw);
    if (!(await apply(list, true))) throw new Error("art");
    {
      plan.done();
      const keep = new Set(list.flatMap((m) => Object.values(m.art)));
      for (const k of (await idb("readonly", (s) => s.getAllKeys())) ?? []) if (!keep.has(String(k))) void idb("readwrite", (s) => s.delete(k));
    }
    tries = 0;
  })().catch(() => { if (++tries <= 3) setTimeout(() => void loadCustomManagers(), tries * 10000); }).finally(() => { running = null; }));
}
let tries = 0;
