-- ULT-204 · Vlastní manažéri vytváraní v Ovládači.
-- Vstavaní manažéri ostávajú v kóde hry. Prázdne tabuľky = hra beží presne ako doteraz.
-- Čítanie: verejné len pre zapnutých manažérov (RLS). Zápis a čítanie konceptov: len cez park_admin_mgr_*.
-- Obrázky sú v databáze rovnako ako zvuky (sfx_cue), hra si ich podľa md5 drží v zariadení.

create table if not exists public.mgr_custom (
  id text primary key check (id ~ '^cm[a-z0-9]{8,16}$'),
  status text not null default 'draft' check (status in ('draft', 'on', 'off')),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 8000),
  brief text not null default '' check (char_length(brief) <= 400),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default now()
);

create table if not exists public.mgr_art (
  mgr_id text not null references public.mgr_custom (id) on delete cascade,
  slot text not null check (slot ~ '^(card|portrait|face|t[1-9])$'),
  mime text not null check (mime in ('image/webp', 'image/png')),
  bytes bytea not null check (octet_length(bytes) between 32 and 600000),
  md5 text generated always as (md5(bytes)) stored,
  updated_at timestamptz not null default now(),
  primary key (mgr_id, slot)
);

alter table public.mgr_custom enable row level security;
alter table public.mgr_art enable row level security;
revoke all on public.mgr_custom, public.mgr_art from public, anon, authenticated;
grant select (id, status, data, created_at, updated_at) on public.mgr_custom to anon, authenticated;
grant select on public.mgr_art to anon, authenticated;
grant all on public.mgr_custom, public.mgr_art to service_role;
drop policy if exists mgr_custom_read on public.mgr_custom;
create policy mgr_custom_read on public.mgr_custom for select to anon, authenticated using (status = 'on');
drop policy if exists mgr_art_read on public.mgr_art;
create policy mgr_art_read on public.mgr_art for select to anon, authenticated
  using (exists (select 1 from public.mgr_custom m where m.id = mgr_id and m.status = 'on'));

-- Verzia. Chýbajúci stĺpec = migrácia nie je nasadená.
alter table public.live_rev add column if not exists mgrs bigint not null default 1;
do $$
declare t text;
begin
  foreach t in array array['mgr_custom', 'mgr_art'] loop
    execute format('drop trigger if exists live_rev_bump on public.%I', t);
    execute format('create trigger live_rev_bump after insert or update or delete or truncate on public.%I for each statement execute function park_admin.bump(''mgrs'')', t);
  end loop;
end $$;

-- ───────── verejné čítanie ─────────
create or replace function public.mgr_setup() returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(m.data || jsonb_build_object('id', m.id, 'status', m.status,
    'art', coalesce((select jsonb_object_agg(a.slot, a.md5) from public.mgr_art a where a.mgr_id = m.id), '{}'::jsonb))
    order by m.created_at, m.id), '[]'::jsonb)
  from public.mgr_custom m where m.status = 'on'
$$;
create or replace function public.mgr_image(p_id text, p_slot text) returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('mime', a.mime, 'md5', a.md5, 'b64', translate(encode(a.bytes, 'base64'), E'\n', ''))
  from public.mgr_art a where a.mgr_id = p_id and a.slot = p_slot
$$;
revoke all on function public.mgr_setup(), public.mgr_image(text, text) from public;
grant execute on function public.mgr_setup(), public.mgr_image(text, text) to anon, authenticated, service_role;

-- ───────── interné ─────────
create or replace function park_admin.mgr_num(d jsonb, k text, lo numeric, hi numeric) returns numeric language plpgsql immutable set search_path = '' as $$
declare v numeric;
begin
  if jsonb_typeof(d -> k) is distinct from 'number' then raise exception 'bad %', k; end if;
  v := round((d ->> k)::numeric, 2);
  if v < lo or v > hi then raise exception 'bad %', k; end if;
  return v;
end $$;
create or replace function park_admin.mgr_txt(d jsonb, k text, hi int) returns text language plpgsql immutable set search_path = '' as $$
declare v text := btrim(regexp_replace(coalesce(d ->> k, ''), '\s+', ' ', 'g'));
begin
  if char_length(v) > hi then raise exception 'bad %', k; end if;
  return v;
end $$;

