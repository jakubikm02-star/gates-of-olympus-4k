import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { emptyPlayerSave, sanitizePlayerSave } from "./player-save.ts";
import { applyStat, emptyStats } from "./stats.ts";

/** ULT-40: RP mechaniky sú preč z hry aj z tiketov. Hráčske UI ani herná logika už RP nespomínajú. */
const ROOTS = ["src/components/slot", "src/hooks"];
/** Admin nástroj starého SMRŤ EGA eventu (DB ostáva bez zmeny, v hre je vypnutý). */
const SKIP = new Set(["src/components/slot/SmrtEgaAdmin.tsx"]);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|css)$/.test(n) && !/\.test\./.test(n) ? [p] : [];
  });
}

test("no player-facing RP text or RP UI is left in the game", () => {
  const hits: string[] = [];
  for (const f of ROOTS.flatMap(files)) {
    if (SKIP.has(f)) continue;
    readFileSync(f, "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (!/ULT-40/.test(line) && /\bRP\b|rp-tag|RpTag|ticketRp|rpFrom|pushRank|legacyRank/.test(line)) hits.push(`${f}:${i + 1}: ${line.trim().slice(0, 120)}`);
      });
  }
  assert.deepEqual(hits, []);
});

test("old saves with RP fields load, the fields are ignored and never written back", () => {
  const old = { ...emptyPlayerSave(), balance: 777, rp: 3800, rankPeak: 4000, rankShield: true, lastDecayAt: 123, rpIdle: 50, rpDay: { day: "2026-12-16", played: true, ok: false } };
  const s = sanitizePlayerSave(JSON.parse(JSON.stringify(old)));
  assert.equal(s.balance, 777);
  for (const k of ["rp", "rankPeak", "rankShield", "lastDecayAt", "rpIdle", "rpDay"]) assert.equal(k in s, false, k);
  assert.equal(JSON.stringify(s).includes('"rp"'), false);
});

test("bust no longer counts RP", () => {
  const st = applyStat(emptyStats(), { t: "bust" });
  assert.equal(st.c["bust"], 1);
  assert.equal(st.c["rp.bust"], undefined);
});
