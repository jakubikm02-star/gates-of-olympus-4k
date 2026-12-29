import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const mig = (f) => readFile(new URL("../supabase/migrations/" + f, import.meta.url), "utf8");

test("sound sets: RLS, token, variants, sets, versioning", async () => {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table sfx_cue (key text primary key, mime text not null, bytes bytea not null check (octet_length(bytes) between 32 and 52428800), updated_at timestamptz not null default now(), md5 text generated always as (md5(bytes)) stored, path text);
    create table sfx_volume (key text primary key, level real, updated_at timestamptz);
    create table sfx_fade (key text primary key, max_s real, fade_ms int, updated_at timestamptz);
    create table job_title (key text primary key, titles jsonb);
    create table ticket_name (key text primary key, name text);
    revoke all on sfx_cue from anon;
  `);
  await db.exec(await mig("20261229_ult184_admin_console.sql"));
  await db.exec(await mig("20261229_ult184_live_rev.sql"));
  const sql = await mig("20261229_ult195_sound_sets.sql");
  await db.exec(sql);
  await db.exec(sql);
  const j = async (q, p = []) => Object.values((await db.query(q, p)).rows[0] ?? {})[0];
  const tok = randomBytes(32).toString("hex"), bad = randomBytes(32).toString("hex");
  await j("select park_admin.set_token_hash($1)", [createHash("sha256").update(tok).digest("hex")]);
  const b64 = Buffer.alloc(64, 7).toString("base64");
  const put = (k, slot, set, t = tok) => j("select park_admin_sfx_variant_put($1,$2,$3,$4,'a.mp3',2.5,'audio/mpeg',$5)", [t, k, slot, set, b64]);
  const rev = async () => Number(await j("select sets from live_rev"));
  await db.exec("set role anon");

  assert.deepEqual(await j("select sfx_setup()"), { sets: [{ id: 1, name: "Set 1", active: true }], variants: [], slots: [] });
  for (const q of ["update sfx_set set active=false", "delete from sfx_variant", "insert into sfx_slot_state(key) values ('a')", "select park_admin.sfx_guard()"]) await assert.rejects(j(q), /permission denied/);
  assert.equal((await put("xv_aaaaaaaa", "coin", 1, bad)).message, "denied");
  assert.equal((await j("select park_admin_sfx_set_create($1,'')", [bad])).message, "denied");
  assert.equal((await j("select park_admin_sfx_slot_put($1,'coin',true,'',null,false)", [bad])).message, "denied");

  const r0 = await rev();
  let s = await put("xv_aaaaaaaa", "coin", 1);
  assert.equal(s.variants[0].slot, "coin");
  assert.ok((await rev()) > r0);
  await put("xv_aaaaaaaa", "coin", 1);
  await assert.rejects(put("xv_aaaaaaaa", "win", 1), /key/);
  await assert.rejects(put("coin", "coin", 1), /key/);
  for (let i = 1; i < 12; i++) await put("xv_bbbbbbb" + String(i).padStart(2, "0"), "coin", 1);
  await assert.rejects(put("xv_cccccccc", "coin", 1), /limit/);

  s = await j("select park_admin_sfx_slot_put($1,'coin',true,'',null,true)", [tok]);
  assert.equal(s.slots[0].off, true);
  s = await j("select park_admin_sfx_slot_put($1,'coin',false,'',null,false)", [tok]);
  assert.equal(s.slots.length, 0);

  await assert.rejects(j("select park_admin_sfx_set_put($1,1,'',false)", [tok]), /last/);
  s = await j("select park_admin_sfx_set_create($1,'')", [tok]);
  assert.deepEqual(s.sets[1], { id: 2, name: "Set 2", active: false });
  await assert.rejects(j("select park_admin_sfx_set_put($1,2,'',true)", [tok]), /nobed/);
  await assert.rejects(put("xv_dddddddd", "coin", 2), /set/);
  await put("xv_dddddddd", "bed", 2);
  await put("xv_eeeeeeee", "anticipate", 2);
  await j("select park_admin_sfx_set_put($1,2,'Noc',true)", [tok]);
  s = await j("select park_admin_sfx_set_put($1,1,'',false)", [tok]);
  assert.deepEqual(s.sets.map((x) => [x.name, x.active]), [["Set 1", false], ["Noc", true]]);
  s = await j("select park_admin_sfx_variant_drop($1,'xv_dddddddd')", [tok]);
  assert.deepEqual(s.sets.map((x) => x.active), [true, false]);
  await assert.rejects(j("select park_admin_sfx_set_drop($1,1)", [tok]), /set/);
  s = await j("select park_admin_sfx_set_drop($1,2)", [tok]);
  assert.equal(s.sets.length, 1);
  await j("select park_admin_sfx_set_create($1,'')", [tok]);
  await put("xv_ffffffff", "bed", 2);
  await j("select park_admin_sfx_set_put($1,2,'',true)", [tok]);
  await j("select park_admin_sfx_set_put($1,1,'',false)", [tok]);
  await j("select park_admin_sfx_slot_put($1,'win',true,'',null,false)", [tok]);
  await j("select park_admin_sfx_reset($1)", [tok]);
  s = await j("select sfx_setup()");
  assert.deepEqual([s.variants.length, s.slots.length, s.sets.map((x) => x.active)], [0, 0, [true, false]]);
  await db.exec("reset role");
  assert.equal(Number(await j("select count(*) from sfx_cue")), 0);
  await db.close();
});
