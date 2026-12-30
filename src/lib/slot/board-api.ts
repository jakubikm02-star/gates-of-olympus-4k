import { cleanRecipe, recipeFromHow, type WinRecipe } from "./win-recipe.ts";
import { readCache, writeCache } from "./local-cache.ts";
import { cleanDeckSnap, readBestDeck, type DeckSnap } from "./board-deck.ts";
import { deskToday } from "./desk-api.ts";

const SUPA_URL = "https://xgpnmxkquxzbhgktjipa.supabase.co";
const SUPA_ANON =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhncG5teGtxdXh6Ymhna3RqaXBhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYzMzI1MDgsImV4cCI6MjEwMTkwODUwOH0.KrNERJS8gxc1663oN73CaZ2ZqXZOQTX-AnoMwCmWQUo";

const NICK_KEY = "park-nick";
const SKIP_KEY = "park-nick-skip";
const HOW_KEY = "park-best-how";
const MARK_KEY = "park-best-mark";
const RECIPE_KEY = "park-best-recipe";
/** null = not tried yet; false = server has no board_put2 yet. */
let put2: boolean | null = null;

/** Placeholder written by the server when the phone has no saved name. */
export const ANON_NICK = "Anonym";

export function isAnonNick(nick: string): boolean {
  const n = nick.trim().toLowerCase();
  return n === "" || n === ANON_NICK.toLowerCase();
}

export function boardNickLabel(nick: string): string {
  return isAnonNick(nick) ? ANON_NICK : nick.trim();
}

export interface BoardRow {
  id: string;
  nick: string;
  wagered: number;
  paid: number;
  best: number;
  how: string;
  stake: number;
  /** Structured max-win recipe (v2), else best effort from `how`, else null. */
  recipe: WinRecipe | null;
  /**
   * Sila Zostavy hráča. Tabuľa v databáze zatiaľ nemá stĺpec pre ňu (žiadna migrácia), takže je null,
   * kým server nezačne posielať `deck_power`. Vlastný riadok sa dopĺňa z živej Zostavy v Leaderboard.tsx.
   */
  power: number | null;
  /** ULT-35: snímka Zostavy pri najväčšej výhre (best_recipe.deck). Server ju zatiaľ neukladá → null. */
  deck: DeckSnap | null;
  /**
   * ULT-144: denný súčet pohybov kreditu mimo tabule (tikety, nákupy, upgrady…).
   * Chýba, kým board_days tento stĺpec neposiela.
   */
  extra?: number;
}

/** Strop sily, nad ktorým je hodnota zjavne cudzia/stará (9 kariet × Lv 10 je na novej škále sily rádovo desaťtisíce) a nezobrazí sa. */
export const MAX_BOARD_POWER = 200_000;

/** Bezpečné čítanie sily zo servera: len celé číslo 1..MAX_BOARD_POWER, inak null (staré riadky, RP-čísla, smetie). */
export function cleanBoardPower(v: unknown): number | null {
  const x = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  if (!Number.isFinite(x)) return null;
  const p = Math.round(x);
  return p >= 1 && p <= MAX_BOARD_POWER ? p : null;
}

/** Board text of a win; built in win-label.ts next to the display map so every label has an entry. */
export { winHow } from "./win-label.ts";

export function readNick(): string {
  try {
    return localStorage.getItem(NICK_KEY)?.trim() ?? "";
  } catch {
    return "";
  }
}

export function nickSkipped(): boolean {
  try {
    return localStorage.getItem(SKIP_KEY) === "1";
  } catch {
    return false;
  }
}

export function skipNick(): void {
  try {
    localStorage.setItem(SKIP_KEY, "1");
  } catch {
    /* ignore */
  }
}

function parseMark(raw: string, day: string): { how: string; stake: number } | null {
  const cut = raw.indexOf("\t");
  if (cut < 0 || raw.slice(0, cut) !== day) return null;
  const rest = raw.slice(cut + 1);
  const stakeCut = rest.indexOf("\t");
  if (stakeCut < 0) return { how: rest, stake: 0 };
  const stake = Number(rest.slice(0, stakeCut));
  return { how: rest.slice(stakeCut + 1), stake: Number.isFinite(stake) ? stake : 0 };
}

