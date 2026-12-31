/**
 * PARKIZMUS DECK — Fáza 1. Pure: žiadna sieť, žiadny Supabase.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BETS, MATH_NOTE, PAY_SYMBOLS, START_BALANCE, type PayId } from "./symbols.ts";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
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
  bagEntries,
  bandOfSlot,
  canUpgradeSymbol,
  deckBadgeCount,
  deckPower,
  deckTier,
  duplicateParts,
  emptyParts,
  evolutionStageForLevel,
  DRIVE_SYMBOLS,
  MAX_SYMBOL_TIER,
  driveSymbolSrc,
  loadDeck,
  openPack,
  openRandomRxPack,
  CONTRABAND_PART_COST,
  CONTRABAND_TRADE_PP_PER_PREDPIS,
  CONTRABAND_TRADE_RTP,
  RX_RANDOM_PRICE,
  MEDICINE_LADDER,
  TOKEN,
  formatPredpis,
  quoteMixedContrabandTrade,
  sellPartForPredpis,
  sellMixedContrabandForPredpis,
  packRevealItems,
  packBlueprintPool,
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
/** Testovacia výbava: suroviny len vo fixtures testov, nikdy v produkčnom štarte. */
const KIT_PARTS = { cip: 8, gastrace: 6, paas: 4, pokuta: 3, zlaty_rj45: 2, pervitin: 1 } as const;
function kit(extra: Partial<DeckState> = {}): DeckState {
  return { ...starterDeck(), tokens: 3, parts: { ...KIT_PARTS }, blueprints: { "rj45-t2": 1 }, ...extra };
}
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
    assert.deepEqual(s.parts, { cip: 0, gastrace: 0, paas: 0, pokuta: 0, zlaty_rj45: 0, pervitin: 0 }, "nové uloženie: 0 dielikov");
    assert.equal(s.tokens, 0, "nové uloženie: 0 Jebalgin 400");
    assert.deepEqual(s.blueprints, {}, "nové uloženie: 0 blueprintov");
    assert.equal(Object.keys(s.owned).length, 9);
    for (const id of SLOT_PAY_IDS) {
      assert.ok(PAY_SYMBOLS.some((p) => p.id === id));
      assert.equal(s.owned[id]!.level, 1);
      assert.equal(symbolDef(id)!.tierIndex, 0);
    }
    full(s);
  });
  it("výmena: nedá sa vyprázdniť ani dať symbol z cudzieho slotu", () => {
    let s = kit();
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
      assert.deepEqual(defs.slice(0, 2).map((d) => d.tierIndex), [0, 1]);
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
    assert.equal(BET_LADDER[BET_ANCHOR_LEVEL - 1], 1000);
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
    const s = kit();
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
    assert.equal(deckPower(r.state), p0 + symbolPower(symbolDef("rj45")!, 2) - symbolPower(symbolDef("rj45")!, 1));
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
    assert.equal(t0.nextAt, 15339); // ULT-217: SLOBODA od 15339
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
    // ULT-217: KREDIT karty BASE Lv 10 (11115) ostanú v KREDIT; SLOBODA začína až od 15339.
    assert.equal(t1.tier.index, 0, "plné KREDIT karty BASE Lv 10 = KREDIT, dostal " + t1.tier.name);
    assert.ok(DECK_TIERS.at(-1)!.minPower > 0);
  });
});

describe("blueprinty", () => {
  it("odomknutie stojí kredit, duplicita sa mení na dieliky pásma", () => {
    const s = kit();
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
    const s = kit();
    assert.equal(slotBadgeCount(s, 1, 0), 0);
    assert.equal(slotBadgeCount(s, 1, RICH), 2, "upgrade RJ45 + blueprint RJ45 SLOBODA");
    const u = applyUnlockBlueprint(s, "rj45-t2", RICH);
    assert.ok(u.ok);
    assert.ok(slotBadgeCount(u.state, 1, 0) >= 1, "silnejšia karta čaká na výmenu");
    assert.ok(deckBadgeCount(s, RICH) >= 2);
  });
  it("balíček stojí Jebalgin 400 a dáva dieliky", () => {
    const s = kit();
    const r = openPack(s, "pack-kredit", createRng(5));
    assert.ok(r.ok);
    assert.equal(r.state.tokens, s.tokens - DECK_PACKS[0]!.price);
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
    const r = applyUpgrade(kit(), "router", RICH);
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
    assert.equal(BETS.length, 27);
    assert.deepEqual(BETS.slice(23), [2000, 4000, 8000, 16000]);
    assert.equal(BETS[0], 0.2);
    assert.equal(START_BALANCE, 5000);
    assert.equal(MATH_NOTE.rtp, 1.26);
    // 9 KREDIT štartovacích kariet ostáva s pôvodným artom automatu
    const kredit = DECK_SYMBOLS.filter((d) => d.tierIndex === 0);
    assert.equal(kredit.length, 9);
    assert.ok(kredit.every((d) => d.src === PAY_SYMBOLS.find((p) => p.id === d.payId)!.src));
  });
});

describe("16 symbolov z Google Drive", () => {
  const EXPECTED: readonly [string, SlotNo, number, string][] = [
    ["rozstrapeny-rj45", 1, 1, "rj45-t2"],
    ["sc-patchcord", 1, 3, "rj45-sc-patchcord"],
    ["sfp-modul", 2, 2, "router-sfp-modul"],
    ["hlavny-uzaver-tabula", 3, 1, "hap-t2"],
    ["securoserv", 3, 3, "hap-securoserv"],
    ["pozostalost-komoda", 4, 2, "roof-pozostalost-komoda"],
    ["mcdonalds-bag", 5, 1, "arris-t2"],
    ["heny-kuracie", 5, 2, "arris-heny-kuracie"],
    ["santa-wolt", 5, 4, "arris-santa-wolt"],
    ["izopropyl-nicolaus", 6, 1, "case-t2"],
    ["santa-mikulas", 6, 3, "case-santa-mikulas"],
    ["zvaracka-fx39", 7, 3, "meter-zvaracka-fx39"],
    ["excel", 8, 2, "pdf-excel"],
    ["doktor-magneto", 8, 5, "pdf-doktor-magneto"],
    ["felicia-slimak", 9, 1, "dacia-t2"],
    ["lambo-777", 9, 4, "dacia-lambo-777"],
  ];

  it("všetkých 16: presný slot, tier, ID, slovenský názov a súbor na disku", () => {
    assert.equal(DRIVE_SYMBOLS.length, 16 + 6 + 9 + 2 + 4 + 4 + 4 + 1 + 1 + 1 + 1 + 1);
    assert.deepEqual(DRIVE_SYMBOLS.slice(0, 16).map((d) => [d.slug, d.slot, d.tierIndex, d.id]), EXPECTED.map((e) => [...e]));
    const ids = new Set<string>();
    for (const [slug, slot, tier, id] of EXPECTED) {
      const d = symbolDef(id);
      assert.ok(d, id);
      assert.equal(d!.slot, slot, slug);
      assert.equal(d!.payId, SLOT_PAY_IDS[slot - 1]);
      assert.equal(d!.tierIndex, tier, slug);
      assert.equal(d!.name, DRIVE_SYMBOLS.find((x) => x.slug === slug)!.name);
      const expectedSrc = slug === "santa-wolt" ? "/deck/symbols/santa-wolt.webp?v=20261225w" : slug === "sc-patchcord" ? "/deck/symbols/sc-patchcord.webp?v=20261226zh" : "/deck/symbols/" + slug + ".webp";
      assert.equal(d!.src, expectedSrc);
      assert.equal(d!.src, driveSymbolSrc(slug));
      const file = new URL("../../../public" + d!.src.split("?")[0], import.meta.url);
      assert.ok(existsSync(file), "chýba súbor " + d!.src);
      assert.equal(readFileSync(file).subarray(8, 12).toString("ascii"), "WEBP", slug + " je WebP");
      assert.ok(!ids.has(id));
      ids.add(id);
    }
    assert.equal(new Set(DECK_SYMBOLS.map((d) => d.id)).size, DECK_SYMBOLS.length, "ID sú unikátne");
    assert.equal(DECK_SYMBOLS.length, 9 + 9 + 11 + 2 + 9 + 2 + 4 + 4 + 4 + 1 + 1 + 1 + 1 + 1, "9 KREDIT + 9 SLOBODA + 11 vyšších + 2 nové SMART + 9 nových 16. 12. + 2 nové 17. 12. + 4 nové 5G NA DOMA + Khokooo + Myšička varila babičku + Ice Scream + Kýbel prekurzorov + Paincakes");
    assert.equal(MAX_SYMBOL_TIER, 6, "najvyšší tier s kartami je 5G NA DOMA");
  });

  it("SLOBODA náhrady si nechali ID, ostatné vzorové SLOBODA karty ostali", () => {
    assert.equal(symbolDef("rj45-t2")!.src, "/deck/symbols/rozstrapeny-rj45.webp");
    assert.equal(symbolDef("hap-t2")!.name, "Tabuľa HLAVNÝ UZÁVER PLYNU");
    assert.equal(symbolDef("arris-t2")!.name, "McKokot");
    assert.equal(symbolDef("case-t2")!.name, "Izopropyl alkohol Nicolaus 4+");
    assert.equal(symbolDef("dacia-t2")!.name, "Škoda Felicia so slimákom");
    // štyri bývalé vzorové SLOBODA karty majú vlastný nový art a dodnes držia staré ID
    for (const [id, slug] of [["router-t2", "malobolo-gold"], ["roof-t2", "c4"], ["meter-t2", "fejkita"], ["pdf-t2", "clubcard"]] as const) {
      const d = symbolDef(id)!;
      assert.equal(d.tierIndex, 1);
      assert.equal(d.src, "/deck/symbols/" + slug + ".webp");
      assert.notEqual(d.src, PAY_SYMBOLS.find((p) => p.id === d.payId)!.src);
    }
  });

  it("6 nových symbolov: presný slot, tier, názov a súbor (WebP 512×512 s priehľadným pozadím)", () => {
    const NEW: readonly [string, string, SlotNo, number, string][] = [
      ["malobolo-gold", "router-t2", 2, 1, "MáloBolo Gold"],
      ["c4", "roof-t2", 4, 1, "C4 (7355608)"],
      ["fejkita", "meter-t2", 7, 1, "FEJKITA (aku kávovar)"],
      ["clubcard", "pdf-t2", 8, 1, "Clubcard Grocery Battle Pass"],
      ["9mm-pro", "hap-9mm-pro", 3, 2, "9mm PRO"],
      ["motorak-812", "dacia-motorak-812", 9, 2, "Motorák 812"],
    ];
    for (const [slug, id, slot, tier, name] of NEW) {
      const d = symbolDef(id)!;
      assert.ok(d, id);
      assert.deepEqual([d.slot, d.tierIndex, d.name, d.src], [slot, tier, name, "/deck/symbols/" + slug + ".webp"]);
      const buf = readFileSync(new URL("../../../public" + d.src, import.meta.url));
      assert.equal(buf.subarray(8, 12).toString("ascii"), "WEBP");
      assert.equal(buf.subarray(12, 16).toString("ascii"), "VP8X", slug + " nesie alfa kanál");
      assert.equal(buf.readUIntLE(24, 3) + 1, 512);
      assert.equal(buf.readUIntLE(27, 3) + 1, 512);
      assert.ok((buf[20]! & 0x10) !== 0, slug + " má príznak alfa");
    }
    assert.deepEqual(symbolsForSlot(3).map((d) => d.id), ["hap", "hap-t2", "hap-9mm-pro", "hap-securoserv", "hap-ftthaf-3", "hap-firewall-intense"]);
    assert.deepEqual(symbolsForSlot(9).map((d) => d.id), ["dacia", "dacia-t2", "dacia-motorak-812", "dacia-continental-surprise", "dacia-lambo-777", "dacia-titanic", "dacia-paincakes"]);
  });

  it("ŽIADEN dizajn sa neopakuje: každá karta (aj štádiá) má unikátny art, súbor existuje a nie je to byte-kópia iného", () => {
    const seen = new Map<string, string>();
    const hashes = new Map<string, string>();
    for (const d of DECK_SYMBOLS) {
      const arts = [d.src, ...(d.stageSrcs ?? [])];
      for (const art of arts) {
        const path = art.split("?")[0]!;
        const key = path.toLowerCase();
        assert.ok(!seen.has(key), d.id + " opakuje art karty " + seen.get(key) + " (" + path + ")");
        seen.set(key, d.id);
        const file = new URL("../../../public" + path, import.meta.url);
        assert.ok(existsSync(file), d.id + ": chýba súbor " + path);
        const h = createHash("sha256").update(readFileSync(file)).digest("hex");
        assert.ok(!hashes.has(h), d.id + " má obsah súboru zhodný s " + hashes.get(h));
        hashes.set(h, d.id);
      }
    }
    assert.equal(seen.size, DECK_SYMBOLS.length);
  });

  it("staré uloženie Fázy 1 so štartovacím blueprintom rj45-t2 ostáva 100 % kompatibilné", () => {
    const legacy = {
      v: 1,
      tokens: 2,
      parts: { cip: 5, gastrace: 4, paas: 3, pokuta: 2, zlaty_rj45: 1, pervitin: 0 },
      owned: { rj45: { level: 3 }, router: { level: 1 }, hap: { level: 1 }, roof: { level: 2 }, arris: { level: 1 }, case: { level: 1 }, meter: { level: 1 }, pdf: { level: 1 }, dacia: { level: 1 }, "rj45-t2": { level: 4 }, "hap-t2": { level: 2 } },
      equipped: ["rj45-t2", "router", "hap-t2", "roof", "arris", "case", "meter", "pdf", "dacia"],
      blueprints: { "rj45-t2": 1, "arris-t2": 2 },
    };
    const s = sanitizeDeckState(JSON.parse(JSON.stringify(legacy)));
    full(s);
    assert.deepEqual(s.equipped, legacy.equipped);
    assert.equal(s.owned["rj45-t2"]!.level, 4);
    assert.equal(s.owned["hap-t2"]!.level, 2);
    assert.deepEqual(s.blueprints, legacy.blueprints);
    assert.equal(s.tokens, 2);
    assert.deepEqual(s.parts, legacy.parts);
    assert.equal(symbolArt(symbolDef(s.equipped[0]!)!, 4), "/deck/symbols/rozstrapeny-rj45.webp");
    // nové karty vyšších tierov prežijú uloženie aj načítanie
    const withNew = sanitizeDeckState({ ...legacy, owned: { ...legacy.owned, "pdf-doktor-magneto": { level: 2 } }, equipped: [...legacy.equipped.slice(0, 7), "pdf-doktor-magneto", "dacia"], blueprints: { "router-sfp-modul": 1 } });
    assert.equal(withNew.equipped[7], "pdf-doktor-magneto");
    assert.deepEqual(withNew.blueprints, { "router-sfp-modul": 1 });
  });

  it("nové karty: odomknutie blueprintom, výmena len v správnom slote, balíčky ich dávajú", () => {
    let s: DeckState = { ...starterDeck(), blueprints: { "pdf-doktor-magneto": 1, "router-sfp-modul": 1 } };
    const u = applyUnlockBlueprint(s, "pdf-doktor-magneto", RICH);
    assert.ok(u.ok);
    s = u.state;
    assert.equal(swapSlotSymbol(s, 7, "pdf-doktor-magneto").ok, false);
    const w = swapSlotSymbol(s, 8, "pdf-doktor-magneto");
    assert.ok(w.ok);
    assert.equal(w.state.equipped[7], "pdf-doktor-magneto");
    full(w.state);
    const v = applyUnlockBlueprint(s, "router-sfp-modul", RICH);
    assert.ok(v.ok);
    assert.ok(swapSlotSymbol(v.state, 2, "router-sfp-modul").ok);
    assert.deepEqual(symbolsForSlot(5).map((d) => d.id), ["arris", "arris-t2", "arris-heny-kuracie", "arris-hrncek-papez", "arris-santa-wolt", "arris-khokooo"]);
    assert.deepEqual(symbolsForSlot(8).map((d) => d.id), ["pdf", "pdf-t2", "pdf-excel", "pdf-lidl-kukla", "pdf-trash-cash", "pdf-doktor-magneto", "pdf-covid-27-premium"]);

    const driveIds = new Set(DRIVE_SYMBOLS.map((d) => d.id));
    for (const packTier of [0, 1, 2, 3, 4, 5, 6, 7, 8] as const) {
      const pool = packBlueprintPool(packTier);
      assert.ok(pool.length > 1, "pool " + packTier + " nesmie spadnúť na jedinú kartu");
      assert.ok(pool.some((d) => d.tierIndex === 0), "pool tier " + packTier + " obsahuje base (tier 0) symboly");
      assert.ok(pool.some((d) => d.tierIndex >= 1), "pool tier " + packTier + " obsahuje aj vyššie tiery");
    }
    assert.ok(packBlueprintPool(5).some((d) => driveIds.has(d.id)));
    // balíček naozaj niekedy dropne nový blueprint
    const dropped = new Set<string>();
    for (let seed = 1; seed < 400; seed++) {
      const rich: DeckState = { ...starterDeck(), tokens: 1e6, parts: { cip: 1e5, gastrace: 1e5, paas: 1e5, pokuta: 1e5, zlaty_rj45: 1e5, pervitin: 1e5 } };
      const r = openPack(rich, "pack-kredit", createRng(seed));
      assert.ok(r.ok);
      if (r.loot.blueprint) {
        dropped.add(r.loot.blueprint);
        assert.ok(symbolDef(r.loot.blueprint));
        assert.equal(r.state.blueprints[r.loot.blueprint], (rich.blueprints[r.loot.blueprint] ?? 0) + 1);
      }
    }
    assert.ok([...dropped].some((id) => driveIds.has(id)), "balíčky dropujú nové symboly");
  });
});

