-- ULT-195 · Viac zvukov v jednom slote a bonusové hudobné sety.
-- Zvukové dáta ostávajú v public.sfx_cue (rovnaké úložisko, sfx_keys2 a sfx_audio).
-- Bez nových riadkov hrá hra presne ako doteraz (Set 1). Staré klienty neznáme kľúče xv_* ignorujú.
-- Čítanie: verejné (RLS select). Zápis: len cez park_admin_* s kľúčom ovládača.

-- Bonusové sety. Set 1 = pôvodné sloty bed, anticipate, anticipation2, anticipation3.
create table if not exists public.sfx_set (
  id integer primary key check (id between 1 and 99),
  name text not null check (char_length(name) between 1 and 40),
  active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
insert into public.sfx_set (id, name, active) values (1, 'Set 1', true) on conflict (id) do nothing;

-- Ďalšie zvuky slotu. Bežné sloty majú set_id = 1, bonusové sloty patria konkrétnemu setu.
create table if not exists public.sfx_variant (
  key text primary key references public.sfx_cue (key) on delete cascade check (key ~ '^xv_[a-z0-9]{8,32}$'),
  slot text not null check (slot ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$'),
  set_id integer not null default 1 references public.sfx_set (id) on delete cascade,
  label text not null default '' check (char_length(label) <= 80),
  dur real check (dur is null or (dur > 0 and dur < 36000)),
  created_at timestamptz not null default clock_timestamp(),
  check (set_id = 1 or slot in ('bed', 'anticipate', 'anticipation2', 'anticipation3'))
);
create index if not exists sfx_variant_slot_idx on public.sfx_variant (set_id, slot);

-- Stav pôvodného (hlavného) zvuku slotu: off = odstránený zo slotu, label a dur = popis nahrávky.
create table if not exists public.sfx_slot_state (
  key text primary key check (key ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$'),
  off boolean not null default false,
  label text not null default '' check (char_length(label) <= 80),
  dur real check (dur is null or (dur > 0 and dur < 36000)),
  updated_at timestamptz not null default now()
);

-- Hlasitosť setu (0–150 %) a jednotlivých súborov (0–200 %). 1 = bez zmeny.
alter table public.sfx_set add column if not exists gain real not null default 1 check (gain >= 0 and gain <= 1.5);
alter table public.sfx_variant add column if not exists gain real not null default 1 check (gain >= 0 and gain <= 2);
alter table public.sfx_slot_state add column if not exists gain real not null default 1 check (gain >= 0 and gain <= 2);

do $$
declare t text;
begin
  foreach t in array array['sfx_set', 'sfx_variant', 'sfx_slot_state'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to anon, authenticated using (true)', t || '_read', t);
  end loop;
end $$;

-- Verzia: hra stiahne nastavenie len pri zmene. Chýbajúci stĺpec = migrácia nie je nasadená.
alter table public.live_rev add column if not exists sets bigint not null default 1;
do $$
declare t text;
begin
  foreach t in array array['sfx_set', 'sfx_variant', 'sfx_slot_state'] loop
    execute format('drop trigger if exists live_rev_bump on public.%I', t);
    execute format('create trigger live_rev_bump after insert or update or delete or truncate on public.%I for each statement execute function park_admin.bump(''sets'')', t);
  end loop;
end $$;

-- Celé nastavenie jedným volaním (len metadáta, bez zvukových dát).
create or replace function public.sfx_setup() returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'sets', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'active', s.active, 'gain', s.gain) order by s.id) from public.sfx_set s), '[]'::jsonb),
    'variants', coalesce((select jsonb_agg(jsonb_build_object('key', v.key, 'slot', v.slot, 'set', v.set_id, 'label', v.label, 'dur', v.dur, 'gain', v.gain) order by v.created_at, v.key) from public.sfx_variant v), '[]'::jsonb),
    'slots', coalesce((select jsonb_agg(jsonb_build_object('key', t.key, 'off', t.off, 'label', t.label, 'dur', t.dur, 'gain', t.gain) order by t.key) from public.sfx_slot_state t), '[]'::jsonb)
  )
$$;
revoke all on function public.sfx_setup() from public;
grant execute on function public.sfx_setup() to anon, authenticated, service_role;

create or replace function park_admin.sfx_dur(d real) returns real language sql immutable set search_path = '' as
$$ select case when d > 0 and d < 36000 then round(d::numeric, 2)::real end $$;

-- Po odstránení poslednej skladby set vypne; aspoň jeden set musí ostať aktívny.
create or replace function park_admin.sfx_guard() returns void language plpgsql set search_path = '' as $$
begin
  update public.sfx_set s set active = false, updated_at = now()
  where s.id <> 1 and s.active and not exists (select 1 from public.sfx_variant v where v.set_id = s.id and v.slot = 'bed');
  if not exists (select 1 from public.sfx_set where active) then
    update public.sfx_set set active = true, updated_at = now() where id = 1;
  end if;
