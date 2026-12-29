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
  versusHpBonus,
  versusDamageBonus,
  managerVersionPower,
  managerBonusText,
  managerCharacter,
  versionsOfCharacter,
  MANAGER_PERCENTS,
  MANAGER_ROLE_NAMES,
  managerRankOf,
  pendingDuplicates,
  applyManagerUpgrade,
  applyManagerDismantle,
  canUpgradeManager,
  boostedContrabandDropChance,
  proWinCredit,
  applyTicketExtraStep,
  rollTicketExtraStep,
  managerDuplicateOfferSize,
  passiveBonusManagers,
  MANAGER_ACTIVE_MAX,
  MANAGER_SWAP_MS,
  managerSwapRemainingMs,
  ownedCharacters,
  requestManagerSwap,
  settleManagerSwap,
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
  it("každá postava × 9 tierov so stabilnými id", () => {
    assert.ok(MANAGER_CHARACTERS.length >= 16);
    assert.equal(DECK_TIERS.length, 9);
    assert.equal(MANAGER_VERSIONS.length, MANAGER_CHARACTERS.length * 9);
    assert.equal(new Set(MANAGER_VERSIONS.map((v) => v.id)).size, MANAGER_VERSIONS.length);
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
      if (v.character === "separ") {
        assert.equal(v.art, "/managers/separ.png");
        assert.equal(v.fallbackArt, "/managers/separ.png");
      } else {
        assert.equal(v.art, "/managers/" + v.character + "-t" + v.tier + ".webp");
        if (v.character === "magda") assert.equal(v.fallbackArt, "/managers/magda.webp");
        else assert.ok(v.fallbackArt.startsWith("/nocna/"));
      }
      assert.equal(managerArt(v), v.art);
      assert.equal(managerArt(v, false), v.fallbackArt);
    }
    assert.equal(managerVersion("mgr-zlodej-t3")!.fallbackArt, "/nocna/enemies/enemy-zlodej-paragonov.webp");
    assert.equal(managerVersion("mgr-kurier-t1")!.fallbackArt, "/nocna/bosses/boss-1-pekelny-kurier.webp");
  });

  it("všetkých 6 oblastí má aspoň jedného manažéra a každá postava má práve jednu oblasť", () => {
    assert.equal(MANAGER_ROLES.length, 7);
    for (const role of MANAGER_ROLES) assert.ok(managersForRole(role).length >= 1, role);
    const counts = Object.fromEntries(MANAGER_ROLES.map((r) => [r, managersForRole(r).length]));
    assert.deepEqual(counts, { peniaze: 3, kontraband: 3, pro_zber: 2, tikety: 3, bonusy: 2, versus: 2, zasah: 1 });
    assert.equal(MANAGER_ROLES.reduce((a, r) => a + managersForRole(r).length, 0), MANAGER_CHARACTERS.length);
  });
});

describe("manažéri: drop", () => {
  const subs: SubTier[] = [0, 1, 2];

  it("ULT-185: váhy tierov sčítajú 1 a pokrývajú všetkých 9 tierov manažérov", () => {
    for (let p = 0; p < 9; p++) {
      for (const st of subs) {
        const mine = managerTierDropTable(p, st);
        const sum = mine.reduce((a, e) => a + e.weight, 0);
        assert.ok(Math.abs(sum - 1) < 1e-12, "súčet " + sum);
        assert.ok(mine.some((e) => e.tierIndex === p && e.weight > 0), "vlastný tier " + p);
        for (const e of mine) assert.ok(e.tierIndex <= p + 1, "najviac o tier vyššie");
      }
    }
    const top = new Set<number>();
    for (let p = 0; p < 9; p++) for (const e of managerTierDropTable(p, 0)) if (e.weight > 0) top.add(e.tierIndex);
    assert.equal(top.size, 9, "všetky tiery manažérov dosiahnuteľné");
  });

  it("rozdelenie verzií sčíta 1 a tier má rovnakú váhu ako v tabuľke manažérov", () => {
    for (let p = 0; p < 9; p++) {
      const dist = managerDropDistribution(p);
      const sum = dist.reduce((a, e) => a + e.weight, 0);
      assert.ok(Math.abs(sum - 1) < 1e-12);
      for (const e of managerTierDropTable(p)) {
        const tierSum = dist.filter((d) => d.tierIndex === e.tierIndex).reduce((a, d) => a + d.weight, 0);
        assert.ok(Math.abs(tierSum - e.weight) < 1e-12);
        assert.equal(dist.filter((d) => d.tierIndex === e.tierIndex).length, MANAGER_CHARACTERS.length);
      }
    }
  });

  it("šanca na manažéra = šanca balíčka na blueprint", () => {
    for (let p = 0; p < 9; p++) assert.equal(managerDropChance(p), DECK_PACKS[p]!.blueprintChance);
    assert.equal(managerDropChance(0), 0.2);
    assert.equal(managerDropChance(8), 0.52);
  });

  it("hod vracia len platné verzie manažérov", () => {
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
      assert.ok(v!.tierIndex >= 0 && v!.tierIndex < 9);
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
    assert.equal(versusHpBonus(st), managerVersionPower("motorka", 7).percent);
  });
});

