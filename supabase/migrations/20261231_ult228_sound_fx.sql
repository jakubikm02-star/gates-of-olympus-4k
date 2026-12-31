-- ULT-228 · Efekty a vrstvy zvukových slotov + nastavenia hudby a podkladov.
-- IBA NÁVRH: migrácia nie je spustená. Je len pridávajúca (nové tabuľky a funkcie).
-- Bez riadkov v sfx_fx hrá hra presne ako doteraz.
-- Zvuky vrstiev ležia v public.sfx_cue pod kľúčmi xl_*. Dnešná hra berie len známe kľúče a xv_*,
-- takže xl_* ignoruje a nezmení jej správanie.
-- Čítanie: verejné (RLS select). Zápis: len cez park_admin_* s kľúčom ovládača.

create table if not exists public.sfx_fx (
  slot text not null check (slot ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$' and slot not like 'xv\_%' and slot not like 'xl\_%'),
  set_id integer not null default 1 references public.sfx_set (id) on delete cascade,
  doc jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (slot, set_id),
  check (jsonb_typeof(doc) = 'object' and octet_length(doc::text) <= 65536),
  check (set_id = 1 or slot in ('bed', 'anticipate', 'anticipation2', 'anticipation3'))
);

-- Popis a dĺžka zvuku vrstvy (samotné dáta sú v sfx_cue).
create table if not exists public.sfx_layer_file (
  key text primary key references public.sfx_cue (key) on delete cascade check (key ~ '^xl_[a-z0-9]{8,32}$'),
  label text not null default '' check (char_length(label) <= 80),
  dur real check (dur is null or (dur > 0 and dur < 36000)),
  gain real not null default 1 check (gain >= 0 and gain <= 2),
  created_at timestamptz not null default clock_timestamp()
);

do $$
declare t text;
begin
  foreach t in array array['sfx_fx', 'sfx_layer_file'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to anon, authenticated using (true)', t || '_read', t);
  end loop;
end $$;

-- Zmena efektov zvýši verziu "sets", ktorú hra už sleduje, takže sa načíta pri najbližšej kontrole.
do $$
declare t text;
begin
  foreach t in array array['sfx_fx', 'sfx_layer_file'] loop
    execute format('drop trigger if exists live_rev_bump on public.%I', t);
    execute format('create trigger live_rev_bump after insert or update or delete or truncate on public.%I for each statement execute function park_admin.bump(''sets'')', t);
  end loop;
end $$;
-- Nahratie alebo zmazanie zvuku vrstvy mení aj zoznam zvukov.
drop trigger if exists live_rev_bump_fx on public.sfx_cue;
create trigger live_rev_bump_fx after insert or update or delete on public.sfx_cue
  for each statement execute function park_admin.bump('sets');

create or replace function public.sfx_fx() returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'slots', coalesce((select jsonb_agg(f.doc || jsonb_build_object('slot', f.slot, 'set', f.set_id) order by f.set_id, f.slot) from public.sfx_fx f), '[]'::jsonb),
    'files', coalesce((select jsonb_agg(jsonb_build_object('key', l.key, 'label', l.label, 'dur', l.dur, 'gain', l.gain) order by l.created_at, l.key) from public.sfx_layer_file l), '[]'::jsonb)
  )
$$;
revoke all on function public.sfx_fx() from public;
grant execute on function public.sfx_fx() to anon, authenticated, service_role;

-- Uloží efekty jedného slotu. p_doc = null zmaže záznam a slot sa vráti k dnešnému správaniu.
create or replace function public.park_admin_sfx_fx_put(p_token text, p_slot text, p_set integer, p_doc jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
  sid integer := coalesce(p_set, 1);
begin
  if deny is not null then return deny; end if;
  if p_slot is null or p_slot !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$' or p_slot like 'xv\_%' or p_slot like 'xl\_%' then raise exception 'key'; end if;
  if not exists (select 1 from public.sfx_set where id = sid) then raise exception 'set'; end if;
  if sid <> 1 and p_slot not in ('bed', 'anticipate', 'anticipation2', 'anticipation3') then raise exception 'set'; end if;
  if p_doc is null then
    delete from public.sfx_fx where slot = p_slot and set_id = sid;
  else
    if jsonb_typeof(p_doc) <> 'object' or jsonb_typeof(p_doc -> 'effects') <> 'array' then raise exception 'doc'; end if;
    if jsonb_array_length(p_doc -> 'effects') > 12 then raise exception 'limit'; end if;
    insert into public.sfx_fx as f (slot, set_id, doc) values (p_slot, sid, jsonb_build_object('effects', p_doc -> 'effects', 'music', p_doc -> 'music'))
    on conflict (slot, set_id) do update set doc = excluded.doc, updated_at = now();
  end if;
  perform park_admin.log('sfx_fx', p_slot || case when sid <> 1 then ' · set ' || sid else '' end);
  return public.sfx_fx();
end
$fn$;

-- Nahrá alebo nahradí zvuk vrstvy.
create or replace function public.park_admin_sfx_layer_put(p_token text, p_key text, p_label text, p_dur real, p_mime text, p_b64 text)
returns jsonb language plpgsql volatile security definer set search_path = '' set statement_timeout = '60s' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
  raw bytea;
begin
  if deny is not null then return deny; end if;
  if p_key is null or p_key !~ '^xl_[a-z0-9]{8,32}$' then raise exception 'key'; end if;
  if p_mime is null or p_mime !~ '^audio/[A-Za-z0-9.+=;, -]{1,70}$' then raise exception 'mime'; end if;
  if not exists (select 1 from public.sfx_layer_file where key = p_key) then
    if exists (select 1 from public.sfx_cue where key = p_key) then raise exception 'key'; end if;
    if (select count(*) from public.sfx_cue) >= 400 then raise exception 'size'; end if;
  end if;
  raw := decode(p_b64, 'base64');
  if raw is null or octet_length(raw) > 52428800 or octet_length(raw) < 32 then raise exception 'size'; end if;
  insert into public.sfx_cue as c (key, mime, bytes) values (p_key, p_mime, raw)
  on conflict (key) do update set mime = excluded.mime, bytes = excluded.bytes, updated_at = now();
  insert into public.sfx_layer_file as l (key, label, dur) values (p_key, left(btrim(coalesce(p_label, '')), 80), park_admin.sfx_dur(p_dur))
  on conflict (key) do update set label = excluded.label, dur = excluded.dur;
  perform park_admin.log('sfx_layer', p_key);
  return public.sfx_fx();
end
$fn$;

-- Zmaže zvuk vrstvy, ktorý už žiadny efekt nepoužíva.
create or replace function public.park_admin_sfx_layer_drop(p_token text, p_key text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
begin
  if deny is not null then return deny; end if;
  if p_key is null or p_key !~ '^xl_[a-z0-9]{8,32}$' then raise exception 'key'; end if;
  if exists (select 1 from public.sfx_fx f, jsonb_array_elements(f.doc -> 'effects') e, jsonb_array_elements(e -> 'layers') l where l ->> 'src' = p_key) then
    raise exception 'used';
  end if;
  delete from public.sfx_cue where key = p_key;
  perform park_admin.log('sfx_layer_drop', p_key);
  return public.sfx_fx();
end
$fn$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('park_admin_sfx_fx_put', 'park_admin_sfx_layer_put', 'park_admin_sfx_layer_drop') loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated, service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
