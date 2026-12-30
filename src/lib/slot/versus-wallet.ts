/**
 * Peňaženka VERSUS tokenov. Autorita je server (RPC versus_token_*). Kým migrácia nie je spustená
 * (RPC neexistuje), beží lokálny náhľad v localStorage.
 */
import { braDay, serverNow } from "./server-day.ts";
import { versusPlayerId, versusRpc } from "./versus-queue-api.ts";
import { MAX_ROLLS, VERSUS_TOKEN_MAX, addTokens, emptyWallet, entryQuote, grantStartTokens, refundToken, rollTokens, sanitizeWallet, spendToken, type EntryQuote, type TokenSource, type TokenWallet } from "./versus-tokens.ts";

export const WALLET_KEY = "parkizmus.versus.wallet.v1";

interface ServerState { tokens: number; day: string; entries: number; ok?: boolean; got?: number; price?: number; error?: string }

let cache: TokenWallet | null = null;
const SERVER_EMPTY = emptyWallet();
const subs = new Set<() => void>();
let playerId = "";
let mode: "unknown" | "server" | "local" = "unknown";
let chain: Promise<unknown> = Promise.resolve();
let pending = 0;
let onReject: ((entryId: string, msg: string) => void) | null = null;

export type VersusFx =
  | { kind: "token"; got: number; total: number; source: TokenSource }
  | { kind: "heal"; hp: number; pct: number; best: number; queued: boolean; full: boolean };
const fxSubs = new Set<(fx: VersusFx) => void>();
export function emitVersusFx(fx: VersusFx): void { fxSubs.forEach((f) => f(fx)); }
export function subscribeVersusFx(f: (fx: VersusFx) => void): () => void { fxSubs.add(f); return () => { fxSubs.delete(f); }; }

export function getWallet(): TokenWallet {
  if (!cache) {
    try { cache = grantStartTokens(sanitizeWallet(JSON.parse(localStorage.getItem(WALLET_KEY) || "null"))); } catch { cache = grantStartTokens(emptyWallet()); }
  }
  return cache;
}
export const getServerWallet = () => SERVER_EMPTY;
export function subscribeWallet(f: () => void): () => void { subs.add(f); return () => { subs.delete(f); }; }
function put(w: TokenWallet) {
  cache = w;
  try { localStorage.setItem(WALLET_KEY, JSON.stringify(w)); } catch { /* len pamäť */ }
  subs.forEach((f) => f());
}

const today = () => braDay(serverNow());
export const quoteNow = (maxBet: number): EntryQuote => entryQuote(getWallet(), maxBet, today());

function missing(e: unknown): boolean {
  const m = e instanceof Error ? e.message : "";
  return /could not find the function|PGRST202|does not exist/i.test(m);
}

/** Volania idú za sebou; stav zo servera sa prevezme, až keď nečaká ďalšia optimistická zmena. */
function call(fn: string, body: Record<string, unknown>, done?: (s: ServerState | null) => void) {
  pending++;
  chain = chain.then(async () => {
    let s: ServerState | null = null;
    if (mode !== "local") {
      try {
        const raw = await versusRpc<ServerState | Record<string, ServerState>[]>(fn, { p_id: versusPlayerId(playerId), ...body });
        s = Array.isArray(raw) ? (raw[0]?.[fn] ?? null) : raw;
        if (s && typeof s === "object" && "tokens" in s) mode = "server";
        else { s = null; if (mode === "unknown") mode = "local"; }
      } catch (e) {
        if (missing(e)) mode = "local";
      }
    }
    pending--;
    if (s && pending === 0) put({ ...sanitizeWallet(s), started: true });
    done?.(s);
  });
}

let watching = false;
export function bindWallet(id: string, reject?: (entryId: string, msg: string) => void): void {
  if (reject) onReject = reject;
  if (!watching && typeof document !== "undefined") {
    watching = true;
    document.addEventListener("visibilitychange", () => { if (!document.hidden && playerId && mode === "server") call("versus_token_state", {}); });
  }
  if (!id) return;
  playerId = id;
  call("versus_token_state", {});
}

/** K spadnutým Predpisom: za každý jeden hod na VERSUS token. */
export function dropVersusTokenForPredpis(predpisy: number): void {
  let left = Number.isFinite(predpisy) ? Math.floor(predpisy) : 0;
  while (left > 0) {
    const n = Math.min(MAX_ROLLS, left);
    dropVersusToken("predpis", n);
    left -= n;
  }
}

export function dropVersusToken(source: TokenSource, rolls = 1): void {
  const n = Math.min(MAX_ROLLS, Math.floor(rolls));
  if (n < 1 || getWallet().tokens >= VERSUS_TOKEN_MAX) return;
  const local = (got: number) => {
    if (got > 0) emitVersusFx({ kind: "token", got, total: getWallet().tokens, source });
  };
  const rollLocal = () => {
    const before = getWallet();
    put(addTokens(before, rollTokens(source, Math.random, n)));
    local(getWallet().tokens - before.tokens);
  };
  if (mode === "local") return rollLocal();
  call("versus_token_roll", { p_source: source, p_rolls: n }, (s) => {
    if (s) local(Number(s.got) || 0);
    else if (mode === "local") rollLocal();
  });
}

/** Minie 1 token. Lokálne hneď, server potvrdí; pri odmietnutí zavolá onReject. */
export function chargeVersusEntry(entryId: string, tier: number, online: boolean): boolean {
  const next = spendToken(getWallet(), today());
  if (!next) return false;
  put(next);
  if (mode !== "local") {
    call("versus_token_enter", { p_entry: entryId, p_tier: tier }, (s) => {
      if (s && s.ok === false && online) onReject?.(entryId, s.error === "no_token" ? "Nemáš VERSUS token." : "Vstup do VERSUS sa nepodaril.");
    });
  }
  return true;
}

export function refundVersusEntry(entryId: string, paidDay: string): void {
  put(refundToken(getWallet(), paidDay));
  if (mode !== "local") call("versus_token_refund", { p_entry: entryId });
}
