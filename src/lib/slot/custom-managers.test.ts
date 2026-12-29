import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import * as C from "./custom-managers.ts";
import * as M from "./managers.ts";
import * as L from "./custom-managers-live.ts";
import { MANAGER_ROLES, MANAGER_TIERS } from "../../components/slot/managers/catalog.ts";
import { DECK_PARTS, PART_IDS, TOKEN, TOKEN_PUNISH_VALUE, emptyParts, partPunishValue } from "./deck.ts";
import type { PickTile } from "./pick-bonus.ts";
import * as Live from "./manager-live.ts";

const mem = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) } });
const ID = "cmtest000001";
const def = (o: Partial<C.CustomManager> = {}) => C.sanitizeCustom({ ...C.blankManager(), id: ID, name: "Test", status: "on", art: { card: "a", portrait: "b", face: "c" }, ...o })!;
const use = (...defs: C.CustomManager[]) => { const l = defs.map((d) => ({ def: d, src: { card: "card", portrait: "portrait", face: "face", t2: "t2" } })); M.attachCustomManagers(l); C.setCustomRegistry(l); };
const own = (tier = 1, rank = 0) => { const v = `mgr-${ID}-t${tier}`; M.saveManagers(M.sanitizeManagersState({ v: 1, owned: { [v]: 1 }, active: [ID], ranks: { [v]: rank } })); };
afterEach(() => { use(); mem.clear(); L.bindCustomDuel(() => false); });

describe("vlastní manažéri", () => {
  it("konštanty sedia s hrou", () => {
    assert.deepEqual(C.TIERS, MANAGER_TIERS.map(({ name, color, ink }) => ({ name, color, ink })));
    for (const [k, r] of Object.entries(C.ROLES)) { const g = MANAGER_ROLES.find((x) => x.id === (k === "pro_zber" ? "pro" : k))!; assert.equal(r.label, g.label); assert.equal(r.color, g.color); }
    assert.equal(C.CURRENCIES.predpis.src, TOKEN.src);
    assert.ok(Math.abs(C.CURRENCIES.predpis.value - TOKEN_PUNISH_VALUE) < 0.5);
    for (const id of PART_IDS) { assert.equal(C.CURRENCIES[id].src, DECK_PARTS[id].src); assert.equal(C.CURRENCIES[id].name, DECK_PARTS[id].name); assert.ok(Math.abs(C.CURRENCIES[id].value - partPunishValue(id)) < 1e-9); }
  });
  it("limity a krivka", () => {
    const d = def({ base: 80, cap: 99, step: 10, maxUses: 9 });
    assert.equal(d.base, 50); assert.equal(d.maxUses, 3); assert.equal(C.customPercent(d, 8, 4), 50);
    assert.equal(C.customPercent({ base: 6, step: 1.5, cap: 30 }, 8), 18);
    assert.equal(C.customPercent({ base: 6, step: 1.5, cap: 30 }, 8, 4), 30);
    assert.equal(C.sanitizeCustom({ ...d, template: "x" }), null);
    assert.equal(C.sanitizeCustom({ ...d, id: "magda" }), null);
    assert.deepEqual(C.customVersus(d, 8, 4), { hp: 0, dmg: 0 });
    assert.ok(C.awaitingDesign({ ...d, status: "draft", art: {} }));
  });
  it("RTP Kontroly", () => {
    assert.ok(Math.abs(C.kontrolaEv(0, 1).x - 3.0545) < 0.001);
    assert.ok(C.kontrolaEv(0.5, 2).x > C.kontrolaEv(0.5, 1).x);
    assert.equal(C.customImpact(def({ template: "tiket" }), 10).rtp, null);
  });
  it("pripojenie nemení vstavaných a vlastníctvo prežije vypnutie", () => {
    const before = M.MANAGER_VERSIONS.map((v) => v.id);
    use(def({ template: "peniaze" }));
    assert.equal(M.MANAGER_VERSIONS.length, before.length + 9);
    assert.ok(M.managerDropDistribution(0).some((e) => e.id === `mgr-${ID}-t1`));
    assert.equal(C.customArt(ID, 1), "t2"); assert.equal(C.customArt(ID, 0, "portrait"), "portrait");
    own(5, 2);
    assert.equal(M.moneyMultiplier(M.loadManagers()), 1);
    assert.ok(L.customMoneyBonus() > 0);
    assert.ok(Live.liveMoneyMultiplier() > 1);
    assert.equal(Live.liveRoleCharacter("peniaze"), ID);
    use();
    assert.deepEqual(M.MANAGER_VERSIONS.map((v) => v.id), before);
    M.saveManagers(M.addManager(M.loadManagers(), before[0]!));
    assert.equal(L.customMoneyBonus(), 0);
    use(def());
    assert.equal(M.loadManagers().owned[`mgr-${ID}-t5`], 1);
    assert.equal(M.loadManagers().ranks[`mgr-${ID}-t5`], 2);
  });
  it("efekty", () => {
    const hit = () => 0;
    use(def({ maxUses: 2, currency: "paas", amount: 2 })); own();
    const tiles: PickTile[] = [0, 1, 2].map((id) => ({ id, kind: "odtah", payX: 0, title: "", note: "", zone: "" })), tows = tiles;
    L.startCustomPick(true, tiles);
    assert.ok(L.rollCustomRescue(tows[0]!, hit)?.tile.cmSaved);
    assert.ok(L.rollCustomRescue(tows[1]!, hit));
    assert.equal(L.rollCustomRescue(tows[2]!, hit), null);
    const d = { parts: emptyParts(), tokens: 0 };
    assert.equal(L.withCustomPickDrop(d).parts.paas, 4);
    assert.equal(L.withCustomPickDrop(d), d);
    L.startCustomPick(false, tiles);
    assert.equal(L.rollCustomRescue(tows[0]!, hit), null);

    use(def({ template: "spektrum" }));
    const s = L.customSpectrum(0, hit);
    assert.equal(s.rescue(), true); assert.equal(s.rescue(), false);
    assert.equal(L.customSpectrumFired("a", "b"), "TEST");
    use(def({ template: "zasah", maxUses: 1 }));
    const r = Math.random; Math.random = hit;
    try {
      assert.equal(L.customZasah(0, true)!(), true);
      assert.equal(L.customZasahFired(), ID);
      assert.equal(L.customZasah(0, false)!(), false);
    } finally { Math.random = r; }
    use(def({ template: "tiket", versus: true, vsHp: 4 }));
    assert.equal(L.customRoll("tiket", hit), true);
    assert.equal(Live.liveVersusHpMultiplier(), 1.04);
    use(def({ template: "kontraband" }));
    L.bindCustomDuel(() => true);
    assert.equal(L.customContraband(), 0);
  });
});
