/**
 * Lightweight on-device TTL cache backed by localStorage.
 * Used to keep rarely-changing Supabase configs and recent snapshots on the device
 * so repeat visits and tab switches avoid redundant Supabase reads.
 */

interface CacheEnvelope<T> {
  t: number;
  v: T;
}

export interface CacheHit<T> {
  value: T;
  fresh: boolean;
  ageMs: number;
}

export function readCache<T>(key: string, ttlMs: number, now = Date.now()): CacheHit<T> | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CacheEnvelope<T>>;
    if (!parsed || typeof parsed.t !== "number" || !Number.isFinite(parsed.t) || !("v" in parsed)) return null;
    const ageMs = Math.max(0, now - parsed.t);
    return {
      value: parsed.v as T,
      fresh: ageMs < ttlMs,
      ageMs,
    };
  } catch {
    return null;
  }
}

export function writeCache<T>(key: string, value: T, now = Date.now()): void {
  if (typeof localStorage === "undefined") return;
  try {
    const env: CacheEnvelope<T> = { t: now, v: value };
    localStorage.setItem(key, JSON.stringify(env));
  } catch {
    /* private mode or quota full */
  }
}

export function dropCache(key: string): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}
