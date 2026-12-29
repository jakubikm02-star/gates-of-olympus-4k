import assert from "node:assert/strict";
import { afterEach, beforeEach, it, mock } from "node:test";
import { setGameConfig } from "./game-config.ts";
import { clockReply, onServerClock, setServerOffset, syncServerClock } from "./server-day.ts";
import { VIANOCE_END_MS, inSeason, loadState, makeTicket, ticketIdsFor, vianoceAvailable, vianoceEnded } from "./vianoce.ts";

const END = Date.parse("2026-12-29T23:00:00Z");

beforeEach(() => {
  setGameConfig({});
  setServerOffset(0, false);
  mock.timers.enable({ apis: ["Date"], now: END - 1 });
});
afterEach(() => {
  mock.timers.reset();
  setGameConfig({});
  setServerOffset(0, false);
});

it("Christmas features end exactly at midnight on 30 December 2026 in Bratislava", () => {
  assert.equal(VIANOCE_END_MS, END);
  assert.equal(new Date(END).toISOString(), "2026-12-29T23:00:00.000Z");
  assert.equal(vianoceAvailable(false, Date.parse("2026-12-23T22:59:59Z")), false);
  assert.equal(vianoceAvailable(false, Date.parse("2026-12-23T23:00:00Z")), true);
  assert.equal(vianoceEnded(), false);
  assert.equal(vianoceAvailable(), true);
  assert.equal(vianoceAvailable(true), true);
  assert.equal(ticketIdsFor("2026-12-29").length, 8);

  mock.timers.setTime(END);
  assert.equal(vianoceEnded(), true);
  assert.equal(vianoceAvailable(), false);
  assert.equal(vianoceAvailable(true), false);
  assert.equal(inSeason("2026-12-30"), false);
  assert.deepEqual(ticketIdsFor("2026-12-30"), []);
  assert.equal(vianoceAvailable(false, Date.parse("2027-01-06T12:00:00Z")), false);
});

it("prefers server time over the device clock and falls back to the device clock", async () => {
  let notified = 0;
  const off = onServerClock(() => { notified++; });
  try {
    assert.equal(await syncServerClock(async () => { throw new Error("offline"); }, 0), false);
    assert.equal(vianoceAvailable(), true);
    assert.equal(await syncServerClock(async () => new Response(JSON.stringify(clockReply(END + 1000))), 0), true);
    assert.equal(notified, 1);
    assert.equal(vianoceAvailable(), false);

    mock.timers.setTime(END + 60_000);
    assert.equal(await syncServerClock(async () => new Response(JSON.stringify(clockReply(END - 60_000))), 0), true);
    assert.equal(vianoceAvailable(), true);
  } finally {
    off();
  }
});

it("respects admin settings without allowing an extension past the cutoff", () => {
  setGameConfig({ flags: { vianoce: false } });
  assert.equal(vianoceAvailable(), false);
  assert.equal(vianoceAvailable(true), false);
  assert.deepEqual(ticketIdsFor("2026-12-29"), []);

  setGameConfig({ flags: { vianoce: true }, vianoceTo: "2026-12-28" });
  assert.equal(vianoceAvailable(), false);
  assert.equal(vianoceAvailable(true), false);

  setGameConfig({ flags: { vianoce: true }, vianoceTo: "2027-02-28" });
  assert.equal(vianoceAvailable(), true);
  assert.equal(ticketIdsFor("2026-12-29").length, 8);
  mock.timers.setTime(END);
  assert.equal(vianoceAvailable(), false);
  assert.equal(vianoceAvailable(true), false);
  assert.equal(inSeason("2026-12-30"), false);
});

it("reads saved unopened and already credited state without changing it", () => {
  const data = new Map<string, string>();
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => { data.set(k, v); },
    },
  });
  try {
    mock.timers.setTime(END);
    const saved = {
      v: 1,
      openedTier: 0,
      openedAt: "2026-12-28T10:00:00Z",
      gift: { amount: 10, tier: 0 },
      doors: {},
      tickets: [makeTicket("gift-1", 0, 1)],
      paid: ["gift"],
    };
    data.set("parkizmus.vianoce.v1", JSON.stringify(saved));
    const before = data.get("parkizmus.vianoce.v1");
    const loaded = loadState();
    assert.equal(loaded.gift?.amount, 10);
    assert.equal(loaded.tickets[0]?.scratched, false);
    assert.deepEqual(loaded.paid, ["gift"]);
    assert.equal(data.get("parkizmus.vianoce.v1"), before);
    data.set("parkizmus.vianoce.v1", "{broken");
    assert.doesNotThrow(() => loadState());
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