describe("odhalenie balíčka (animácia otvárania)", () => {
  it("dieliky v poradí PART_IDS bez nulových, blueprint vždy posledný", () => {
    const parts = emptyParts();
    parts.pervitin = 1;
    parts.cip = 3;
    parts.paas = 2;
    const items = packRevealItems({ parts, blueprint: "rj45-t2" }, {});
    assert.deepEqual(
      items.map((i) => (i.kind === "part" ? i.id + "×" + i.n : "bp:" + i.id)),
      ["cip×3", "paas×2", "pervitin×1", "bp:rj45-t2"],
    );
  });
  it("blueprint na vlastnenú kartu je duplicita, inak nový; bez blueprintu žiadna posledná karta", () => {
    const parts = emptyParts();
    parts.cip = 1;
    const dup = packRevealItems({ parts, blueprint: "rj45-t2" }, { "rj45-t2": { level: 1 } }).at(-1)!;
    assert.deepEqual(dup, { kind: "blueprint", id: "rj45-t2", duplicate: true, unlockStage: 1 });
    const dupMax = packRevealItems({ parts, blueprint: "rj45-t2" }, { "rj45-t2": { level: 1, proRank: 4 } }).at(-1)!;
    assert.deepEqual(dupMax, { kind: "blueprint", id: "rj45-t2", duplicate: true });
    const fresh = packRevealItems({ parts, blueprint: "rj45-t2" }, {}).at(-1)!;
    assert.deepEqual(fresh, { kind: "blueprint", id: "rj45-t2", duplicate: false });
    assert.ok(packRevealItems({ parts, blueprint: null }, {}).every((i) => i.kind === "part"));
  });
  it("každý dielik z reálneho balíčka sa odhalí a súčet sedí s balíčkom, obrázky dielikov existujú", () => {
    for (let seed = 1; seed < 60; seed++) {
      const rich: DeckState = { ...starterDeck(), tokens: 1e6 };
      const r = openPack(rich, "pack-kredit", createRng(seed));
      assert.ok(r.ok);
      const items = packRevealItems(r.loot, rich.owned);
      const total = items.reduce((a, i) => a + (i.kind === "part" ? i.n : 0), 0);
      assert.equal(total, DECK_PACKS[0]!.parts);
      for (const i of items) if (i.kind === "part") assert.ok(existsSync("public" + DECK_PARTS[i.id].src), i.id);
    }
  });
  it("bagEntries zodpovedá duplicitnej premene blueprintu", () => {
    const d = symbolDef("rj45-t2");
    assert.ok(d);
    const e = bagEntries(duplicateParts(d));
    assert.equal(e.length, 3);
    assert.deepEqual(e.map((x) => x.n).sort((a, b) => b - a), [3 * (1 + d.tierIndex), 2 * (1 + d.tierIndex), 1 * (1 + d.tierIndex)]);
  });
});


/* ═════════════ TIER REMAKE (2026-12-13) ═════════════ */
import * as T from "./deck.ts";
import { payBoostOf, setDeckPayBoost, setDeckReelArt, symbolSrc } from "./symbols.ts";
import { evaluate } from "./engine.ts";

function seqRng(vals: number[]): () => number {
  let i = 0;
  return () => vals[i++ % vals.length]!;
}
function richDeck(): T.DeckState {
  const s = T.starterDeck();
  s.parts = { cip: 20, gastrace: 11, paas: 7, pokuta: 5, zlaty_rj45: 3, pervitin: 1 };
  s.tokens = 6;
  for (const id of T.SLOT_PAY_IDS) s.owned[id] = { level: 8 };
  return s;
}
/** Zostava presne na danom tieri (vybavené najvyššie karty, levely kým sila nedosiahne prah). */
function deckAtTier(idx: number): T.DeckState {
  const s = T.starterDeck();
  const target = T.DECK_TIERS[idx]!.minPower;
  const eq: string[] = [];
  for (const slot of T.SLOTS) {
    const best = T.symbolsForSlot(slot).filter((d) => d.tierIndex <= idx).at(-1)!;
    s.owned[best.id] = { level: 1 };
    eq.push(best.id);
  }
  s.equipped = eq;
  // sila rastie levelmi; ak ani MAX nestačí, ostane najvyšší dosiahnuteľný tier
  for (let l = 1; l <= T.MAX_LEVEL && T.deckPower(s) < target; l++) for (const id of eq) s.owned[id] = { level: l };
  // ULT-217: vyššie prahy tierov sa bez PRO stupňov nedajú dosiahnuť, preto potom stúpa aj PRO stupeň.
  for (let pr = 1 as T.ProRank; pr <= T.MAX_PRO_RANK && T.deckPower(s) < target; pr = (pr + 1) as T.ProRank) for (const id of eq) s.owned[id] = { level: T.MAX_LEVEL, proRank: pr };
  return s;
}

describe("TIER REMAKE: stávky podľa tieru", () => {
  it("rebríček stávok tierov: 1 / 5 / 40 / 200 / 1 000 / 2 000 / 4 000 / 8 000 / 16 000 € a všetky sú v BETS", () => {
    assert.deepEqual(T.DECK_TIERS.map((t) => t.bet), [1, 5, 40, 200, 1000, 2000, 4000, 8000, 16000]);
    for (const t of T.DECK_TIERS) assert.equal(BETS[T.maxBetIndexFor(BETS, t.bet)], t.bet);
    assert.equal(T.maxBetIndexFor(BETS, 1), BETS.indexOf(1));
    assert.equal(T.tierMaxBet(T.starterDeck()), 1);
    assert.equal(T.perkRankOfTier("fttb4"), "nekonecno");
    assert.equal(T.perkRankOfTier("kredit"), "kredit");
  });
});

