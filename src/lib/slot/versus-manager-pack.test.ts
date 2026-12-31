import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { startDuel, type Duel } from "./duel.ts";
import { DECK_TIERS, starterDeck } from "./deck.ts";
import { loadManagers, MANAGERS_STORAGE_KEY, ownedCount } from "./managers.ts";
import { cardStats, classifyReveal, highRarityBadge } from "./pack-reveal.ts";
import { parseLive } from "./versus-live.ts";
import { grantVersusRewards, versusLobbyPacks, versusPackRevealItems } from "./versus-rewards.ts";

const g = globalThis as unknown as { localStorage?: Storage };
let original: PropertyDescriptor | undefined;
const data = new Map<string, string>();

beforeEach(() => {
  original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  data.clear();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    },
  });
});
afterEach(() => {
  if (original) Object.defineProperty(globalThis, "localStorage", original);
  else delete g.localStorage;
});

function duel(you = 0, extra = 0): Duel {
  const d = startDuel({ mode: "spins", a: "A", b: "B", bet: 1, kind: "online", you });
  return {
    ...d,
    phase: "done",
    seats: d.seats.map((s, i) => ({
      ...s,
      score: i === 0 ? 10 : 1,
      have: d.need,
      fx: { ...(s.fx ?? { doubleDmg: 0, poisonLeft: 0, poisonCans: 0, reflectLeft: 0 }), extraPacks: i === 0 ? extra : 0 },
    })),
  } as Duel;
}

function lcg(seed = 5) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe("VERSUS: manažér víťaza v otváraní balíčka", () => {
  it("každý balíček vrátane extra balíčkov odhalí prideleného manažéra ako poslednú prémiovú kartu", () => {
    const real = Math.random;
    let k = 0;
    // Rovnaký manažér zakaždým: prvý je nový, ďalšie sú duplikáty.
    Math.random = () => {
      k++;
      return 0;
    };
    try {
      const { rewards } = grantVersusRewards(duel(0, 2), starterDeck(), lcg());
      const packs = rewards.seats[0]!.packs;
      assert.equal(packs.length, 5);
      assert.ok(k > 0);
      const id = packs[0]!.manager!.id;
      const saved = localStorage.getItem(MANAGERS_STORAGE_KEY);
      packs.forEach((p, i) => {
        const items = versusPackRevealItems(p);
        const last = items.at(-1)!;
        assert.deepEqual(last, { kind: "manager", id, duplicate: i > 0 });
        assert.equal(items.filter((x) => x.kind === "manager").length, 1);
        assert.ok(items.slice(0, -1).every((x, j, a) => x.kind !== "blueprint" || j === a.length - 1));
        assert.equal(classifyReveal(last, true), "high");
        assert.equal(classifyReveal(last), "support");
        assert.deepEqual(highRarityBadge(last), i === 0 ? { text: "NOVÝ", kind: "new" } : { text: "DUPLICITA", kind: "dupe" });
        assert.equal(cardStats(last, DECK_TIERS[0]!)[0]!.value, "MANAŽÉR");
        // Opätovné otvorenie iba zobrazuje.
        assert.deepEqual(versusPackRevealItems(p), items);
      });
      assert.equal(ownedCount(loadManagers(), id), 5);
      assert.equal(localStorage.getItem(MANAGERS_STORAGE_KEY), saved);

      const shared = versusLobbyPacks(packs);
      const peer = parseLive(JSON.parse(JSON.stringify({ rev: 1, packs: shared, opened: 5, opening: -1 })))!;
      assert.deepEqual(peer.packs.map((p) => p.mgr), packs.map((_, i) => ({ id, duplicate: i > 0 })));
      assert.equal(localStorage.getItem(MANAGERS_STORAGE_KEY), saved);

      // Ak chýba položka v predpočítanom zozname, odhalenie ju obnoví zo zaznamenanej odmeny.
      const stripped = { ...packs[1]!, items: packs[1]!.items.filter((i) => i.kind !== "manager") };
      assert.deepEqual(versusPackRevealItems(stripped).at(-1), { kind: "manager", id, duplicate: true });
    } finally {
      Math.random = real;
    }
  });

  it("bez dropu a pri prehre sa manažér nepridá; staršie údaje lobby ostanú platné", () => {
    const real = Math.random;
    Math.random = () => 0.999;
    try {
      const { rewards } = grantVersusRewards(duel(0), starterDeck(), lcg());
      for (const p of rewards.seats[0]!.packs) {
        assert.equal(p.manager, null);
        assert.ok(versusPackRevealItems(p).every((i) => i.kind !== "manager"));
      }
      Math.random = () => 0;
      const lost = grantVersusRewards(duel(1), starterDeck(), lcg());
      assert.equal(lost.rewards.seats[0]!.role, "loser");
      assert.deepEqual(lost.rewards.seats[0]!.packs, []);
      assert.deepEqual(loadManagers().owned, {});
      const old = parseLive({ rev: 1, packs: [{ id: "pack-kredit", parts: { cip: 2 }, bp: null }], opened: 1, opening: -1 })!;
      assert.deepEqual(old.packs, [{ id: "pack-kredit", parts: { cip: 2 }, bp: null }]);
    } finally {
      Math.random = real;
    }
  });

  it("obrazovka po výhre používa spoločné odhalenie a zdieľa manažéra s lobby", () => {
    const sheet = readFileSync(new URL("../../components/slot/DuelSheet.tsx", import.meta.url), "utf8");
    const hook = readFileSync(new URL("../../hooks/use-slot-game.ts", import.meta.url), "utf8");
    const lobby = readFileSync(new URL("../../components/slot/VersusLobby.tsx", import.meta.url), "utf8");
    assert.match(sheet, /\.map\(versusPackRevealItems\)/);
    assert.match(sheet, /premiumManagers/);
    assert.match(hook, /sharePacks\(versusLobbyPacks\(won\.packs\)\)/);
    assert.match(lobby, /<VersusManagerReward/);
  });
});
