import { test } from "node:test";
import assert from "node:assert/strict";
import { TICKET_ROT_MS, ticketRotIndex, ticketRotItems } from "./ticket-rot.ts";

test("ULT-56: rotujúci slot – poradie zisk, názov, točenia", () => {
  assert.deepEqual(
    ticketRotItems({ profit: "+9,24 €", name: "OTRS · INKASO", clock: "ešte 32 točenia" }).map((i) => i.key),
    ["profit", "name", "clock"],
  );
});

test("ULT-56: rotujúci slot – prázdne údaje sa vynechajú", () => {
  assert.deepEqual(ticketRotItems({ profit: null, name: "INKASO", clock: "" }).map((i) => i.key), ["name"]);
  assert.deepEqual(ticketRotItems({ profit: "+1,00 €", name: "  ", clock: "ešte 3 točenia" }).map((i) => i.key), ["profit", "clock"]);
});

test("ULT-56: rotujúci slot – index sa točí dokola, perióda 5 s", () => {
  assert.equal(TICKET_ROT_MS, 5000);
  assert.equal(ticketRotIndex(0, 3), 0);
  assert.equal(ticketRotIndex(4, 3), 1);
  assert.equal(ticketRotIndex(7, 0), 0);
});
