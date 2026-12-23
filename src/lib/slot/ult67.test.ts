import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { createRng } from "./engine.ts";
import { playZbox, ZBOX_CAP_X } from "./zbox.ts";
import { playKoleso, KOLESO_CAP_X, KOLESO_GOLD_WHEEL, kolesoWheel } from "./koleso.ts";
import { dealPickBoard } from "./pick-bonus.ts";
import { goldBoard, kontrolaRegularX } from "./zlaty.ts";
import { fsSpinX } from "./zasah.ts";
import { grantFreePack, hasKontraDrop, starterDeck, DECK_PACKS } from "./deck.ts";
import { tiketBuyEstimate, tiketNeedsBuy, tiketSpinDecide } from "./tiket-spin.ts";
import type { JobCard } from "./spend.ts";

describe("ULT-67: bonusy bez stropu, odmeny a tiket spin", () => {
  it("1. Žiadny umelý strop v Ž-BOXe, Kolese ani 4KA TV", () => {
    assert.equal(ZBOX_CAP_X, Infinity);
    assert.equal(KOLESO_CAP_X, Infinity);

    // Ž-BOX: pri vysokom výhernom behu sa nič neorezáva na 30× ani 100×
    let sawOver30Zbox = false;
    for (let seed = 1; seed <= 400; seed++) {
      const p = playZbox(createRng(seed), { vip: [5, 5], q: 0.4, gold: true });
      assert.equal(p.capped, false);
      assert.equal(p.totalX, p.grossX);
      if (p.grossX > 30) sawOver30Zbox = true;
    }
    assert.ok(sawOver30Zbox, "Ž-BOX mal aspoň raz presiahnuť 30× bez orezania");

    // KOLESO: pri vysokom výhernom behu sa nič neorezáva na 30× ani 100×
    let sawOver30Kol = false;
    for (let seed = 1; seed <= 400; seed++) {
      const p = playKoleso(createRng(seed), { vip: 1, gain: 2.5, gold: true });
      assert.equal(p.capped, false);
      assert.ok(Math.abs(p.totalX - (p.grossX + p.vip)) < 1e-4);
      if (p.grossX > 30) sawOver30Kol = true;
    }
    assert.ok(sawOver30Kol, "KOLESO malo aspoň raz presiahnuť 30× bez orezania");

    // 4KA TV free spin s Infinity stropom: 6000× neorezané
    const fs = fsSpinX(3000, true, Infinity);
    assert.equal(fs.paidX, 6000);
    assert.equal(fs.hitMax, false);
  });

  it("2. Zlaté Koleso (SIM karta): negatívne dieliky nahradené náhodným kontrabandom vrátane Jebalginu", () => {
    const w = kolesoWheel(true);
    assert.equal(w.length, 16);
    assert.equal(w, KOLESO_GOLD_WHEEL);
    for (const bad of ["bankrot", "lost", "tax", "exek"] as const) {
      assert.equal(w.filter((s) => s.kind === bad).length, 0, `Zlaté koleso nesmie mať ${bad}`);
    }
    assert.equal(w.filter((s) => s.kind === "kontra").length, 4);

    let sawKontraSlice = false;
    let sawJebalgin = false;
    for (let seed = 1; seed <= 120; seed++) {
      const p = playKoleso(createRng(seed), { gold: true });
      for (const st of p.steps) {
        if (st.kind === "kontra") {
          sawKontraSlice = true;
          assert.ok(st.kontra && st.kontra.label.length > 0);
          if (st.kontra.tokens > 0) sawJebalgin = true;
        }
      }
      assert.ok(hasKontraDrop(p.kontraDrops), "Koleso vždy nesie aspoň garantovaný kontraband");
    }
    assert.ok(sawKontraSlice, "Zlaté koleso padlo na dielik KONTRABAND");
    assert.ok(sawJebalgin, "Zlaté koleso dalo aj Jebalgin 400");
  });

  it("3. Zlatá Kontrola: namiesto zlatého lístka balík aktuálneho tieru", () => {
    const tiles = dealPickBoard(createRng(42));
    const g = goldBoard(tiles, 0.5, 1, 20, "Balíček SLOBODA");
    const zlata = g.find((t) => t.kind === "zlata");
    assert.ok(zlata, "Na mape je zlatý bod");
    assert.equal(zlata.packReward, true);
    assert.equal(zlata.payX, 0);
    assert.equal(zlata.note, "Balíček SLOBODA");
    assert.equal(kontrolaRegularX(g, g.map((t) => t.id === zlata.id), false, 3.5), 3.5);

    const st0 = starterDeck();
    const res = grantFreePack(st0, 2, createRng(7));
    assert.equal(res.pack.id, DECK_PACKS[2]!.id);
    assert.equal(res.state.tokens, st0.tokens, "Zadarmo bez odrátania Jebalginu");
    const gainedParts = Object.values(res.loot.parts).reduce((a, b) => a + b, 0);
    assert.equal(gainedParts, DECK_PACKS[2]!.parts);
  });

  it("4 & 5. Ž-BOX: kontraband v náhodných oknách + pribalený garantovaný kontraband; Koleso na dieliku; runBarBonus bez duplicitného grantDrop", () => {
    let sawKontraWindow = false;
    let sawBundled = false;
    for (let seed = 1; seed <= 120; seed++) {
      const p = playZbox(createRng(seed), { gold: true });
      assert.ok(hasKontraDrop(p.kontraDrops));
      if (p.start.some((x) => Boolean(x.bundledKontra))) sawBundled = true;
      for (const r of p.rounds) {
        for (const par of r.parcels) {
          if (par.kontraOnly) {
            sawKontraWindow = true;
            assert.equal(par.x, 0);
            assert.ok(par.kontra && par.kontra.label.length > 0);
          }
        }
      }
    }
    assert.ok(sawBundled, "Garantovaný kontraband je pribalený k balíku v Ž-BOXe");
    assert.ok(sawKontraWindow, "Ž-BOX dal kontrabandové okno namiesto peňazí");

    // Koleso: garantovaný kontraband je na konkrétnom kroku (dieliku)
    const kp = playKoleso(createRng(15));
    assert.ok(kp.steps.some((st) => Boolean(st.bonusKontra)), "Koleso má bonusKontra pripojený k dieliku");

    // runBarBonus už nevolá duplicitný grantDrop pre koleso/zbox/kontrola
    const hookSrc = readFileSync(new URL("../../hooks/use-slot-game.ts", import.meta.url), "utf8");
    assert.ok(!hookSrc.includes('grantDrop(pend.mode === "koleso"'), "Duplicitný grantDrop na konci runBarBonus je odstránený");
  });

  it("6. Tiket spin pri tikete s kúpou bonusu: detekcia, odhad kreditu a buyMode rozhodovanie", () => {
    const buyJob = {
      id: "j1",
      title: "POHOTOVOSŤ",
      kind: "buy",
      scope: "live",
      need: 5,
      have: 0,
      limit: 30,
      spun: 0,
    } as unknown as JobCard;
    assert.equal(tiketNeedsBuy(buyJob), true);
    const est = tiketBuyEstimate(buyJob, 100);
    assert.equal(est.buysNeeded, 2);
    assert.equal(est.minCredit, 200);
    // ULT-106: odhad číta skutočné JobCard.have / haveB, nikdy NaN.
    const part = tiketBuyEstimate({ ...buyJob, have: 3 } as JobCard, 100);
    assert.equal(part.buysNeeded, 1);
    assert.ok(Number.isFinite(part.minCredit) && part.minCredit === 100);

    const spinJob = {
      id: "j2",
      title: "BEŽNÝ",
      kind: "wins",
      scope: "base",
      need: 3,
      got: 0,
      limit: 20,
      spun: 0,
    } as unknown as JobCard;
    assert.equal(tiketNeedsBuy(spinJob), false);

    // buyMode: povolí keď balance >= buyCost, zastaví keď balance < buyCost
    const ok = tiketSpinDecide({
      trackedId: "j1",
      activeId: "j1",
      sealed: null,
      balance: 100,
      stake: 1,
      freeSpin: false,
      minBet: 0.2,
      buyMode: true,
      buyCost: 100,
    });
    assert.deepEqual(ok, { go: true });

    const low = tiketSpinDecide({
      trackedId: "j1",
      activeId: "j1",
      sealed: null,
      balance: 99.99,
      stake: 1,
      freeSpin: false,
      minBet: 0.2,
      buyMode: true,
      buyCost: 100,
    });
    assert.deepEqual(low, { go: false, stop: "low_balance" });
  });
});
