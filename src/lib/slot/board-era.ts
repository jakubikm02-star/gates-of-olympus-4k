/**
 * ULT-110: nový rebríček (ALL TIME HIGH od štartu novej éry, WEEKLY, DO VÝPLATY ĎALEKO).
 *
 * Server dnes vracia len dnešnú tabuľu (board_today) a celoživotnú (board_all). Denné riadky po hráčoch
 * (board_day) anon čítať nemôže, takže týždeň ani „od dátumu“ sa bez nového RPC nedá spočítať na serveri.
 * Preto klient pri každom načítaní hry uloží snímku dnešnej tabule (board_today) do lokálneho archívu
 * podľa dňa a nové kategórie poskladá z archívu. Keď server raz ponúkne RPC board_days(p_from), klient
 * ho použije a archív prestane byť potrebný (kým RPC neexistuje, 404 sa zapamätá).
 */
import { fetchBoard, cleanBoardPower, type BoardRow } from "./board-api.ts";
import { recipeFromHow } from "./win-recipe.ts";
import { deskToday } from "./desk-api.ts";

/** Prvý deň nového rebríčka (Europe/Bratislava). Staršie dni patria len do Legacy. */
export const ERA_START = "2026-12-24";
const ARCHIVE_KEY = "parkizmus-board-archive-v1";
const KEEP_DAYS = 400;
const SUPA_URL = "https://xgpnmxkquxzbhgktjipa.supabase.co";
const SUPA_ANON =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhncG5teGtxdXh6Ymhna3RqaXBhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYzMzI1MDgsImV4cCI6MjEwMTkwODUwOH0.KrNERJS8gxc1663oN73CaZ2ZqXZOQTX-AnoMwCmWQUo";

export type DayArchive = Record<string, BoardRow[]>;

export interface EraRow {
  id: string;
  nick: string;
  /** Najväčšia výhra v období. */
  best: number;
  how: string;
  stake: number;
  recipe: BoardRow["recipe"];
  wagered: number;
  paid: number;
  /** ULT-144: súčet extra za obdobie, ak ho board_days posiela. */
  extra?: number;
  /**
   * Týždenná bilancia: paid − wagered + extra za obdobie.
   * Bez stĺpca extra je extra 0 a vlastný riadok dostane lokálny denník.
   */
  balance: number;
  power: number | null;
  deck: BoardRow["deck"];
  /** Deň, v ktorom padla najväčšia výhra obdobia. */
  day: string;
}

function shiftDay(day: string, delta: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const t = new Date(Date.UTC(y!, (m ?? 1) - 1, (d ?? 1) + delta));
  return t.toISOString().slice(0, 10);
}

/** Pondelok týždňa, do ktorého patrí deň (YYYY-MM-DD). */
export function weekStart(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const dow = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1)).getUTCDay(); // 0 = nedeľa
  return shiftDay(day, -((dow + 6) % 7));
}

export function readArchive(): DayArchive {
  try {
    const raw = localStorage.getItem(ARCHIVE_KEY);
    if (!raw) return {};
    const o = JSON.parse(raw) as unknown;
    if (!o || typeof o !== "object" || Array.isArray(o)) return {};
    const out: DayArchive = {};
    for (const [day, rows] of Object.entries(o as Record<string, unknown>)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && Array.isArray(rows)) out[day] = rows as BoardRow[];
    }
    return out;
  } catch {
    return {};
  }
}

