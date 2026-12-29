-- ULT-184 · Admin ovládač Parkizmu (Android aplikácia bez hesla).
-- Prístup dáva dlhý náhodný kľúč zabudovaný v súkromnom APK. Databáza drží len jeho SHA-256.
-- V tomto súbore nie je kľúč ani jeho hash. Nastavenie alebo výmena kľúča (len vlastník databázy):
--     select park_admin.set_token_hash('<sha256 hex>');
-- Okamžité zablokovanie všetkých APK:
--     select park_admin.revoke_token();

create schema if not exists park_admin;
revoke all on schema park_admin from public, anon, authenticated;

create table if not exists park_admin.access (
  id int primary key default 1 check (id = 1),
  token_hash text check (token_hash ~ '^[0-9a-f]{64}$'),
  changed_at timestamptz
);
insert into park_admin.access (id) values (1) on conflict do nothing;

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
alter table park_admin.access enable row level security;
alter table park_admin.throttle enable row level security;
alter table park_admin.audit enable row level security;

-- ───────── pomocné funkcie (len interné) ─────────
create or replace function park_admin.h(t text) returns text language sql immutable set search_path = '' as
$$ select encode(sha256(convert_to(coalesce(t, ''), 'UTF8')), 'hex') $$;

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

-- Len vlastník databázy (SQL editor). Nový hash okamžite zneplatní staré APK.
create or replace function park_admin.set_token_hash(p_hash text) returns void language plpgsql set search_path = '' as $$
declare v text := lower(btrim(coalesce(p_hash, '')));
begin
  if v !~ '^[0-9a-f]{64}$' then raise exception 'expected sha256 hex'; end if;
  update park_admin.access set token_hash = v, changed_at = now() where id = 1;
  delete from park_admin.throttle where true;
  perform park_admin.log('token');
end $$;

create or replace function park_admin.revoke_token() returns void language plpgsql set search_path = '' as $$
begin
  update park_admin.access set token_hash = null, changed_at = now() where id = 1;
  perform park_admin.log('revoke');
end $$;

-- null = povolené. Inak vráti chybu a nastaví HTTP stav bez výnimky, aby sa počítadlo pokusov uložilo.
-- Po 8 zlých kľúčoch z jednej IP je táto IP 15 minút zablokovaná.
create or replace function park_admin.check_token(tok text) returns jsonb language plpgsql volatile set search_path = '' as $$
declare w text := park_admin.who();
begin
  if exists (select 1 from park_admin.throttle t where t.who = w and t.fails >= 8 and t.since > now() - interval '15 minutes') then
    perform set_config('response.status', '429', true);
    return jsonb_build_object('message', 'denied', 'error', 'locked');
  end if;
  if tok is not null and tok ~ '^[0-9a-f]{64}$' and exists (
    select 1 from park_admin.access a where a.id = 1 and a.token_hash = park_admin.h(tok)) then
    return null;
  end if;
  delete from park_admin.throttle where since < now() - interval '1 day';
  insert into park_admin.throttle as t (who, fails, since) values (w, 1, now())
  on conflict (who) do update set
    fails = case when t.since < now() - interval '15 minutes' then 1 else t.fails + 1 end,
    since = case when t.since < now() - interval '15 minutes' then now() else t.since end;
  perform set_config('response.status', '403', true);
  return jsonb_build_object('message', 'denied', 'error', 'denied');
end $$;