describe("TIER REMAKE: výplaty a art valcov zo zostavy", () => {
  it("štart KREDIT Lv 1 = presne ×1,00 na každom symbole", () => {
    const b = T.deckPayBoost(T.starterDeck());
    for (const id of T.SLOT_PAY_IDS) assert.equal(b[id], 1);
    assert.deepEqual(T.deckReelArt(T.starterDeck()), {});
  });
  it("vyšší level aj tier karty zdvihnú násobič a evaluate ho použije", () => {
    const s = T.starterDeck();
    s.owned.pdf = { level: 5 };
    const b = T.deckPayBoost(s);
    assert.ok(b.pdf > 1);
    const grid = Array.from({ length: 5 }, (_, r) => Array.from({ length: 6 }, (_, c) => ({ kind: "pay" as const, payId: (r * 6 + c < 8 ? "pdf" : ["rj45", "router", "hap", "roof", "arris", "case", "meter", "dacia"][(r * 6 + c) % 8]) as never, uid: r * 6 + c })));
    setDeckPayBoost(null);
    const base = evaluate(grid as never).wins.find((w) => w.payId === "pdf")!.payX;
    setDeckPayBoost(b);
    assert.equal(payBoostOf("pdf"), b.pdf);
    const boosted = evaluate(grid as never).wins.find((w) => w.payId === "pdf")!.payX;
    setDeckPayBoost(null);
    assert.ok(Math.abs(boosted - Math.round(base * b.pdf * 10000) / 10000) < 1e-9);
    assert.ok(boosted > base);
  });
  it("PRO podľa WWE: výplata na valcoch aj zobrazená sila dostanú celý PRO násobič a fortify +5 / +10 / +15 %", () => {
    const s = T.starterDeck();
    const id = s.equipped[0]!;
    const def = T.symbolDef(id)!;
    s.owned[id] = { ...s.owned[id]!, level: T.MAX_LEVEL };
    const baseBoost = T.deckPayBoost(s)[def.payId];
    assert.equal(baseBoost, T.symbolPayMult(def, T.MAX_LEVEL, 0));
    const grid = Array.from({ length: 5 }, (_, r) => Array.from({ length: 6 }, (_, c) => ({ kind: "pay" as const, payId: (r * 6 + c < 8 ? def.payId : T.SLOT_PAY_IDS.filter((x) => x !== def.payId)[(r * 6 + c) % 8]) as never, uid: r * 6 + c })));
    const winOf = (b: ReturnType<typeof T.deckPayBoost>) => {
      setDeckPayBoost(b);
      const w = evaluate(grid as never).wins.find((x) => x.payId === def.payId)!.payX;
      setDeckPayBoost(null);
      return w;
    };
    const baseWin = winOf(T.deckPayBoost(s));
    let prev = baseBoost;
    for (const pr of [1, 2, 3, 4] as const) {
      s.owned[id] = { ...s.owned[id]!, level: T.MAX_LEVEL, proRank: pr };
      const b = T.deckPayBoost(s);
      const want = T.symbolPayMult(def, T.MAX_LEVEL, pr);
      assert.equal(b[def.payId], want, "deckPayBoost rank " + pr);
      assert.ok(b[def.payId] > prev, "rank " + pr + " zvýši výplatu");
      prev = b[def.payId];
      const win = winOf(b);
      assert.ok(Math.abs(win - Math.round(baseWin * (want / baseBoost) * 10000) / 10000) < 2e-4, "evaluate rank " + pr + ": " + win);
      assert.ok(win > baseWin);
    }
    for (const d of T.DECK_SYMBOLS) {
      const base = d.basePayMult + d.payStep * (T.MAX_LEVEL - 1);
      for (const pr of [1, 2, 3, 4] as const) {
        const pm = T.proPowerMultiplier(d.tierIndex, pr);
        assert.ok(Math.abs(T.symbolPayMult(d, T.MAX_LEVEL, pr) - base * pm) <= 0.0005 + 1e-9, d.id + " rank " + pr + " celý násobič");
        assert.equal(T.symbolDisplayPower(d, T.MAX_LEVEL, pr), T.symbolPower(d, T.MAX_LEVEL, pr));
      }
      const pro = T.symbolPayMult(d, T.MAX_LEVEL, 1);
      const proDp = T.symbolDisplayPower(d, T.MAX_LEVEL, 1);
      ([2, 3, 4] as const).forEach((pr, i) => {
        const want = [0.05, 0.1, 0.15][i]!;
        assert.ok(Math.abs(T.symbolPayMult(d, T.MAX_LEVEL, pr) / pro - 1 - want) < 0.001, d.id + " fortify výplata " + pr);
        assert.ok(Math.abs(T.symbolDisplayPower(d, T.MAX_LEVEL, pr) / proDp - 1 - want) < 0.001, d.id + " fortify sila " + pr);
      });
    }
  });
  it("PRO podľa WWE: max PRO tieru N poráža max BASE tieru N+1 na internej sile, zobrazenej sile aj výplate", () => {
    let checked = 0;
    for (const slot of T.SLOTS) {
      const defs = T.symbolsForSlot(slot);
      for (const d of defs) {
        const next = defs.find((x) => x.tierIndex === d.tierIndex + 1);
        if (!next) continue;
        checked++;
        assert.ok(T.symbolPower(d, T.MAX_LEVEL, 1) > T.symbolPower(next, T.MAX_LEVEL, 0), d.id + " interná sila");
        assert.ok(T.symbolDisplayPower(d, T.MAX_LEVEL, 1) > T.symbolDisplayPower(next, T.MAX_LEVEL, 0), d.id + " zobrazená sila");
        assert.ok(T.symbolPayMult(d, T.MAX_LEVEL, 1) > T.symbolPayMult(next, T.MAX_LEVEL, 0), d.id + " výplata");
      }
    }
    assert.ok(checked > 0);
  });
  it("vybavená karta s artom sa ukáže na valcoch, KREDIT ostáva pôvodný", () => {
    const s = T.starterDeck();
    s.owned["dacia-lambo-777"] = { level: 1 };
    s.equipped[8] = "dacia-lambo-777";
    const art = T.deckReelArt(s);
    assert.equal(art.dacia, "/deck/symbols/lambo-777.webp");
    assert.equal(art.rj45, undefined);
    setDeckReelArt(art);
    assert.equal(symbolSrc({ kind: "pay", payId: "dacia", uid: 1 } as never), "/deck/symbols/lambo-777.webp");
    setDeckReelArt(null);
    assert.notEqual(symbolSrc({ kind: "pay", payId: "dacia", uid: 1 } as never), "/deck/symbols/lambo-777.webp");
  });
});

describe("TIER REMAKE: dropy", () => {
  it("tiket: 1+ dielik z váh 40/26/15/11/5/3, občas Jebalgin", () => {
    const rng = createRng(7);
    let tokens = 0;
    const seen = new Set<string>();
    for (let i = 0; i < 4000; i++) {
      const d = T.rollDrop("ticket", rng);
      const n = Object.values(d.parts).reduce((a, b) => a + b, 0);
      assert.ok(n >= 1 && n <= 2);
      for (const id of T.PART_IDS) if (d.parts[id]) seen.add(id);
      tokens += d.tokens;
    }
    assert.equal(seen.size, 6);
    assert.ok(tokens / 4000 > 0.14 && tokens / 4000 < 0.22);
  });
  it("režimy: garantovaný dielik zdroja (1–2×), Zásah vždy +1 Jebalgin", () => {
    const want = { kontrola: "paas", koleso: "pokuta", zbox: "zlaty_rj45", zasah: "pervitin" } as const;
    const rng = createRng(11);
    for (const [src, part] of Object.entries(want)) {
      for (let i = 0; i < 300; i++) {
        const d = T.rollDrop(src as T.DropSource, rng);
        assert.ok(d.parts[part] >= 1 && d.parts[part] <= 2, src);
        assert.equal(Object.values(d.parts).reduce((a, b) => a + b, 0), d.parts[part]);
        if (src === "zasah") assert.equal(d.tokens, 1);
      }
    }
    const s = T.applyDrop(T.starterDeck(), { parts: { ...T.emptyParts(), pervitin: 2 }, tokens: 1 });
    assert.equal(s.parts.pervitin, 2);
    assert.equal(s.tokens, 1);
  });
});

describe("TIER REMAKE: EXEKÚCIA", () => {
  const kinds: T.PunishKind[] = ["parts_half", "parts_all", "card_reset_one", "cards_halve_multi", "tokens_confiscate"];
  it("parts_half: ceil(50 %) z každého nenulového dielika", () => {
    const s = richDeck();
    const r = T.executeBankruptcy(s, seqRng([0.3]), "parts_half");
    assert.equal(r.punishment, "parts_half");
    assert.deepEqual(r.parts, { cip: 10, gastrace: 6, paas: 4, pokuta: 3, zlaty_rj45: 2, pervitin: 1 });
    assert.deepEqual(r.state.parts, { cip: 10, gastrace: 5, paas: 3, pokuta: 2, zlaty_rj45: 1, pervitin: 0 });
    assert.equal(s.parts.cip, 20, "vstup sa nemení");
  });
  it("parts_all: 100 % dielikov", () => {
    const r = T.executeBankruptcy(richDeck(), seqRng([0.3]), "parts_all");
    assert.ok(T.PART_IDS.every((id) => r.state.parts[id] === 0));
    assert.equal(r.parts.cip, 20);
  });
  it("card_reset_one: jedna karta s level > 1 až na Lv 1", () => {
    const r = T.executeBankruptcy(richDeck(), seqRng([0.5]), "card_reset_one");
    assert.equal(r.cards.length, 1);
    assert.equal(r.cards[0]!.from, 8);
    assert.equal(r.cards[0]!.to, 1);
    assert.equal(r.state.owned[r.cards[0]!.id]!.level, 1);
  });
  it("cards_halve_multi: 2–4 karty na polovicu levelu (min. 1)", () => {
    for (const v of [0, 0.4, 0.99]) {
      const r = T.executeBankruptcy(richDeck(), seqRng([v, 0.1, 0.7, 0.3, 0.9]), "cards_halve_multi");
      assert.ok(r.cards.length >= 2 && r.cards.length <= 4);
      for (const c of r.cards) assert.equal(c.to, 4);
    }
    const one = T.starterDeck();
    one.owned.rj45 = { level: 3 };
    const r1 = T.executeBankruptcy(one, seqRng([0.9]), "cards_halve_multi");
    assert.deepEqual(r1.cards, [{ id: "rj45", from: 3, to: 1 }]);
  });
  it("tokens_confiscate: 50–100 % Jebalginu, min. 1", () => {
    for (const v of [0, 0.5, 0.999]) {
      const r = T.executeBankruptcy(richDeck(), seqRng([v]), "tokens_confiscate");
      assert.ok(r.tokens >= 3 && r.tokens <= 6);
      assert.equal(r.state.tokens, 6 - r.tokens);
    }
    const s = T.starterDeck();
    s.tokens = 1;
    assert.equal(T.executeBankruptcy(s, seqRng([0]), "tokens_confiscate").tokens, 1);
  });
  it("náhodný trest len z použiteľných; prázdne vrecká = fallback s 200 otočkami", () => {
    const s = T.starterDeck();
    s.tokens = 2;
    assert.deepEqual(T.applicablePunishments(s), ["tokens_confiscate"]);
    for (let i = 0; i < 50; i++) assert.equal(T.executeBankruptcy(s, createRng(i)).punishment, "tokens_confiscate");
    const empty = T.executeBankruptcy(T.starterDeck(), createRng(1), "parts_all");
    assert.equal(empty.punishment, "empty");
    assert.equal(empty.punishPoints, 0);
    assert.equal(empty.spins, 200);
    assert.equal(empty.bailoutCredit, 200);
    const seen = new Set<string>();
    const rr = createRng(5);
    for (let i = 0; i < 400; i++) seen.add(T.executeBankruptcy(richDeck(), rr).punishment);
    assert.deepEqual([...seen].sort(), [...kinds].sort());
  });
  it("Punish Points: tvrdší zásah → viac PP → viac kreditu (monotónne)", () => {
    const half = T.executeBankruptcy(richDeck(), seqRng([0.3]), "parts_half");
    const all = T.executeBankruptcy(richDeck(), seqRng([0.3]), "parts_all");
    assert.ok(all.punishPoints > half.punishPoints);
    assert.ok(all.bailoutCredit >= half.bailoutCredit);
    const s = T.starterDeck();
    s.owned.pdf = { level: 4 };
    const low = T.executeBankruptcy(s, seqRng([0]), "card_reset_one");
    s.owned.pdf = { level: 9 };
    const high = T.executeBankruptcy(s, seqRng([0]), "card_reset_one");
    assert.ok(high.punishPoints > low.punishPoints);
    let prev = -1;
    for (let pp = 0; pp <= 1000; pp += 5) {
      const sp = T.bailoutSpins(pp);
      assert.ok(sp >= prev && sp >= 200 && sp <= 600);
      prev = sp;
    }
    assert.ok(T.bailoutSpins(100) > T.bailoutSpins(10));
    assert.ok(T.partPunishValue("cip") < T.partPunishValue("gastrace"));
    assert.ok(T.partPunishValue("zlaty_rj45") < T.partPunishValue("pervitin"));
    assert.ok(T.TOKEN_PUNISH_VALUE > 0);
  });
  it("tvrdá podlaha: kredit ≥ 200 × stávka tieru PO exekúcii v každom tieri a pri každom treste", () => {
    const reached = new Set<number>();
    for (let idx = 0; idx < T.DECK_TIERS.length; idx++) {
      const base = deckAtTier(idx);
      base.parts = { cip: 9, gastrace: 5, paas: 3, pokuta: 2, zlaty_rj45: 1, pervitin: 1 };
      base.tokens = 3;
      reached.add(T.deckTier(base).tier.index);
      for (const k of kinds) {
        for (let seed = 0; seed < 6; seed++) {
          const r = T.executeBankruptcy(base, createRng(seed * 31 + idx), k);
          assert.equal(r.postTier.index, T.deckTier(r.state).tier.index);
          assert.ok(r.bailoutCredit + 1e-9 >= 200 * r.postTier.bet, k + " " + idx);
          assert.ok(r.postTier.index <= r.preTier.index);
        }
      }
    }
    assert.ok(reached.size >= 6, "testované tiery: " + [...reached].join(","));
    // vzorec podlahy platí pre všetkých 9 tierov KREDIT → 4-FTTB pri akýchkoľvek PP
    for (const t of T.DECK_TIERS) for (const pp of [0, 1, 12.5, 80, 400, 1e6]) assert.ok(T.bailoutCredit(pp, t.bet) >= 200 * t.bet);
    // pád levelov vie znížiť tier a kredit sa ráta z nižšieho tieru
    const hi = deckAtTier(4);
    const drop = T.executeBankruptcy(hi, createRng(3), "cards_halve_multi");
    if (drop.postTier.index < drop.preTier.index) assert.equal(drop.bailoutCredit, T.bailoutCredit(drop.punishPoints, drop.postTier.bet));
  });
});


