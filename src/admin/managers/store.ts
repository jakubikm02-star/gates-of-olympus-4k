/** Úložisko vlastných manažérov: server cez park_admin_mgr_*, pred nasadením migrácie len toto zariadenie. */
import { ADMIN_DENIED } from "@/lib/slot/admin-rpc";
import { ApiError, call } from "../api";
import { LIMITS, customPayload, missingArt, sanitizeCustom, type ArtSlot, type CustomManager, type CustomStatus } from "@/lib/slot/custom-managers";

const ERR: [string, string][] = [["design", "Najprv doplň všetky tri hlavné sloty dizajnu."], ["limit", "Najviac 40 vlastných manažérov."], ["size", "Obrázok je príliš veľký."], ["mime", "Nepodporovaný formát obrázka."], ["missing", "Manažér už neexistuje."], ["quips_conflict", "Hlášky sa medzitým zmenili. Vráť sa na zoznam a otvor manažéra znova."], ["bad quip", "Najviac 8 hlášok, každá najviac 90 znakov."]];
class NotDeployed extends Error {}

async function rpc<T>(op: string, body: Record<string, unknown> = {}): Promise<T> {
  let res: Response;
  try { res = await call("park_admin_mgr_" + op, body); } catch { throw new ApiError("Server neodpovedá. Skontroluj pripojenie."); }
  if (res.status === 403 || res.status === 429) throw new ApiError(ADMIN_DENIED);
  const text = await res.text();
  if (res.status === 404 && /PGRST202|42883/.test(text)) throw new NotDeployed();
  if (!res.ok) throw new ApiError(ERR.find(([k]) => text.includes(k))?.[1] ?? "Server požiadavku odmietol.");
  return (text ? JSON.parse(text) : null) as T;
}
const parse = (raw: unknown) => (Array.isArray(raw) ? raw.map(sanitizeCustom).filter((m): m is CustomManager => !!m) : []);

export interface Store {
  local: boolean;
  list(): Promise<CustomManager[]>;
  put(m: CustomManager): Promise<CustomManager[]>;
  quips(id: string, quips: string[], prev: string[]): Promise<CustomManager[]>;
  status(id: string, s: CustomStatus): Promise<CustomManager[]>;
  drop(id: string): Promise<CustomManager[]>;
  art(id: string, slot: ArtSlot, dataUrl: string | null): Promise<CustomManager[]>;
  image(id: string, slot: ArtSlot, md5: string): Promise<string>;
}

const cache = new Map<string, Promise<string>>();
const server: Store = {
  local: false,
  list: async () => parse(await rpc("list")),
  quips: async (id, quips, prev) => parse(await rpc("quips", { p_id: id, p_quips: quips, p_prev: prev })),
  put: async (m) => parse(await rpc("put", { p_id: m.id, p_data: customPayload(m) })),
  status: async (id, s) => parse(await rpc("status", { p_id: id, p_status: s })),
  drop: async (id) => parse(await rpc("drop", { p_id: id })),
  art: async (id, slot, url) => {
    const [head, b64] = url ? url.split(",") : [null, null];
    const l = parse(await rpc("art_put", { p_id: id, p_slot: slot, p_mime: head ? head.slice(5, head.indexOf(";")) : null, p_b64: b64 ?? null }));
    const md5 = l.find((m) => m.id === id)?.art[slot];
    if (md5 && url) cache.set(md5, Promise.resolve(url));
    return l;
  },
  image: (id, slot, md5) => {
    let p = cache.get(md5);
    if (!p) {
      p = rpc<{ mime: string; b64: string } | null>("image", { p_id: id, p_slot: slot }).then((r) => (r ? `data:${r.mime};base64,${r.b64}` : ""));
      p.catch(() => cache.delete(md5));
      cache.set(md5, p);
    }
    return p;
  },
};