-- Férové limity: šanca najviac 50 %, Versus najviac 20 %.
create or replace function park_admin.mgr_clean(d jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  tpl text := d ->> 'template';
  cur text := coalesce(d ->> 'currency', 'predpis');
  nm text;
  q jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(d) is distinct from 'object' then raise exception 'bad data'; end if;
  nm := park_admin.mgr_txt(d, 'name', 28);
  if nm = '' then raise exception 'bad name'; end if;
  if tpl is null or tpl not in ('odtah', 'spektrum', 'zasah', 'peniaze', 'bonus', 'kontraband', 'pro', 'tiket') then raise exception 'bad template'; end if;
  if cur not in ('predpis', 'cip', 'gastrace', 'paas', 'pokuta', 'zlaty_rj45', 'pervitin') then raise exception 'bad currency'; end if;
  if d ? 'quips' then
    if jsonb_typeof(d -> 'quips') <> 'array' or jsonb_array_length(d -> 'quips') > 8 then raise exception 'bad quips'; end if;
    select coalesce(jsonb_agg(s order by i), '[]'::jsonb) into q
    from (select park_admin.mgr_txt(jsonb_build_object('quip', e), 'quip', 90) s, i from jsonb_array_elements_text(d -> 'quips') with ordinality x(e, i)) y
    where s <> '';
  end if;
  return jsonb_build_object(
    'name', nm, 'template', tpl, 'currency', cur, 'quips', q,
    'desc', park_admin.mgr_txt(d, 'desc', 160),
    'headline', park_admin.mgr_txt(d, 'headline', 40),
    'prepared', coalesce(d -> 'prepared' = 'true'::jsonb, false),
    'versus', coalesce(d -> 'versus' = 'true'::jsonb, false),
    'base', park_admin.mgr_num(d, 'base', 0, 50),
    'step', park_admin.mgr_num(d, 'step', 0, 50),
    'cap', park_admin.mgr_num(d, 'cap', 0, 50),
    'maxUses', round(park_admin.mgr_num(d, 'maxUses', 1, 3)),
    'amount', round(park_admin.mgr_num(d, 'amount', 1, 3)),
    'vsHp', park_admin.mgr_num(d, 'vsHp', 0, 20),
    'vsDmg', park_admin.mgr_num(d, 'vsDmg', 0, 20));
end $$;

create or replace function park_admin.mgr_ready(p_id text) returns boolean language sql stable set search_path = '' as $$
  select count(*) = 3 from public.mgr_art where mgr_id = p_id and slot in ('card', 'portrait', 'face')
$$;

create or replace function park_admin.mgr_all() returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(m.data || jsonb_build_object('id', m.id, 'status', m.status, 'brief', m.brief, 'updatedAt', m.updated_at,
    'art', coalesce((select jsonb_object_agg(a.slot, a.md5) from public.mgr_art a where a.mgr_id = m.id), '{}'::jsonb))
    order by m.created_at, m.id), '[]'::jsonb) from public.mgr_custom m
$$;

-- Zapnutý manažér musí mať kompletný dizajn, aj pri ručnej zmene v SQL editore.
create or replace function park_admin.mgr_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'on' and not park_admin.mgr_ready(new.id) then raise exception 'design'; end if;
  return new;
end $$;
drop trigger if exists mgr_guard on public.mgr_custom;
create trigger mgr_guard before insert or update on public.mgr_custom for each row execute function park_admin.mgr_guard();

-- Príprava manažéra bez dizajnu (len vlastník databázy, napr. SQL editor):
--   select park_admin.mgr_prepare('cm0example01', '{"name":"…","template":"odtah","base":6,"step":1.5,"cap":36,"brief":"…","quips":["…"]}');
-- Opakované volanie prepíše mechaniku a texty, nahraný dizajn a stav ponechá.
create or replace function park_admin.mgr_prepare(p_id text, p_data jsonb) returns text language plpgsql set search_path = '' as $$
declare d jsonb := park_admin.mgr_clean('{"maxUses":1,"amount":1,"vsHp":0,"vsDmg":0,"versus":false}'::jsonb || p_data || '{"prepared":true}'::jsonb);
begin
  insert into public.mgr_custom as m (id, status, data, brief) values (p_id, 'draft', d, left(btrim(coalesce(p_data ->> 'brief', '')), 400))
  on conflict (id) do update set data = excluded.data, brief = excluded.brief, updated_at = now();
  perform park_admin.log('mgr_prepare', d ->> 'name');
  return p_id;