/* ═════════════ 2026-12-13: červené bodky, výplata pri tieri, názvy podľa Zostavy, sila v tabuli ═════════════ */
import { cleanBoardPower, MAX_BOARD_POWER } from "./board-api.ts";
import { jobShownGoal, sayCluster, type JobCard } from "./spend.ts";
import { defaultPayName, equippedPayName, payName, resolveSymbolText, setDeckPayNames, symbolName } from "./symbols.ts";

describe("červené bodky: staré a nevybavené karty nikdy nesvietia", () => {
  const withBp = (ids: string[]): T.DeckState => ({ ...T.starterDeck(), blueprints: Object.fromEntries(ids.map((i) => [i, 1])) });
  it("blueprint nižšieho alebo rovnakého tieru, než čo v slote vlastníš, nesvieti (ani do odznaku Zostavy / Blueprintov)", () => {
    const s = withBp(["rj45-t2", "rj45-sc-patchcord"]);
    s.owned["rj45-sc-patchcord"] = { level: 1 }; // 4KA TV (tier index 3) už vlastníš
    const a = T.deckAttention(s, RICH);
    assert.equal(T.blueprintAttention(s, "rj45-t2", RICH), false, "SLOBODA je starší než vlastnený 4KA TV");
    assert.equal(T.blueprintAttention(s, "rj45-sc-patchcord", RICH), false, "vlastnená karta (duplicita) nesvieti");
    assert.equal(a.blueprints, 0);
    assert.equal(T.slotBadgeCount(s, 1, RICH, true), T.swapAttentionIds(s, 1).length);
  });
  it("blueprint prísne vyššieho tieru svieti len keď stačí kredit", () => {
    const s = withBp(["rj45-t2"]);
    assert.equal(T.blueprintAttention(s, "rj45-t2", 0), false);
    assert.equal(T.blueprintAttention(s, "rj45-t2", RICH), true);
    assert.equal(T.deckAttention(s, RICH).blueprints, 1);
    assert.equal(T.deckAttention(s, 0).blueprints, 0);
    // blueprint bez kusu nikdy
    assert.equal(T.blueprintAttention(T.starterDeck(), "rj45-t2", RICH), false);
  });
  it("upgrade bodka len na vybavenej karte slotu; nevybavená vylepšiteľná karta nesvieti", () => {
    const s = T.starterDeck();
    s.parts = { cip: 99, gastrace: 99, paas: 99, pokuta: 99, zlaty_rj45: 99, pervitin: 99 };
    s.owned["rj45-t2"] = { level: 1 };
    assert.equal(T.upgradeAttention(s, 1, RICH), true, "vybavený RJ45 sa dá vylepšiť");
    s.equipped[0] = "rj45-t2";
    s.owned.rj45 = { level: 3 };
    // KREDIT RJ45 (nevybavený, vylepšiteľný) nesmie pridať bodku, upgrade sa počíta len za vybavenú kartu
    const a = T.slotAttention(s, 1, RICH);
    assert.equal(a.upgrade, 1);
    assert.equal(T.canUpgradeSymbol(s, "rj45", RICH), true);
  });
  it("stlmenie bodiek upgradu vynuluje upgrade všade, odomknutia a výmeny ostávajú", () => {
    const s = T.starterDeck();
    s.parts = { cip: 99, gastrace: 99, paas: 99, pokuta: 99, zlaty_rj45: 99, pervitin: 99 };
    s.blueprints["rj45-t2"] = 1;
    const on = T.deckAttention(s, RICH, false);
    const off = T.deckAttention(s, RICH, true);
    assert.equal(on.upgrades, 9);
    assert.equal(off.upgrades, 0);
    assert.equal(off.blueprints, on.blueprints);
    assert.equal(off.total, on.total - 9);
    assert.equal(T.deckBadgeCount(s, RICH, true), off.total);
    assert.equal(T.deckBadgeCount(s, RICH), on.total);
  });
  it("výmena svieti len na prísne silnejšiu vlastnenú kartu", () => {
    const s = T.starterDeck();
    s.owned["rj45-t2"] = { level: 1 };
    assert.deepEqual(T.swapAttentionIds(s, 1), ["rj45-t2"]);
    s.equipped[0] = "rj45-t2";
    assert.deepEqual(T.swapAttentionIds(s, 1), [], "starý KREDIT nesvieti");
  });
});

describe("symbolTierPayouts = výplaty engine.ts pri stávke tieru", () => {
  const gridOf = (id: string, n: number) => {
    const others = T.SLOT_PAY_IDS.filter((x) => x !== id);
    return Array.from({ length: 5 }, (_, r) => Array.from({ length: 6 }, (_, c) => {
      const i = r * 6 + c;
      return { kind: "pay" as const, payId: (i < n ? id : others[(i - n) % others.length]) as never, uid: i };
    }));
  };
  it("pre každú kartu, level a tier sedí s evaluate()", () => {
    for (const def of T.DECK_SYMBOLS) {
      for (const level of [1, 5, 10]) {
        for (const tier of T.DECK_TIERS) {
          const p = T.symbolTierPayouts(def, level, tier.bet);
          assert.equal(p.bet, tier.bet);
          setDeckPayBoost({ [def.payId]: T.symbolPayMult(def, level) });
          for (const [i, n] of ([8, 10, 12] as const).entries()) {
            const w = evaluate(gridOf(def.payId, n) as never).wins.find((x) => x.payId === def.payId)!;
            assert.equal(p.rows[i]!.count, n);
            assert.ok(Math.abs(p.rows[i]!.x - w.payX) < 1e-9, def.id + " L" + level + " " + n);
            assert.equal(p.rows[i]!.eur, +(w.payX * tier.bet).toFixed(2));
          }
        }
      }
    }
    setDeckPayBoost(null);
  });
  it("KREDIT Lv 1 pri 1 € = pôvodná tabuľka a rozsah sa formátuje kompaktne", () => {
    const rj = T.symbolDef("rj45")!;
    const p = T.symbolTierPayouts(rj, 1, 1);
    assert.deepEqual(p.rows.map((r) => r.eur), [0.25, 0.75, 2]);
    assert.equal(T.formatPayRange(p), "0,25–2 €");
    assert.equal(T.formatPayCompact(10), "10");
    assert.equal(T.formatPayCompact(12.5), "12,5");
    assert.equal(T.formatPayCompact(48000), "48 tis.");
    assert.equal(T.formatPayCompact(2_400_000), "2,4 mil.");
    assert.ok(T.symbolTierPayouts(rj, 10, 16000).max > T.symbolTierPayouts(rj, 1, 16000).max);
  });
});

describe("názvy symbolov podľa vybavenej karty (placeholder)", () => {
  const equipped = () => {
    const s = T.starterDeck();
    s.owned["dacia-lambo-777"] = { level: 1 };
    s.owned["rj45-t2"] = { level: 1 };
    s.owned["pdf-excel"] = { level: 1 };
    s.equipped[8] = "dacia-lambo-777";
    s.equipped[0] = "rj45-t2";
    s.equipped[7] = "pdf-excel";
    return s;
  };
  it("helpery vrátia názov a art vybavenej karty; KREDIT = pôvodný názov", () => {
    const s = equipped();
    assert.equal(T.equippedSymbolName(s, "dacia"), "Lamborghini 777");
    assert.equal(T.equippedSymbolName(s, "rj45"), "Rozjebaný Keystone");
    assert.equal(T.equippedSymbolName(s, "router"), defaultPayName("router"));
    assert.equal(T.equippedSymbolArt(s, "dacia"), "/deck/symbols/lambo-777.webp");
    assert.ok(T.equippedSymbolArt(s, "router").startsWith("/symbols/"));
    assert.equal(T.deckPayNames(s).pdf, "Excel");
  });
  it("šablóna nahradí pôvodné názvy v tiketoch a je idempotentná", () => {
    const s = equipped();
    const t = "3× výhier Dacia Jogger dokopy · PDF 4K 5G 8+ · Hrdzavý RJ45 + Krytina";
    const out = T.resolveSymbolLabel(s, t);
    assert.equal(out, "3× výhier Lamborghini 777 dokopy · Excel 8+ · Rozjebaný Keystone + Krytina");
    assert.equal(T.resolveSymbolLabel(s, out), out);
    assert.equal(T.resolveSymbolLabel(T.starterDeck(), t), t, "štartovacia zostava nič nemení");
    assert.equal(T.resolveSymbolLabel(T.starterDeck(), "PDF aspoň 8"), "PDF aspoň 8");
    assert.equal(T.resolveSymbolLabel(s, "PDF aspoň 8 na jednom spine"), "Excel aspoň 8 na jednom spine");
  });
  it("tikety, payName a symbolName žijú z vybavenej Zostavy; ID symbolov ostávajú", () => {
    const s = equipped();
    setDeckPayNames(T.deckPayNames(s));
    try {
      assert.equal(payName("dacia"), "Lamborghini 777");
      assert.equal(equippedPayName("rj45"), "Rozjebaný Keystone");
      assert.equal(symbolName({ kind: "pay", payId: "dacia", uid: 1 } as never), "Lamborghini 777");
      const job = { id: "x", floor: "stred", template: "t", title: "PDF 8+", detail: "d", stake: 1, payout: 2, need: 4, have: 0, limit: 20, spun: 0, kind: "symbol", lockBet: 1, payId: "dacia" } as JobCard;
      assert.equal(jobShownGoal(job), "4× výhier Lamborghini 777 dokopy");
      const baked = { ...job, kind: "wins", goal: "5× PDF 4K 5G aspoň 8 + 2× nevýherných Dacia Jogger dokopy", kindB: "collect" } as JobCard;
      assert.equal(jobShownGoal(baked), "5× Excel aspoň 8 + 2× nevýherných Lamborghini 777 dokopy");
      assert.equal(sayCluster(job.title), "Excel 8+");
      assert.equal(resolveSymbolText("×PDF"), "×Excel");
    } finally {
      setDeckPayNames(null);
    }
    assert.equal(payName("dacia"), "Dacia Jogger");
  });
});

describe("tabuľa hráčov: sila bez DB migrácie", () => {
  it("cleanBoardPower zahodí RP-čísla, smetie a staré riadky; platné číslo prejde", () => {
    assert.equal(cleanBoardPower(1850), 1850);
    assert.equal(cleanBoardPower("2450"), 2450);
    assert.equal(cleanBoardPower(0), null);
    assert.equal(cleanBoardPower(-5), null);
    assert.equal(cleanBoardPower(250_000), null, "cudzie číslo nad stropom sa nezobrazí ako falošný tier");
    assert.equal(cleanBoardPower(MAX_BOARD_POWER), MAX_BOARD_POWER);
    assert.equal(cleanBoardPower(undefined), null);
    assert.equal(cleanBoardPower(null), null);
    assert.equal(cleanBoardPower(""), null);
    assert.equal(cleanBoardPower("abc"), null);
  });
  it("sila hráča → tier cez tierForPower (vlastný riadok)", () => {
    const s = deckAtTier(4);
    assert.equal(T.tierForPower(T.deckPower(s)).id, T.deckTier(s).tier.id);
    assert.equal(T.tierForPower(0).id, "kredit");
  });
});