export function readBestHow(day: string): string {
  return readBestMark(day).how;
}

export function readBestMark(day: string): { how: string; stake: number } {
  try {
    const marked = parseMark(localStorage.getItem(MARK_KEY) ?? "", day);
    if (marked) return marked;
    const raw = localStorage.getItem(HOW_KEY) ?? "";
    const cut = raw.indexOf("|");
    if (cut < 0 || raw.slice(0, cut) !== day) return { how: "", stake: 0 };
    return { how: raw.slice(cut + 1), stake: 0 };
  } catch {
    return { how: "", stake: 0 };
  }
}

export function writeBestHow(day: string, how: string, stake = 0): void {
  try {
    localStorage.setItem(MARK_KEY, `${day}\t${stake}\t${how}`);
    localStorage.setItem(HOW_KEY, `${day}|${how}`);
  } catch {
    /* ignore */
  }
}

export function readBestRecipe(day: string): WinRecipe | null {
  try {
    const raw = localStorage.getItem(RECIPE_KEY) ?? "";
    const cut = raw.indexOf("\t");
    if (cut < 0 || raw.slice(0, cut) !== day) return null;
    return cleanRecipe(JSON.parse(raw.slice(cut + 1)));
  } catch {
    return null;
  }
}

export function writeBestRecipe(day: string, recipe: WinRecipe | null): void {
  try {
    if (recipe) localStorage.setItem(RECIPE_KEY, `${day}\t${JSON.stringify(recipe)}`);
    else localStorage.removeItem(RECIPE_KEY);
  } catch {
    /* ignore */
  }
}

/** Board rows carry sha256(device id) once the v2 SQL is live, so the write key is not public. */
export async function publicId(id: string): Promise<string> {
  if (!id || typeof crypto === "undefined" || !crypto.subtle) return "";
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id));
  return [...new Uint8Array(buf)]
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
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

function rows(raw: unknown): BoardRow[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    const o = item as Record<string, unknown>;
    const n = (v: unknown) => {
      const x = typeof v === "number" ? v : Number(v);
      return Number.isFinite(x) ? x : 0;
    };
    const how = typeof o.best_how === "string" ? o.best_how : "";
    return {
      id: typeof o.id === "string" ? o.id : "",
      nick: typeof o.nick === "string" ? o.nick : "",
      wagered: n(o.wagered),
      paid: n(o.paid),
      best: n(o.best),
      how,
      stake: n(o.best_stake),
      recipe: cleanRecipe(o.best_recipe) ?? recipeFromHow(how),
      power: cleanBoardPower(o.deck_power),
      deck: o.best_recipe && typeof o.best_recipe === "object" ? cleanDeckSnap((o.best_recipe as Record<string, unknown>).deck) : null,
    };
  });
}

export async function saveNick(id: string, nick: string): Promise<string | null> {
  const clean = nick.trim().replace(/\s+/g, " ");
  if (clean.length < 2 || clean.length > 12) return "Meno má mať 2 až 12 znakov.";
  const res = await rpc("board_nick", { p_id: id, p_nick: clean });
  if (!res.ok) {
    const text = await res.text();
    if (text.includes("nick")) return "Meno má mať 2 až 12 znakov.";
    return "Meno sa nepodarilo uložiť.";
  }
  const saved = String(await res.json()).replace(/^"|"$/g, "");
  try {
    localStorage.setItem(NICK_KEY, saved);
    localStorage.removeItem(SKIP_KEY);
  } catch {
    /* ignore */
  }
  return null;
}

