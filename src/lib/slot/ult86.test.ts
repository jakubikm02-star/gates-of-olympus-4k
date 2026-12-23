import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRng } from "./engine";
import {
  DECK_SYMBOLS,
  PRO_RANK_NAMES,
  duplicateStageLabel,
  duplicateUnlockTarget,
  emptyParts,
  openPack,
  packBlueprintPool,
  packRevealItems,
  packTierDropTable,
  starterDeck,
  symbolDef,
  type DeckState,
  type ProRank,
} from "./deck";
import { highRarityBadge } from "./pack-reveal";

describe("ULT-86: Base symboly v balíkoch, PRO/ULTRA štítky duplicít a potvrdenie rozobratia", () => {
  it("1. packTierDropTable a packBlueprintPool obsahujú základné (tier 0) symboly v každom balíčku so zachovaním WWE váh", () => {
    const baseIds = new Set(DECK_SYMBOLS.filter((s) => s.tierIndex === 0).map((s) => s.id));
    expect(baseIds.size).toBe(9);

    for (const packTier of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
      const tbl = packTierDropTable(packTier, 0);
      const sum = tbl.reduce((a, e) => a + e.weight, 0);
      expect(Math.abs(sum - 1)).toBeLessThan(1e-9);
      const baseEntry = tbl.find((e) => e.tierIndex === 0);
      expect(baseEntry).toBeDefined();
      expect(baseEntry!.weight).toBeGreaterThan(0);

      const pool = packBlueprintPool(packTier, 0);
      expect(pool.some((s) => s.tierIndex === 0)).toBe(true);
      expect(pool.some((s) => s.tierIndex >= 1)).toBe(true);
    }

    // Reálny drop z balíčka padne aj na base (tier 0) symbol aj na vyšší tier
    const droppedBase = new Set<string>();
    const droppedHigher = new Set<string>();
    for (let seed = 1; seed <= 500; seed++) {
      const rich: DeckState = { ...starterDeck(), tokens: 1e6 };
      const res = openPack(rich, "pack-kredit", createRng(seed));
      expect(res.ok).toBe(true);
      if (res.ok && res.loot.blueprint) {
        const def = symbolDef(res.loot.blueprint)!;
        if (def.tierIndex === 0) droppedBase.add(def.id);
        else droppedHigher.add(def.id);
      }
    }
    expect(droppedBase.size).toBeGreaterThan(0);
    expect(droppedHigher.size).toBeGreaterThan(0);
  });

  it("3. duplicateUnlockTarget, duplicateStageLabel, packRevealItems a highRarityBadge vracajú PRO / PRO PLUS / PRO MAX / ULTRA namiesto DUPLICITA", () => {
    const cases: readonly [ProRank, ProRank | null, string, "pro" | "ultra" | "dupe"][] = [
      [0, 1, "PRO", "pro"],
      [1, 2, "PRO PLUS", "pro"],
      [2, 3, "PRO MAX", "pro"],
      [3, 4, "ULTRA", "ultra"],
      [4, null, "DUPLICITA", "dupe"],
    ];

    for (const [rank, expectedNext, expectedLabel, expectedKind] of cases) {
      const owned: DeckState["owned"] = { rj45: { level: 5, proRank: rank } };
      const target = duplicateUnlockTarget(owned, "rj45", 0);
      if (expectedNext === null) {
        expect(target).toBeNull();
      } else {
        expect(target?.nextRank).toBe(expectedNext);
        expect(target?.label).toBe(PRO_RANK_NAMES[expectedNext]);
      }
      expect(duplicateStageLabel(owned, "rj45", 0)).toBe(expectedLabel);

      const parts = emptyParts();
      parts.cip = 1;
      const items = packRevealItems({ parts, blueprint: "rj45" }, owned, {});
      const bp = items.at(-1)!;
      expect(bp.kind).toBe("blueprint");
      if (bp.kind === "blueprint") {
        expect(bp.duplicate).toBe(true);
        expect(bp.unlockStage).toBe(expectedNext ?? undefined);
      }
      expect(highRarityBadge(bp)).toEqual({ text: expectedLabel, kind: expectedKind });
    }

    // Nadbytočná duplicita (hráč už drží 4 duplikáty pre BASE symbol = stačí na ULTRA) -> obyčajná DUPLICITA
    const ownedBase: DeckState["owned"] = { rj45: { level: 3, proRank: 0 } };
    expect(duplicateUnlockTarget(ownedBase, "rj45", 4)).toBeNull();
    expect(duplicateStageLabel(ownedBase, "rj45", 4)).toBe("DUPLICITA");
    expect(duplicateStageLabel(ownedBase, "rj45", 1)).toBe("PRO PLUS");
    expect(duplicateStageLabel(ownedBase, "rj45", 3)).toBe("ULTRA");
  });

  it("2. Potvrdzovací dialóg rozobratia duplicity existuje bez window.confirm a chráni obe miesta (CarPlayDeck aj PackOpeningOverlay)", () => {
    const root = resolve(process.cwd(), "src/components/slot");
    const modal = readFileSync(resolve(root, "DismantleConfirmModal.tsx"), "utf8");
    const deckUi = readFileSync(resolve(root, "CarPlayDeck.tsx"), "utf8");
    const overlayUi = readFileSync(resolve(root, "PackOpeningOverlay.tsx"), "utf8");

    expect(modal).toContain("Si si istý, že chceš rozobrať túto duplicitu?");
    expect(modal).toContain("Zrušiť");
    expect(modal).toContain("Rozobrať");
    expect(modal).not.toContain("window.confirm");

    expect(deckUi).toContain("DismantleConfirmModal");
    expect(deckUi).toContain("setDismantleAsk");
    expect(deckUi).not.toContain("window.confirm");

    expect(overlayUi).toContain("DismantleConfirmModal");
    expect(overlayUi).toContain("setConfirmDismantle(true)");
    expect(overlayUi).not.toContain("window.confirm");
  });
});