describe("ZÁMOK POZÍCIÍ: existujúce symboly nikdy necestujú do iného slotu ani tieru", () => {
  // Martin (13. 12. 2026): „Existujúce symboly nesmú cestovať do iných tierov.“ „Pri pridávaní nových staré
  // nemôžu meniť pozíciu.“ „Aby hráč nemal zrazu iný symbol.“ Nové symboly sa smú IBA pridať (nové ID alebo
  // nové miesto). Záznam nižšie sa NESMIE meniť ani mazať; nová karta dostane nový riadok.
  const LOCKED_POSITIONS: Readonly<Record<string, readonly [SlotNo, number]>> = {
    rj45: [1, 0],
    "rj45-t2": [1, 1],
    "rj45-sc-patchcord": [1, 3],
    router: [2, 0],
    "router-t2": [2, 1],
    "router-sfp-modul": [2, 2],
    hap: [3, 0],
    "hap-t2": [3, 1],
    "hap-9mm-pro": [3, 2],
    "hap-securoserv": [3, 3],
    roof: [4, 0],
    "roof-t2": [4, 1],
    "roof-pozostalost-komoda": [4, 2],
    arris: [5, 0],
    "arris-t2": [5, 1],
    "arris-heny-kuracie": [5, 2],
    "arris-santa-wolt": [5, 4],
    case: [6, 0],
    "case-t2": [6, 1],
    "case-santa-mikulas": [6, 3],
    meter: [7, 0],
    "meter-t2": [7, 1],
    "meter-zvaracka-fx39": [7, 3],
    pdf: [8, 0],
    "pdf-t2": [8, 1],
    "pdf-excel": [8, 2],
    "pdf-doktor-magneto": [8, 5],
    dacia: [9, 0],
    "dacia-t2": [9, 1],
    "dacia-motorak-812": [9, 2],
    "dacia-lambo-777": [9, 4],
  };

  it("každá zamknutá karta existuje a má presne svoj slot a tier (31 kariet)", () => {
    assert.equal(Object.keys(LOCKED_POSITIONS).length, 31);
    for (const [id, [slot, tier]] of Object.entries(LOCKED_POSITIONS)) {
      const d = symbolDef(id);
      assert.ok(d, "zamknutá karta " + id + " zmizla zo Zostavy");
      assert.equal(d!.slot, slot, id + " zmenil slot");
      assert.equal(d!.tierIndex, tier, id + " zmenil tier");
    }
  });

  it("na zamknutom mieste (slot, tier) sedí stále tá istá karta, nová karta tam nesmie vstúpiť", () => {
    const byPlace = new Map<string, string>();
    for (const d of DECK_SYMBOLS) {
      const key = d.slot + ":" + d.tierIndex;
      assert.ok(!byPlace.has(key), "dve karty na jednom mieste " + key + ": " + byPlace.get(key) + " a " + d.id);
      byPlace.set(key, d.id);
    }
    for (const [id, [slot, tier]] of Object.entries(LOCKED_POSITIONS)) {
      assert.equal(byPlace.get(slot + ":" + tier), id, "miesto slot " + slot + " tier " + tier + " už nepatrí karte " + id);
    }
  });

  it("Jebalgin 400 má priehľadné pozadie (WebP s alfa kanálom, 320×320)", () => {
    const buf = readFileSync(new URL("../../../public/deck/token-jebalgin.webp", import.meta.url));
    assert.equal(buf.subarray(8, 12).toString("ascii"), "WEBP");
    assert.equal(buf.subarray(12, 16).toString("ascii"), "VP8X", "Jebalgin nesie alfa kanál");
    assert.ok((buf[20]! & 0x10) !== 0, "príznak alfa");
    assert.equal(buf.readUIntLE(24, 3) + 1, 320);
    assert.equal(buf.readUIntLE(27, 3) + 1, 320);
  });

  it("Kontraband: všetkých 6 kusov je priehľadný výrez 512×512 bez bieleho pozadia a rámika", () => {
    for (const id of PART_IDS) {
      const buf = readFileSync(new URL("../../../public" + DECK_PARTS[id].src, import.meta.url));
      assert.equal(buf.subarray(8, 12).toString("ascii"), "WEBP", id);
      assert.equal(buf.subarray(12, 16).toString("ascii"), "VP8X", id + " nesie alfa kanál");
      assert.ok((buf[20]! & 0x10) !== 0, id + " príznak alfa");
      assert.equal(buf.readUIntLE(24, 3) + 1, 512, id + " šírka");
      assert.equal(buf.readUIntLE(27, 3) + 1, 512, id + " výška");
    }
  });
});

describe("2 nové symboly 17. 12. 2026: BROKOLNICA a 3-FTTHAF", () => {
  const NEW: readonly [string, string, SlotNo, number, string][] = [
    ["brokolnica", "rj45-brokolnica", 1, 4, "BROKOLNICA"],
    ["ftthaf-3", "hap-ftthaf-3", 3, 4, "3-FTTHAF"],
  ];
  it("presný slot, tier OPTIKA, názov a priehľadný WebP 512×512", () => {
    for (const [slug, id, slot, tier, name] of NEW) {
      const d = symbolDef(id)!;
      assert.ok(d, id);
      assert.deepEqual([d.slot, d.tierIndex, d.name, d.src], [slot, tier, name, "/deck/symbols/" + slug + ".webp"]);
      assert.ok(d.quip.length > 0, slug + " má hlášku");
      const buf = readFileSync(new URL("../../../public" + d.src, import.meta.url));
      assert.equal(buf.subarray(8, 12).toString("ascii"), "WEBP");
      assert.equal(buf.subarray(12, 16).toString("ascii"), "VP8X", slug + " nesie alfa kanál");
      assert.equal(buf.readUIntLE(24, 3) + 1, 512);
      assert.equal(buf.readUIntLE(27, 3) + 1, 512);
      assert.ok((buf[20]! & 0x10) !== 0, slug + " má príznak alfa");
    }
  });
  it("zaplnili len voľné miesta OPTIKA, slot 1 má BROKOLNICU a slot 3 má 3-FTTHAF", () => {
    assert.deepEqual(symbolsForSlot(1).map((d) => d.id), ["rj45", "rj45-t2", "rj45-dr-fetker", "rj45-sc-patchcord", "rj45-brokolnica", "rj45-skibidi-toilet", "rj45-ice-scream"]);
    assert.equal(DECK_TIERS[4]!.name, "OPTIKA");
  });
});

describe("ULT-70: PRO → PRO PLUS → PRO MAX → ULTRA, Tier+/Tier++, WWE dropy a tierové poty", () => {
  it("WWE škálovanie: pre všetky 72 slot×tier kombinácie platí PRO(N) > BASE(N+1), F1<F2<F3 a ULTRA(N) < PRO(N+1)", () => {
    for (const slot of T.SLOTS) {
      for (let t = 0; t < T.TIER_COUNT - 1; t++) {
        const dN = { ...T.tierStats(slot, t), slot, tierIndex: t } as T.SymbolDef;
        const dN1 = { ...T.tierStats(slot, t + 1), slot, tierIndex: t + 1 } as T.SymbolDef;
        const baseN1 = T.symbolPower(dN1, T.MAX_LEVEL, 0);
        const proN = T.symbolPower(dN, T.MAX_LEVEL, 1);
        const f1N = T.symbolPower(dN, T.MAX_LEVEL, 2);
        const f2N = T.symbolPower(dN, T.MAX_LEVEL, 3);
        const ultraN = T.symbolPower(dN, T.MAX_LEVEL, 4);
        const proN1 = T.symbolPower(dN1, T.MAX_LEVEL, 1);
        assert.ok(proN > baseN1, `slot ${slot} T${t}: PRO ${proN} > BASE(N+1) ${baseN1}`);
        assert.ok(proN < f1N && f1N < f2N && f2N < ultraN, `slot ${slot} T${t}: monotonic fortify`);
        assert.ok(ultraN < proN1, `slot ${slot} T${t}: ULTRA ${ultraN} < PRO(N+1) ${proN1}`);
      }
    }
  });

  it("BASE → PRO vyžaduje výhry symbolom; duplikát sa dá zlúčiť do PRO/ULTRA alebo rozobrať na kontraband", () => {
    let s = T.starterDeck();
    s = { ...s, blueprints: { rj45: 5 } };
    const need = T.proWinsRequired(T.symbolDef("rj45")!);
    // Bez výhier nejde PRO
    assert.equal(T.canProUpgrade(s, "rj45").ok, false);
    // Nazbierame výhry symbolom
    for (let i = 0; i < need; i++) s = T.recordSymbolWins(s, ["rj45"]);
    assert.equal(T.winsOf(s, "rj45"), need);
    assert.equal(T.canProUpgrade(s, "rj45").ok, true);
    // PRO -> PRO PLUS -> PRO MAX -> ULTRA (4 zlúčenia)
    for (const expected of [1, 2, 3, 4] as const) {
      const r = T.applyProUpgrade(s, "rj45");
      assert.ok(r.ok);
      assert.equal(r.proRank, expected);
      s = r.state;
    }
    assert.equal(T.proRankOf(s, "rj45"), 4);
    assert.equal(s.blueprints.rj45, 1);
    // Zvyšný 5. duplikát rozoberieme na kontraband
    const dis = T.applyDismantleDuplicate(s, "rj45");
    assert.ok(dis.ok);
    assert.equal(dis.state.blueprints.rj45, undefined);
  });

  it("Tier → Tier+ → Tier++ postup a vyššie WWE šance v Tier++ oproti Tier", () => {
    const t0 = T.deckTier(T.starterDeck());
    assert.ok(t0.subTier >= 0 && t0.subTier <= 2);
    assert.equal(t0.displayName, t0.tier.name + t0.subSuffix);

    const drop0 = T.packTierDropTable(2, 0);
    const drop2 = T.packTierDropTable(2, 2);
    const next0 = drop0.find((e) => e.tierIndex === 3)?.weight ?? 0;
    const next2 = drop2.find((e) => e.tierIndex === 3)?.weight ?? 0;
    const own0 = drop0.find((e) => e.tierIndex === 2)?.weight ?? 0;
    const own2 = drop2.find((e) => e.tierIndex === 2)?.weight ?? 0;
    assert.ok(next2 > next0, "Tier++ má vyššiu šancu na vyšší tier");
    assert.ok(own2 > own0, "Tier++ má vyššiu šancu na vlastný tier");

    // Top tiery (5G, NEKONEČNO, 4-FTTB) nesmú padať len na jedinú DUO kartu
    for (const top of [5, 6, 7, 8]) {
      const tbl = T.packTierDropTable(top, 0);
      assert.ok(tbl.length >= 2, "top tier " + top + " má pestrý pool");
      const duoShare = tbl.find((e) => e.tierIndex === 5)?.weight ?? 0;
      assert.ok(duoShare < 0.5, "DUO nie je 100 % jednokartový fallback");
    }
  });
});

