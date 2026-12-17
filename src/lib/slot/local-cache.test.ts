import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dropCache, readCache, writeCache } from "./local-cache.ts";

function installMemStorage() {
  const m = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
      setItem: (k: string, v: string) => m.set(k, String(v)),
      removeItem: (k: string) => m.delete(k),
    },
  });
  return m;
}

describe("local-cache", () => {
  it("stores values with TTL and reports fresh vs stale accurately", () => {
    installMemStorage();
    const t0 = 1_700_000_000_000;
    writeCache("k1", { ok: true, count: 42 }, t0);

    const hitFresh = readCache<{ ok: boolean; count: number }>("k1", 60_000, t0 + 10_000);
    assert.ok(hitFresh);
    assert.equal(hitFresh.fresh, true);
    assert.equal(hitFresh.value.count, 42);
    assert.equal(hitFresh.ageMs, 10_000);

    const hitStale = readCache<{ ok: boolean; count: number }>("k1", 60_000, t0 + 60_001);
    assert.ok(hitStale);
    assert.equal(hitStale.fresh, false);
    assert.equal(hitStale.value.count, 42);

    dropCache("k1");
    assert.equal(readCache("k1", 60_000, t0), null);
  });

  it("ignores malformed JSON safely", () => {
    const m = installMemStorage();
    m.set("bad", "{not-json");
    assert.equal(readCache("bad", 60_000), null);
  });
});
