-- ULT-184 · Samostatný admin ovládač Parkizmu. NEAPLIKUJE sa automaticky.
-- Spusti raz v SQL editore projektu Parkizmus. Potom vydaj jednorazový kód na prvé nastavenie hesla:
--     select park_admin.issue_setup_code();
-- Ten istý príkaz je núdzová obnova prístupu, keď Martin stratí heslo aj záložné kódy.
-- V tomto súbore nie je žiadne heslo ani kód.

create schema if not exists park_admin;
revoke all on schema park_admin from public, anon, authenticated;

create table if not exists park_admin.account (
  id int primary key default 1 check (id = 1),
  pass_hash text,
  changed_at timestamptz
);
insert into park_admin.account (id) values (1) on conflict do nothing;

create table if not exists park_admin.session (
  token_hash text primary key,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create table if not exists park_admin.code (
  code_hash text primary key,
  kind text not null check (kind in ('setup', 'recovery')),
  expires_at timestamptz
);
create table if not exists park_admin.throttle (
  who text primary key,
  fails int not null default 0,
  since timestamptz not null default now()
);
create table if not exists park_admin.audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  action text not null,
  detail text not null default ''
);
alter table park_admin.account enable row level security;
alter table park_admin.session enable row level security;
alter table park_admin.code enable row level security;
alter table park_admin.throttle enable row level security;
alter table park_admin.audit enable row level security;

-- ───────── pomocné funkcie (len interné) ─────────
create or replace function park_admin.h(t text) returns text language sql immutable set search_path = '' as
$$ select encode(extensions.digest(coalesce(t, ''), 'sha256'), 'hex') $$;

create or replace function park_admin.norm(t text) returns text language sql immutable set search_path = '' as
$$ select upper(regexp_replace(coalesce(t, ''), '[^A-Za-z0-9]', '', 'g')) $$;

create or replace function park_admin.new_code() returns text language sql volatile set search_path = '' as
$$ select regexp_replace(upper(encode(extensions.gen_random_bytes(10), 'hex')), '(.{5})(?=.)', '\1-', 'g') $$;

create or replace function park_admin.log(a text, d text default '') returns void language plpgsql set search_path = '' as $$
begin
  insert into park_admin.audit (action, detail) values (a, left(coalesce(d, ''), 120));
  delete from park_admin.audit where at < now() - interval '180 days';
end $$;

create or replace function park_admin.who() returns text language plpgsql stable set search_path = '' as $$
declare hd jsonb;
begin
  begin hd := nullif(current_setting('request.headers', true), '')::jsonb; exception when others then hd := null; end;
  return park_admin.h(coalesce(hd ->> 'cf-connecting-ip', split_part(hd ->> 'x-forwarded-for', ',', 1), 'local'));
end $$;

create or replace function park_admin.locked(w text) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from park_admin.throttle t where t.since > now() - interval '15 minutes'
    and ((t.who = w and t.fails >= 8) or (t.who = '*' and t.fails >= 200)))
$$;

create or replace function park_admin.fail(w text) returns void language plpgsql set search_path = '' as $$
begin
  delete from park_admin.throttle where since < now() - interval '1 day';
  insert into park_admin.throttle as t (who, fails, since) values (w, 1, now()), ('*', 1, now())
  on conflict (who) do update set
    fails = case when t.since < now() - interval '15 minutes' then 1 else t.fails + 1 end,
    since = case when t.since < now() - interval '15 minutes' then now() else t.since end;
end $$;

create or replace function park_admin.open_session() returns text language plpgsql set search_path = '' as $$
declare tok text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  delete from park_admin.session where expires_at < now();
  insert into park_admin.session (token_hash, expires_at) values (park_admin.h(tok), now() + interval '14 days');
  return tok;
end $$;

create or replace function park_admin.require(tok text) returns void language plpgsql stable set search_path = '' as $$
begin
  if tok is null or length(tok) <> 64 or not exists (
    select 1 from park_admin.session s where s.token_hash = park_admin.h(tok) and s.expires_at > now()) then
    raise exception 'denied';
  end if;
end $$;

create or replace function park_admin.set_pass(p text) returns void language plpgsql set search_path = '' as $$
begin
  if p is null or char_length(p) < 10 or octet_length(p) > 72 then raise exception 'weak'; end if;
  update park_admin.account set pass_hash = extensions.crypt(p, extensions.gen_salt('bf', 11)), changed_at = now() where id = 1;
  delete from park_admin.session where true;
