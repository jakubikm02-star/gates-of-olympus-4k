import assert from "node:assert/strict";
import { test } from "node:test";
import {
  acceptChallenge,
  autoPair,
  challengeText,
  dismissChallenge,
  emptyState,
  markOnline,
  partnerOf,
  pendingChallenge,
  searchingCount,
  simulateChallenge,
  startSearch,
  stopSearch,
} from "./versus-match.ts";

const A = { id: "player-aaaa", nick: "MARTIN", tier: 3 };
const B = { id: "player-bbbb", nick: "ZUZKA", tier: 3 };
const C = { id: "player-cccc", nick: "FERO", tier: 5 };

test("two searchers of the same tier are paired automatically", () => {
  let s = startSearch(emptyState(), A, 1000);
  assert.equal(searchingCount(s), 1);
  s = startSearch(s, B, 2000);
  assert.equal(partnerOf(s, A.id)?.nick, "ZUZKA");
  assert.equal(partnerOf(s, B.id)?.nick, "MARTIN");
  assert.equal(searchingCount(s), 0);
});

test("different tiers never pair", () => {
  let s = startSearch(emptyState(), A, 1000);
  s = startSearch(s, C, 1500);
  assert.equal(partnerOf(s, A.id), null);
  assert.equal(searchingCount(s), 2);
  assert.equal(searchingCount(s, 3), 1);
});

test("challenge popup text and same-tier filter", () => {
  let s = markOnline(emptyState(), A, 1000);
  s = simulateChallenge(s, 3, 2000);
  const c = pendingChallenge(s, A, 2500);
  assert.ok(c);
  assert.equal(challengeText(c!.nick), "ZUZKA hľadá výzvu, prijať?");
  assert.equal(pendingChallenge(s, { id: A.id, tier: 4 }, 2500), null);
  // PRIJAŤ pairs the accepter with the challenger.
  s = acceptChallenge(s, A, c!, 3000);
  assert.equal(partnerOf(s, A.id)?.nick, "ZUZKA");
});

test("dismissed challenge does not come back; cancel leaves the queue", () => {
  let s = markOnline(emptyState(), A, 1000);
  s = simulateChallenge(s, 3, 2000);
  const c = pendingChallenge(s, A, 2500)!;
  s = dismissChallenge(s, c);
  assert.equal(pendingChallenge(s, A, 2600), null);
  // A starts searching: the waiting challenger is the same tier, so they pair at once.
  s = startSearch(s, A, 3000);
  assert.equal(partnerOf(s, A.id)?.nick, "ZUZKA");
  s = stopSearch(s, A.id, 3100);
  assert.equal(partnerOf(s, A.id), null);
  assert.equal(searchingCount(s), 0);
  assert.equal(autoPair(s).entries.length, s.entries.length);
});
