/**
 * ULT-212: živý sync Ovládača s hrou. Hra pri každom builde zverejní /admin/deck-manifest.json
 * (symboly, tiery, dieliky, dropy, hlášky a zoznam zvukov). Ovládač ho načíta pri štarte, pri návrate
 * do aplikácie a ručne. Posledná dobrá kópia ostáva v zariadení, bez spojenia platí pribalená verzia.
 */
import { useSyncExternalStore } from "react";
import { DECK_PARTS, DECK_SYMBOLS, DECK_TIERS, DROP_DEFAULTS, DROP_RULES, QUIP_DEFAULTS, TOKEN, type DropSource } from "@/lib/slot/deck";
import { CATALOG, GROUPS, type CatalogCue } from "./catalog";
import { registerAdminEvents } from "@/lib/slot/audio";
import { BONUS_SLOTS, SLOTS, cueById, slotsFromCatalog, type Slot } from "./slots";

export const GAME_ORIGIN = "https://parkizmus.vercel.app";
export const MANIFEST_URL = GAME_ORIGIN + "/admin/deck-manifest.json";
const KEY = "park-admin-deck-manifest-v1";
const REFRESH_MS = 60_000;

export interface LiveSymbol { id: string; slot: number; tierIndex: number; name: string; src: string; quip: string }
export interface LiveTier { index: number; id: string; name: string; color: string; ink: string }
export interface LivePart { id: string; name: string; src: string }
export interface Manifest {
  v: 1; hash: string; generatedAt?: string;
  symbols: LiveSymbol[]; tiers: LiveTier[]; parts: Record<string, LivePart>;
  dropDefaults: Record<string, { extraChance: number; tokenChance: number }>;
  dropRules: Record<string, { part: string | null; extraChance: number; tokenChance: number }>;
  token: LivePart;
  quips: Record<string, string>;
  sounds?: { catalog: CatalogCue[]; groups: string[]; slots: unknown[] };
}

export type SyncSource = "live" | "cache" | "bundled";
export interface LiveDeck {
  rev: number;
  source: SyncSource;
  hash: string;
  checkedAt: number | null;
  error: string;
  busy: boolean;
  symbols: readonly LiveSymbol[];
  tiers: readonly LiveTier[];
  parts: Readonly<Record<string, LivePart>>;
  dropDefaults: Readonly<Record<string, { extraChance: number; tokenChance: number }>>;
  dropRules: Readonly<Record<string, { part: string | null }>>;
  token: LivePart;
  quips: Readonly<Record<string, string>>;
  catalog: readonly CatalogCue[];
  groups: readonly string[];
  slots: readonly Slot[];
  bonus: readonly Slot[];
}

const BUNDLED_SYMBOLS: LiveSymbol[] = DECK_SYMBOLS.map((s) => ({ id: s.id, slot: s.slot, tierIndex: s.tierIndex, name: s.name, src: s.src, quip: s.quip }));
const bundled = (): LiveDeck => ({
  rev: 0, source: "bundled", hash: "", checkedAt: null, error: "", busy: false,
  symbols: BUNDLED_SYMBOLS, tiers: DECK_TIERS, parts: DECK_PARTS as unknown as Record<string, LivePart>,
  dropDefaults: DROP_DEFAULTS as Record<DropSource, { extraChance: number; tokenChance: number }>,
  dropRules: DROP_RULES as Record<DropSource, { part: string | null }>,
  token: TOKEN, quips: QUIP_DEFAULTS, catalog: CATALOG, groups: GROUPS, slots: SLOTS, bonus: BONUS_SLOTS,
});

let state: LiveDeck = bundled();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const set = (p: Partial<LiveDeck>) => { state = { ...state, ...p }; emit(); };

