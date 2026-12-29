// ULT-205: každá karta Zostavy z deck.ts musí byť v serverovom zozname povolených kariet v migráciách.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { deckCards, repoAllowedCards, probeDeck, checkProduction, seedSql } from "./board-deck-allow.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("každá karta z deck.ts je v migráciách serverového zoznamu kariet Zostavy", async () => {
  const cards = await deckCards(root);
  const allowed = repoAllowedCards(root);
  const missing = cards.filter((c) => !allowed.has(c.slot + ":" + c.id)).map((c) => c.slot + ":" + c.id + " (" + c.name + ")");
  assert.deepEqual(
    missing,
    [],
    "Server tieto karty Zostavy nepozná. Vygeneruj migráciu: node scripts/board-deck-allow.mjs --sql a spusti ju na produkcii, inak Tabuľa zahodí snímky s týmito kartami.",
  );
});

test("posledná definícia board_deck_clean v migráciách číta tabuľku board_deck_allow, nie pevný zoznam", () => {
  const dir = join(root, "supabase/migrations");
  const defs = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => ({ f, sql: readFileSync(join(dir, f), "utf8") }))
    .filter((x) => /create\s+or\s+replace\s+function\s+public\.board_deck_clean/i.test(x.sql));
  const last = defs.at(-1);
  assert.ok(last, "žiadna migrácia nedefinuje board_deck_clean");
  assert.match(last.sql, /board_deck_allow/, last.f + " prepisuje board_deck_clean pevným zoznamom; nové karty sa pridávajú INSERTom do board_deck_allow");
});

test("karta je v zlom slote iná položka zoznamu", async () => {
  const cards = await deckCards(root);
  for (const c of cards) assert.equal(probeDeck(c.slot, c.id).ids[c.slot - 1], c.id);
  const sql = seedSql(cards);
  assert.match(sql, /on conflict \(slot, id\) do nothing/);
  assert.doesNotMatch(sql, /delete|drop|create or replace/i);
});

function fakeFetch(handler) {
  return async (url, init) => handler(url, JSON.parse(init.body));
}
const quiet = { log() {}, warn() {}, error() {} };

test("kontrola produkcie: odmietnutá karta zastaví build na Verceli, lokálne iba varuje", async () => {
  const fetchImpl = fakeFetch((url, body) => {
    const ids = body.d.ids;
    const bad = ids.includes("rj45-brokolnica");
    return new Response(JSON.stringify(!bad), { status: 200 });
  });
  const v = await checkProduction({ rootDir: root, fetchImpl, env: { VERCEL: "1" }, log: quiet });
  assert.equal(v.status, "missing");
  assert.equal(v.fail, true);
  const l = await checkProduction({ rootDir: root, fetchImpl, env: {}, log: quiet });
  assert.equal(l.status, "missing");
  assert.equal(l.fail, false);
});

test("kontrola produkcie: výpadok siete iba varuje, aj na Verceli", async () => {
  const fetchImpl = async () => {
    throw new TypeError("fetch failed");
  };
  const v = await checkProduction({ rootDir: root, fetchImpl, env: { VERCEL: "1" }, log: quiet });
  assert.equal(v.status, "warn");
  assert.equal(v.fail, false);
});

test("kontrola produkcie: chýbajúca kontrolná RPC zastaví nasadenie na Verceli", async () => {
  const fetchImpl = async () => new Response("{}", { status: 404 });
  const v = await checkProduction({ rootDir: root, fetchImpl, env: { VERCEL: "1" }, log: quiet });
  assert.equal(v.fail, true);
});

test("kontrola produkcie: všetko prijaté = OK", async () => {
  const fetchImpl = async () => new Response("true", { status: 200 });
  const v = await checkProduction({ rootDir: root, fetchImpl, env: { VERCEL: "1" }, log: quiet });
  assert.equal(v.status, "ok");
  assert.equal(v.fail, false);
});
