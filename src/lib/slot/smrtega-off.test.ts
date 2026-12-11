/** SMRŤ EGA is switched off for good (Martin, 12. 12. 2026). Reads sources as text; no network. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { EGO_ENABLED } from "./smrtega.ts";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");

describe("SMRŤ EGA off", () => {
  it("the flag is off", () => {
    assert.equal(EGO_ENABLED, false);
  });

  it("the client never calls ego_current / ego_report while off", () => {
    const hook = read("../../components/slot/SmrtEga.tsx");
    assert.match(hook, /const refresh = useCallback\(async \(\) => \{\s*if \(!EGO_ENABLED\) return;/);
    assert.match(hook, /const sendReport = useCallback\(\(\) => \{\s*if \(!EGO_ENABLED\) return;/);
    assert.match(hook, /if \(!EGO_ENABLED\) return;\s*setSeen\(readEgoSeen\(\)\);/);
  });

  it("dock, attention marks and the EVENT tab are hidden; the jackpot panel keeps its look", () => {
    const game = read("../../components/slot/SlotGame.tsx");
    assert.match(game, /\{!EGO_ENABLED \|\| g\.inFs \? null : \(\s*<EgoDock/);
    assert.doesNotMatch(game, /\{ego\.attention \?/);
    assert.match(game, /is-jp-only/);
    const board = read("../../components/slot/Leaderboard.tsx");
    assert.match(board, /const eventOn = EGO_ENABLED && card === "event"/);
    assert.match(board, /\{tabs \? \(/);
    for (const f of ["../../components/slot/layouts.css", "../../components/slot/reel-lock.css"]) {
      const css = read(f);
      assert.match(css, /\.is-jp-only/);
      assert.doesNotMatch(css, /^\s*\.?(fold-cover|shell-pwa)\)/m, "no selector broken inside :is()");
    }
  });
});
