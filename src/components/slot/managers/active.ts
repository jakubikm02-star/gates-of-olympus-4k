/**
 * Aktívni manažéri pre obrazovku zbierky.
 * Pravidlá berie zo src/lib/slot/managers.ts: najviac 2 aktívni, výmena 60 minút.
 * Súbor pravidiel sa tu nemení.
 */

const rulesModules = import.meta.glob<Record<string, unknown>>("../../../lib/slot/managers.ts", { eager: true });

export interface PendingSwap {
  from: string;
  to: string;
  startedAt: number;
}

export interface ActiveState {
  v: 1;
  owned: Record<string, number>;
  active: string[];
  pendingSwap: PendingSwap | null;
}

export type SwapResult =
  | { ok: true; state: ActiveState; delayed: boolean; readyAt: number | null }
  | { ok: false; reason: string };

type Rules = {
  activeMax: number;
  swapMs: number;
  request: (state: ActiveState, to: string, now: number, from?: string) => SwapResult;
  settle: (state: ActiveState, now: number) => ActiveState;
  remaining: (state: ActiveState, now: number) => number;
  active: (state: ActiveState, now: number) => { character: string }[];
  source: "rules" | "local";
};

const mod = Object.values(rulesModules)[0];

function fn<T>(name: string): T | null {
  const v = mod?.[name];
  return typeof v === "function" ? (v as T) : null;
}

const requestFn = fn<Rules["request"]>("requestManagerSwap");
const settleFn = fn<Rules["settle"]>("settleManagerSwap");
const remainingFn = fn<Rules["remaining"]>("managerSwapRemainingMs");
const activeFn = fn<Rules["active"]>("activeManagers");

export const ACTIVE_MAX = typeof mod?.MANAGER_ACTIVE_MAX === "number" ? mod.MANAGER_ACTIVE_MAX : 2;
export const SWAP_MS = typeof mod?.MANAGER_SWAP_MS === "number" ? mod.MANAGER_SWAP_MS : 60 * 60 * 1000;

export const ACTIVE_RULES_SOURCE: "rules" | "local" =
  requestFn && settleFn && remainingFn && activeFn ? "rules" : "local";

export function versionId(character: string, tier: number): string {
  return `mgr-${character}-t${tier}`;
}

export function stateFromOwnedKeys(keys: Iterable<string>, active: string[], pendingSwap: PendingSwap | null): ActiveState {
  const owned: Record<string, number> = {};
  for (const raw of keys) {
    const k = raw.startsWith("mgr-") ? raw : `mgr-${raw}`;
    owned[k] = (owned[k] ?? 0) + 1;
  }
  return { v: 1, owned, active: active.slice(0, ACTIVE_MAX), pendingSwap };
}

export function requestSwap(state: ActiveState, to: string, now: number, from?: string): SwapResult {
  if (requestFn) return requestFn(state, to, now, from);
  return { ok: false, reason: "no-rules" };
}

export function settleSwap(state: ActiveState, now: number): ActiveState {
  return settleFn ? settleFn(state, now) : state;
}

export function remainingMs(state: ActiveState, now: number): number {
  if (remainingFn) return remainingFn(state, now);
  if (!state.pendingSwap) return 0;
  return Math.max(0, state.pendingSwap.startedAt + SWAP_MS - now);
}

export function activeCharacters(state: ActiveState, now: number): string[] {
  if (activeFn) return activeFn(state, now).map((v) => v.character).slice(0, ACTIVE_MAX);
  return state.active.slice(0, ACTIVE_MAX);
}

export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