create or replace function public.park_admin_me(p_token text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
begin
  if deny is not null then return deny; end if;
  return jsonb_build_object(
    'changed_at', (select changed_at from park_admin.access where id = 1),
    'audit', coalesce((select jsonb_agg(to_jsonb(a) order by a.id desc) from (select id, at, action, detail from park_admin.audit order by id desc limit 40) a), '[]'::jsonb));
end
$fn$;

-- ───────── zvuky ─────────
create or replace function public.park_admin_sfx_volume_put(p_token text, p_levels jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' set statement_timeout = '10s' as $fn$
declare deny jsonb := park_admin.check_token(p_token);

  k  text;
  v  jsonb;
  lv real;
  n  integer := 0;
begin
  if deny is not null then return deny; end if;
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
  return to_jsonb(n);
end
$fn$;

create or replace function public.park_admin_sfx_fade_put(p_token text, p_fades jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' set statement_timeout = '10s' as $fn$
declare deny jsonb := park_admin.check_token(p_token);

  k   text;
  v   jsonb;
  ms  integer;
  mx  real;
  n   integer := 0;
begin
  if deny is not null then return deny; end if;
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
  return to_jsonb(n);
end
$fn$;

create or replace function public.park_admin_sfx_put(p_token text, p_key text, p_mime text, p_b64 text)
returns jsonb language plpgsql volatile security definer set search_path = '' set statement_timeout = '60s' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
raw bytea;
begin
  if deny is not null then return deny; end if;
  if p_key is null or p_key !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$' then raise exception 'key'; end if;
  if p_mime is null or p_mime !~ '^audio/[A-Za-z0-9.+=;, -]{1,70}$' then raise exception 'mime'; end if;
  if not exists (select 1 from public.sfx_cue where key = p_key) and (select count(*) from public.sfx_cue) >= 400 then raise exception 'size'; end if;
  raw := decode(p_b64, 'base64');
  if raw is null or octet_length(raw) > 52428800 or octet_length(raw) < 32 then raise exception 'size'; end if;
  insert into public.sfx_cue as c (key, mime, bytes) values (p_key, p_mime, raw)
  on conflict (key) do update set mime = excluded.mime, bytes = excluded.bytes, updated_at = now();
  perform park_admin.log('sfx_put', p_key);
  return 'true'::jsonb;
end
$fn$;

create or replace function public.park_admin_sfx_drop(p_token text, p_key text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
begin
  if deny is not null then return deny; end if;
  delete from public.sfx_cue where key = p_key;
  perform park_admin.log('sfx_drop', p_key);
  return 'true'::jsonb;
end
$fn$;

create or replace function public.park_admin_sfx_reset(p_token text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
begin
  if deny is not null then return deny; end if;
  delete from public.sfx_cue where true;
  perform park_admin.log('sfx_reset');
  return 'true'::jsonb;
end
$fn$;

-- ───────── názvy ─────────
create or replace function public.park_admin_job_titles_put(p_token text, p_key text, p_titles jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
item jsonb; clean text; out jsonb := '[]'::jsonb;
begin
  if deny is not null then return deny; end if;
  if p_key is null or p_key !~ '^[A-Za-z0-9_-]{1,40}$' then raise exception 'key'; end if;
  if p_titles is null or jsonb_typeof(p_titles) = 'null' then
    delete from public.job_title where key = p_key;
    perform park_admin.log('titles', p_key);
    return 'true'::jsonb;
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
  return 'true'::jsonb;
end
$fn$;

create or replace function public.park_admin_ticket_rename(p_token text, p_key text, p_name text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
clean text := btrim(coalesce(p_name, ''));
begin
  if deny is not null then return deny; end if;
  if p_key is null or p_key not in ('ulica', 'okres', 'kraj', 'stat') then raise exception 'key'; end if;
  if char_length(clean) not between 1 and 16 then raise exception 'size'; end if;
  insert into public.ticket_name as n (key, name) values (p_key, clean) on conflict (key) do update set name = excluded.name;
  perform park_admin.log('jackpot', p_key);
  return 'true'::jsonb;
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
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
r integer;
begin
  if deny is not null then return deny; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'bad config'; end if;
  if octet_length(p_data::text) > 65536 then raise exception 'size'; end if;
  update public.game_config set data = p_data, rev = rev + 1, updated_at = now() where id = 1 and rev = p_rev returning rev into r;
  if r is null then raise exception 'conflict'; end if;
  perform park_admin.log('config', 'rev ' || r);
  return to_jsonb(r);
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
