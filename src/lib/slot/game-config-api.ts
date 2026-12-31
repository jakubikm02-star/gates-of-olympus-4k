/** Načítanie globálnych nastavení z admin ovládača. Z pamäte zariadenia, kým sa nezmení verzia (live-rev). */
import { ADMIN_DENIED, adminRpc } from "./admin-rpc.ts";
import { gameConfig, sanitizeConfig, setGameConfig, type GameConfig } from "./game-config.ts";
import { revPlan } from "./live-rev.ts";
import { readCache, writeCache } from "./local-cache.ts";

export const SUPA_URL = "https://xgpnmxkquxzbhgktjipa.supabase.co";
export const SUPA_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhncG5teGtxdXh6Ymhna3RqaXBhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYzMzI1MDgsImV4cCI6MjEwMTkwODUwOH0.KrNERJS8gxc1663oN73CaZ2ZqXZOQTX-AnoMwCmWQUo";
export const GAME_CONFIG_CACHE = "parkizmus-cache-game-config-v1";
const TTL = 30 * 60 * 1000;

export type ConfigLoad = { state: "ok" | "missing" | "down"; rev: number; config: GameConfig; updatedAt: string };

const hit = typeof window !== "undefined" ? readCache<unknown>(GAME_CONFIG_CACHE, TTL) : null;
if (hit) setGameConfig(hit.value);

/** `live`: počas hry sa hneď menia len oznamy a hlášky, pravidlá hry až pri ďalšom spustení. */
export async function loadGameConfig(force = false, live = false): Promise<ConfigLoad> {
  const cached = readCache<unknown>(GAME_CONFIG_CACHE, TTL);
  const keep = sanitizeConfig(cached?.value);
  const plan = await revPlan("cfg", cached, { force });
  if (plan.skip) return { state: "ok", rev: 0, config: keep, updatedAt: "" };
  try {
    const res = await fetch(`${SUPA_URL}/rest/v1/game_config?select=data,rev,updated_at&id=eq.1`, {
      headers: { apikey: SUPA_ANON, Authorization: `Bearer ${SUPA_ANON}` },
    });
    if (res.status === 404) {
      // Migrácia ešte nebeží: hra ide na predvolených hodnotách a chvíľu sa nepýta.
      writeCache(GAME_CONFIG_CACHE, {});
      return { state: "missing", rev: 0, config: keep, updatedAt: "" };
    }
    if (!res.ok) return { state: "down", rev: 0, config: keep, updatedAt: "" };
    const rows = (await res.json()) as { data?: unknown; rev?: number; updated_at?: string }[];
    const row = rows[0] ?? {};
    const config = sanitizeConfig(row.data);
    writeCache(GAME_CONFIG_CACHE, config);
    plan.done();
    setGameConfig(live ? { ...gameConfig(), news: config.news, quips: config.quips, lines: config.lines, managerClose: config.managerClose } : config);
    return { state: "ok", rev: Number(row.rev) || 0, config, updatedAt: row.updated_at ?? "" };
  } catch {
    return { state: "down", rev: 0, config: keep, updatedAt: "" };
  }
}

export async function saveGameConfig(config: GameConfig, rev: number): Promise<{ error: string | null; rev: number }> {
  const clean = sanitizeConfig(config);
  const res = await adminRpc("config_put", { p_data: clean, p_rev: rev });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    if (text.includes("denied")) return { error: ADMIN_DENIED, rev };
    if (text.includes("conflict")) return { error: "Nastavenia medzitým zmenil niekto iný. Obnov stránku.", rev };
    if (text.includes("size")) return { error: "Nastavenia sú príliš veľké.", rev };
    return { error: "Nastavenia sa nepodarilo uložiť.", rev };
  }
  const next = Number(await res.json()) || rev + 1;
  writeCache(GAME_CONFIG_CACHE, clean);
  setGameConfig(clean);
  return { error: null, rev: next };
}

export const gameConfigReady: Promise<unknown> = typeof window !== "undefined" ? loadGameConfig() : Promise.resolve();