export async function putBoard(
  id: string,
  wagered: number,
  paid: number,
  best: number,
  how: string,
  stake = 0,
  recipe: WinRecipe | null = null,
): Promise<void> {
  if (!id) return;
  const body = {
    p_id: id,
    p_wagered: wagered,
    p_paid: paid,
    p_best: best,
    p_how: how,
    p_stake: stake,
  };
  if (put2 !== false) {
    // ULT-35: priloží snímku Zostavy z času dnešného maxima. Server ju zatiaľ zahodí (board_recipe_clean),
    // po schválení návrhu SQL ju uloží do best_recipe.deck. Starý server tým nič nestráca.
    const snap = recipe ? readBestDeck(deskToday()) : null;
    const res = await rpc("board_put2", { ...body, p_recipe: snap && recipe ? { ...recipe, deck: snap } : recipe });
    if (res.ok) {
      put2 = true;
      return;
    }
    // Until the v2 SQL is applied the RPC does not exist (PGRST202 / 404): fall back once and remember.
    if (res.status !== 404) throw new Error("board");
    put2 = false;
  }
  const res = await rpc("board_put", body);
  if (!res.ok) throw new Error("board");
}


/* ───── ULT-30: sila Zostavy na tabuľu (čaká na schválenie SQL notes/ult30-migration.sql) ───── */

type BoardFetcher = (url: string, init?: RequestInit) => Promise<Response>;
let boardFetcher: BoardFetcher = (url, init) => fetch(url, init);
/** Test hook: podstrčený fetch, nikdy produkčný Supabase. */
export function setBoardFetcher(fn: BoardFetcher | null): void {
  boardFetcher = fn ?? ((url, init) => fetch(url, init));
  powerRpc = null;
  lastPowerSent = "";
}

/** null = ešte neskúšané; false = server board_power_put ešte nemá (SQL neschválené). */
let powerRpc: boolean | null = null;
const POWER_SENT_KEY = "parkizmus-board-power-sent-v1";
let lastPowerSent = "";
function readPersistedPower(): string {
  if (lastPowerSent) return lastPowerSent;
  try {
    return localStorage.getItem(POWER_SENT_KEY) || "";
  } catch {
    return "";
  }
}

export function boardPowerSyncMissing(): boolean {
  return powerRpc === false;
}

/**
 * Pošle vlastnú silu Zostavy na server (board_power_put). Kým SQL nie je schválené a spustené,
 * RPC neexistuje (404 / PGRST202): klient si to zapamätá a do konca návštevy to už neskúša.
 * Rovnaká sila sa druhýkrát neposiela. Nikdy nevyhodí chybu.
 */
export async function putBoardPower(id: string, power: number): Promise<"ok" | "same" | "missing" | "fail"> {
  if (powerRpc === false) return "missing";
  const p = cleanBoardPower(power);
  if (!id || !/^[A-Za-z0-9-]{8,64}$/.test(id) || p === null) return "fail";
  const key = `${id}|${p}`;
  if (key === readPersistedPower()) { lastPowerSent = key; return "same"; }
  try {
    const res = await boardFetcher(`${SUPA_URL}/rest/v1/rpc/board_power_put`, {
      method: "POST",
      headers: {
        apikey: SUPA_ANON,
        Authorization: `Bearer ${SUPA_ANON}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_id: id, p_power: p }),
    });
    if (res.status === 404) {
      powerRpc = false;
      return "missing";
    }
    if (!res.ok) return "fail";
    powerRpc = true;
    lastPowerSent = key;
    try { localStorage.setItem(POWER_SENT_KEY, key); } catch { /* ignore */ }
    return "ok";
  } catch {
    return "fail";
  }
}

const BOARD_CACHE_TTL_MS = 45_000;

export async function fetchBoard(scope: "today" | "all", force = false): Promise<BoardRow[]> {
  const key = `parkizmus-cache-board-${scope}-v1`;
  if (!force) {
    const hit = readCache<BoardRow[]>(key, BOARD_CACHE_TTL_MS);
    if (hit?.fresh && Array.isArray(hit.value)) return hit.value;
  }
  const res = await rpc(scope === "today" ? "board_today" : "board_all", {});
  if (!res.ok) throw new Error("board");
  const parsed = rows(await res.json());
  writeCache(key, parsed);
  return parsed;
}
