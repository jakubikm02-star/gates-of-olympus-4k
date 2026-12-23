/**
 * Regresný test pre soft-lock v Kolese nešťastia (KolesoBonus.tsx).
 * Overuje opravu ReferenceError (`fin is not defined` v doStep), zlúčenie kontra + bonusKontra
 * aj priebeh všetkých typov výsekov v normálnom aj Zlatom bonuse s manuálnym výberom (VYBERÁM).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createRng } from "./engine.ts";
import { KOLESO_SLICES, kolesoWheel, playKoleso } from "./koleso.ts";
import { emptyParts, mergeKontraDrops } from "./deck.ts";

const kolesoBonusPath = resolve(process.cwd(), "src/components/slot/KolesoBonus.tsx");

describe("KolesoBonus soft-lock regression", () => {
  it("doStep nepoužíva nedefinované fin.gold a run() má .catch poistku proti zamrznutiu", () => {
    const src = readFileSync(kolesoBonusPath, "utf8");
    expect(src).not.toContain("kolesoWheel(fin.gold)");
    expect(src).toContain("kolesoWheel(cur.gold)[st.seg]");
    expect(src).toContain("void run().catch(");
    expect(src).toContain("mergeKontraDrops(st.kontra, st.bonusKontra)");
  });

  it("Zlatý bonus: dopad na KONTRABAND v 1. točení aj manuálny výber (VYBERÁM) prejdú všetky kroky bez chyby", () => {
    // Nájdi deterministický seed, kde 1. točenie (step 0) padne na KONTRABAND na Zlatom kolese
    let seed = -1;
    for (let s = 1; s < 500; s++) {
      const p = playKoleso(createRng(s), { gold: true, gain: 1.57, vip: 1 });
      if (p.steps[0]?.kind === "kontra") {
        seed = s;
        break;
      }
    }
    expect(seed).toBeGreaterThan(0);

    const replay = (picks: (string | null)[]) =>
      playKoleso(createRng(seed), { gold: true, gain: 1.57, vip: 1, picks });

    let cur = replay([]);
    const wheel = kolesoWheel(cur.gold);
    expect(wheel).toHaveLength(KOLESO_SLICES);

    const picks: (string | null)[] = [];
    for (let i = 0; i < cur.steps.length; i++) {
      const st0 = cur.steps[i];
      const seg = kolesoWheel(cur.gold)[st0.seg];
      expect(seg).toBeDefined();
      expect(seg.kind).toBe(st0.kind);

      if (st0.kind === "kontra") {
        expect(st0.kontra).toBeDefined();
      }

      // Simuluj manuálny výber posledného ponúknutého písmena (VYBERÁM)
      if ((st0.kind === "val" || st0.kind === "vowel") && st0.offer && st0.offer.length > 0 && st0.pickNo >= 0) {
        const chosen = st0.offer[st0.offer.length - 1];
        while (picks.length < st0.pickNo) picks.push(null);
        picks[st0.pickNo] = chosen;
        cur = replay(picks);
        expect(cur.steps[i]).toBeDefined();
        expect(cur.steps[i].letter).toBe(chosen);
      }
    }
    expect(cur.steps.length).toBeGreaterThan(0);
    expect(Number.isFinite(cur.totalX)).toBe(true);
  });

  it("zlúčenie st.kontra a st.bonusKontra zachová všetky rôzne dieliky aj žetóny", () => {
    const aParts = emptyParts();
    aParts.paas = 1;
    const bParts = emptyParts();
    bParts.pokuta = 2;
    const merged = mergeKontraDrops({ parts: aParts, tokens: 1 }, { parts: bParts, tokens: 0 });
    expect(merged.parts.paas).toBe(1);
    expect(merged.parts.pokuta).toBe(2);
    expect(merged.tokens).toBe(1);
  });
});