describe("ULT-69: Lekáreň DR. MAX BET, Predpisy, 9 liekov, 4 nové symboly a záporné RTP výkupu", () => {
  it("mena Predpis má platné skloňovanie a priehľadný 512×512 WebP", () => {
    assert.equal(TOKEN.id, "predpis");
    assert.equal(TOKEN.name, "Predpis");
    assert.equal(formatPredpis(1), "1 Predpis");
    assert.equal(formatPredpis(3), "3 Predpisy");
    assert.equal(formatPredpis(5), "5 Predpisov");
    assert.equal(formatPredpis(0), "0 Predpisov");
    const buf = readFileSync(new URL("../../../public/deck/token-predpis.webp", import.meta.url));
    assert.equal(buf.subarray(8, 12).toString("ascii"), "WEBP");
    assert.equal(buf.subarray(12, 16).toString("ascii"), "VP8X");
    assert.ok((buf[20]! & 0x10) !== 0, "Predpis má alfa kanál");
    assert.equal(buf.readUIntLE(24, 3) + 1, 512);
    assert.equal(buf.readUIntLE(27, 3) + 1, 512);
  });

  it("4 nové symboly (Štetka, Filter pičovín, Liget Rack, Titanič) na voľných miestach a 512×512 WebP", () => {
    const NEW: readonly [string, string, SlotNo, number, string][] = [
      ["stetka", "router-stetka", 2, 4, "Štetka"],
      ["filter-picovin", "roof-filter-picovin", 4, 4, "Filter pičovín"],
      ["liget-rack", "meter-liget-rack", 7, 5, "Liget Rack"],
      ["titanic", "dacia-titanic", 9, 5, "Titanič"],
    ];
    for (const [slug, id, slot, tier, name] of NEW) {
      const d = symbolDef(id)!;
      assert.ok(d, id);
      assert.deepEqual([d.slot, d.tierIndex, d.name, d.src], [slot, tier, name, "/deck/symbols/" + slug + ".webp"]);
      const buf = readFileSync(new URL("../../../public" + d.src, import.meta.url));
      assert.equal(buf.subarray(8, 12).toString("ascii"), "WEBP");
      assert.equal(buf.subarray(12, 16).toString("ascii"), "VP8X");
      assert.ok((buf[20]! & 0x10) !== 0);
      assert.equal(buf.readUIntLE(24, 3) + 1, 512);
      assert.equal(buf.readUIntLE(27, 3) + 1, 512);
    }
  });

  it("9 liekových balíčkov od Paralenu po Morfium JEBALGIN 400 ako posledný voľnopredajný (#4), Flector prvý na predpis (#5) + Blender WebP", () => {
    assert.equal(DECK_PACKS.length, 9);
    assert.equal(MEDICINE_LADDER.length, 9);
    assert.equal(DECK_PACKS[0]!.slug, "paralen");
    assert.deepEqual(DECK_PACKS.map((p) => p.slug), ["paralen", "panadol", "nalgesin", "jebalgin", "flector", "novalgin", "novocaine", "lexaurin", "morfium"]);
    assert.equal(DECK_PACKS[3]!.rxRequired, false);
    assert.equal(DECK_PACKS[3]!.packSrc, "/deck/packs/pack-jebalgin.webp");
    assert.equal(DECK_PACKS[4]!.rxRequired, true);
    assert.equal(DECK_PACKS[4]!.packSrc, "/deck/packs/pack-flector.webp");
    for (const p of DECK_PACKS) {
      assert.ok(p.humorLine.length > 10, p.slug + " má text");
      assert.ok(existsSync(new URL("../../../public" + p.packSrc, import.meta.url)), p.packSrc + " existuje");
    }
  });

  it("RNG výdaj za 1 Predpis je najvýhodnejší, priamy výber je ~2,5× drahší a cyklus RNG → výkup má RTP < 65 % a dobehne na 0", () => {
    assert.equal(RX_RANDOM_PRICE, 1);
    assert.deepEqual(DECK_PACKS.map((p) => p.price), [3, 5, 8, 13, 20, 30, 45, 65, 100]);
    for (const p of DECK_PACKS) assert.ok(p.price >= 3 * RX_RANDOM_PRICE);
    const rich: DeckState = { ...starterDeck(), tokens: 999 };
    for (const p of DECK_PACKS) assert.equal(p.rxRequired, p.tierIndex >= 4);
    for (const p of DECK_PACKS.filter((x) => x.rxRequired)) {
      const res = openPack(rich, p.id, createRng(3));
      assert.equal(res.ok, false, "Rx liek sa nedá kúpiť priamo: " + p.id);
    }
    const rng = createRng(1337);
    let st: DeckState = { ...starterDeck(), tokens: 300 };
    let spent = 0;
    let earned = 0;
    for (let i = 0; i < 5000; i++) {
      if (st.tokens >= 1) {
        const b = openRandomRxPack(st, rng);
        assert.equal(b.ok, true);
        if (b.ok) { st = b.state; spent += 1; }
      } else {
        const q = quoteMixedContrabandTrade(st.parts);
        if (q.maxPredpis < 1) break;
        const s = sellMixedContrabandForPredpis(st, 1);
        assert.equal(s.ok, true);
        if (s.ok) { st = s.state; earned += 1; }
      }
    }
    assert.equal(st.tokens, 0);
    assert.ok(quoteMixedContrabandTrade(st.parts).maxPredpis < 1);
    assert.ok(earned / spent < 0.65, "RTP=" + earned / spent);
  });

  it("výkup kontrabandu za Predpisy má prísne záporné RTP (< 65 %) a pri opakovanom cykle klesne na 0", () => {
    assert.ok(CONTRABAND_TRADE_RTP > 0.45 && CONTRABAND_TRADE_RTP < 0.65, "RTP=" + CONTRABAND_TRADE_RTP);
    assert.equal(CONTRABAND_TRADE_PP_PER_PREDPIS, 29);
    assert.equal(CONTRABAND_PART_COST.cip, 29);
    assert.equal(CONTRABAND_PART_COST.pervitin, 3);

    const s0 = { ...starterDeck(), parts: { ...emptyParts(), cip: 35 } };
    const r1 = sellPartForPredpis(s0, "cip", 1);
    assert.equal(r1.ok, true);
    if (r1.ok) {
      assert.equal(r1.state.tokens, 1);
      assert.equal(r1.state.parts.cip, 6);
    }

    const rng = createRng(69420);
    let st: DeckState = { ...starterDeck(), tokens: 500 };
    let rounds = 0;
    while (rounds < 2000) {
      if (st.tokens > 0) {
        const b = openRandomRxPack(st, rng);
        assert.equal(b.ok, true);
        if (b.ok) st = b.state;
      } else {
        const q = quoteMixedContrabandTrade(st.parts);
        if (q.maxPredpis < 1) break;
        const s = sellMixedContrabandForPredpis(st, q.maxPredpis);
        assert.equal(s.ok, true);
        if (s.ok) st = s.state;
      }
      rounds += 1;
    }
    assert.equal(st.tokens, 0, "opakovaný cyklus skončí na 0 Predpisoch");
    assert.ok(quoteMixedContrabandTrade(st.parts).maxPredpis === 0, "zvyšný kontraband už nestačí ani na 1 Predpis");
  });

  it("openRandomRxPack spotrebuje 1 Predpis a vydá RNG liekový balíček do tieru hráča", () => {
    const rng = createRng(1337);
    const s = { ...starterDeck(), tokens: 3 };
    const r = openRandomRxPack(s, rng);
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.equal(r.state.tokens, 2);
      assert.equal(r.pack.tierIndex, 0);
    }
  });
});

describe("sub-tier tretiny: bar sa resetuje na 33,33 % a 66,67 %", () => {
  it("Tier → Tier+ → Tier++ hranice a výplň 0→100 % na tretinu", () => {
    const t = T.DECK_TIERS[2]!;
    const n = T.DECK_TIERS[3]!;
    const span = n.minPower - t.minPower;
    const b1 = t.minPower + Math.round(span / 3);
    const b2 = t.minPower + Math.round((span * 2) / 3);
    const a = T.deckTierForPower(t.minPower);
    assert.equal(a.subTier, 0); assert.equal(a.subProgress, 0); assert.equal(a.subStartScore, t.minPower); assert.equal(a.subEndScore, b1);
    const pre = T.deckTierForPower(b1 - 1);
    assert.equal(pre.subTier, 0); assert.ok(pre.subProgress > 0.9);
    const p = T.deckTierForPower(b1);
    assert.equal(p.subTier, 1); assert.equal(p.displayName, t.name + "+"); assert.equal(p.subProgress, 0);
    assert.equal(p.subStartScore, b1); assert.equal(p.subEndScore, b2);
    assert.ok(Math.abs(p.tierFrac - 1 / 3) < 0.01);
    const pre2 = T.deckTierForPower(b2 - 1);
    assert.equal(pre2.subTier, 1); assert.ok(pre2.subProgress > 0.9);
    const pp = T.deckTierForPower(b2);
    assert.equal(pp.subTier, 2); assert.equal(pp.displayName, t.name + "++"); assert.equal(pp.subProgress, 0);
    assert.equal(pp.subEndScore, n.minPower);
    assert.ok(Math.abs(pp.tierFrac - 2 / 3) < 0.01);
    assert.equal(T.deckTierForPower(n.minPower).tier.id, n.id);
  });

  it("PRO vyžaduje presne 100 výhier symbolom; staré decky bez počítadla = 0", () => {
    assert.equal(T.PRO_WINS_REQUIRED, 100);
    // Bez duplikátu sa výhry nepočítajú
    let nd = T.starterDeck();
    nd = { ...nd, blueprints: {} };
    for (let i = 0; i < 250; i++) nd = T.recordSymbolWins(nd, ["rj45"]);
    assert.equal(T.winsOf(nd, "rj45"), 0);
    assert.equal(T.canProUpgrade(nd, "rj45").reason, "Vyžaduje duplikát pre postup");
    let s = T.starterDeck();
    s = { ...s, blueprints: { rj45: 3 } };
    for (const id of Object.keys(s.owned)) assert.equal(T.proWinsRequired(T.symbolDef(id)!), 100);
    const owned = { ...s.owned } as any;
    owned.rj45 = { ...owned.rj45 }; delete owned.rj45.wins;
    const legacy = { ...s, owned };
    assert.equal(T.winsOf(legacy, "rj45"), 0);
    const c0 = T.canProUpgrade(legacy, "rj45");
    assert.equal(c0.ok, false); assert.equal(c0.winsHave, 0); assert.equal(c0.winsNeed, 100);
    assert.equal(T.applyProUpgrade(legacy, "rj45").ok, false);
    let w = legacy;
    for (let i = 0; i < 99; i++) w = T.recordSymbolWins(w, ["rj45"]);
    assert.equal(T.winsOf(w, "rj45"), 99);
    assert.equal(T.canProUpgrade(w, "rj45").ok, false);
    assert.equal(T.applyProUpgrade(w, "rj45").ok, false);
    w = T.recordSymbolWins(w, ["rj45"]);
    assert.equal(T.canProUpgrade(w, "rj45").ok, true);
    const r = T.applyProUpgrade(w, "rj45");
    assert.ok(r.ok); assert.equal(r.proRank, 1);
  });

  it("uložený počet výhier ostáva; od 100 výhier ide PRO, uložené PRO ostáva PRO", () => {
    const base = T.starterDeck();
    const mk = (wins: number, proRank = 0, bp = 1) => {
      const owned = { ...base.owned, rj45: { ...base.owned.rj45!, wins, ...(proRank ? { proRank: proRank as 1 } : {}) } };
      return T.sanitizeDeckState({ ...base, owned, blueprints: bp ? { rj45: bp } : {} });
    };
    // Hráč so 150 uloženými výhrami (starý limit 200) má PRO odomknuté podľa nového limitu
    const saved = mk(150);
    assert.equal(T.winsOf(saved, "rj45"), 150);
    assert.equal(T.canProUpgrade(saved, "rj45").ok, true);
    assert.equal(T.canProUpgrade(saved, "rj45").winsNeed, 100);
    assert.equal(T.canProUpgrade(mk(100), "rj45").ok, true);
    assert.equal(T.canProUpgrade(mk(99), "rj45").ok, false);
    // Aj pri 100+ výhrach sa počítadlo odomyká až po duplikáte
    assert.equal(T.canProUpgrade(mk(150, 0, 0), "rj45").reason, "Vyžaduje duplikát pre postup");
    // Už uložené PRO ostáva PRO aj s menej než 100 výhrami
    const pro = mk(40, 1, 2);
    assert.equal(T.proRankOf(pro, "rj45"), 1);
    assert.equal(T.winsOf(pro, "rj45"), 40);
    // PRO PLUS / PRO MAX / ULTRA ďalej žerú iba duplikát, bez limitu výhier
    let f = mk(0, 1, 3);
    for (const expected of [2, 3, 4] as const) {
      const u = T.applyProUpgrade(f, "rj45");
      assert.ok(u.ok); assert.equal(u.proRank, expected);
      f = u.state;
    }
  });
});