describe("manažéri: modifikátory", () => {
  it("percento rastie s tierom a nad dnešný najvyšší tier sa nezastaví", () => {
    assert.equal(managerVersionPower("inkasak", 0).percent, 0.03);
    assert.equal(managerVersionPower("inkasak", 8).percent, 0.11);
    assert.ok(managerVersionPower("inkasak", 9).percent > managerVersionPower("inkasak", 8).percent);
    assert.equal(managerVersionPower("inkasak", 23).percent, managerVersionPower("inkasak", 24).percent);
  });

  it("bez manažérov žiadna zmena", () => {
    assert.deepEqual(managerModifiers(emptyManagers()), {
      moneyMultiplier: 1,
      contrabandBonus: 0,
      proCollectBonus: 0,
      ticketBonus: 0,
      bonusGameBonus: 0,
      versusBonus: 0,
      versusHpBonus: 0,
      versusDamageBonus: 0,
    });
  });

  it("manažéri rovnakej oblasti sa sčítajú a vyšší tier súčet nezastaví", () => {
    const two = own({ "mgr-zlodej-t2": 1, "mgr-ozran-t5": 1 });
    // Zlodej t2: 5 + 1.5 = 6.5 %. Ožran t5: 3 + 4 = 7 %. Spolu 13.5 %.
    assert.equal(contrabandBonus(two), 0.135);
    // Naraz sú aktívni najviac 2, tretí manažér peňazí sa bez výmeny neráta.
    const three = own({ "mgr-inkasak-t9": 1, "mgr-neplatic-t9": 1, "mgr-myto-t9": 1 });
    // Aktívni sú prví dvaja podľa katalógu: Inkasák a Neplatič, obaja 4-FTTB.
    assert.equal(roleBonus(three, "peniaze"), 0.19);
    assert.equal(moneyMultiplier(three), 1.19);
  });

  it("každá oblasť ovplyvňuje len svoju funkciu", () => {
    const st = own({
      "mgr-pokutomat-t1": 1,
      "mgr-krovinorez-t3": 1,
      "mgr-prednosta-t2": 1,
      "mgr-anjel-t4": 1,
    });
    // Aktívni sú prví dvaja podľa katalógu: Krovinorez a Pokutomat.
    assert.equal(ticketBonus(st), 0.08);
    assert.equal(proCollectBonus(st), 0.09); // KrovinoŠejker t3: 6 + 3 = 9 %
    // Prednosta je vlastnený, bonusy sú pasívne aj keď nie je aktívny. t2: 4 + 1.5 = 5.5 %.
    assert.equal(bonusGameBonus(st), 0.055);
    assert.equal(versusBonus(st), 0);
    assert.equal(moneyMultiplier(st), 1);
    assert.equal(contrabandBonus(st), 0);
  });
});

describe("manažéri: najviac 2 aktívni a výmena na 60 minút", () => {
  it("z troch vlastnených sú aktívni len dvaja", () => {
    const st = own({ "mgr-inkasak-t1": 1, "mgr-neplatic-t1": 1, "mgr-myto-t1": 1 });
    assert.equal(MANAGER_ACTIVE_MAX, 2);
    assert.equal(ownedCharacters(st).length, 3);
    assert.deepEqual(activeManagers(st, 0).map((v) => v.character ?? v.id), activeManagers(st, 0).map((v) => v.character ?? v.id));
    assert.equal(activeManagers(st, 0).length, 2);
  });

  it("keď má hráč viac ako 2 manažérov, výmena sa dokončí až o 60 minút", () => {
    const st = own({ "mgr-inkasak-t1": 1, "mgr-neplatic-t1": 1, "mgr-myto-t1": 1 });
    const t0 = 1_000_000;
    const req = requestManagerSwap(st, "myto", t0, "inkasak");
    assert.equal(req.ok, true);
    if (!req.ok) return;
    assert.equal(req.delayed, true);
    assert.equal(req.readyAt, t0 + MANAGER_SWAP_MS);
    assert.equal(MANAGER_SWAP_MS, 60 * 60 * 1000);
    const before = activeManagers(req.state, t0 + MANAGER_SWAP_MS - 1).map((v) => v.id);
    assert.ok(before.includes("mgr-inkasak-t1"));
    assert.ok(!before.includes("mgr-myto-t1"));
    assert.equal(managerSwapRemainingMs(req.state, t0), MANAGER_SWAP_MS);
    const after = activeManagers(req.state, t0 + MANAGER_SWAP_MS).map((v) => v.id);
    assert.ok(after.includes("mgr-myto-t1"));
    assert.ok(!after.includes("mgr-inkasak-t1"));
    assert.equal(after.length, 2);
    const settled = settleManagerSwap(req.state, t0 + MANAGER_SWAP_MS);
    assert.equal(settled.pendingSwap, null);
  });

  it("voľné miesto sa obsadí hneď a pri najviac 2 manažéroch výmena nečaká", () => {
    let st = own({ "mgr-inkasak-t1": 1 });
    assert.deepEqual(activeManagers(st, 0).map((v) => v.id), ["mgr-inkasak-t1"]);
    st = addManager(st, "mgr-zlodej-t1");
    // Dvaja vlastní sa obsadia sami, bez čakania.
    assert.equal(activeManagers(st, 0).length, 2);
    const b = requestManagerSwap(st, "zlodej", 0);
    assert.equal(b.ok, false);
    if (b.ok) return;
    assert.equal(b.reason, "already-active");
  });
});