end $$;

-- ───────── Ovládač ─────────
create or replace function public.park_admin_mgr_list(p_token text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
begin
  if deny is not null then return deny; end if;
  return park_admin.mgr_all();
end $fn$;

create or replace function public.park_admin_mgr_put(p_token text, p_id text, p_data jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
  d jsonb;
begin
  if deny is not null then return deny; end if;
  if p_id is null or p_id !~ '^cm[a-z0-9]{8,16}$' then raise exception 'bad id'; end if;
  d := park_admin.mgr_clean(p_data);
  if not exists (select 1 from public.mgr_custom where id = p_id) and (select count(*) from public.mgr_custom) >= 40 then raise exception 'limit'; end if;
  insert into public.mgr_custom as m (id, data, brief) values (p_id, d, left(btrim(coalesce(p_data ->> 'brief', '')), 400))
  on conflict (id) do update set data = excluded.data, brief = excluded.brief, updated_at = now();
  perform park_admin.log('mgr_put', d ->> 'name');
  return park_admin.mgr_all();
end $fn$;

create or replace function public.park_admin_mgr_status(p_token text, p_id text, p_status text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
  nm text;
begin
  if deny is not null then return deny; end if;
  if p_status is null or p_status not in ('draft', 'on', 'off') then raise exception 'bad status'; end if;
  update public.mgr_custom set status = p_status, updated_at = now() where id = p_id returning data ->> 'name' into nm;
  if nm is null then raise exception 'missing'; end if;
  perform park_admin.log('mgr_' || p_status, nm);
  return park_admin.mgr_all();
end $fn$;

create or replace function public.park_admin_mgr_drop(p_token text, p_id text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
  nm text;
begin
  if deny is not null then return deny; end if;
  delete from public.mgr_custom where id = p_id returning data ->> 'name' into nm;
  if nm is not null then perform park_admin.log('mgr_drop', nm); end if;
  return park_admin.mgr_all();
end $fn$;

-- p_b64 null = vyprázdniť slot.
create or replace function public.park_admin_mgr_art_put(p_token text, p_id text, p_slot text, p_mime text, p_b64 text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
  cur public.mgr_custom;
  raw bytea;
begin
  if deny is not null then return deny; end if;
  select * into cur from public.mgr_custom where id = p_id for update;
  if not found then raise exception 'missing'; end if;
  if p_slot is null or p_slot !~ '^(card|portrait|face|t[1-9])$' then raise exception 'bad slot'; end if;
  if p_b64 is null then
    if cur.status = 'on' and p_slot in ('card', 'portrait', 'face') then raise exception 'design'; end if;
    delete from public.mgr_art where mgr_id = p_id and slot = p_slot;
  else
    if p_mime is null or p_mime not in ('image/webp', 'image/png') then raise exception 'mime'; end if;
    if char_length(p_b64) > 810000 then raise exception 'size'; end if;
    raw := decode(p_b64, 'base64');
    if octet_length(raw) < 32 or octet_length(raw) > 600000 then raise exception 'size'; end if;
    if p_mime = 'image/webp' and (substr(raw, 1, 4) <> 'RIFF'::bytea or substr(raw, 9, 4) <> 'WEBP'::bytea) then raise exception 'mime'; end if;
    if p_mime = 'image/png' and substr(raw, 1, 4) <> '\x89504e47'::bytea then raise exception 'mime'; end if;
    insert into public.mgr_art as a (mgr_id, slot, mime, bytes) values (p_id, p_slot, p_mime, raw)
    on conflict (mgr_id, slot) do update set mime = excluded.mime, bytes = excluded.bytes, updated_at = now();
  end if;
  update public.mgr_custom set updated_at = now() where id = p_id;
  perform park_admin.log('mgr_art', (cur.data ->> 'name') || ' · ' || p_slot);
  return park_admin.mgr_all();
end $fn$;

create or replace function public.park_admin_mgr_image(p_token text, p_id text, p_slot text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
begin
  if deny is not null then return deny; end if;
  return public.mgr_image(p_id, p_slot);
end $fn$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'park_admin' and p.proname like 'mgr\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'park\_admin\_mgr\_%' loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated, service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
