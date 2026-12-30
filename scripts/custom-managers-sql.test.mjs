import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const mig = (f) => readFile(new URL("../supabase/migrations/" + f, import.meta.url), "utf8");

test("custom managers: RLS, token, design gate, limits", async () => {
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
  const sql = await mig("20261229_ult204_custom_managers.sql");
  await db.exec(sql);
  await db.exec(sql);
  await db.exec(await mig("20261230_ult204_custom_manager_quips.sql"));
  await db.exec(await mig("20261230_ult204_custom_manager_quips.sql"));
  const j = async (q, p = []) => Object.values((await db.query(q, p)).rows[0] ?? {})[0];
  const tok = randomBytes(32).toString("hex"), bad = randomBytes(32).toString("hex");
  await j("select park_admin.set_token_hash($1)", [createHash("sha256").update(tok).digest("hex")]);
  const ID = "cmtest000001";
  const data = { name: "Test  Manažér", template: "odtah", base: 6, step: 1.5, cap: 36, brief: "tajné zadanie", quips: ["Ahoj", " "] };
  await j("select park_admin.mgr_prepare($1,$2)", [ID, JSON.stringify(data)]);
  const img = Buffer.concat([Buffer.from("RIFF0000WEBP"), Buffer.alloc(64, 1)]).toString("base64");
  const put = (o, t = tok, id = ID) => j("select park_admin_mgr_put($1,$2,$3)", [t, id, JSON.stringify({ maxUses: 1, amount: 1, vsHp: 0, vsDmg: 0, ...data, ...o })]);
  const st = (s, t = tok) => j("select park_admin_mgr_status($1,$2,$3)", [t, ID, s]);
  const art = (slot, b = img, mime = "image/webp") => j("select park_admin_mgr_art_put($1,$2,$3,$4,$5)", [tok, ID, slot, mime, b]);
  await db.exec("set role anon");

  assert.deepEqual(await j("select mgr_setup()"), []);
  assert.equal(Number(await j("select count(*) from mgr_custom")), 0);
  for (const q of ["select brief from mgr_custom", "update mgr_custom set status='on'", "delete from mgr_art", "select park_admin.mgr_all()", "select park_admin.mgr_prepare('cmtest000002','{}')"]) await assert.rejects(j(q), /permission denied/);
  for (const r of [await j("select park_admin_mgr_list($1)", [bad]), await put({}, bad), await st("on", bad), await j("select park_admin_mgr_drop($1,$2)", [bad, ID]), await j("select park_admin_mgr_image($1,$2,'card')", [bad, ID])]) assert.equal(r.message, "denied");

  let l = await j("select park_admin_mgr_list($1)", [tok]);
  assert.equal(l[0].status, "draft");
  assert.equal(l[0].prepared, true);
  assert.equal(l[0].versus, false);
  assert.equal(l[0].name, "Test Manažér");
  assert.deepEqual(l[0].quips, ["Ahoj"]);
  assert.equal(l[0].brief, "tajné zadanie");

    const setQuips = (q, t = tok, id = ID, prev = null) => j("select park_admin_mgr_quips($1,$2,$3,$4)", [t, id, q === null ? null : JSON.stringify(q), prev === null ? null : JSON.stringify(prev)]);
  const row = async () => { await db.exec("reset role"); try { return await j("select to_jsonb(m) from mgr_custom m where id=$1", [ID]); } finally { await db.exec("set role anon"); } };
  assert.equal((await setQuips(["x"], bad)).message, "denied");
  await assert.rejects(setQuips(["x"], tok, "cmmissing0001"), /missing/);
  for (const badQ of [null, {}, [1], [null], Array(9).fill("x"), ["x".repeat(91)]]) await assert.rejects(setQuips(badQ), /bad quip/);

  const checkQuips = async (status) => {
    const before = await row();
    assert.equal(before.status, status);
    const res = await setQuips(["  Nová   hláška ", " ", "x".repeat(90)], tok, ID, before.data.quips);
    assert.deepEqual(res[0].quips, ["Nová hláška", "x".repeat(90)]);
    const after = await row();
    assert.deepEqual(after.data, { ...before.data, quips: ["Nová hláška", "x".repeat(90)] });
    assert.equal(after.status, status);
    assert.equal(after.brief, before.brief);
    assert.equal((after.data.quips).length, 2);
    await assert.rejects(setQuips(["Iná"], tok, ID, before.data.quips), /quips_conflict/);
    assert.deepEqual((await setQuips([]))[0].quips, []);
  };
  await checkQuips("draft");

await assert.rejects(st("on"), /design/);
  await assert.rejects(put({ cap: 51 }), /bad cap/);
  await assert.rejects(put({ base: "5" }), /bad base/);
  await assert.rejects(put({ vsHp: 21 }), /bad vsHp/);
  await assert.rejects(put({ template: "x" }), /bad template/);
  await assert.rejects(put({}, tok, "magda"), /bad id/);
  await assert.rejects(art("card", Buffer.alloc(64).toString("base64")), /mime/);
  await assert.rejects(art("card", img, "image/svg+xml"), /mime/);
  await assert.rejects(art("t10"), /bad slot/);

  await art("card"); await art("portrait");
  await assert.rejects(st("on"), /design/);
  assert.equal(await j("select mgr_image($1,'card')", [ID]), null);
  assert.equal((await j("select park_admin_mgr_image($1,$2,'card')", [tok, ID])).b64, img);
  await art("face"); await art("t3");
  const r0 = Number(await j("select mgrs from live_rev"));
  l = await st("on");
  assert.equal(l[0].status, "on");
  assert.ok(Number(await j("select mgrs from live_rev")) > r0);
  const pub = await j("select mgr_setup()");
  assert.equal(pub.length, 1);
  assert.equal(pub[0].brief, undefined);
  assert.equal(Object.keys(pub[0].art).length, 4);
  assert.equal((await j("select mgr_image($1,'card')", [ID])).b64, img);
  await assert.rejects(art("face", null), /design/);
  await art("t3", null);
  l = await put({ cap: 40 });
  assert.equal(l[0].status, "on");
  await checkQuips("on");
  await st("off");
  await checkQuips("off");
  assert.deepEqual(await j("select mgr_setup()"), []);
  await db.exec("reset role");
  await j("select park_admin.mgr_prepare($1,$2)", [ID, JSON.stringify({ ...data, name: "Nový" })]);
  await db.exec("set role anon");
  l = await j("select park_admin_mgr_list($1)", [tok]);
  assert.deepEqual([l[0].name, l[0].status, Object.keys(l[0].art).length], ["Nový", "off", 3]);
  assert.deepEqual(await j("select park_admin_mgr_drop($1,$2)", [tok, ID]), []);
  await db.exec("reset role");
  assert.equal(Number(await j("select count(*) from mgr_art")), 0);
  await db.close();
});
