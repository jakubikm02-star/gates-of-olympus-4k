import { contractCatalog, setContractTitles } from "./spend";
import { ADMIN_DENIED, adminRpc } from "./admin-rpc.ts";
import { dropCache, readCache, writeCache } from "./local-cache.ts";
import { revPlan } from "./live-rev.ts";

const SUPA_URL = "https://xgpnmxkquxzbhgktjipa.supabase.co";
const SUPA_ANON =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhncG5teGtxdXh6Ymhna3RqaXBhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYzMzI1MDgsImV4cCI6MjEwMTkwODUwOH0.KrNERJS8gxc1663oN73CaZ2ZqXZOQTX-AnoMwCmWQUo";

const CACHE_KEY = "parkizmus-cache-job-titles-v1";
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

const subs = new Set<() => void>();

function emit(): void {
  for (const fn of subs) fn();
}

function applyCachedRows(rows: { key?: string; titles?: unknown }[]): void {
  for (const row of contractCatalog()) setContractTitles(row.id, null);
  for (const row of rows) {
    if (!row.key || !Array.isArray(row.titles)) continue;
    const titles = row.titles.filter((s): s is string => typeof s === "string" && s.trim().length > 0);
    if (titles.length) setContractTitles(row.key, titles);
  }
}

// Hydrate cached titles synchronously on load.
const bootHit = readCache<{ key?: string; titles?: unknown }[]>(CACHE_KEY, CACHE_TTL_MS);
if (bootHit && Array.isArray(bootHit.value)) {
  applyCachedRows(bootHit.value);
}

async function rpc(name: string, body: Record<string, unknown>): Promise<Response> {
  return fetch(`${SUPA_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: SUPA_ANON,
      Authorization: `Bearer ${SUPA_ANON}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

export function subscribeContracts(fn: () => void): () => void {
  subs.add(fn);
  return () => subs.delete(fn);
}

export async function loadContractTitles(force = false): Promise<void> {
  const hit = readCache<{ key?: string; titles?: unknown }[]>(CACHE_KEY, CACHE_TTL_MS);
  const plan = await revPlan("titles", hit && Array.isArray(hit.value) ? hit : null, { force });
  if (plan.skip) return;
  try {
    const res = await rpc("job_titles", {});
    if (!res.ok) return;
    const rows = (await res.json()) as { key?: string; titles?: unknown }[];
    if (!Array.isArray(rows)) return;
    applyCachedRows(rows);
    writeCache(CACHE_KEY, rows);
    plan.done();
    emit();
  } catch {
    /* keep cached / defaults */
  }
}

export async function saveContractTitles(id: string, titles: string[] | null): Promise<string | null> {
  const clean = titles?.map((s) => s.trim()).filter(Boolean) ?? null;
  if (clean && (clean.length < 1 || clean.length > 6 || clean.some((s) => s.length > 28))) return "Názov má mať 1 až 28 znakov.";
  const res = await adminRpc("job_titles_put", { p_key: id, p_titles: clean });
  if (!res.ok) {
    const text = await res.text();
    if (text.includes("denied")) return ADMIN_DENIED;
    if (text.includes("size")) return "Názov má mať 1 až 28 znakov.";
    return "Názvy sa nepodarilo uložiť.";
  }
  setContractTitles(id, clean);
  dropCache(CACHE_KEY);
  emit();
  return null;
}

/** Settles once the contract titles answered (or failed); the boot preloader waits for it. */
export const contractTitlesReady: Promise<void> = typeof window !== "undefined" ? loadContractTitles() : Promise.resolve();