describe("4 nové symboly 30. 12. 2026: 5G NA DOMA (COVID-27-PREMIUM, VYJEBANÝ MOZOG, Firewall Intense, Nádrž Anna)", () => {
  const NEW: readonly [string, string, SlotNo, PayId, string, number, readonly number[], readonly number[]][] = [
    ["covid-27-premium", "pdf-covid-27-premium", 8, "pdf", "COVID-27-PREMIUM", 3.76, [37.6, 94, 188], [54.16, 135.4, 270.8]],
    ["vyjebany-mozog", "meter-vyjebany-mozog", 7, "meter", "VYJEBANÝ MOZOG", 3.22, [8.05, 32.2, 80.5], [11.38, 45.52, 113.8]],
    ["firewall-intense", "hap-firewall-intense", 3, "hap", "Firewall Intense", 2.08, [1.04, 2.08, 10.4], [1.36, 2.73, 13.64]],
    ["nadrz-anna", "case-nadrz-anna", 6, "case", "Nádrž Anna", 2.68, [4.02, 5.36, 32.16], [5.53, 7.38, 44.26]],
  ];
  it("obsadili voľné miesta 5G NA DOMA (slot 8, 7, 3, 6), priehľadný WebP 512×512 s verziou v adrese", () => {
    assert.deepEqual(DRIVE_SYMBOLS.slice(-9, -5).map((d) => d.id), NEW.map((n) => n[1]));
    for (const [slug, id, slot, payId, name] of NEW) {
      const d = symbolDef(id)!;
      assert.ok(d, id);
      assert.deepEqual([d.slot, d.payId, d.tierIndex, d.name], [slot, payId, 6, name]);
      assert.equal(DECK_TIERS[d.tierIndex]!.name, "5G NA DOMA");
      assert.ok(d.src.startsWith("/deck/symbols/" + slug + ".webp?v="), d.src);
      assert.ok(d.quip.length > 0, slug + " má hlášku");
      const buf = readFileSync(new URL("../../../public" + d.src.split("?")[0], import.meta.url));
      assert.equal(buf.subarray(8, 12).toString("ascii"), "WEBP");
      assert.equal(buf.subarray(12, 16).toString("ascii"), "VP8X", slug + " nesie alfa kanál");
      assert.ok((buf[20]! & 0x10) !== 0, slug + " má príznak alfa");
      assert.deepEqual([buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1], [512, 512]);
      assert.equal(DECK_SYMBOLS.filter((x) => x.slot === slot && x.tierIndex === 6).length, 1, "miesto bolo voľné a je obsadené raz");
    }
  });
  it("držia štandardnú krivku tieru a výplaty na leveli 1 a 10", () => {
    for (const [, id, slot, , , pay1, lv1, lv10] of NEW) {
      const d = symbolDef(id)!;
      const st = T.tierStats(slot, 6);
      assert.deepEqual([d.basePower, d.powerStep, d.basePayMult, d.payStep], [st.basePower, st.powerStep, st.basePayMult, st.payStep]);
      assert.equal(T.symbolPayMult(d, 1), pay1);
      assert.deepEqual(T.symbolTierPayouts(d, 1, 4000).rows.map((r) => r.x), lv1);
      assert.deepEqual(T.symbolTierPayouts(d, 10, 4000).rows.map((r) => +r.x.toFixed(2)), lv10);
      for (const o of symbolsForSlot(slot)) if (o.id !== id) assert.ok(T.symbolPayMult(o, 1) < pay1, o.id);
    }
  });
  it("staršie karty slotov 3, 6, 7 a 8 ostali na svojom mieste, ID a tieri", () => {
    assert.deepEqual(symbolsForSlot(3).map((x) => x.id), ["hap", "hap-t2", "hap-9mm-pro", "hap-securoserv", "hap-ftthaf-3", "hap-firewall-intense"]);
    assert.deepEqual(symbolsForSlot(6).map((x) => x.id), ["case", "case-t2", "case-kolegov-prasok", "case-santa-mikulas", "case-jingle-bills", "case-nadrz-anna"]);
    assert.deepEqual(symbolsForSlot(7).map((x) => x.id), ["meter", "meter-t2", "meter-firemne-palivo", "meter-zvaracka-fx39", "meter-bordel", "meter-liget-rack", "meter-vyjebany-mozog"]);
    assert.deepEqual(symbolsForSlot(8).map((x) => x.id), ["pdf", "pdf-t2", "pdf-excel", "pdf-lidl-kukla", "pdf-trash-cash", "pdf-doktor-magneto", "pdf-covid-27-premium"]);
  });
  it("odomknú sa blueprintom, nasadia len do svojho slotu a valce dostanú ich art, názov a násobič", () => {
    for (const [, id, slot, payId, name, pay1] of NEW) {
      const d = symbolDef(id)!;
      const u = applyUnlockBlueprint({ ...starterDeck(), blueprints: { [id]: 1 } }, id, RICH);
      assert.ok(u.ok, id);
      const other = (slot === 8 ? 7 : 8) as SlotNo;
      assert.equal(swapSlotSymbol(u.state, other, id).ok, false);
      const w = swapSlotSymbol(u.state, slot, id);
      assert.ok(w.ok, id);
      assert.equal(sanitizeDeckState(JSON.parse(JSON.stringify(w.state))).equipped[slot - 1], id);
      assert.equal(T.deckPayBoost(w.state)[payId], pay1);
      assert.equal(T.deckPayNames(w.state)[payId], name);
      assert.equal(T.deckReelArt(w.state)[payId], d.src);
    }
  });
  it("padajú ako bežné blueprinty tieru 5G NA DOMA z balíčkov od DUO vyššie, všetky štyri rovnakým dielom", () => {
    const ids = NEW.map((n) => n[1]);
    for (let t = 0; t < 5; t++) for (const id of ids) assert.ok(!packBlueprintPool(t).some((x) => x.id === id), id + " v balíčku " + t);
    for (let t = 5; t < 9; t++) {
      const pool = packBlueprintPool(t);
      for (const id of ids) assert.ok(pool.some((x) => x.id === id), id + " v balíčku " + t);
      const tierCards = DECK_SYMBOLS.filter((x) => x.tierIndex === 6).map((x) => x.id).sort();
      assert.deepEqual(tierCards, [...ids, "arris-khokooo", "router-varila-mysicka-babicku", "rj45-ice-scream", "roof-kybel-prekurzorov", "dacia-paincakes"].sort(), "tier 5G NA DOMA má štyri pôvodné karty, Khokooo, Myšička varila babičku, Ice Scream, Kýbel prekurzorov a Paincakes");
    }
    const rng = createRng(3012);
    const hits: Record<string, number> = {};
    for (let i = 0; i < 200000; i++) {
      const id = T.rollPackBlueprint(6, rng);
      if (id && ids.includes(id)) hits[id] = (hits[id] ?? 0) + 1;
    }
    const counts = ids.map((id) => hits[id] ?? 0);
    const min = Math.min(...counts);
    const max = Math.max(...counts);
    assert.ok(min > 800, JSON.stringify(hits));
    assert.ok((max - min) / (max + min) < 0.08, "rovnaký diel " + JSON.stringify(hits));
  });
  it("efekt pri výhre má len COVID-27-PREMIUM", () => {
    assert.ok(T.hasPremiumWinFx(symbolDef("pdf-covid-27-premium")!.src));
    for (const o of DECK_SYMBOLS) if (o.id !== "pdf-covid-27-premium") assert.ok(!T.hasPremiumWinFx(o.src), o.id);
    assert.ok(!T.hasPremiumWinFx(undefined));
  });
});

describe("nový symbol 30. 12. 2026: Khokooo (5G NA DOMA, slot 5)", () => {
  it("obsadil voľné miesto 5G NA DOMA slot 5, priehľadný WebP 512×512", () => {
    const d = symbolDef("arris-khokooo")!;
    assert.ok(d);
    assert.deepEqual([d.slot, d.payId, d.tierIndex, d.name], [5, "arris", 6, "Khokooo"]);
    assert.equal(DECK_TIERS[d.tierIndex]!.name, "5G NA DOMA");
    assert.ok(d.src.startsWith("/deck/symbols/khokooo.webp?v="), d.src);
    assert.ok(d.quip.length > 0);
    const buf = readFileSync(new URL("../../../public" + d.src.split("?")[0], import.meta.url));
    assert.equal(buf.subarray(8, 12).toString("ascii"), "WEBP");
    assert.equal(buf.subarray(12, 16).toString("ascii"), "VP8X");
    assert.ok((buf[20]! & 0x10) !== 0);
    assert.deepEqual([buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1], [512, 512]);
    assert.equal(DECK_SYMBOLS.filter((x) => x.slot === 5 && x.tierIndex === 6).length, 1);
  });
  it("drží štandardnú krivku tieru a staršie karty slotu 5 ostali", () => {
    const d = symbolDef("arris-khokooo")!;
    const st = T.tierStats(5, 6);
    assert.deepEqual([d.basePower, d.powerStep, d.basePayMult, d.payStep], [st.basePower, st.powerStep, st.basePayMult, st.payStep]);
    assert.equal(T.symbolPayMult(d, 1), 2.5);
    assert.deepEqual(T.symbolTierPayouts(d, 1, 4000).rows.map((r) => r.x), [2.5, 3.75, 25]);
    assert.deepEqual(T.symbolTierPayouts(d, 10, 4000).rows.map((r) => +r.x.toFixed(2)), [3.4, 5.1, 34]);
    assert.deepEqual(symbolsForSlot(5).map((x) => x.id), ["arris", "arris-t2", "arris-heny-kuracie", "arris-hrncek-papez", "arris-santa-wolt", "arris-khokooo"]);
  });
  it("odomkne sa blueprintom a nasadí len do slotu 5", () => {
    const id = "arris-khokooo";
    const u = applyUnlockBlueprint({ ...starterDeck(), blueprints: { [id]: 1 } }, id, RICH);
    assert.ok(u.ok);
    assert.equal(swapSlotSymbol(u.state, 6, id).ok, false);
    const w = swapSlotSymbol(u.state, 5, id);
    assert.ok(w.ok);
    assert.equal(sanitizeDeckState(JSON.parse(JSON.stringify(w.state))).equipped[4], id);
    assert.equal(T.deckPayBoost(w.state).arris, 2.5);
    assert.equal(T.deckPayNames(w.state).arris, "Khokooo");
    assert.equal(T.deckReelArt(w.state).arris, symbolDef(id)!.src);
  });
  it("padá ako bežný blueprint 5G NA DOMA z balíčkov od DUO vyššie", () => {
    const id = "arris-khokooo";
    for (let t = 0; t < 5; t++) assert.ok(!packBlueprintPool(t).some((x) => x.id === id), "balíček " + t);
    for (let t = 5; t < 9; t++) assert.ok(packBlueprintPool(t).some((x) => x.id === id), "balíček " + t);
  });
});

describe("nový symbol 30. 12. 2026: Myšička varila babičku (5G NA DOMA, slot 2)", () => {
  it("obsadil voľné miesto 5G NA DOMA slot 2, priehľadný WebP 512×512", () => {
    const d = symbolDef("router-varila-mysicka-babicku")!;
    assert.ok(d);
    assert.deepEqual([d.slot, d.payId, d.tierIndex, d.name], [2, "router", 6, "Myšička varila babičku"]);
    assert.equal(DECK_TIERS[d.tierIndex]!.name, "5G NA DOMA");
    assert.ok(d.src.startsWith("/deck/symbols/varila-mysicka-babicku.webp?v="), d.src);
    assert.ok(d.quip.length > 0);
    const buf = readFileSync(new URL("../../../public" + d.src.split("?")[0], import.meta.url));
    assert.equal(buf.subarray(8, 12).toString("ascii"), "WEBP");
    assert.equal(buf.subarray(12, 16).toString("ascii"), "VP8X");
    assert.ok((buf[20]! & 0x10) !== 0);
    assert.deepEqual([buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1], [512, 512]);
    assert.equal(DECK_SYMBOLS.filter((x) => x.slot === 2 && x.tierIndex === 6).length, 1);
  });
  it("drží štandardnú krivku tieru a staršie karty slotu 2 ostali", () => {
    const d = symbolDef("router-varila-mysicka-babicku")!;
    const st = T.tierStats(2, 6);
    assert.deepEqual([d.basePower, d.powerStep, d.basePayMult, d.payStep], [st.basePower, st.powerStep, st.basePayMult, st.payStep]);
    assert.equal(T.symbolPayMult(d, 1), 1.96);
    assert.deepEqual(T.symbolTierPayouts(d, 1, 4000).rows.map((r) => r.x), [0.784, 1.764, 7.84]);
    assert.deepEqual(T.symbolTierPayouts(d, 10, 4000).rows.map((r) => +r.x.toFixed(2)), [1.01, 2.28, 10.14]);
    assert.deepEqual(symbolsForSlot(2).map((x) => x.id), ["router", "router-t2", "router-sfp-modul", "router-hello-kitty-prsten", "router-stetka", "router-humenne-avengers", "router-varila-mysicka-babicku"]);
  });
  it("odomkne sa blueprintom a nasadí len do slotu 2", () => {
    const id = "router-varila-mysicka-babicku";
    const u = applyUnlockBlueprint({ ...starterDeck(), blueprints: { [id]: 1 } }, id, RICH);
    assert.ok(u.ok);
    assert.equal(swapSlotSymbol(u.state, 4, id).ok, false);
    const w = swapSlotSymbol(u.state, 2, id);
    assert.ok(w.ok);
    assert.equal(sanitizeDeckState(JSON.parse(JSON.stringify(w.state))).equipped[1], id);
    assert.equal(T.deckPayBoost(w.state).router, 1.96);
    assert.equal(T.deckPayNames(w.state).router, "Myšička varila babičku");
    assert.equal(T.deckReelArt(w.state).router, symbolDef(id)!.src);
  });
  it("padá ako bežný blueprint 5G NA DOMA z balíčkov od DUO vyššie", () => {
    const id = "router-varila-mysicka-babicku";
    for (let t = 0; t < 5; t++) assert.ok(!packBlueprintPool(t).some((x) => x.id === id), "balíček " + t);
    for (let t = 5; t < 9; t++) assert.ok(packBlueprintPool(t).some((x) => x.id === id), "balíček " + t);
  });
});