/** Ukážka pripraveného manažéra, len v skúšobnom režime. */
const SAMPLE: CustomManager = sanitizeCustom({
  id: "cmsample0001", prepared: true, name: "Teta z vrátnice", template: "odtah", base: 6, step: 1.5, cap: 36, maxUses: 1, currency: "predpis", amount: 1,
  desc: "Sedí na vrátnici od roku 1987 a bez jej podpisu neodíde ani odťahovka.", headline: "Teta z vrátnice nepustila odťahovku",
  quips: ["Odťah? A kde máte priepustku, mladý?", "Kľúče od rampy mám ja. A ja mám teraz obed.", "Zapíšem vás do knihy návštev. Ceruzkou."],
  brief: "Prísna vrátnička okolo šesťdesiatky, okuliare na retiazke, vesta a zväzok kľúčov. V pozadí okienko vrátnice. Toto je ukážka, do hry sa nedostane.",
})!;

function localStore(): Promise<Store> {
  return new Promise((ok, fail) => {
    const r = indexedDB.open("park-admin-managers", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onerror = () => fail(r.error);
    r.onsuccess = () => {
      const db = r.result;
      const op = <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => new Promise<T>((a, b) => { const q = f(db.transaction("kv", mode).objectStore("kv")); q.onsuccess = () => a(q.result); q.onerror = () => b(q.error); });
      const list = async () => { const v = await op<unknown>("readonly", (s) => s.get("list")); if (v) return parse(v); await op("readwrite", (s) => s.put([SAMPLE], "list")); return [SAMPLE]; };
      const save = async (l: CustomManager[]) => { await op("readwrite", (s) => s.put(l, "list")); return l; };
      const edit = async (id: string, f: (m: CustomManager) => CustomManager) => { const l = await list(); if (!l.some((m) => m.id === id)) throw new ApiError("Manažér už neexistuje."); return save(l.map((m) => (m.id === id ? { ...f(m), updatedAt: new Date().toISOString() } : m))); };
      ok({
        local: true, list,
        put: async (m) => {
          const l = await list(), old = l.find((x) => x.id === m.id);
          if (!old && l.length >= LIMITS.total) throw new ApiError("Najviac 40 vlastných manažérov.");
          const n = { ...sanitizeCustom(m)!, status: old?.status ?? "draft", art: old?.art ?? {}, updatedAt: new Date().toISOString() };
          return save(old ? l.map((x) => (x.id === m.id ? n : x)) : [...l, n]);
        },
        quips: (id, quips, prev) => edit(id, (m) => {
          if (JSON.stringify(m.quips) !== JSON.stringify(prev)) throw new ApiError(ERR.find(([k]) => k === "quips_conflict")![1]);
          if (quips.length > LIMITS.quips || quips.some((q) => q.replace(/\s+/g, " ").trim().length > LIMITS.quip)) throw new ApiError("Najviac 8 hlášok, každá najviac 90 znakov.");
          return { ...m, quips: quips.map((q) => q.replace(/\s+/g, " ").trim()).filter(Boolean) };
        }),
        status: (id, s) => edit(id, (m) => { if (s === "on" && missingArt(m).length) throw new ApiError(ERR[0]![1]); return { ...m, status: s }; }),
        drop: async (id) => { const l = await list(); for (const k of Object.values(l.find((m) => m.id === id)?.art ?? {})) await op("readwrite", (s) => s.delete(k!)); return save(l.filter((m) => m.id !== id)); },
        art: async (id, slot, url) => {
          const m = (await list()).find((x) => x.id === id);
          const art = { ...m?.art };
          if (url) { art[slot] = "l" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); await op("readwrite", (s) => s.put(url, art[slot]!)); } else delete art[slot];
          const l = await edit(id, (x) => ({ ...x, art }));
          const old = m?.art[slot];
          if (old) await op("readwrite", (s) => s.delete(old));
          return l;
        },
        image: async (_i, _s, k) => (await op<string | undefined>("readonly", (s) => s.get(k))) ?? "",
      });
    };
  });
}

export async function openStore(): Promise<{ store: Store; list: CustomManager[] }> {
  try { return { store: server, list: await server.list() }; } catch (e) {
    if (!(e instanceof NotDeployed)) throw e;
    const store = await localStore();
    return { store, list: await store.list() };
  }
}