end $$;

-- Len vlastník databázy (SQL editor). Jednorazový kód platný 24 hodín.
create or replace function park_admin.issue_setup_code() returns text language plpgsql set search_path = '' as $$
declare c text := park_admin.new_code();
begin
  delete from park_admin.code where kind = 'setup';
  insert into park_admin.code values (park_admin.h(park_admin.norm(c)), 'setup', now() + interval '24 hours');
  delete from park_admin.throttle where true;
  perform park_admin.log('setup_code');
  return c;
end $$;

-- ───────── prihlásenie ─────────
create or replace function public.park_admin_login(p_password text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare w text := park_admin.who(); hs text;
begin
  perform pg_advisory_xact_lock(hashtext('park_admin_login'));
  if park_admin.locked(w) then return jsonb_build_object('error', 'locked'); end if;
  select pass_hash into hs from park_admin.account where id = 1;
  if hs is null then return jsonb_build_object('error', 'setup'); end if;
  if p_password is null or octet_length(p_password) > 72 or extensions.crypt(p_password, hs) <> hs then
    perform park_admin.fail(w);
    return jsonb_build_object('error', 'bad');
  end if;
  delete from park_admin.throttle where who = w;
  perform park_admin.log('login');
  return jsonb_build_object('token', park_admin.open_session());
end
$fn$;

-- Obnova alebo prvé nastavenie: jednorazový kód + nové heslo. Odhlási všetky zariadenia.
create or replace function public.park_admin_recover(p_code text, p_password text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare w text := 'r:' || park_admin.who(); k text;
begin
  perform pg_advisory_xact_lock(hashtext('park_admin_login'));
  if exists (select 1 from park_admin.throttle t where t.who = w and t.fails >= 8 and t.since > now() - interval '15 minutes') then
    return jsonb_build_object('error', 'locked');
  end if;
  if p_password is null or char_length(p_password) < 10 or octet_length(p_password) > 72 then
    return jsonb_build_object('error', 'weak');
  end if;
  delete from park_admin.code c where c.code_hash = park_admin.h(park_admin.norm(p_code))
    and (c.expires_at is null or c.expires_at > now()) returning c.kind into k;
  if k is null then
    perform park_admin.fail(w);
    return jsonb_build_object('error', 'bad');
  end if;
  perform park_admin.set_pass(p_password);
  delete from park_admin.throttle where true;
  perform park_admin.log('recover', k);
  return jsonb_build_object('token', park_admin.open_session());
end
$fn$;

create or replace function public.park_admin_me(p_token text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
begin
  perform park_admin.require(p_token);
  return jsonb_build_object(
    'codes', (select count(*) from park_admin.code where kind = 'recovery'),
    'sessions', (select count(*) from park_admin.session where expires_at > now()),
    'changed_at', (select changed_at from park_admin.account where id = 1),
    'audit', coalesce((select jsonb_agg(to_jsonb(a) order by a.id desc) from (select id, at, action, detail from park_admin.audit order by id desc limit 40) a), '[]'::jsonb));
end
$fn$;

create or replace function public.park_admin_logout(p_token text, p_all boolean default false)
returns void language plpgsql volatile security definer set search_path = '' as $fn$
begin
  perform park_admin.require(p_token);
  delete from park_admin.session where coalesce(p_all, false) or token_hash = park_admin.h(p_token);
end
$fn$;

create or replace function public.park_admin_change_password(p_token text, p_old text, p_new text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare w text := park_admin.who(); hs text;
begin
  perform park_admin.require(p_token);
  if park_admin.locked(w) then return jsonb_build_object('error', 'locked'); end if;
  if p_new is null or char_length(p_new) < 10 or octet_length(p_new) > 72 then return jsonb_build_object('error', 'weak'); end if;
  select pass_hash into hs from park_admin.account where id = 1;
  if p_old is null or octet_length(p_old) > 72 or extensions.crypt(p_old, hs) <> hs then
    perform park_admin.fail(w);
    return jsonb_build_object('error', 'bad');
  end if;
  perform park_admin.set_pass(p_new);
  perform park_admin.log('password');
  return jsonb_build_object('token', park_admin.open_session());
end
$fn$;

create or replace function public.park_admin_new_codes(p_token text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare out jsonb := '[]'::jsonb; c text;
begin
  perform park_admin.require(p_token);
  delete from park_admin.code where kind = 'recovery';
  for i in 1..8 loop
    c := park_admin.new_code();
    insert into park_admin.code values (park_admin.h(park_admin.norm(c)), 'recovery', null);
    out := out || to_jsonb(c);
  end loop;
  perform park_admin.log('codes');
  return out;
end
$fn$;

-- ───────── zvuky ─────────
create or replace function public.park_admin_sfx_volume_put(p_token text, p_levels jsonb)
returns integer language plpgsql volatile security definer set search_path = '' set statement_timeout = '10s' as $fn$
declare
  k  text;
  v  jsonb;
  lv real;
  n  integer := 0;
begin
  perform park_admin.require(p_token);
  if p_levels is null or jsonb_typeof(p_levels) <> 'object' then
    raise exception 'bad levels';
  end if;
  if (select count(*) from jsonb_object_keys(p_levels)) > 600 then
    raise exception 'size';
  end if;
  for k, v in select * from jsonb_each(p_levels) loop
    if k !~ '^[A-Za-z0-9_-]{1,40}$' or jsonb_typeof(v) <> 'number' then
      raise exception 'bad level for key %', k;
    end if;
    lv := greatest(0, least(2, round((v #>> '{}')::numeric, 2)))::real;
    if lv = 1 then
      delete from public.sfx_volume where key = k;
    else
      insert into public.sfx_volume (key, level, updated_at)
      values (k, lv, now())
      on conflict (key) do update set level = excluded.level, updated_at = excluded.updated_at;
    end if;
    n := n + 1;
  end loop;
  perform park_admin.log('volume');
  return n;
end
$fn$;

create or replace function public.park_admin_sfx_fade_put(p_token text, p_fades jsonb)
returns integer language plpgsql volatile security definer set search_path = '' set statement_timeout = '10s' as $fn$
declare
  k   text;
  v   jsonb;
  ms  integer;
  mx  real;
  n   integer := 0;
begin
  perform park_admin.require(p_token);
  if p_fades is null or jsonb_typeof(p_fades) <> 'object' then
    raise exception 'bad fades';
  end if;
  if (select count(*) from jsonb_object_keys(p_fades)) > 600 then
    raise exception 'size';
  end if;
  for k, v in select * from jsonb_each(p_fades) loop
    if k !~ '^[A-Za-z0-9_-]{1,40}$' or jsonb_typeof(v) <> 'object'
       or jsonb_typeof(coalesce(v -> 'fade_ms', '0'::jsonb)) <> 'number'
       or jsonb_typeof(coalesce(v -> 'max_s', 'null'::jsonb)) not in ('number', 'null') then
      raise exception 'bad fade for key %', k;
    end if;
    ms := greatest(0, least(3000, round(coalesce((v ->> 'fade_ms')::numeric, 0))))::integer;
    if v ->> 'max_s' is null or (v ->> 'max_s')::numeric <= 0 then
      mx := null;
    else
      mx := greatest(0.1, least(120, round((v ->> 'max_s')::numeric, 1)))::real;
    end if;
    if mx is null and ms = 0 then
      delete from public.sfx_fade where key = k;
    else
      insert into public.sfx_fade (key, max_s, fade_ms, updated_at)
      values (k, mx, ms, now())
      on conflict (key) do update
        set max_s = excluded.max_s, fade_ms = excluded.fade_ms, updated_at = excluded.updated_at;
    end if;
    n := n + 1;
  end loop;
  perform park_admin.log('fade');
  return n;
end
$fn$;

create or replace function public.park_admin_sfx_put(p_token text, p_key text, p_mime text, p_b64 text)
returns void language plpgsql volatile security definer set search_path = '' set statement_timeout = '60s' as $fn$
declare raw bytea;
begin
  perform park_admin.require(p_token);
  if p_key is null or p_key !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$' then raise exception 'key'; end if;
  if p_mime is null or p_mime !~ '^audio/[A-Za-z0-9.+=;, -]{1,70}$' then raise exception 'mime'; end if;
  if not exists (select 1 from public.sfx_cue where key = p_key) and (select count(*) from public.sfx_cue) >= 400 then raise exception 'size'; end if;
  raw := decode(p_b64, 'base64');
  if raw is null or octet_length(raw) > 52428800 or octet_length(raw) < 32 then raise exception 'size'; end if;
  insert into public.sfx_cue as c (key, mime, bytes) values (p_key, p_mime, raw)
  on conflict (key) do update set mime = excluded.mime, bytes = excluded.bytes, updated_at = now();
  perform park_admin.log('sfx_put', p_key);
end
$fn$;

create or replace function public.park_admin_sfx_drop(p_token text, p_key text)
returns void language plpgsql volatile security definer set search_path = '' as $fn$
begin
  perform park_admin.require(p_token);
  delete from public.sfx_cue where key = p_key;
  perform park_admin.log('sfx_drop', p_key);
end
$fn$;

create or replace function public.park_admin_sfx_reset(p_token text)
returns void language plpgsql volatile security definer set search_path = '' as $fn$
begin
  perform park_admin.require(p_token);
  delete from public.sfx_cue where true;
  perform park_admin.log('sfx_reset');
end
$fn$;

-- ───────── názvy ─────────
create or replace function public.park_admin_job_titles_put(p_token text, p_key text, p_titles jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $fn$
declare item jsonb; clean text; out jsonb := '[]'::jsonb;
begin
  perform park_admin.require(p_token);
  if p_key is null or p_key !~ '^[A-Za-z0-9_-]{1,40}$' then raise exception 'key'; end if;
  if p_titles is null or jsonb_typeof(p_titles) = 'null' then
    delete from public.job_title where key = p_key;
    perform park_admin.log('titles', p_key);
    return;
  end if;
  if jsonb_typeof(p_titles) <> 'array' or jsonb_array_length(p_titles) not between 1 and 6 then raise exception 'size'; end if;
  for item in select value from jsonb_array_elements(p_titles) loop
    if jsonb_typeof(item) <> 'string' then raise exception 'size'; end if;
    clean := btrim(item #>> '{}');
    if char_length(clean) not between 1 and 28 then raise exception 'size'; end if;
    out := out || to_jsonb(clean);
  end loop;
  insert into public.job_title as t (key, titles) values (p_key, out) on conflict (key) do update set titles = excluded.titles;
  perform park_admin.log('titles', p_key);
end
$fn$;

create or replace function public.park_admin_ticket_rename(p_token text, p_key text, p_name text)
returns void language plpgsql volatile security definer set search_path = '' as $fn$
declare clean text := btrim(coalesce(p_name, ''));
begin
  perform park_admin.require(p_token);
  if p_key is null or p_key not in ('ulica', 'okres', 'kraj', 'stat') then raise exception 'key'; end if;
  if char_length(clean) not between 1 and 16 then raise exception 'size'; end if;
  insert into public.ticket_name as n (key, name) values (p_key, clean) on conflict (key) do update set name = excluded.name;
  perform park_admin.log('jackpot', p_key);
end
$fn$;

-- ───────── nastavenia hry ─────────
create table if not exists public.game_config (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  rev integer not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.game_config (id) values (1) on conflict do nothing;
alter table public.game_config enable row level security;
revoke all on public.game_config from public, anon, authenticated;
grant select on public.game_config to anon, authenticated;
grant all on public.game_config to service_role;
drop policy if exists game_config_read on public.game_config;
create policy game_config_read on public.game_config for select to anon, authenticated using (true);

create or replace function public.park_admin_config_put(p_token text, p_data jsonb, p_rev integer)
returns integer language plpgsql volatile security definer set search_path = '' as $fn$
declare r integer;
begin
  perform park_admin.require(p_token);
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'bad config'; end if;
  if octet_length(p_data::text) > 65536 then raise exception 'size'; end if;
  update public.game_config set data = p_data, rev = rev + 1, updated_at = now() where id = 1 and rev = p_rev returning rev into r;
  if r is null then raise exception 'conflict'; end if;
  perform park_admin.log('config', 'rev ' || r);
  return r;
end
$fn$;

-- ───────── práva ─────────
revoke all on all tables in schema park_admin from public, anon, authenticated;
revoke all on all functions in schema park_admin from public, anon, authenticated;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'park\_admin\_%' loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated, service_role', f);
  end loop;
  -- Starý prístup spoločným heslom sa vypína.
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('admin_ok', 'sfx_put', 'sfx_drop', 'sfx_reset', 'sfx_volume_put', 'sfx_fade_put', 'job_titles_put', 'ticket_rename') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