end $$;

create or replace function public.park_admin_sfx_variant_put(p_token text, p_key text, p_slot text, p_set integer, p_label text, p_dur real, p_mime text, p_b64 text)
returns jsonb language plpgsql volatile security definer set search_path = '' set statement_timeout = '60s' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
  raw bytea;
  sid integer := coalesce(p_set, 1);
  cur public.sfx_variant;
begin
  if deny is not null then return deny; end if;
  if p_key is null or p_key !~ '^xv_[a-z0-9]{8,32}$' then raise exception 'key'; end if;
  if p_slot is null or p_slot !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$' or p_slot like 'xv\_%' then raise exception 'key'; end if;
  if p_mime is null or p_mime !~ '^audio/[A-Za-z0-9.+=;, -]{1,70}$' then raise exception 'mime'; end if;
  if not exists (select 1 from public.sfx_set where id = sid) then raise exception 'set'; end if;
  if sid <> 1 and p_slot not in ('bed', 'anticipate', 'anticipation2', 'anticipation3') then raise exception 'set'; end if;
  select * into cur from public.sfx_variant where key = p_key;
  if found then
    if cur.slot <> p_slot or cur.set_id <> sid then raise exception 'key'; end if;
  else
    if exists (select 1 from public.sfx_cue where key = p_key) then raise exception 'key'; end if;
    if (select count(*) from public.sfx_cue) >= 400 then raise exception 'size'; end if;
    if (select count(*) from public.sfx_variant where slot = p_slot and set_id = sid) >= 12 then raise exception 'limit'; end if;
  end if;
  raw := decode(p_b64, 'base64');
  if raw is null or octet_length(raw) > 52428800 or octet_length(raw) < 32 then raise exception 'size'; end if;
  insert into public.sfx_cue as c (key, mime, bytes) values (p_key, p_mime, raw)
  on conflict (key) do update set mime = excluded.mime, bytes = excluded.bytes, updated_at = now();
  insert into public.sfx_variant as v (key, slot, set_id, label, dur)
  values (p_key, p_slot, sid, left(btrim(coalesce(p_label, '')), 80), park_admin.sfx_dur(p_dur))
  on conflict (key) do update set label = excluded.label, dur = excluded.dur, gain = 1;
  perform park_admin.log('sfx_variant', p_slot || case when sid <> 1 then ' · set ' || sid else '' end);
  return public.sfx_setup();
end
$fn$;