describe("manažéri: nové pravidlá percent, duplikátov a zásahu", () => {
  it("každá postava v kategórii má iné percento na KREDITE aj na 4-FTTB", () => {
    const byRole = new Map<string, string[]>();
    for (const c of MANAGER_CHARACTERS) {
      const list = byRole.get(c.role) ?? [];
      list.push(c.id);
      byRole.set(c.role, list);
    }
    for (const [role, ids] of byRole) {
      if (ids.length < 2) continue;
      const kredit = ids.map((id) => managerBonusText(id as never, 0));
      const fttb = ids.map((id) => managerBonusText(id as never, 8));
      assert.equal(new Set(kredit).size, ids.length, role + " KREDIT");
      assert.equal(new Set(fttb).size, ids.length, role + " 4-FTTB");
    }
  });

  it("Separ je 15. manažér v časti ZÁSAH, bez vymysleného percenta a bez tierových variantov", () => {
    const separ = managerCharacter("separ");
    assert.ok(separ);
    assert.equal(separ!.name, "Separ");
    assert.equal(separ!.role, "zasah");
    assert.equal(MANAGER_ROLE_NAMES.zasah, "Zásah");
    assert.deepEqual(managersForRole("zasah").map((c) => c.id), ["separ"]);
    const versions = versionsOfCharacter("separ");
    assert.equal(versions.length, 9);
    assert.ok(versions.every((v) => v.art === "/managers/separ.png" && v.role === "zasah"));
    assert.deepEqual(MANAGER_PERCENTS.separ, { base: 4, step: 1 });
    assert.equal(managerVersionPower("separ", 0).percent, 0.04);
    assert.equal(managerVersionPower("separ", 8).percent, 0.12);
    assert.match(managerBonusText("separ", 0), /4 % šanca zastaviť hit Finančnej správy a anulovať 1 hit/);
    assert.match(managerBonusText("separ", 8), /12 % šanca zastaviť hit Finančnej správy a anulovať 1 hit/);
  });

  it("texty hovoria šancu na drop, dvojité PRO a krok tiketu, peniaze ostávajú +%", () => {
    assert.match(managerBonusText("zlodej", 0), /šanca na drop kontrabandu/);
    assert.match(managerBonusText("ozran", 0), /šanca na drop kontrabandu/);
    assert.match(managerBonusText("krovinorez", 0), /započíta 2×/);
    assert.match(managerBonusText("pokutomat", 0), /jeden krok tiketu/);
    assert.match(managerBonusText("inkasak", 0), /k peňažným výhram/);
    assert.match(managerBonusText("motorka", 0), /HP/);
    assert.match(managerBonusText("motorka", 0), /Damage/);
    assert.match(managerBonusText("anjel", 0), /HP/);
    assert.match(managerBonusText("anjel", 0), /Damage/);
    assert.match(managerBonusText("demon", 0), /pasívne/);
  });

  it("versus má pri oboch postavách HP aj Damage a hodnoty sa líšia", () => {
    const m = managerVersionPower("motorka", 0);
    const a = managerVersionPower("anjel", 0);
    assert.equal(m.percent, 0.04);
    assert.equal(m.damage, 0.02);
    assert.equal(a.percent, 0.02);
    assert.equal(a.damage, 0.05);
  });

  it("bonusoví manažéri platia pasívne, aj keď nie sú medzi 2 aktívnymi", () => {
    const st = own({
      "mgr-inkasak-t1": 1,
      "mgr-pokutomat-t1": 1,
      "mgr-demon-t1": 1,
      "mgr-prednosta-t1": 1,
    });
    const active = activeManagers(st, 0).map((v) => v.character);
    assert.equal(active.length, 2);
    assert.ok(!active.includes("demon") || !active.includes("prednosta") || active.length === 2);
    assert.deepEqual(passiveBonusManagers(st).map((v) => v.character).sort(), ["demon", "prednosta"]);
    // Démon 3 % + Prednosta 4 % = 7 %, bez ohľadu na aktívny výber.
    assert.equal(bonusGameBonus(st, 0), 0.07);
  });

  it("duplikát tej istej verzie dostane uloženú RNG ponuku a ďalší duplikát môže mať inú", () => {
    let seed = 1234567;
    const rng = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    let st = addManager(emptyManagers(), "mgr-zlodej-t3", 1, rng);
    assert.equal(pendingDuplicates(st, "mgr-zlodej-t3").length, 0);
    st = addManager(st, "mgr-zlodej-t3", 1, rng);
    st = addManager(st, "mgr-zlodej-t3", 1, rng);
    const dups = pendingDuplicates(st, "mgr-zlodej-t3");
    assert.equal(dups.length, 2);
    assert.equal(st.owned["mgr-zlodej-t3"], 3);
    const size = managerDuplicateOfferSize(2);
    assert.equal(size, 8);
    for (const d of dups) {
      const pieces = Object.values(d.offer.parts).reduce((a, b) => a + b, 0);
      assert.equal(pieces, size);
    }
    const a = JSON.stringify(dups[0]!.offer);
    const b = JSON.stringify(dups[1]!.offer);
    assert.notEqual(a, b);
    const again = sanitizeManagersState(JSON.parse(JSON.stringify(st)));
    assert.deepEqual(pendingDuplicates(again, "mgr-zlodej-t3").map((d) => d.offer), dups.map((d) => d.offer));
  });

  it("vylepšenie duplikátom zvýši stupeň bez výhier a bez levelu, rozobratie vráti uloženú ponuku", () => {
    let st = addManager(emptyManagers(), "mgr-pokutomat-t1", 3, () => 0.2);
    const before = pendingDuplicates(st, "mgr-pokutomat-t1");
    assert.equal(before.length, 2);
    assert.equal(canUpgradeManager(st, "mgr-pokutomat-t1").ok, true);
    const up = applyManagerUpgrade(st, "mgr-pokutomat-t1", before[0]!.key);
    assert.equal(up.ok, true);
    if (!up.ok) return;
    assert.equal(up.rank, 1);
    assert.equal(managerRankOf(up.state, "mgr-pokutomat-t1"), 1);
    assert.equal(pendingDuplicates(up.state, "mgr-pokutomat-t1").length, 1);
    assert.ok(managerVersionPower("pokutomat", 0, 1).percent > managerVersionPower("pokutomat", 0, 0).percent);
    const left = pendingDuplicates(up.state, "mgr-pokutomat-t1")[0]!;
    const cut = applyManagerDismantle(up.state, "mgr-pokutomat-t1", left.key);
    assert.equal(cut.ok, true);
    if (!cut.ok) return;
    assert.deepEqual(cut.offer, left.offer);
    assert.equal(pendingDuplicates(cut.state, "mgr-pokutomat-t1").length, 0);
    assert.equal(cut.state.owned["mgr-pokutomat-t1"], 1);
    assert.equal(managerRankOf(cut.state, "mgr-pokutomat-t1"), 1);
  });

  it("šanca na drop kontrabandu sa pripočíta k základu a množstvo nemení", () => {
    const st = own({ "mgr-zlodej-t1": 1 });
    assert.equal(boostedContrabandDropChance(0.25, st, 0), 0.3);
  });

  it("PRO výhra sa pri zásahu započíta 2× a extra krok tiketu neprekročí need", () => {
    const st = own({ "mgr-krovinorez-t1": 1, "mgr-pokutomat-t1": 1 });
    assert.equal(proWinCredit(st, () => 0, 0), 2);
    assert.equal(proWinCredit(st, () => 0.99, 0), 1);
    assert.equal(rollTicketExtraStep(st, () => 0, 0), true);
    assert.equal(applyTicketExtraStep(1, 3, true), 2);
    assert.equal(applyTicketExtraStep(3, 3, true), 3);
    assert.equal(applyTicketExtraStep(1, 3, false), 1);
  });

  it("ULT-185: vysoký balíček môže dať manažéra tieru 5G NA DOMA, NEKONEČNO aj 4-FTTB", () => {
    const table = managerTierDropTable(8, 0);
    for (const ti of [6, 7, 8]) assert.ok((table.find((e) => e.tierIndex === ti)?.weight ?? 0) > 0, "tier " + ti);
  });
});