/** Uloží (prepíše) snímku jedného dňa. Dni pred štartom éry sa neukladajú. */
export function storeDay(day: string, rows: BoardRow[], archive = readArchive()): DayArchive {
  if (day < ERA_START) return archive;
  const next: DayArchive = { ...archive, [day]: rows };
  const days = Object.keys(next).sort();
  while (days.length > KEEP_DAYS) delete next[days.shift()!];
  try {
    localStorage.setItem(ARCHIVE_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

let daysRpc: boolean | null = null;
/** true = board_days vracia stĺpec extra (migrácia ULT-144 je spustená). */
let daysExtra = false;

/** Serverové denné riadky od dátumu (návrh RPC board_days). null = RPC neexistuje. */
async function fetchServerDays(from: string): Promise<DayArchive | null> {
  if (daysRpc === false) return null;
  try {
    const res = await fetch(SUPA_URL + "/rest/v1/rpc/board_days", {
      method: "POST",
      headers: { apikey: SUPA_ANON, Authorization: "Bearer " + SUPA_ANON, "Content-Type": "application/json" },
      body: JSON.stringify({ p_from: from }),
    });
    if (res.status === 404) {
      daysRpc = false;
      return null;
    }
    if (!res.ok) return null;
    const raw = (await res.json()) as unknown;
    if (!Array.isArray(raw)) return null;
    daysRpc = true;
    const out: DayArchive = {};
    for (const item of raw as Record<string, unknown>[]) {
      const day = typeof item.day === "string" ? item.day.slice(0, 10) : "";
      if (!day) continue;
      const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
      const row: BoardRow = {
        id: typeof item.id === "string" ? item.id : "",
        nick: typeof item.nick === "string" ? item.nick : "",
        wagered: n(item.wagered),
        paid: n(item.paid),
        best: n(item.best),
        how: typeof item.best_how === "string" ? item.best_how : "",
        stake: n(item.best_stake),
        // ULT-116: board_days neposiela recept; zo starého textu best_how sa dá prečítať rovnako ako v LEGACY
        // („starý zápis“). Keď text nič nehovorí, ostáva null → „bez záznamu“.
        recipe: recipeFromHow(typeof item.best_how === "string" ? item.best_how : ""),
        power: null,
        deck: null,
      };
      // ULT-144: extra je len vtedy, keď ho board_days naozaj posiela. Bez stĺpca sa nič nevymýšľa.
      if (Object.prototype.hasOwnProperty.call(item, "extra")) {
        daysExtra = true;
        row.extra = n(item.extra);
      }
      // ULT-190: deck_power (posledná známa sila Zostavy hráča) len ak ho board_days posiela.
      if (Object.prototype.hasOwnProperty.call(item, "deck_power")) row.power = cleanBoardPower(item.deck_power);
      (out[day] ??= []).push(row);
    }
    return out;
  } catch {
    return null;
  }
}

export interface EraData {
  archive: DayArchive;
  /** true = dáta prišli zo serverového RPC board_days (kompletné pre všetkých). */
  server: boolean;
  /** true = board_days posiela extra, takže každý riadok vie rátať pohyby mimo tabule. */
  extraReady: boolean;
  today: string;
}

/** Obnoví dnešnú snímku a vráti archív (serverový, ak RPC existuje, inak lokálny). */
export async function loadEra(force = false): Promise<EraData> {
  const today = deskToday();
  const localBefore = readArchive();
  let archive = localBefore;
  try {
    const rows = await fetchBoard("today", force);
    archive = storeDay(today, rows, archive);
  } catch {
    /* offline: použi, čo je uložené */
  }
  const ws = weekStart(today);
  const from = ERA_START < ws ? ERA_START : ws;
  daysExtra = false;
  const server = await fetchServerDays(from);
  const extraReady = Boolean(server) && daysExtra;
  if (server) {
    // ULT-116: dnešná tabuľa board_today (tiež zo servera, rovnaké hashované id) nesie recept a silu Zostavy,
    // ktoré board_days nemá. Dnešné riadky ich prevezmú; sila Zostavy je vlastnosť hráča, preto ju dostanú
    // aj jeho riadky zo starších dní. Nič sa nevymýšľa: čo nie je ani tam, ostáva neznáme.
    const live = archive[today];
    if (live) {
      const byId = new Map(live.filter((r) => r.id).map((r) => [r.id, r]));
      for (const [day, list] of Object.entries(server)) {
        server[day] = list.map((r) => {
          const t = byId.get(r.id);
          if (!t) return r;
          const power = r.power ?? t.power;
          if (day !== today) return { ...r, power };
          const sameBest = t.best === r.best;
          return {
            ...r,
            power,
            recipe: sameBest && t.recipe ? t.recipe : r.recipe,
            deck: sameBest && t.deck ? t.deck : r.deck,
          };
        });
      }
    }
    if (archive[today] && !server[today]) server[today] = archive[today]!;
    const allTime = await fetchBoard("all", force).catch(() => null);
    return { archive: withLastKnownPower(server, allTime, localBefore), server: true, extraReady, today };
  }
  const allTime = await fetchBoard("all", force).catch(() => null);
  return { archive: withLastKnownPower(archive, allTime, localBefore), server: false, extraReady: false, today };
}

/** Pravidelná snímka dnešnej tabule, aby archív zachytil aj dni, keď hráč tabuľu neotvorí. */
export function startEraRecorder(): () => void {
  if (typeof window === "undefined") return () => {};
  const tick = () => void loadEra(true);
  const t0 = window.setTimeout(tick, 6000);
  const iv = window.setInterval(tick, 5 * 60_000);
  return () => {
    window.clearTimeout(t0);
    window.clearInterval(iv);
  };
}

function merge(archive: DayArchive, from: string, to: string): EraRow[] {
  const by = new Map<string, EraRow>();
  for (const day of Object.keys(archive).sort()) {
    if (day < from || day > to) continue;
    for (const r of archive[day] ?? []) {
      const key = r.id || "nick:" + r.nick;
      const cur = by.get(key);
      if (!cur) {
        by.set(key, {
          id: r.id,
          nick: r.nick,
          best: r.best,
          how: r.how,
          stake: r.stake,
          recipe: r.recipe,
          wagered: r.wagered,
          paid: r.paid,
          extra: r.extra,
          balance: r.paid - r.wagered + (r.extra ?? 0),
          power: r.power,
          deck: r.deck,
          day,
        });
        continue;
      }
      cur.wagered += r.wagered;
      cur.paid += r.paid;
      if (r.extra !== undefined) cur.extra = (cur.extra ?? 0) + r.extra;
      cur.balance = cur.paid - cur.wagered + (cur.extra ?? 0);
      if (r.nick && r.nick !== "Anonym") cur.nick = r.nick;
      if (r.power !== null) cur.power = r.power;
      if (r.best > cur.best) {
        cur.best = r.best;
        cur.how = r.how;
        cur.stake = r.stake;
        cur.recipe = r.recipe;
        cur.deck = r.deck;
        cur.day = day;
      }
    }
  }
  return [...by.values()];
}

function weeklyFrom(today: string): string {
  const ws = weekStart(today);
  return ws > ERA_START ? ws : ERA_START;
}

export function eraAllTime(archive: DayArchive, today: string): EraRow[] {
  return merge(archive, ERA_START, today)
    .filter((r) => r.best > 0)
    .sort((a, b) => b.best - a.best || a.day.localeCompare(b.day));
}

export function eraWeekly(archive: DayArchive, today: string): EraRow[] {
  return merge(archive, weeklyFrom(today), today)
    .filter((r) => r.best > 0)
    .sort((a, b) => b.best - a.best || a.day.localeCompare(b.day));
}

export interface BalanceBoard {
  plus: EraRow[];
  minus: EraRow[];
  /** Riadky s bilanciou 0. Na tabuli nie sú, ale vlastný riadok sa z nich musí dať nájsť. */
  even?: EraRow[];
}

function splitBalance(rows: EraRow[]): BalanceBoard {
  return {
    plus: rows.filter((r) => r.balance > 0).sort((a, b) => b.balance - a.balance),
    minus: rows.filter((r) => r.balance < 0).sort((a, b) => a.balance - b.balance),
    even: rows.filter((r) => Math.abs(r.balance) < 0.005),
  };
}

function allBalanceRows(bal: BalanceBoard): EraRow[] {
  return [...bal.plus, ...bal.minus, ...(bal.even ?? [])];
}

export function eraBalance(archive: DayArchive, today: string): BalanceBoard {
  const rows = merge(archive, weeklyFrom(today), today).filter(
    (r) => r.wagered > 0 || r.paid > 0 || Math.abs(r.extra ?? 0) >= 0.005,
  );
  return splitBalance(rows);
}

export function coveredDays(archive: DayArchive, from: string, to: string): { have: number; total: number } {
  let have = 0;
  let total = 0;
  for (let d = from; d <= to; d = shiftDay(d, 1)) {
    total++;
    if (archive[d]) have++;
  }
  return { have, total };
}

export function eraRange(kind: "all" | "week", today: string): { from: string; to: string } {
  return { from: kind === "all" ? ERA_START : weeklyFrom(today), to: today };
}

/**
 * ULT-144: vlastný riadok v DO VÝPLATY ĎALEKO dostane pohyby kreditu mimo tabule (tikety, nákupy,
 * upgrady, kaucia, darčeky…). `off` je súčet týchto pohybov od pondelka z lokálneho denníka.
 * Keď hráč tento týždeň nie je na tabuli (nič nestavil ani nevyhral), ale kredit sa mu mimo tabule
 * zmenil, pribudne jeho riadok. Cudzie riadky sa nemenia: ich pohyby mimo tabule nikde nie sú.
 */
export function withOwnOffBoard(
  bal: BalanceBoard,
  off: number | null,
  mine: { id: string; nick: string; isMine: (row: BoardRow) => boolean },
  today: string,
): BalanceBoard {
  if (off === null || !Number.isFinite(off) || Math.abs(off) < 0.005) return bal;
  const add = Math.round(off * 100) / 100;
  let found = false;
  const rows: EraRow[] = [];
  for (const r of allBalanceRows(bal)) {
    if (mine.isMine(r)) {
      found = true;
      rows.push({ ...r, balance: Math.round((r.balance + add) * 100) / 100 });
    } else rows.push(r);
  }
  if (!found) {
    // Riadok s nulovou bilanciou tabule (stavil = vyhral) nie je ani v plus, ani v mínus.
    rows.push({
      id: mine.id,
      nick: mine.nick,
      best: 0,
      how: "",
      stake: 0,
      recipe: null,
      wagered: 0,
      paid: 0,
      balance: add,
      power: null,
      deck: null,
      day: today,
    });
  }
  return splitBalance(rows);
}

/**
 * ULT-144: po migrácii má každý riadok bilanciu paid − wagered + extra.
 * Vlastný riadok použije lokálny denník, ak existuje: je aktuálnejší než posledný odoslaný extra
 * a zahŕňa aj dnešný tiket, ktorý ešte nemusel odísť na server. Serverové extra vlastného riadku
 * sa vtedy nahradí, nepripočíta, aby sa tiket nerátal dvakrát.
 */
export function withOwnLocalExtra(
  bal: BalanceBoard,
  off: number | null,
  mine: { id: string; nick: string; isMine: (row: BoardRow) => boolean },
  today: string,
): BalanceBoard {
  if (off === null || !Number.isFinite(off)) return bal;
  const local = Math.round(off * 100) / 100;
  let found = false;
  const rows: EraRow[] = [];
  for (const r of allBalanceRows(bal)) {
    if (!mine.isMine(r)) {
      rows.push(r);
      continue;
    }
    found = true;
    const serverExtra = r.extra ?? 0;
    const balance = Math.round((r.balance - serverExtra + local) * 100) / 100;
    rows.push({ ...r, extra: local, balance });
  }
  if (!found && Math.abs(local) >= 0.005) {
    rows.push({
      id: mine.id,
      nick: mine.nick,
      best: 0,
      how: "",
      stake: 0,
      recipe: null,
      wagered: 0,
      paid: 0,
      extra: local,
      balance: local,
      power: null,
      deck: null,
      day: today,
    });
  }
  return splitBalance(rows);
}

/** Súčet serverového extra vlastného riadku za dni pred začiatkom lokálneho denníka. */
export function ownServerExtraBefore(
  archive: DayArchive,
  from: string,
  before: string,
  isMine: (row: BoardRow) => boolean,
): number {
  let sum = 0;
  for (const [day, rows] of Object.entries(archive)) {
    if (day < from || day >= before) continue;
    for (const r of rows ?? []) if (isMine(r)) sum += r.extra ?? 0;
  }
  return Math.round(sum * 100) / 100;
}


/**
 * ULT-190: hráč, ktorý dnes ešte nehral, nie je v board_today, takže jeho riadky zo starších dní
 * nemali silu Zostavy a tabuľa ukázala „TIER —“. Doplní poslednú známu silu:
 * 1. board_all vracia deck_power z board_player (posledná sila, ktorú hráč poslal),
 * 2. lokálny archív snímok board_today z predošlých dní (ak board_all zlyhá alebo hráča nemá).
 * Existujúca sila riadku sa nemení.
 */
export function withLastKnownPower(archive: DayArchive, allTime: BoardRow[] | null, local: DayArchive = {}): DayArchive {
  const known = new Map<string, number>();
  for (const day of Object.keys(local).sort()) {
    for (const r of local[day] ?? []) if (r.id && r.power !== null && r.power !== undefined) known.set(r.id, r.power);
  }
  for (const r of allTime ?? []) if (r.id && r.power !== null) known.set(r.id, r.power);
  const out: DayArchive = {};
  for (const [day, list] of Object.entries(archive)) {
    out[day] = (list ?? []).map((r) => {
      if (r.power !== null && r.power !== undefined) return r;
      const p = r.id ? known.get(r.id) : undefined;
      return p === undefined ? r : { ...r, power: p };
    });
  }
  return out;
}

/** ULT-190: denný rebríček (dnešný deň podľa Europe/Bratislava) – riadky dnešnej tabule zoradené ako board_today. */
export function eraToday(rows: BoardRow[], today: string): EraRow[] {
  return rows
    .map((r) => ({
      id: r.id,
      nick: r.nick,
      best: r.best,
      how: r.how,
      stake: r.stake,
      recipe: r.recipe,
      wagered: r.wagered,
      paid: r.paid,
      extra: r.extra,
      balance: r.paid - r.wagered + (r.extra ?? 0),
      power: r.power,
      deck: r.deck,
      day: today,
    }))
    .sort((a, b) => Number(a.best <= 0) - Number(b.best <= 0) || b.best - a.best);
}
