/**
 * Verzie admin nastavení (public.live_rev, jeden riadok s niekoľkými číslami). Hra si pri štarte raz
 * prečíta tento riadok a každú časť (hlasitosti, fade, zoznam zvukov, názvy, nastavenia) stiahne len vtedy,
 * keď sa jej verzia od uloženej kópie zmenila. Keď riadok nie je dostupný, platí pôvodné časové obmedzenie.
 */
import { readCache, writeCache } from "./local-cache.ts";

const SUPA_URL = "https://xgpnmxkquxzbhgktjipa.supabase.co";
const SUPA_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhncG5teGtxdXh6Ymhna3RqaXBhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYzMzI1MDgsImV4cCI6MjEwMTkwODUwOH0.KrNERJS8gxc1663oN73CaZ2ZqXZOQTX-AnoMwCmWQUo";

export const SECTIONS = ["vol", "fade", "cues", "titles", "names", "cfg"] as const;
export type Section = (typeof SECTIONS)[number];
export type Revs = Record<Section, number> & { sets?: number; mgrs?: number };

const SEEN = "parkizmus-live-rev-v1";
/** Poistka: aj nezmenená časť sa raz za týždeň obnoví. */
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;

export function parseRevs(raw: unknown): Revs | null {
  const row = Array.isArray(raw) ? raw[0] : null;
  if (!row || typeof row !== "object") return null;
  const out = {} as Revs;
  for (const s of SECTIONS) {
    const v = Number((row as Record<string, unknown>)[s]);
    if (!Number.isFinite(v) || v <= 0) return null;
    out[s] = v;
  }
  // Voliteľné: stĺpec pribudne až s migráciou zvukových setov.
  const sets = Number((row as Record<string, unknown>).sets);
  if (Number.isFinite(sets) && sets > 0) out.sets = sets;
  const mgrs = Number((row as Record<string, unknown>).mgrs);
  if (Number.isFinite(mgrs) && mgrs > 0) out.mgrs = mgrs;
  return out;
}

export async function fetchRevs(): Promise<Revs | null> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 6000);
  try {
    const res = await fetch(`${SUPA_URL}/rest/v1/live_rev?select=*&id=eq.1`, {
      headers: { apikey: SUPA_ANON, Authorization: `Bearer ${SUPA_ANON}` },
      signal: ac.signal,
      cache: "no-store",
    });
    return res.ok ? parseRevs(await res.json()) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

let latest: Promise<Revs | null> | null = null;

export function revs(): Promise<Revs | null> {
  if (!latest) latest = fetchRevs();
  return latest;
}
export function noteRevs(r: Revs): void {
  latest = Promise.resolve(r);
}

type Seen = Partial<Record<Section | "sets" | "mgrs", { rev: number; tag: string }>>;
const seen = (): Seen => readCache<Seen>(SEEN, Infinity)?.value ?? {};

/** `tag` odlíši kópiu, ktorá zahodila kľúče neznáme staršej verzii hry. */
export function revChanged(s: Section | "sets" | "mgrs", r: Revs, tag = ""): boolean {
  const hit = seen()[s];
  return !hit || hit.rev !== r[s] || hit.tag !== tag;
}

export interface RevPlan { skip: boolean; done: () => void }

/**
 * Rozhodne, či treba časť stiahnuť. `cached` = kópia na zariadení. Po úspešnom stiahnutí zavolaj `done`.
 * Verzia sa číta pred dátami, takže zmena medzi tým spôsobí nanajvýš jedno stiahnutie navyše.
 */
export async function revPlan(s: Section | "sets" | "mgrs", cached: { fresh: boolean; ageMs: number } | null, opts: { force?: boolean; tag?: string } = {}): Promise<RevPlan> {
  const none = { skip: false, done: () => {} };
  if (typeof window === "undefined") return { skip: !opts.force && Boolean(cached?.fresh), done: none.done };
  const r = await revs();
  if (!r) return { skip: !opts.force && Boolean(cached?.fresh), done: none.done };
  const tag = opts.tag ?? "";
  const rev = r[s] ?? 0;
  return {
    skip: !opts.force && Boolean(cached) && cached!.ageMs < MAX_AGE && !revChanged(s, r, tag),
    done: () => writeCache(SEEN, { ...seen(), [s]: { rev, tag } }),
  };
}
