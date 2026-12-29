// Admin console migration against in-memory PGLite (never production).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const sql = await readFile(new URL("../supabase/migrations/20261229_ult184_admin_console.sql", import.meta.url), "utf8");

test("admin console: token, writes, lockout, rotation", async () => {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema extensions; create extension pgcrypto schema extensions;
    create table sfx_cue (key text primary key, mime text, bytes bytea, updated_at timestamptz default now(), md5 text generated always as (md5(bytes)) stored, path text);
    create table sfx_volume (key text primary key, level real, updated_at timestamptz);
    create table sfx_fade (key text primary key, max_s real, fade_ms int, updated_at timestamptz);
    create table job_title (key text primary key, titles jsonb);
    create table ticket_name (key text primary key, name text);
    create function admin_ok(p_pass text) returns boolean language sql as 'select false';
  `);
  await db.exec(sql);
  await db.exec(sql); // idempotent
  const revSql = await readFile(new URL("../supabase/migrations/20261229_ult184_live_rev.sql", import.meta.url), "utf8");
  await db.exec(revSql);
  await db.exec(revSql);
  const j = async (q, p = []) => Object.values((await db.query(q, p)).rows[0] ?? {})[0];
  const as = async (role) => db.exec(role ? `set role ${role}` : "reset role");

  const sha = (s) => createHash("sha256").update(s).digest("hex");
  const tok = randomBytes(32).toString("hex"), bad = randomBytes(32).toString("hex");
  const denied = async (q, p) => assert.equal((await j(q, p)).message, "denied");

  await as("anon");
  await assert.rejects(j("select park_admin.set_token_hash($1)", [sha(tok)]), /permission denied/);
  await assert.rejects(j("select * from park_admin.access"), /permission denied/);
  await assert.rejects(j("select admin_ok('x')"), /permission denied/);
  await assert.rejects(j("update game_config set rev = 9"), /permission denied/);
  await denied("select park_admin_sfx_reset($1)", [tok]);

  await as(null);
  await assert.rejects(j("select park_admin.set_token_hash('nope')"), /sha256/);
  await j("select park_admin.set_token_hash($1)", [sha(tok)]);
  await as("anon");
  await denied("select park_admin_me($1)", [sha(tok)]);
  await denied("select park_admin_me(null)");

  assert.equal(await j(`select park_admin_sfx_volume_put($1, '{"_master":1.5,"ev_chain":0.4}')`, [tok]), 2);
  assert.equal(await j(`select park_admin_sfx_fade_put($1, '{"ev_chain":{"max_s":1.5,"fade_ms":200}}')`, [tok]), 1);
  await j("select park_admin_sfx_put($1, 'taxBuff', 'audio/mpeg', $2)", [tok, Buffer.alloc(64).toString("base64")]);
  await j("select park_admin_sfx_drop($1, 'taxBuff')", [tok]);
  await j(`select park_admin_job_titles_put($1, 'plus', '["Ahoj"]')`, [tok]);
  await j("select park_admin_job_titles_put($1, 'plus', null)", [tok]);
  await j("select park_admin_ticket_rename($1, 'ulica', 'MALÝ')", [tok]);
  assert.equal(await j(`select park_admin_config_put($1, '{"flags":{"zlaty":false}}', 0)`, [tok]), 1);
  await assert.rejects(j("select park_admin_config_put($1, '{}', 0)", [tok]), /conflict/);
  assert.equal(await j("select rev from game_config"), 1);
  const revs = (await db.query("select vol, fade, cues, titles, names, cfg from live_rev")).rows[0];
  for (const [k, v] of Object.entries(revs)) assert.ok(Number(v) > 1, k);
  await assert.rejects(j("update live_rev set vol = 0"), /permission denied/);

  assert.ok((await j("select park_admin_me($1)", [tok])).audit.length > 5);

  for (let i = 0; i < 6; i++) assert.equal((await j("select park_admin_me($1)", [bad])).error, "denied");
  assert.equal((await j("select park_admin_me($1)", [tok])).error, "locked");

  const tok2 = randomBytes(32).toString("hex");
  await as(null);
  await j("select park_admin.set_token_hash($1)", [sha(tok2)]);
  await as("anon");
  await denied("select park_admin_me($1)", [tok]);
  assert.ok((await j("select park_admin_me($1)", [tok2])).audit);
  await as(null);
  await j("select park_admin.revoke_token()");
  await as("anon");
  await denied("select park_admin_me($1)", [tok2]);
  await db.close();
});
