/**
 * PARKIZMUS DECK — Fáza 1. Pure: žiadna sieť, žiadny Supabase.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BETS, MATH_NOTE, PAY_SYMBOLS, START_BALANCE } from "./symbols.ts";
import { createRng } from "./engine.ts";
import {
  BET_ANCHOR_LEVEL,
  BET_LADDER,
  DECK_PACKS,
  DECK_PARTS,
  DECK_STORAGE_KEY,
  DECK_SYMBOLS,
  DECK_TIERS,
  MAX_LEVEL,
  MAX_BET_NOW,
  PART_IDS,
  PAY_BANDS,
  SLOTS,
  SLOT_PAY_IDS,
  SLOT_SCALE,
  applyUnlockBlueprint,
  applyUpgrade,
  bandOfSlot,
  canUpgradeSymbol,
  deckBadgeCount,
  deckPower,
  deckTier,
  duplicateParts,
  emptyParts,
  evolutionStageForLevel,
  loadDeck,
  openPack,
  rollTicketPart,
  sanitizeDeckState,
  saveDeck,
  slotBadgeCount,
  starterDeck,
  swapSlotSymbol,
  symbolArt,
  symbolDef,
  symbolPower,
  symbolsForSlot,
  unlockCredits,
  upgradeCost,
  type DeckState,
  type SlotNo,
} from "./deck.ts";

const RICH = 1e9;
function full(state: DeckState) {
  assert.equal(state.equipped.length, 9);
  state.equipped.forEach((id, i) => {
    const d = symbolDef(id);
    assert.ok(d, "slot " + (i + 1) + " má symbol");
    assert.equal(d!.slot, i + 1);
    assert.ok(state.owned[id], "vybavený symbol je vlastnený");
  });
}

describe("9 slotov, vždy 9/9", () => {
  it("štart: 9 default symbolov KREDIT, level 1, sloty 1..9 podľa PAY_SYMBOLS", () => {
    const s = starterDeck();
    assert.deepEqual(s.equipped, ["rj45", "router", "hap", "roof", "arris", "case", "meter", "pdf", "dacia"]);
    for (const id of SLOT_PAY_IDS) {
      assert.ok(PAY_SYMBOLS.some((p) => p.id === id));
      assert.equal(s.owned[id]!.level, 1);
      assert.equal(symbolDef(id)!.tierIndex, 0);
    }
    full(s);
  });
  it("výmena: nedá sa vyprázdniť ani dať symbol z cudzieho slotu", () => {
    let s = starterDeck();
    assert.equal(swapSlotSymbol(s, 1, "").ok, false);
    assert.equal(swapSlotSymbol(s, 1, "router").ok, false);
    assert.equal(swapSlotSymbol(s, 0 as SlotNo, "rj45").ok, false);
    assert.equal(swapSlotSymbol(s, 1, "rj45-t2").ok, false, "nevlastnený");
    const u = applyUnlockBlueprint(s, "rj45-t2", RICH);
    assert.ok(u.ok);
    s = u.state;
    assert.equal(swapSlotSymbol(s, 2, "rj45-t2").ok, false, "cudzí slot");
    const w = swapSlotSymbol(s, 1, "rj45-t2");
    assert.ok(w.ok);
    assert.equal(w.state.equipped[0], "rj45-t2");
    full(w.state);
    const back = swapSlotSymbol(w.state, 1, "rj45");
    assert.ok(back.ok);
    full(back.state);
  });
  it("každý slot má aspoň Tier 1 a Tier 2 (SLOBODA) kartu", () => {
    for (const slot of SLOTS) {
      const defs = symbolsForSlot(slot);
      assert.deepEqual(defs.map((d) => d.tierIndex), [0, 1]);
      assert.ok(defs[1]!.basePower > defs[0]!.basePower);
      assert.ok(defs[1]!.powerStep >= defs[0]!.powerStep);
      assert.ok(defs[1]!.basePayMult > defs[0]!.basePayMult);
      assert.ok(defs[1]!.payStep > defs[0]!.payStep);
      assert.ok(symbolPower(defs[1]!, 1) > 0);
    }
  });
  it("RJ45 má najmenšie kroky, PDF najväčšie", () => {
    const steps = SLOTS.map((s) => symbolDef(SLOT_PAY_IDS[s - 1]!)!.powerStep);
    assert.equal(Math.min(...steps), symbolDef("rj45")!.powerStep);
    assert.equal(Math.max(...steps), symbolDef("pdf")!.powerStep);
    assert.equal(SLOT_SCALE[1], 1);
    assert.ok(SLOT_SCALE[8] > SLOT_SCALE[9] && SLOT_SCALE[9] > SLOT_SCALE[6]);
  });
});

describe("dieliky a token", () => {
  it("6 dielikov s obrázkami", () => {
    assert.deepEqual([...PART_IDS], ["cip", "gastrace", "paas", "pokuta", "zlaty_rj45", "pervitin"]);
    for (const id of PART_IDS) assert.match(DECK_PARTS[id].src, /^\/deck\/part-.+\.webp$/);
  });
  it("rollTicketPart dropne všetkých 6 s klesajúcou váhou", () => {
    const rng = createRng(77);
    const n = emptyParts();
    for (let i = 0; i < 100_000; i++) n[rollTicketPart(rng)] += 1;
    for (const id of PART_IDS) assert.ok(n[id] > 0, id);
    for (let i = 1; i < PART_IDS.length; i++) {
      assert.ok(DECK_PARTS[PART_IDS[i - 1]!].ticketWeight > DECK_PARTS[PART_IDS[i]!].ticketWeight);
    }
    assert.ok(n.cip > n.gastrace && n.gastrace > n.paas && n.paas > n.pokuta && n.pokuta > n.zlaty_rj45 && n.zlaty_rj45 > n.pervitin);
    assert.equal(rollTicketPart(() => 0), "cip");
    assert.equal(rollTicketPart(() => 0.9999999), "pervitin");
  });
});

describe("3 výplatné pásma", () => {
  it("každé pásmo má presne 3 rôzne dieliky a líši sa od ostatných aspoň 1 dielikom", () => {
    assert.equal(PAY_BANDS.length, 3);
    assert.deepEqual(PAY_BANDS.map((b) => [...b.parts]), [
      ["cip", "gastrace", "paas"],
      ["gastrace", "paas", "pokuta"],
      ["cip", "zlaty_rj45", "pervitin"],
    ]);
    for (const b of PAY_BANDS) {
      assert.equal(new Set(b.parts).size, 3);
      for (const o of PAY_BANDS) if (o !== b) assert.ok(b.parts.some((p) => !o.parts.includes(p)), "pásmo " + b.id + " vs " + o.id);
    }
    const all = new Set(PAY_BANDS.flatMap((b) => b.parts));
    assert.equal(all.size, 6);
    assert.deepEqual(SLOTS.map((s) => bandOfSlot(s).id), [1, 1, 1, 2, 2, 2, 3, 3, 3]);
  });
});

describe("tiery a stávka", () => {
  it("9 tierov, 4-FTTB je 9.", () => {
    assert.deepEqual(DECK_TIERS.map((t) => t.name), ["KREDIT", "SLOBODA", "SMART", "4KA TV", "OPTIKA", "DUO", "5G NA DOMA", "NEKONEČNO", "4-FTTB"]);
    for (let i = 1; i < DECK_TIERS.length; i++) assert.ok(DECK_TIERS[i]!.minPower > DECK_TIERS[i - 1]!.minPower);
    assert.equal(DECK_PACKS.length, 9);
  });
  it("stávka: štart 1 €, dnešná max stávka = úroveň 5/10", () => {
    assert.equal(MAX_BET_NOW, 1000);
    assert.equal(BET_LADDER.length, 10);
    assert.equal(BET_LADDER[0], 1);
    assert.equal(BET_LADDER[BET_ANCHOR_LEVEL - 1], Math.max(...BETS));
    for (let i = 1; i < BET_LADDER.length; i++) assert.ok(BET_LADDER[i]! > BET_LADDER[i - 1]!);
    for (const b of BET_LADDER.slice(0, 5)) assert.ok((BETS as readonly number[]).includes(b));
    assert.equal(DECK_TIERS[0]!.bet, 1);
    assert.equal(DECK_TIERS[4]!.bet, 1000);
  });
  it("evolučné štádiá: Lv 1–4 I, 5–8 II, 9–10 III", () => {
    assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(evolutionStageForLevel), [1, 1, 1, 1, 2, 2, 2, 2, 3, 3]);
    assert.equal(evolutionStageForLevel(0), 1);
    assert.equal(evolutionStageForLevel(99), 3);
    const d = symbolDef("pdf")!;
    assert.equal(symbolArt(d, 9), d.src);
    const staged = { ...d, stageSrcs: ["/a.webp", "/b.webp", "/c.webp"] as const };
    assert.deepEqual([1, 5, 10].map((l) => symbolArt(staged, l)), ["/a.webp", "/b.webp", "/c.webp"]);
  });
});

describe("upgrade", () => {
  it("cena: 3 dieliky z pásma slotu + kredit", () => {
    const c = upgradeCost(symbolDef("rj45")!, 1);
    assert.deepEqual(c.parts, { cip: 2, gastrace: 1, paas: 1, pokuta: 0, zlaty_rj45: 0, pervitin: 0 });
    assert.equal(c.credits, 40);
    const p = upgradeCost(symbolDef("pdf")!, 1);
    assert.deepEqual(Object.entries(p.parts).filter(([, n]) => n > 0).map(([k]) => k).sort(), ["cip", "pervitin", "zlaty_rj45"]);
    assert.ok(p.credits > c.credits);
    assert.ok(upgradeCost(symbolDef("rj45")!, 5).credits > c.credits);
    assert.ok(upgradeCost(symbolDef("rj45-t2")!, 1).parts.cip > c.parts.cip);
  });
  it("odpočíta dieliky, zdvihne level, silu a tier", () => {
    const s = starterDeck();
    const p0 = deckPower(s);
    assert.equal(canUpgradeSymbol(s, "rj45", 10), false, "málo kreditu");
    assert.equal(applyUpgrade(s, "rj45", 10).ok, false);
    assert.ok(canUpgradeSymbol(s, "rj45", 40));
    const r = applyUpgrade(s, "rj45", 40);
    assert.ok(r.ok);
    assert.equal(r.creditCost, 40);
    assert.equal(r.level, 2);
    assert.equal(r.state.parts.cip, s.parts.cip - 2);
    assert.equal(r.state.parts.gastrace, s.parts.gastrace - 1);
    assert.equal(r.state.parts.paas, s.parts.paas - 1);
    assert.equal(s.owned.rj45!.level, 1, "vstup sa nemutuje");
    assert.equal(deckPower(r.state), p0 + symbolDef("rj45")!.powerStep);
    full(r.state);
    // chýbajúce dieliky
    const broke = { ...s, parts: emptyParts() };
    assert.equal(applyUpgrade(broke, "rj45", RICH).ok, false);
    // max level
    const maxed = { ...s, owned: { ...s.owned, rj45: { level: MAX_LEVEL } } };
    assert.equal(applyUpgrade({ ...maxed, parts: { cip: 999, gastrace: 999, paas: 999, pokuta: 999, zlaty_rj45: 999, pervitin: 999 } }, "rj45", RICH).ok, false);
  });
  it("tier rastie so silou zostavy", () => {
    let s: DeckState = { ...starterDeck(), parts: { cip: 1e5, gastrace: 1e5, paas: 1e5, pokuta: 1e5, zlaty_rj45: 1e5, pervitin: 1e5 } };
    const t0 = deckTier(s);
    assert.equal(t0.tier.name, "KREDIT");
    assert.equal(t0.nextAt, 400);
    assert.ok(t0.fill > 0 && t0.fill < 100);
    for (const id of SLOT_PAY_IDS) {
      while (s.owned[id]!.level < MAX_LEVEL) {
        const r = applyUpgrade(s, id, RICH);
        assert.ok(r.ok);
        s = r.state;
      }
    }
    const t1 = deckTier(s);
    assert.ok(t1.power > t0.power);
    assert.ok(t1.tier.index >= 2, "plné T1 karty = aspoň SMART, dostal " + t1.tier.name);
    assert.ok(DECK_TIERS.at(-1)!.minPower > 0);
  });
});

describe("blueprinty", () => {
  it("odomknutie stojí kredit, duplicita sa mení na dieliky pásma", () => {
    const s = starterDeck();
    const def = symbolDef("rj45-t2")!;
    assert.equal(applyUnlockBlueprint(s, "rj45-t2", unlockCredits(def) - 1).ok, false);
    const u = applyUnlockBlueprint(s, "rj45-t2", RICH);
    assert.ok(u.ok);
    assert.equal(u.creditCost, unlockCredits(def));
    assert.equal(u.converted, null);
    assert.equal(u.state.owned["rj45-t2"]!.level, 1);
    assert.equal(u.state.blueprints["rj45-t2"], undefined);
    assert.equal(applyUnlockBlueprint(u.state, "rj45-t2", RICH).ok, false, "už nemá blueprint");
    const dup = { ...u.state, blueprints: { "rj45-t2": 1 } };
    const d = applyUnlockBlueprint(dup, "rj45-t2", 0);
    assert.ok(d.ok);
    assert.equal(d.creditCost, 0);
    assert.deepEqual(d.converted, duplicateParts(def));
    assert.equal(d.state.parts.cip, dup.parts.cip + 6);
    assert.equal(d.state.parts.gastrace, dup.parts.gastrace + 4);
    assert.equal(d.state.parts.paas, dup.parts.paas + 2);
  });
  it("badge slotu ráta upgrade, blueprint aj silnejšiu kartu na výmenu", () => {
    const s = starterDeck();
    assert.equal(slotBadgeCount(s, 1, 0), 0);
    assert.equal(slotBadgeCount(s, 1, RICH), 2, "upgrade RJ45 + blueprint RJ45 SLOBODA");
    const u = applyUnlockBlueprint(s, "rj45-t2", RICH);
    assert.ok(u.ok);
    assert.ok(slotBadgeCount(u.state, 1, 0) >= 1, "silnejšia karta čaká na výmenu");
    assert.ok(deckBadgeCount(s, RICH) >= 2);
  });
  it("balíček stojí Jebalgin 400 a dáva dieliky", () => {
    const s = starterDeck();
    const r = openPack(s, "pack-kredit", createRng(5));
    assert.ok(r.ok);
    assert.equal(r.state.tokens, s.tokens - 1);
    const got = PART_IDS.reduce((a, id) => a + r.loot.parts[id], 0);
    assert.equal(got, 4);
    assert.equal(openPack(s, "pack-fttb4", createRng(5)).ok, false, "nad tierom");
    assert.equal(openPack({ ...s, tokens: 0 }, "pack-kredit", createRng(5)).ok, false);
  });
});

describe("uloženie", () => {
  it("sanitizeDeckState opraví poškodené a prázdne uloženia", () => {
    for (const raw of [null, undefined, 5, "x", [], {}, { v: 2 }]) {
      const s = sanitizeDeckState(raw);
      full(s);
      assert.deepEqual(s, starterDeck());
    }
    const bad = sanitizeDeckState({
      v: 1,
      tokens: -5,
      parts: { cip: "9", gastrace: 3.7, paas: NaN, bogus: 99 },
      owned: { rj45: { level: 99 }, nope: { level: 3 }, "pdf-t2": { level: -1 } },
      equipped: ["router", null, "hap", "nope", "arris", "case", "meter", "pdf-t2"],
      blueprints: { "rj45-t2": 2, fake: 3, "hap-t2": -1 },
    });
    full(bad);
    assert.equal(bad.tokens, 0);
    assert.deepEqual(bad.parts, { cip: 0, gastrace: 3, paas: 0, pokuta: 0, zlaty_rj45: 0, pervitin: 0 });
    assert.equal(bad.owned.rj45!.level, 10);
    assert.equal(bad.owned["pdf-t2"]!.level, 1);
    assert.equal(bad.owned.nope, undefined);
    assert.deepEqual(bad.equipped, ["rj45", "router", "hap", "roof", "arris", "case", "meter", "pdf-t2", "dacia"]);
    assert.deepEqual(bad.blueprints, { "rj45-t2": 2 });
  });
  it("localStorage round-trip pod kľúčom parkizmus.deck.v1", () => {
    const mem = new Map<string, string>();
    const st = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    assert.deepEqual(loadDeck(st), starterDeck());
    const r = applyUpgrade(starterDeck(), "router", RICH);
    assert.ok(r.ok);
    saveDeck(r.state, st);
    assert.equal(DECK_STORAGE_KEY, "parkizmus.deck.v1");
    assert.ok(mem.has("parkizmus.deck.v1"));
    assert.deepEqual(loadDeck(st), r.state);
    mem.set(DECK_STORAGE_KEY, "{not json");
    assert.deepEqual(loadDeck(st), starterDeck());
  });
});

describe("klasický automat sa nemení", () => {
  it("výplaty, stávky a matematika ostávajú", () => {
    assert.deepEqual(PAY_SYMBOLS.map((p) => [p.id, ...p.pays, p.weight]), [
      ["rj45", 0.25, 0.75, 2, 14.8],
      ["router", 0.4, 0.9, 4, 13.7],
      ["hap", 0.5, 1, 5, 12.7],
      ["roof", 0.8, 1.2, 8, 11.8],
      ["arris", 1, 1.5, 10, 10.9],
      ["case", 1.5, 2, 12, 10.1],
      ["dacia", 2, 5, 15, 9.3],
      ["meter", 2.5, 10, 25, 8.6],
      ["pdf", 10, 25, 50, 8],
    ]);
    assert.equal(BETS.length, 23);
    assert.equal(BETS[0], 0.2);
    assert.equal(START_BALANCE, 5000);
    assert.equal(MATH_NOTE.rtp, 1.26);
    assert.ok(DECK_SYMBOLS.every((d) => d.src === PAY_SYMBOLS.find((p) => p.id === d.payId)!.src));
  });
});
