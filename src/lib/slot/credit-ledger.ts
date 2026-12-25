/**
 * ULT-144: týždenná bilancia DO VÝPLATY ĎALEKO má zahŕňať všetky pohyby kreditu, nie len vyhrané − stavené.
 *
 * Tabuľa (board_today / board_days) nesie len stávky a výhry, ktoré hra zapíše cez bumpToday.
 * Ostatné pohyby kreditu (tikety, upgrady, odomknutia, nápoveda, kaucia VERSUS, exekúcia, darček,
 * rebate, odložená časť 1-FTTB…) server nikde neukladá. Preto si toto zariadenie vedie vlastný
 * denník: každý pohyb kreditu po načítaní hry (delta) a k tomu, čo z neho už je na tabuli
 * (board = výhra − stávka z bumpToday). Rozdiel delta − board je „mimo tabule“.
 *
 * Denník je len lokálny. Cudzie pohyby mimo tabule nie sú nikde uložené a nevymýšľajú sa.
 */
import { deskToday } from "./desk-api.ts";

const KEY = "parkizmus-credit-ledger-v1";
const KEEP_DAYS = 60;

export interface LedgerDay {
  /** Súčet všetkých pohybov kreditu v ten deň. */
  delta: number;
  /** Súčet (výhra − stávka), ktorý hra v ten deň zapísala na tabuľu. */
  board: number;
}

export interface CreditLedger {
  v: 1;
  /** Prvý deň, od ktorého sa denník vedie. Skoršie pohyby mimo tabule nie sú známe. */
  since: string;
  days: Record<string, LedgerDay>;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

function empty(day: string): CreditLedger {
  return { v: 1, since: day, days: {} };
}

export function readLedger(): CreditLedger | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as Partial<CreditLedger> | null;
    if (!o || o.v !== 1 || typeof o.since !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(o.since)) return null;
    const days: Record<string, LedgerDay> = {};
    for (const [day, d] of Object.entries(o.days ?? {})) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !d || typeof d !== "object") continue;
      const delta = Number((d as LedgerDay).delta);
      const board = Number((d as LedgerDay).board);
      days[day] = { delta: Number.isFinite(delta) ? delta : 0, board: Number.isFinite(board) ? board : 0 };
    }
    return { v: 1, since: o.since, days };
  } catch {
    return null;
  }
}

function write(l: CreditLedger): void {
  const days = Object.keys(l.days).sort();
  while (days.length > KEEP_DAYS) delete l.days[days.shift()!];
  try {
    localStorage.setItem(KEY, JSON.stringify(l));
  } catch {
    /* ignore */
  }
}

function bump(kind: keyof LedgerDay, amount: number, day: string): void {
  if (!Number.isFinite(amount) || Math.abs(amount) < 0.005) return;
  const l = readLedger() ?? empty(day);
  const d = (l.days[day] ??= { delta: 0, board: 0 });
  d[kind] = r2(d[kind] + amount);
  write(l);
  scheduleExtraPut();
}

/** Pohyb kreditu (kladný = pripísané, záporný = odpísané). */
export function noteCreditDelta(amount: number, day = deskToday()): void {
  bump("delta", amount, day);
}

/** Časť pohybu, ktorú hra zapísala na tabuľu: bumpToday(stávka, výhra) → výhra − stávka. */
export function noteBoardDelta(wager: number, win: number, day = deskToday()): void {
  const w = Number.isFinite(wager) ? Math.max(0, wager) : 0;
  const p = Number.isFinite(win) ? Math.max(0, win) : 0;
  bump("board", p - w, day);
}

/** Začne denník, ak ešte neexistuje (prvý deň = dnes). */
export function ensureLedger(day = deskToday()): void {
  if (!readLedger()) write(empty(day));
  scheduleExtraPut();
}

/**
 * Pohyby kreditu mimo tabule od pondelka (alebo od začiatku denníka, ak je neskôr) po dnešok.
 * null = denník sa ešte nezačal viesť.
 */
/** Dnešný súčet pohybov mimo tabule. 0, ak dnes ešte nič také nebolo. */
export function todayOffBoard(day = deskToday(), ledger = readLedger()): number {
  if (!ledger) return 0;
  const d = ledger.days[day];
  if (!d) return 0;
  return r2(d.delta - d.board);
}

export function weekOffBoard(weekFrom: string, today: string, ledger = readLedger()): number | null {
  if (!ledger) return null;
  const from = ledger.since > weekFrom ? ledger.since : weekFrom;
  let sum = 0;
  for (const [day, d] of Object.entries(ledger.days)) {
    if (day < from || day > today) continue;
    sum += d.delta - d.board;
  }
  return r2(sum);
}

const SUPA_URL = "https://xgpnmxkquxzbhgktjipa.supabase.co";
const SUPA_ANON =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhncG5teGtxdXh6Ymhna3RqaXBhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYzMzI1MDgsImV4cCI6MjEwMTkwODUwOH0.KrNERJS8gxc1663oN73CaZ2ZqXZOQTX-AnoMwCmWQUo";

let extraRpcMissing = false;
let extraTimer: number | null = null;
let lastSent = "";

function readPlayerId(): string {
  try {
    const raw = localStorage.getItem("parkizmus-v1");
    if (!raw) return "";
    const o = JSON.parse(raw) as { playerId?: unknown } | null;
    const id = typeof o?.playerId === "string" ? o.playerId : "";
    return /^[A-Za-z0-9-]{8,64}$/.test(id) ? id : "";
  } catch {
    return "";
  }
}

/**
 * Pošle dnešný súčet extra. Kým RPC board_extra_put neexistuje, 404 sa zapamätá a hra pokračuje.
 * Nikdy nehádže chybu do hry.
 */
export async function putTodayExtra(): Promise<void> {
  if (extraRpcMissing || typeof fetch === "undefined") return;
  const id = readPlayerId();
  if (!id) return;
  const extra = todayOffBoard();
  const stamp = id + "|" + deskToday() + "|" + extra;
  if (stamp === lastSent) return;
  try {
    const res = await fetch(SUPA_URL + "/rest/v1/rpc/board_extra_put", {
      method: "POST",
      headers: { apikey: SUPA_ANON, Authorization: "Bearer " + SUPA_ANON, "Content-Type": "application/json" },
      body: JSON.stringify({ p_id: id, p_extra: extra }),
    });
    if (res.status === 404) {
      extraRpcMissing = true;
      return;
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      if (/PGRST202|Could not find the function/i.test(text)) extraRpcMissing = true;
      return;
    }
    if (res.ok) lastSent = stamp;
  } catch {
    /* offline alebo chýbajúce RPC: bilancia ostáva lokálna */
  }
}

export function scheduleExtraPut(): void {
  if (extraRpcMissing || typeof window === "undefined") return;
  if (extraTimer !== null) window.clearTimeout(extraTimer);
  extraTimer = window.setTimeout(() => {
    extraTimer = null;
    void putTodayExtra();
  }, 1200);
}