const str = (v: unknown, max = 400): v is string => typeof v === "string" && v.length <= max;
const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const img = (v: unknown) => str(v, 600) && (v.startsWith("/") || v.startsWith(GAME_ORIGIN + "/"));
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Prijme len úplný manifest verzie 1 s platnými poľami. */
export function parseManifest(raw: unknown): Manifest | null {
  if (!obj(raw) || raw.v !== 1 || !str(raw.hash, 64)) return null;
  const { symbols, tiers, parts, dropDefaults, dropRules, token, quips } = raw;
  if (!Array.isArray(symbols) || !symbols.length || symbols.length > 2000) return null;
  if (!symbols.every((s) => obj(s) && str(s.id, 80) && s.id && num(s.slot) && num(s.tierIndex) && str(s.name, 120) && img(s.src) && str(s.quip, 400))) return null;
  if (!Array.isArray(tiers) || !tiers.length || !tiers.every((t) => obj(t) && num(t.index) && str(t.name, 60) && str(t.color, 40))) return null;
  if (!obj(parts) || !Object.values(parts).every((p) => obj(p) && str(p.name, 80) && img(p.src))) return null;
  if (!obj(dropDefaults) || !obj(dropRules) || !obj(token) || !img(token.src) || !obj(quips)) return null;
  if (raw.sounds !== undefined) {
    const s = raw.sounds;
    if (!obj(s) || !Array.isArray(s.catalog) || !Array.isArray(s.groups) || !Array.isArray(s.slots)) return null;
    if (!s.catalog.every((c) => obj(c) && str(c.id, 60) && str(c.name, 200) && str(c.group, 80) && str(c.when, 1000))) return null;
    if (!s.slots.every((x) => obj(x) && str(x.id, 60) && str(x.name, 200) && str(x.group, 80) && str(x.when, 1000) && Array.isArray(x.members))) return null;
  }
  return raw as unknown as Manifest;
}

function apply(m: Manifest, source: SyncSource) {
  const snd = m.sounds;
  const next: Partial<LiveDeck> = {
    source, hash: m.hash, symbols: m.symbols, tiers: m.tiers, parts: m.parts, dropDefaults: m.dropDefaults, dropRules: m.dropRules,
    token: m.token, quips: m.quips, rev: state.rev + 1,
  };
  if (snd) {
    next.catalog = snd.catalog;
    next.groups = [...snd.groups, ...snd.catalog.map((c) => c.group).filter((g, i, a) => !snd.groups.includes(g) && a.indexOf(g) === i)];
    for (const c of snd.catalog) if (!cueById.has(c.id)) cueById.set(c.id, c);
    registerAdminEvents(snd.catalog.filter((c) => c.event).map((c) => c.id));
    const built = slotsFromCatalog(snd.catalog);
    next.slots = built.slots; next.bonus = built.bonus;
  } else {
    next.catalog = CATALOG; next.groups = GROUPS; next.slots = SLOTS; next.bonus = BONUS_SLOTS;
  }
  set(next);
}

function readCache(): Manifest | null {
  try { const raw = localStorage.getItem(KEY); return raw ? parseManifest(JSON.parse(raw)) : null; } catch { return null; }
}

let inflight: Promise<boolean> | null = null;
export function refreshManifest(force = false): Promise<boolean> {
  if (inflight) return inflight;
  if (!force && state.checkedAt && Date.now() - state.checkedAt < REFRESH_MS && state.source === "live") return Promise.resolve(true);
  set({ busy: true });
  inflight = (async () => {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 12000);
    try {
      const res = await fetch(MANIFEST_URL + "?t=" + Date.now(), { cache: "no-store", signal: ac.signal, headers: { accept: "application/json" } });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const m = parseManifest(await res.json());
      if (!m) throw new Error("Neplatný manifest");
      if (m.hash !== state.hash || state.source !== "live") apply(m, "live");
      set({ source: "live", checkedAt: Date.now(), error: "" });
      try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* plné úložisko */ }
      return true;
    } catch {
      set({ checkedAt: Date.now(), error: "Hra nie je dostupná", source: state.source === "live" ? "live" : state.source });
      return false;
    } finally {
      clearTimeout(t);
      inflight = null;
      set({ busy: false });
    }
  })();
  return inflight;
}

let started = false;
export function startLiveSync() {
  if (started) return;
  started = true;
  const cached = readCache();
  if (cached) apply(cached, "cache");
  void refreshManifest(true);
  const wake = () => { if (document.visibilityState === "visible") void refreshManifest(); };
  document.addEventListener("visibilitychange", wake);
  addEventListener("focus", wake);
  addEventListener("pageshow", wake);
  addEventListener("online", () => void refreshManifest(true));
}

export function useLiveDeck(): LiveDeck {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state, () => state);
}
export const liveDeck = () => state;

/** Obrázok z produkcie sa pri chybe (offline) nahradí pribalenou kópiou, ak existuje. */
export function imgFallback(e: { currentTarget: HTMLImageElement }) {
  const el = e.currentTarget;
  if (el.dataset.fb) return;
  el.dataset.fb = "1";
  try {
    const u = new URL(el.src);
    if (u.origin === GAME_ORIGIN) el.src = u.pathname + u.search;
  } catch { /* nič */ }
}
