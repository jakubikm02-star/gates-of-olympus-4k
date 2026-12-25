/**
 * PARKIZMUS MANAŽÉRI — testy pravidiel (katalóg, drop, vlastníctvo, modifikátory).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DECK_PACKS, DECK_SYMBOLS, DECK_TIERS, packTierDropTable, type SubTier } from "./deck.ts";
import {
  MANAGERS_STORAGE_KEY,
  MANAGER_BONUS_BASE,
  MANAGER_CHARACTERS,
  MANAGER_ROLES,
  MANAGER_ROLE_CAP,
  MANAGER_VERSIONS,
  activeManagers,
  addManager,
  bonusGameBonus,
  contrabandBonus,
  emptyManagers,
  highestOwnedVersion,
  loadManagers,
  managerArt,
  managerDropChance,
  managerDropDistribution,
  managerModifiers,
  managerTierDropTable,
  managerVersion,
  managerVersionBonus,
  managersForRole,
  moneyMultiplier,
  proCollectBonus,
  roleBonus,
  rollManagerDrop,
  sanitizeManagersState,
  saveManagers,
  ticketBonus,
  versusBonus,
  type ManagersState,
} from "./managers.ts";

function memStore() {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
}

function own(ids: Record<string, number>): ManagersState {
  return sanitizeManagersState({ v: 1, owned: ids });
}

describe("manažéri: katalóg", () => {
  it("14 postáv × 9 tierov = 126 verzií so stabilnými id", () => {
    assert.equal(MANAGER_CHARACTERS.length, 14);
    assert.equal(DECK_TIERS.length, 9);
    assert.equal(MANAGER_VERSIONS.length, 126);
    assert.equal(new Set(MANAGER_VERSIONS.map((v) => v.id)).size, 126);
    assert.ok(managerVersion("mgr-inkasak-t1"));
    assert.ok(managerVersion("mgr-anjel-t9"));
    assert.equal(managerVersion("mgr-inkasak-t0"), undefined);
    assert.equal(managerVersion("mgr-inkasak-t10"), undefined);
  });

  it("tiery a stávky sedia s DECK_TIERS, art ukazuje na /managers a má zálohu /nocna", () => {
    assert.deepEqual(
      DECK_TIERS.map((t) => t.name),
      ["KREDIT", "SLOBODA", "SMART", "4KA TV", "OPTIKA", "DUO", "5G NA DOMA", "NEKONEČNO", "4-FTTB"],
    );
    assert.deepEqual(DECK_TIERS.map((t) => t.bet), [1, 5, 40, 200, 1000, 2000, 4000, 8000, 16000]);
    for (const v of MANAGER_VERSIONS) {
      assert.equal(v.tier, v.tierIndex + 1);
      assert.equal(v.tierName, DECK_TIERS[v.tierIndex]!.name);
      assert.equal(v.id, "mgr-" + v.character + "-t" + v.tier);
      assert.equal(v.art, "/managers/" + v.character + "-t" + v.tier + ".webp");
      assert.ok(v.fallbackArt.startsWith("/nocna/"));
      assert.equal(managerArt(v), v.art);
      assert.equal(managerArt(v, false), v.fallbackArt);
    }
    assert.equal(managerVersion("mgr-zlodej-t3")!.fallbackArt, "/nocna/enemies/enemy-zlodej-paragonov.webp");
    assert.equal(managerVersion("mgr-kurier-t1")!.fallbackArt, "/nocna/bosses/boss-1-pekelny-kurier.webp");
  });

  it("všetkých 6 oblastí má aspoň jedného manažéra a každá postava má práve jednu oblasť", () => {
    assert.equal(MANAGER_ROLES.length, 6);
    for (const role of MANAGER_ROLES) assert.ok(managersForRole(role).length >= 1, role);
    const counts = Object.fromEntries(MANAGER_ROLES.map((r) => [r, managersForRole(r).length]));
    assert.deepEqual(counts, { peniaze: 3, kontraband: 2, pro_zber: 2, tikety: 3, bonusy: 2, versus: 2 });
    assert.equal(MANAGER_ROLES.reduce((a, r) => a + managersForRole(r).length, 0), 14);
  });
});

describe("manažéri: drop", () => {
  const subs: SubTier[] = [0, 1, 2];

  it("váhy tierov sčítajú 1 a presne kopírujú váhy tierov symbolov z packTierDropTable", () => {
    for (let p = 0; p < 9; p++) {
      for (const st of subs) {
        const mine = managerTierDropTable(p, st);
        const sym = packTierDropTable(p, st);
        assert.deepEqual(mine, sym, "pack " + p + " sub " + st);
        const sum = mine.reduce((a, e) => a + e.weight, 0);
        assert.ok(Math.abs(sum - 1) < 1e-12, "súčet " + sum);
      }
    }
  });

  it("rozdelenie verzií sčíta 1 a tier má rovnakú váhu ako tier symbolov", () => {
    for (let p = 0; p < 9; p++) {
      const dist = managerDropDistribution(p);
      const sum = dist.reduce((a, e) => a + e.weight, 0);
      assert.ok(Math.abs(sum - 1) < 1e-12);
      for (const e of packTierDropTable(p)) {
        const tierSum = dist.filter((d) => d.tierIndex === e.tierIndex).reduce((a, d) => a + d.weight, 0);
        assert.ok(Math.abs(tierSum - e.weight) < 1e-12);
        assert.equal(dist.filter((d) => d.tierIndex === e.tierIndex).length, 14);
      }
    }
  });

  it("šanca na manažéra = šanca balíčka na blueprint", () => {
    for (let p = 0; p < 9; p++) assert.equal(managerDropChance(p), DECK_PACKS[p]!.blueprintChance);
    assert.equal(managerDropChance(0), 0.2);
    assert.equal(managerDropChance(8), 0.52);
  });

  it("hod vracia len platné verzie a nikdy tier bez symbolov", () => {
    let seed = 12345;
    const rng = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const populated = new Set(DECK_SYMBOLS.map((s) => s.tierIndex));
    let hits = 0;
    for (let i = 0; i < 20000; i++) {
      const id = rollManagerDrop(i % 9, rng);
      if (id === null) continue;
      hits++;
      const v = managerVersion(id);
      assert.ok(v, id);
      assert.ok(populated.has(v!.tierIndex), "tier bez symbolov " + v!.tierIndex);
    }
    assert.ok(hits > 3000 && hits < 12000, "zásahy " + hits);
    assert.equal(rollManagerDrop(3, () => 0.99), null);
  });
});

describe("manažéri: vlastníctvo", () => {
  it("kľúč je samostatný, mimo parkizmus.deck.v1", () => {
    assert.equal(MANAGERS_STORAGE_KEY, "parkizmus.managers.v1");
  });

  it("uloženie a načítanie je roundtrip, deck kľúč sa nedotkne", () => {
    const s = memStore();
    s.setItem("parkizmus.deck.v1", "{\"v\":1,\"tokens\":7}");
    let st = emptyManagers();
    st = addManager(st, "mgr-inkasak-t2", 3);
    st = addManager(st, "mgr-demon-t9");
    saveManagers(st, s);
    assert.deepEqual(loadManagers(s), st);
    assert.equal(loadManagers(s).owned["mgr-inkasak-t2"], 3);
    assert.equal(s.getItem("parkizmus.deck.v1"), "{\"v\":1,\"tokens\":7}");
  });

  it("poškodené alebo cudzie dáta sa vyčistia", () => {
    const s = memStore();
    s.setItem(MANAGERS_STORAGE_KEY, "{nie json");
    assert.deepEqual(loadManagers(s), emptyManagers());
    assert.deepEqual(sanitizeManagersState({ v: 2, owned: { "mgr-inkasak-t1": 1 } }), emptyManagers());
    assert.deepEqual(
      sanitizeManagersState({ v: 1, owned: { "mgr-inkasak-t1": 2.7, fake: 4, "mgr-demon-t3": -1, "mgr-myto-t1": "x" } }).owned,
      { "mgr-inkasak-t1": 2 },
    );
  });

  it("duplikáty tej istej verzie sa rátajú, ale bonus nesčítavajú", () => {
    let st = addManager(emptyManagers(), "mgr-neplatic-t4");
    const once = moneyMultiplier(st);
    st = addManager(st, "mgr-neplatic-t4", 5);
    assert.equal(st.owned["mgr-neplatic-t4"], 6);
    assert.equal(moneyMultiplier(st), once);
    assert.equal(addManager(st, "mgr-neexistuje-t1"), st);
  });

  it("z viacerých tierov tej istej postavy platí len najvyšší", () => {
    const st = own({ "mgr-inkasak-t1": 4, "mgr-inkasak-t3": 1, "mgr-inkasak-t6": 2, "mgr-inkasak-t2": 9 });
    const best = highestOwnedVersion(st, "inkasak");
    assert.equal(best!.id, "mgr-inkasak-t6");
    assert.deepEqual(activeManagers(st).map((v) => v.id), ["mgr-inkasak-t6"]);
    assert.equal(moneyMultiplier(st), 1 + managerVersionBonus(5));
    assert.equal(highestOwnedVersion(st, "neplatic"), null);
  });

  it("vlastníctvo je trvalé: nič v module vlastníctvo neodoberá", () => {
    let st = addManager(emptyManagers(), "mgr-motorka-t8");
    st = addManager(st, "mgr-motorka-t1");
    assert.equal(highestOwnedVersion(st, "motorka")!.id, "mgr-motorka-t8");
    assert.equal(versusBonus(st), managerVersionBonus(7));
  });
});

describe("manažéri: modifikátory", () => {
  it("bonus rastie s tierom: +2 % na KREDIT, +1 p. b. za tier, najviac +10 %", () => {
    assert.equal(MANAGER_BONUS_BASE, 0.02);
    assert.deepEqual(
      [0, 1, 2, 3, 4, 5, 6, 7, 8].map(managerVersionBonus),
      [0.02, 0.03, 0.04, 0.05, 0.06, 0.07, 0.08, 0.09, 0.1],
    );
  });

  it("bez manažérov žiadna zmena", () => {
    assert.deepEqual(managerModifiers(emptyManagers()), {
      moneyMultiplier: 1,
      contrabandBonus: 0,
      proCollectBonus: 0,
      ticketBonus: 0,
      bonusGameBonus: 0,
      versusBonus: 0,
    });
  });

  it("manažéri rovnakej oblasti sa sčítajú a súčet má strop +25 %", () => {
    const two = own({ "mgr-zlodej-t2": 1, "mgr-ozran-t5": 1 });
    assert.equal(contrabandBonus(two), 0.09);
    const three = own({ "mgr-inkasak-t9": 1, "mgr-neplatic-t9": 1, "mgr-myto-t9": 1 });
    assert.equal(roleBonus(three, "peniaze"), MANAGER_ROLE_CAP);
    assert.equal(moneyMultiplier(three), 1.25);
  });

  it("každá oblasť ovplyvňuje len svoju funkciu", () => {
    const st = own({
      "mgr-pokutomat-t1": 1,
      "mgr-krovinorez-t3": 1,
      "mgr-prednosta-t2": 1,
      "mgr-anjel-t4": 1,
    });
    assert.equal(ticketBonus(st), 0.02);
    assert.equal(proCollectBonus(st), 0.04);
    assert.equal(bonusGameBonus(st), 0.03);
    assert.equal(versusBonus(st), 0.05);
    assert.equal(moneyMultiplier(st), 1);
    assert.equal(contrabandBonus(st), 0);
  });
});