create or replace function public.park_admin_sfx_variant_drop(p_token text, p_key text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
  sl text;
begin
  if deny is not null then return deny; end if;
  select slot into sl from public.sfx_variant where key = p_key;
  if sl is null then return public.sfx_setup(); end if;
  delete from public.sfx_cue where key = p_key;
  perform park_admin.sfx_guard();
  perform park_admin.log('sfx_drop', sl);
  return public.sfx_setup();
end
$fn$;

create or replace function public.park_admin_sfx_slot_put(p_token text, p_key text, p_off boolean, p_label text, p_dur real, p_drop boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
  o boolean := coalesce(p_off, false);
  l text := left(btrim(coalesce(p_label, '')), 80);
  d real := park_admin.sfx_dur(p_dur);
begin
  if deny is not null then return deny; end if;
  if p_key is null or p_key !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$' or p_key like 'xv\_%' then raise exception 'key'; end if;
  if coalesce(p_drop, false) then delete from public.sfx_cue where key = p_key; end if;
  if not o and l = '' and d is null then
    delete from public.sfx_slot_state where key = p_key;
  else
    if not exists (select 1 from public.sfx_slot_state where key = p_key) and (select count(*) from public.sfx_slot_state) >= 600 then raise exception 'size'; end if;
    insert into public.sfx_slot_state as t (key, off, label, dur) values (p_key, o, l, d)
    on conflict (key) do update set off = excluded.off, label = excluded.label, dur = excluded.dur, gain = 1, updated_at = now();
  end if;
  perform park_admin.log(case when o then 'sfx_drop' else 'sfx_slot' end, p_key);
  return public.sfx_setup();
end
$fn$;

-- Hromadné uloženie hlasitostí: {"sets": {"2": 0.8}, "files": {"xv_…": 1.2, "land": 0.9}}.
-- Medzitým zmazané sety a súbory sa preskočia.
create or replace function public.park_admin_sfx_gain_put(p_token text, p_gains jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' set statement_timeout = '10s' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
  k text;
  v jsonb;
  g real;
  st jsonb := coalesce(p_gains -> 'sets', '{}'::jsonb);
  fl jsonb := coalesce(p_gains -> 'files', '{}'::jsonb);
begin
  if deny is not null then return deny; end if;
  if p_gains is null or jsonb_typeof(p_gains) <> 'object' or jsonb_typeof(st) <> 'object' or jsonb_typeof(fl) <> 'object' then raise exception 'bad gains'; end if;
  if (select count(*) from jsonb_object_keys(st)) + (select count(*) from jsonb_object_keys(fl)) > 800 then raise exception 'size'; end if;
  for k, v in select * from jsonb_each(st) loop
    if k !~ '^[0-9]{1,2}$' or jsonb_typeof(v) <> 'number' then raise exception 'bad gain'; end if;
    g := greatest(0, least(1.5, round((v #>> '{}')::numeric, 2)))::real;
    update public.sfx_set set gain = g, updated_at = now() where id = k::integer;
  end loop;
  for k, v in select * from jsonb_each(fl) loop
    if k !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$' or jsonb_typeof(v) <> 'number' then raise exception 'bad gain'; end if;
    g := greatest(0, least(2, round((v #>> '{}')::numeric, 2)))::real;
    if k like 'xv\_%' then
      update public.sfx_variant set gain = g where key = k;
    elsif g = 1 then
      update public.sfx_slot_state set gain = 1, updated_at = now() where key = k;
      delete from public.sfx_slot_state where key = k and not off and label = '' and dur is null;
    else
      if not exists (select 1 from public.sfx_slot_state where key = k) and (select count(*) from public.sfx_slot_state) >= 600 then raise exception 'size'; end if;
      insert into public.sfx_slot_state as t (key, gain) values (k, g)
      on conflict (key) do update set gain = excluded.gain, updated_at = now();
    end if;
  end loop;
  perform park_admin.log('sfx_gain');
  return public.sfx_setup();
end
$fn$;

create or replace function public.park_admin_sfx_set_create(p_token text, p_name text default '')
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
  nid integer;
begin
  if deny is not null then return deny; end if;
  lock table public.sfx_set in share row exclusive mode;
  if (select count(*) from public.sfx_set) >= 12 then raise exception 'limit'; end if;
  select coalesce(max(id), 1) + 1 into nid from public.sfx_set;
  if nid > 99 then select g into nid from generate_series(2, 99) g where not exists (select 1 from public.sfx_set s where s.id = g) order by g limit 1; end if;
  insert into public.sfx_set (id, name, active) values (nid, coalesce(nullif(left(btrim(coalesce(p_name, '')), 40), ''), 'Set ' || nid), false);
  perform park_admin.log('sfx_set', 'nový set ' || nid);
  return public.sfx_setup();
end
$fn$;

create or replace function public.park_admin_sfx_set_put(p_token text, p_id integer, p_name text, p_active boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
  n text := left(btrim(coalesce(p_name, '')), 40);
begin
  if deny is not null then return deny; end if;
  lock table public.sfx_set in share row exclusive mode;
  if not exists (select 1 from public.sfx_set where id = p_id) then raise exception 'set'; end if;
  if p_active and p_id <> 1 and not exists (select 1 from public.sfx_variant where set_id = p_id and slot = 'bed') then raise exception 'nobed'; end if;
  if not coalesce(p_active, false) and not exists (select 1 from public.sfx_set where active and id <> p_id) then raise exception 'last'; end if;
  update public.sfx_set set name = coalesce(nullif(n, ''), name), active = coalesce(p_active, false), updated_at = now() where id = p_id;
  perform park_admin.log('sfx_set', 'set ' || p_id || case when p_active then ' zapnutý' else ' vypnutý' end);
  return public.sfx_setup();
end
$fn$;

create or replace function public.park_admin_sfx_set_drop(p_token text, p_id integer)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare deny jsonb := park_admin.check_token(p_token);

begin
  if deny is not null then return deny; end if;
  if p_id is null or p_id = 1 then raise exception 'set'; end if;
  lock table public.sfx_set in share row exclusive mode;
  delete from public.sfx_cue c using public.sfx_variant v where c.key = v.key and v.set_id = p_id;
  delete from public.sfx_set where id = p_id;
  perform park_admin.sfx_guard();
  perform park_admin.log('sfx_set', 'zmazaný set ' || p_id);
  return public.sfx_setup();
end
$fn$;

-- Hromadné zmazanie vlastných zvukov vráti aj sloty a Set 1.
create or replace function public.park_admin_sfx_reset(p_token text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
begin
  if deny is not null then return deny; end if;
  delete from public.sfx_cue where true;
  delete from public.sfx_slot_state where true;
  perform park_admin.sfx_guard();
  perform park_admin.log('sfx_reset');
  return 'true'::jsonb;
end
$fn$;

revoke all on function park_admin.sfx_dur(real) from public, anon, authenticated;
revoke all on function park_admin.sfx_guard() from public, anon, authenticated;
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'park\_admin\_sfx\_%') loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated, service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
