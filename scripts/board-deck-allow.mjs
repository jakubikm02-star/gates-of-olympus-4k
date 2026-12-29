#!/usr/bin/env node
/**
 * ULT-205: jeden zdroj pravdy pre karty Zostavy je src/lib/slot/deck.ts (DECK_SYMBOLS).
 * Server drží povolené karty v tabuľke public.board_deck_allow (slot, id); board_deck_clean číta z nej.
 *
 *   node scripts/board-deck-allow.mjs            vypíše karty z deck.ts ako "slot:id"
 *   node scripts/board-deck-allow.mjs --sql      vypíše migráciu, ktorá doplní chýbajúce karty z deck.ts (nič nemaže)
 *   node scripts/board-deck-allow.mjs --check    porovná deck.ts s produkciou (iba čítanie, verejný kľúč, RPC board_deck_check)
 *
 * --check pri builde: na Verceli (VERCEL=1) zastaví build, keď produkcia odmietne kartu z deck.ts alebo
 * chýba kontrolná RPC. Výpadok siete alebo chyba servera iba hlasno varuje. Lokálne vždy iba varuje.
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export async function deckCards(rootDir = root) {
  const mod = await import(pathToFileURL(join(rootDir, "src/lib/slot/deck.ts")).href);
  return mod.DECK_SYMBOLS.map((s) => ({ slot: s.slot, id: s.id, name: s.name }));
}

export const BASE_IDS = ["rj45", "router", "hap", "roof", "arris", "case", "meter", "pdf", "dacia"];

/** Snímka Zostavy, kde je v danom slote testovaná karta a v ostatných základné karty. */
export function probeDeck(slot, id) {
  const ids = [...BASE_IDS];
  ids[slot - 1] = id;
  return { ids, lv: [1, 1, 1, 1, 1, 1, 1, 1, 1] };
}

/** Verejný (anon) kľúč a URL, ktoré používa aj klient hry. */
export function publicSupabaseConfig(rootDir = root) {
  const src = readFileSync(join(rootDir, "src/lib/slot/board-era.ts"), "utf8");
  const url = src.match(/SUPA_URL\s*=\s*"(https:\/\/[^"]+)"/)?.[1];
  const key = src.match(/SUPA_ANON\s*=\s*\n?\s*"([^"]+)"/)?.[1];
  if (!url || !key) throw new Error("nenašiel som verejnú konfiguráciu Supabase v src/lib/slot/board-era.ts");
  return { url, key };
}

/** Karty zapísané v migráciách repa: tabuľka board_deck_allow (riadky) aj staré pevné zoznamy 'slot:id'. */
export function repoAllowedCards(rootDir = root) {
  const dir = join(rootDir, "supabase/migrations");
  const out = new Set();
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    const sql = readFileSync(join(dir, f), "utf8");
    for (const m of sql.matchAll(/'([1-9]):([a-z0-9][a-z0-9_-]*)'/g)) out.add(m[1] + ":" + m[2]);
    if (/board_deck_allow/.test(sql)) {
      for (const m of sql.matchAll(/\(\s*([1-9])\s*,\s*'([a-z0-9][a-z0-9_-]*)'\s*\)/g)) out.add(m[1] + ":" + m[2]);
    }
  }
  return out;
}

export function seedSql(cards) {
  const rows = cards.map((c) => "  (" + c.slot + ", '" + c.id + "')").join(",\n");
  return (
    "-- Doplní chýbajúce karty Zostavy z src/lib/slot/deck.ts do public.board_deck_allow. Nič nemaže.\n" +
    "insert into public.board_deck_allow (slot, id) values\n" + rows + "\non conflict (slot, id) do nothing;\n"
  );
}

export async function checkProduction({ rootDir = root, fetchImpl = fetch, env = process.env, timeoutMs = 8000, log = console } = {}) {
  const onVercel = env.VERCEL === "1";
  const cards = await deckCards(rootDir);
  let cfg;
  try {
    cfg = publicSupabaseConfig(rootDir);
  } catch (e) {
    return finish("warn", "[deck-allow] VAROVANIE: " + e.message, onVercel, log);
  }
  const missing = [];
  try {
    const probe = async (c) => {
      const res = await fetchImpl(cfg.url + "/rest/v1/rpc/board_deck_check", {
        method: "POST",
        headers: { apikey: cfg.key, Authorization: "Bearer " + cfg.key, "Content-Type": "application/json" },
        body: JSON.stringify({ d: probeDeck(c.slot, c.id) }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 404) return { rpcMissing: true };
      if (!res.ok) return { httpError: res.status };
      return { ok: (await res.json()) === true };
    };
    const results = [];
    for (let i = 0; i < cards.length; i += 10) results.push(...(await Promise.all(cards.slice(i, i + 10).map(probe))));
    if (results.some((r) => r.rpcMissing)) {
      return finish("missing-rpc", "[deck-allow] CHYBA: produkcia nemá kontrolnú RPC board_deck_check (migrácia ult205 nie je spustená?).", onVercel, log);
    }
    const bad = results.find((r) => r.httpError);
    if (bad) {
      return finish("warn", "[deck-allow] VAROVANIE: kontrola kariet Zostavy sa nedala vykonať (HTTP " + bad.httpError + "), build pokračuje.", onVercel, log);
    }
    results.forEach((r, i) => {
      if (!r.ok) missing.push(cards[i].slot + ":" + cards[i].id + " (" + cards[i].name + ")");
    });
  } catch (e) {
    return finish("warn", "[deck-allow] VAROVANIE: produkčný server nedostupný (" + (e?.name || e) + "), kontrola kariet Zostavy preskočená, build pokračuje.", onVercel, log);
  }
  if (missing.length) {
    return finish(
      "missing",
      "[deck-allow] CHYBA: produkčný server odmieta karty Zostavy z deck.ts: " + missing.join(", ") +
        ". Spusti migráciu, ktorá ich doplní do public.board_deck_allow (node scripts/board-deck-allow.mjs --sql), inak server zahodí snímky Zostavy s týmito kartami.",
      onVercel,
      log,
    );
  }
  log.log("[deck-allow] OK: produkcia pozná všetkých " + cards.length + " kariet Zostavy z deck.ts.");
  return { status: "ok", fail: false, missing };
}

function finish(status, msg, onVercel, log) {
  const blocking = onVercel && (status === "missing" || status === "missing-rpc");
  if (blocking) log.error(msg + " Nasadenie zastavené.");
  else log.warn(msg + (onVercel ? "" : " (lokálny build pokračuje)"));
  return { status, fail: blocking };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const arg = process.argv[2];
  if (arg === "--sql") {
    process.stdout.write(seedSql(await deckCards()));
  } else if (arg === "--check") {
    if (process.env.DECK_ALLOW_SKIP === "1") {
      console.warn("[deck-allow] kontrola preskočená (DECK_ALLOW_SKIP=1).");
    } else {
      const r = await checkProduction();
      if (r.fail) process.exit(1);
    }
  } else {
    for (const c of await deckCards()) console.log(c.slot + ":" + c.id);
  }
}
