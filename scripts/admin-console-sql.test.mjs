// Admin console migration against in-memory PGLite (never production).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const sql = await readFile(new URL("../supabase/migrations/20261229_ult184_admin_console.sql", import.meta.url), "utf8");

test("admin console: setup, login, writes, recovery, lockout", async () => {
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
  const j = async (q, p = []) => Object.values((await db.query(q, p)).rows[0] ?? {})[0];
  const as = async (role) => db.exec(role ? `set role ${role}` : "reset role");

  await as("anon");
  await assert.rejects(j("select park_admin.issue_setup_code()"), /permission denied/);
  await assert.rejects(j("select * from park_admin.account"), /permission denied/);
  await assert.rejects(j("select admin_ok('x')"), /permission denied/);
  await assert.rejects(j("update game_config set rev = 9"), /permission denied/);
  await assert.rejects(j("select park_admin_sfx_reset($1)", ["0".repeat(64)]), /denied/);
  assert.equal((await j("select park_admin_login('whatever-123')")).error, "setup");

  await as(null);
  const setup = await j("select park_admin.issue_setup_code()");
  assert.match(setup, /^[0-9A-F]{5}(-[0-9A-F]{5}){3}$/);
  await as("anon");
  assert.equal((await j("select park_admin_recover($1, 'short')", [setup])).error, "weak");
  const tok = (await j("select park_admin_recover($1, 'test-password-1')", [setup.toLowerCase()])).token;
  assert.equal(tok.length, 64);
  assert.equal((await j("select park_admin_recover($1, 'test-password-2')", [setup])).error, "bad");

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

  const codes = await j("select park_admin_new_codes($1)", [tok]);
  assert.equal(codes.length, 8);
  const me = await j("select park_admin_me($1)", [tok]);
  assert.equal(me.codes, 8);
  assert.ok(me.audit.length > 5);

  for (let i = 0; i < 8; i++) assert.equal((await j("select park_admin_login('wrong-password')")).error, "bad");
  assert.equal((await j("select park_admin_login('test-password-1')")).error, "locked");
  const tok2 = (await j("select park_admin_recover($1, 'test-password-2')", [codes[0]])).token;
  await assert.rejects(j("select park_admin_me($1)", [tok]), /denied/);
  assert.ok((await j("select park_admin_login('test-password-2')")).token);
  const tok3 = (await j("select park_admin_change_password($1, 'test-password-2', 'test-password-3')", [tok2])).token;
  await j("select park_admin_logout($1, true)", [tok3]);
  await assert.rejects(j("select park_admin_me($1)", [tok3]), /denied/);
  await db.close();
});