describe("nový symbol 30. 12. 2026: Ice Scream (5G NA DOMA, slot 1)", () => {
  it("obsadil voľné miesto 5G NA DOMA slot 1, priehľadný WebP 512×512", () => {
    const d = symbolDef("rj45-ice-scream")!;
    assert.ok(d);
    assert.deepEqual([d.slot, d.payId, d.tierIndex, d.name], [1, "rj45", 6, "Ice Scream"]);
    assert.equal(DECK_TIERS[d.tierIndex]!.name, "5G NA DOMA");
    assert.ok(d.src.startsWith("/deck/symbols/ice-scream.webp?v="), d.src);
    assert.ok(d.quip.length > 0);
    const buf = readFileSync(new URL("../../../public" + d.src.split("?")[0], import.meta.url));
    assert.equal(buf.subarray(8, 12).toString("ascii"), "WEBP");
    assert.equal(buf.subarray(12, 16).toString("ascii"), "VP8X");
    assert.ok((buf[20]! & 0x10) !== 0);
    assert.deepEqual([buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1], [512, 512]);
    assert.equal(DECK_SYMBOLS.filter((x) => x.slot === 1 && x.tierIndex === 6).length, 1);
  });
  it("drží štandardnú krivku tieru a staršie karty slotu 1 ostali", () => {
    const d = symbolDef("rj45-ice-scream")!;
    const st = T.tierStats(1, 6);
    assert.deepEqual([d.basePower, d.powerStep, d.basePayMult, d.payStep], [st.basePower, st.powerStep, st.basePayMult, st.payStep]);
    assert.equal(T.symbolPayMult(d, 1), 1.6);
    assert.deepEqual(T.symbolTierPayouts(d, 1, 4000).rows.map((r) => r.x), [0.4, 1.2, 3.2]);
    assert.deepEqual(T.symbolTierPayouts(d, 10, 4000).rows.map((r) => +r.x.toFixed(2)), [0.49, 1.47, 3.92]);
    assert.deepEqual(symbolsForSlot(1).map((x) => x.id), ["rj45", "rj45-t2", "rj45-dr-fetker", "rj45-sc-patchcord", "rj45-brokolnica", "rj45-skibidi-toilet", "rj45-ice-scream"]);
  });
  it("odomkne sa blueprintom a nasadí len do slotu 1", () => {
    const id = "rj45-ice-scream";
    const u = applyUnlockBlueprint({ ...starterDeck(), blueprints: { [id]: 1 } }, id, RICH);
    assert.ok(u.ok);
    assert.equal(swapSlotSymbol(u.state, 2, id).ok, false);
    const w = swapSlotSymbol(u.state, 1, id);
    assert.ok(w.ok);
    assert.equal(sanitizeDeckState(JSON.parse(JSON.stringify(w.state))).equipped[0], id);
    assert.equal(T.deckPayBoost(w.state).rj45, 1.6);
    assert.equal(T.deckPayNames(w.state).rj45, "Ice Scream");
    assert.equal(T.deckReelArt(w.state).rj45, symbolDef(id)!.src);
  });
  it("padá ako bežný blueprint 5G NA DOMA z balíčkov od DUO vyššie", () => {
    const id = "rj45-ice-scream";
    for (let t = 0; t < 5; t++) assert.ok(!packBlueprintPool(t).some((x) => x.id === id), "balíček " + t);
    for (let t = 5; t < 9; t++) assert.ok(packBlueprintPool(t).some((x) => x.id === id), "balíček " + t);
  });
});

describe("nový symbol 30. 12. 2026: Kýbel prekurzorov (5G NA DOMA, slot 4)", () => {
  it("obsadil voľné miesto 5G NA DOMA slot 4, priehľadný WebP 512×512 a popis Allnature", () => {
    const d = symbolDef("roof-kybel-prekurzorov")!;
    assert.ok(d);
    assert.deepEqual([d.slot, d.payId, d.tierIndex, d.name], [4, "roof", 6, "Kýbel prekurzorov"]);
    assert.equal(DECK_TIERS[d.tierIndex]!.name, "5G NA DOMA");
    assert.equal(d.quip, "Allnature. Organicky, lokálne, nelegálne.");
    assert.ok(d.src.startsWith("/deck/symbols/kybel-prekurzorov.webp?v="), d.src);
    const buf = readFileSync(new URL("../../../public" + d.src.split("?")[0], import.meta.url));
    assert.equal(buf.subarray(8, 12).toString("ascii"), "WEBP");
    assert.equal(buf.subarray(12, 16).toString("ascii"), "VP8X");
    assert.ok((buf[20]! & 0x10) !== 0);
    assert.deepEqual([buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1], [512, 512]);
    assert.equal(DECK_SYMBOLS.filter((x) => x.slot === 4 && x.tierIndex === 6).length, 1);
  });
  it("má výplatu stiahnutú na 89 % krivky tieru a staršie karty slotu 4 ostali", () => {
    const d = symbolDef("roof-kybel-prekurzorov")!;
    const st = T.tierStats(4, 6);
    assert.deepEqual([d.basePower, d.powerStep], [st.basePower, st.powerStep]);
    assert.ok(d.basePayMult < st.basePayMult && d.payStep < st.payStep, "výplata je pod krivkou tieru");
    assert.equal(T.symbolPayMult(d, 1), 2.12);
    assert.deepEqual(T.symbolTierPayouts(d, 1, 4000).rows.map((r) => r.x), [1.696, 2.544, 16.96]);
    assert.deepEqual(T.symbolTierPayouts(d, 10, 4000).rows.map((r) => +r.x.toFixed(2)), [2.29, 3.43, 22.86]);
    assert.ok(T.symbolPayMult(d, 1) > T.symbolPayMult(symbolDef("roof-filter-picovin")!, 1), "stále silnejší než OPTIKA karta slotu 4");
    assert.deepEqual(symbolsForSlot(4).map((x) => x.id), ["roof", "roof-t2", "roof-pozostalost-komoda", "roof-domaci-automat-babicky", "roof-filter-picovin", "roof-kybel-prekurzorov"]);
  });
  it("odomkne sa blueprintom a nasadí len do slotu 4", () => {
    const id = "roof-kybel-prekurzorov";
    const u = applyUnlockBlueprint({ ...starterDeck(), blueprints: { [id]: 1 } }, id, RICH);
    assert.ok(u.ok);
    assert.equal(swapSlotSymbol(u.state, 5, id).ok, false);
    const w = swapSlotSymbol(u.state, 4, id);
    assert.ok(w.ok);
    assert.equal(sanitizeDeckState(JSON.parse(JSON.stringify(w.state))).equipped[3], id);
    assert.equal(T.deckPayBoost(w.state).roof, 2.12);
    assert.equal(T.deckPayNames(w.state).roof, "Kýbel prekurzorov");
    assert.equal(T.deckReelArt(w.state).roof, symbolDef(id)!.src);
  });
  it("padá ako bežný blueprint 5G NA DOMA z balíčkov od DUO vyššie", () => {
    const id = "roof-kybel-prekurzorov";
    for (let t = 0; t < 5; t++) assert.ok(!packBlueprintPool(t).some((x) => x.id === id), "balíček " + t);
    for (let t = 5; t < 9; t++) assert.ok(packBlueprintPool(t).some((x) => x.id === id), "balíček " + t);
  });
});

describe("nový symbol 31. 12. 2026: Paincakes (5G NA DOMA, slot 9)", () => {
  const id = "dacia-paincakes";
  it("obsadil posledné voľné miesto 5G NA DOMA slot 9, priehľadný WebP 512×512", () => {
    const d = symbolDef(id)!;
    assert.ok(d);
    assert.deepEqual([d.slot, d.payId, d.tierIndex, d.name], [9, "dacia", 6, "Paincakes"]);
    assert.equal(DECK_TIERS[d.tierIndex]!.name, "5G NA DOMA");
    assert.equal(d.quip, "Raňajky od Waltera. Modré kryštáliky v cene, otázky navyše nie.");
    assert.ok(d.src.startsWith("/deck/symbols/paincakes.webp?v="), d.src);
    const buf = readFileSync(new URL("../../../public" + d.src.split("?")[0], import.meta.url));
    assert.equal(buf.subarray(8, 12).toString("ascii"), "WEBP");
    assert.equal(buf.subarray(12, 16).toString("ascii"), "VP8X");
    assert.ok((buf[20]! & 0x10) !== 0);
    assert.deepEqual([buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1], [512, 512]);
    assert.deepEqual(DECK_SYMBOLS.filter((x) => x.tierIndex === 6).map((x) => x.slot).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
  it("má jednotnú silu podľa krivky tieru a výplatu na 95 %; staršie karty slotu 9 ostali", () => {
    const d = symbolDef(id)!;
    const st = T.tierStats(9, 6);
    assert.deepEqual([d.basePower, d.powerStep], [st.basePower, st.powerStep]);
    assert.deepEqual([T.symbolPower(d, 1), T.symbolPower(d, 10), T.symbolPower(d, 10, 1), T.symbolPower(d, 10, 4)], [3297, 4247, 5861, 6740]);
    for (const pr of [0, 1, 2, 3, 4] as const) assert.equal(T.symbolDisplayPower(d, 10, pr), T.symbolPower(d, 10, pr));
    assert.ok(d.basePayMult < st.basePayMult && d.payStep < st.payStep, "výplata je pod krivkou tieru");
    assert.equal(T.symbolPayMult(d, 1), 2.77);
    assert.deepEqual(T.symbolTierPayouts(d, 1, 4000).rows.map((r) => r.x), [5.54, 13.85, 41.55]);
    assert.deepEqual(T.symbolTierPayouts(d, 10, 4000).rows.map((r) => +r.x.toFixed(2)), [7.74, 19.34, 58.02]);
    assert.deepEqual(symbolsForSlot(9).map((x) => x.id), ["dacia", "dacia-t2", "dacia-motorak-812", "dacia-continental-surprise", "dacia-lambo-777", "dacia-titanic", "dacia-paincakes"]);
  });
  it("odomkne sa blueprintom a nasadí len do slotu 9", () => {
    const u = applyUnlockBlueprint({ ...starterDeck(), blueprints: { [id]: 1 } }, id, RICH);
    assert.ok(u.ok);
    assert.equal(swapSlotSymbol(u.state, 5, id).ok, false);
    const w = swapSlotSymbol(u.state, 9, id);
    assert.ok(w.ok);
    assert.equal(sanitizeDeckState(JSON.parse(JSON.stringify(w.state))).equipped[8], id);
    assert.equal(T.deckPayBoost(w.state).dacia, 2.77);
    assert.equal(T.deckPayNames(w.state).dacia, "Paincakes");
    assert.equal(T.deckReelArt(w.state).dacia, symbolDef(id)!.src);
  });
  it("padá ako bežný blueprint 5G NA DOMA z balíčkov od DUO vyššie", () => {
    for (let t = 0; t < 5; t++) assert.ok(!packBlueprintPool(t).some((x) => x.id === id), "balíček " + t);
    for (let t = 5; t < 9; t++) assert.ok(packBlueprintPool(t).some((x) => x.id === id), "balíček " + t);
  });
});
