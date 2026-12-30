import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { putBoardPower, setBoardFetcher, boardPowerSyncMissing, cleanBoardPower } from "./board-api.ts";
import { deckPower, starterDeck, tierForPower } from "./deck.ts";

/* ULT-30: rebríček a tier ostatných hráčov. Fetch je vždy mock, produkčný Supabase sa nikdy nevolá. */

type Call = { url: string; body: Record<string, unknown> };

function mock(status: number, calls: Call[]) {
  return async (url: string, init?: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown> });
    return new Response(null, { status });
  };
}

describe("ULT-30: vlastná sila Zostavy na tabuľu", () => {
  beforeEach(() => setBoardFetcher(null));

  it("pošle p_id a zaokrúhlenú silu na board_power_put; rovnakú silu druhýkrát nepošle", async () => {
    const calls: Call[] = [];
    setBoardFetcher(mock(204, calls));
    assert.equal(await putBoardPower("device-1234", 700.4), "ok");
    assert.equal(calls.length, 1);
    assert.ok(calls[0]!.url.endsWith("/rest/v1/rpc/board_power_put"));
    assert.deepEqual(calls[0]!.body, { p_id: "device-1234", p_power: 700 });
    assert.equal(await putBoardPower("device-1234", 700), "same");
    assert.equal(calls.length, 1);
    assert.equal(await putBoardPower("device-1234", 960), "ok", "zmena tieru sa pošle");
    assert.equal(calls.length, 2);
  });

  it("kým SQL nie je spustené (404), zapamätá si to a už nevolá server", async () => {
    const calls: Call[] = [];
    setBoardFetcher(mock(404, calls));
    assert.equal(await putBoardPower("device-1234", 500), "missing");
    assert.equal(boardPowerSyncMissing(), true);
    assert.equal(await putBoardPower("device-1234", 900), "missing");
    assert.equal(calls.length, 1);
  });

  it("neplatné id alebo silu nepošle", async () => {
    const calls: Call[] = [];
    setBoardFetcher(mock(204, calls));
    assert.equal(await putBoardPower("x", 500), "fail");
    assert.equal(await putBoardPower("device-1234", 0), "fail");
    assert.equal(await putBoardPower("device-1234", 250_000), "fail");
    assert.equal(calls.length, 0);
  });

  it("server deck_power → tier ostatných hráčov; 0 (hráč ešte neposlal) = neznáme", () => {
    const rows = [
      { deck_power: 0 },
      { deck_power: 9000 },
      { deck_power: 16000 },
      { deck_power: 20000 },
      { deck_power: 30000 },
      { deck_power: 52000 },
    ].map((r) => cleanBoardPower(r.deck_power));
    assert.deepEqual(rows, [null, 9000, 16000, 20000, 30000, 52000]);
    const min = Math.round(deckPower(starterDeck()));
    assert.equal(min, 9000);
    const names = rows.map((p) => (p === null || p < min ? "—" : tierForPower(p).name));
    assert.deepEqual(names, ["—", "KREDIT", "SLOBODA", "SMART", "OPTIKA", "NEKONEČNO"]);
  });
});
