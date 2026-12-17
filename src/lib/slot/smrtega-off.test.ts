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

  it("ULT-40: the game client has no SMRŤ EGA code left (RP is gone), so it never calls ego_* RPCs", () => {
    const game = read("../../components/slot/SlotGame.tsx");
    const board = read("../../components/slot/Leaderboard.tsx");
    const hook = read("../../hooks/use-slot-game.ts");
    for (const src of [game, board, hook]) {
      assert.doesNotMatch(src, /useSmrtEga|EgoDock|SmrtEgaCard|egoProgress|egoPay|ego_current|ego_report/);
    }
    assert.match(game, /is-jp-only/);
    assert.doesNotMatch(board, /EVENT/);
    for (const f of ["../../components/slot/layouts.css", "../../components/slot/reel-lock.css"]) {
      const css = read(f);
      assert.match(css, /\.is-jp-only/);
      assert.doesNotMatch(css, /^\s*\.?(fold-cover|shell-pwa)\)/m, "no selector broken inside :is()");
    }
  });
});
