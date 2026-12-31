import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { formatParkingHours } from "./parking-hours.ts";

describe("KONTROLA · hodiny parkovania na pokute", () => {
  it("jedna hodina je v jednotnom čísle", () => {
    assert.equal(formatParkingHours(1), "1 hodina parkovania");
  });

  it("dve až štyri hodiny používajú tvar hodiny", () => {
    for (const n of [2, 3, 4]) assert.equal(formatParkingHours(n), n + " hodiny parkovania");
  });

  it("nula a päť a viac používajú tvar hodín", () => {
    for (const n of [0, 5, 9, 12, 21, 22, 100]) assert.equal(formatParkingHours(n), n + " hodín parkovania");
  });

  it("desatinné hodiny majú čiarku a tvar hodiny", () => {
    assert.equal(formatParkingHours(1.5), "1,5 hodiny parkovania");
    assert.equal(formatParkingHours(0.5), "0,5 hodiny parkovania");
    assert.equal(formatParkingHours(5.25), "5,25 hodiny parkovania");
  });

  it("pokuta vypisuje dĺžku parkovania cez tento formát", () => {
    const ticket = readFileSync(new URL("../../components/slot/KontrolaTicket.tsx", import.meta.url), "utf8");
    assert.ok(ticket.includes("formatParkingHours(picks)"));
    assert.ok(!/stát(ie|ia|í)/i.test(ticket));
  });
});
