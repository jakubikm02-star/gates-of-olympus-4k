-- VERSUS tokeny a cena vstupu (ULT-191).
--
-- NOT APPLIED. Návrh na schválenie. Kým migrácia nebeží, klient používa lokálnu peňaženku.
--
-- * Najviac 10 tokenov na účet (player_id ako vo versus_queue). Nový účet začína s 5,
--   existujúca peňaženka sa raz doplní aspoň na 5.
-- * Drop losuje server. Udalosť (tiket, Zásah, ...) hlási klient, preto je tu strop hodov za hodinu.
-- * n-tý vstup dňa (polnoc Europe/Bratislava ako denný rebríček) = 1 token + n × 10 × max bet tieru, bez stropu. Kredit drží klient,
--   server počíta cenu a poradie vstupu.
-- * Trigger na versus_queue nepustí do hľadania hráča bez tokenu. Funkcie fronty sa neprepisujú.
-- * Vrátenie vstupu: najviac 5× za deň a len do 30 minút od zaplatenia.

create table if not exists public.versus_wallets (
  player_id text primary key check (player_id ~ '^[A-Za-z0-9-]{8,64}$'),
  tokens int not null default 5 check (tokens between 0 and 10),
  day date not null default ((now() at time zone 'Europe/Bratislava')::date),
  entries int not null default 0 check (entries >= 0),
  updated_at timestamptz not null default now(),
  start_granted boolean not null default true
);

-- Jednorazové doplnenie starších peňaženiek. Opakované spustenie už nič nedoplní.
alter table public.versus_wallets add column if not exists start_granted boolean not null default false;
update public.versus_wallets set tokens = greatest(tokens, 5), start_granted = true, updated_at = now() where not start_granted;
alter table public.versus_wallets alter column tokens set default 5;
alter table public.versus_wallets alter column start_granted set default true;

create table if not exists public.versus_entries (
  player_id text not null references public.versus_wallets(player_id) on delete cascade,
  entry_id text not null check (length(entry_id) between 4 and 64),
  day date not null,
  n int not null check (n >= 1),
  tier int not null check (tier between 0 and 8),
  price numeric not null check (price > 0),
  created_at timestamptz not null default now(),
  refunded_at timestamptz,
  primary key (player_id, entry_id)
);
create index if not exists versus_entries_day_idx on public.versus_entries (player_id, day);

create table if not exists public.versus_token_rolls (
  id bigint generated always as identity primary key,
  player_id text not null references public.versus_wallets(player_id) on delete cascade,
  source text not null,
  rolls int not null,
  got int not null,
  created_at timestamptz not null default now()
);
create index if not exists versus_token_rolls_idx on public.versus_token_rolls (player_id, source, created_at);

alter table public.versus_wallets enable row level security;
alter table public.versus_entries enable row level security;
alter table public.versus_token_rolls enable row level security;
revoke all on public.versus_wallets, public.versus_entries, public.versus_token_rolls from anon, authenticated;

-- Zamkne peňaženku a pretočí deň.
create or replace function public.versus_wallet_lock(p_id text)
returns public.versus_wallets
language plpgsql security definer set search_path = public as $$
declare
  w public.versus_wallets%rowtype;
  today date := (now() at time zone 'Europe/Bratislava')::date;
begin
  if coalesce(p_id, '') !~ '^[A-Za-z0-9-]{8,64}$' then
    raise exception 'bad player id';
  end if;
  insert into public.versus_wallets (player_id, day) values (p_id, today) on conflict (player_id) do nothing;
  select * into w from public.versus_wallets where player_id = p_id for update;
  if w.day <> today then
    update public.versus_wallets set day = today, entries = 0, updated_at = now() where player_id = p_id returning * into w;
  end if;
  return w;
end;
$$;

create or replace function public.versus_wallet_json(w public.versus_wallets)
returns jsonb language sql immutable as $$
  select jsonb_build_object('tokens', w.tokens, 'day', to_char(w.day, 'YYYY-MM-DD'), 'entries', w.entries);
$$;

create or replace function public.versus_token_state(p_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  return public.versus_wallet_json(public.versus_wallet_lock(p_id));
end;
$$;

create or replace function public.versus_token_roll(p_id text, p_source text, p_rolls int default 1)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  w public.versus_wallets%rowtype;
  chance double precision;
  per_hour int;
  used int;
  k int;
  won int := 0;
begin
  select c, l into chance, per_hour from (values
    ('ticket', 0.25::double precision, 30),
    ('katv', 0.10::double precision, 150),
    ('zasah', 0.40::double precision, 20),
    ('zvratene', 0.50::double precision, 15)
  ) t(s, c, l) where s = p_source;
  if chance is null then raise exception 'bad source'; end if;
  w := public.versus_wallet_lock(p_id);
  select coalesce(sum(rolls), 0) into used from public.versus_token_rolls
    where player_id = p_id and source = p_source and created_at > now() - interval '1 hour';
  k := least(case when p_source = 'katv' then 5 else 1 end, greatest(0, coalesce(p_rolls, 1)), greatest(0, per_hour - used));
  if k > 0 and w.tokens < 10 then
    for i in 1..k loop
      if random() < chance then won := won + 1; end if;
    end loop;
    won := least(won, 10 - w.tokens);
    insert into public.versus_token_rolls (player_id, source, rolls, got) values (p_id, p_source, k, won);
    if won > 0 then
      update public.versus_wallets set tokens = tokens + won, updated_at = now() where player_id = p_id returning * into w;
    end if;
    delete from public.versus_token_rolls where player_id = p_id and created_at < now() - interval '7 days';
  end if;
  return public.versus_wallet_json(w) || jsonb_build_object('got', won);
end;
$$;

create or replace function public.versus_token_enter(p_id text, p_entry text, p_tier int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  w public.versus_wallets%rowtype;
  e public.versus_entries%rowtype;
  t int := least(8, greatest(0, coalesce(p_tier, 0)));
  ladder numeric[] := array[1, 5, 40, 200, 1000, 2000, 4000, 8000, 16000];
begin
  w := public.versus_wallet_lock(p_id);
  select * into e from public.versus_entries where player_id = p_id and entry_id = p_entry;
  if found then
    return public.versus_wallet_json(w) || jsonb_build_object('ok', true, 'price', e.price, 'n', e.n);
  end if;
  if w.tokens < 1 then
    return public.versus_wallet_json(w) || jsonb_build_object('ok', false, 'error', 'no_token');
  end if;
  update public.versus_wallets set tokens = tokens - 1, entries = entries + 1, updated_at = now()
    where player_id = p_id returning * into w;
  insert into public.versus_entries (player_id, entry_id, day, n, tier, price)
    values (p_id, p_entry, w.day, w.entries, t, w.entries * 10 * ladder[t + 1]) returning * into e;
  return public.versus_wallet_json(w) || jsonb_build_object('ok', true, 'price', e.price, 'n', e.n);
end;
$$;

create or replace function public.versus_token_refund(p_id text, p_entry text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  w public.versus_wallets%rowtype;
  e public.versus_entries%rowtype;
begin
  w := public.versus_wallet_lock(p_id);
  select * into e from public.versus_entries where player_id = p_id and entry_id = p_entry;
  if not found or e.refunded_at is not null or e.created_at < now() - interval '30 minutes'
     or (select count(*) from public.versus_entries where player_id = p_id and day = e.day and refunded_at is not null) >= 5 then
    return public.versus_wallet_json(w) || jsonb_build_object('ok', false);
  end if;
  update public.versus_entries set refunded_at = now() where player_id = p_id and entry_id = p_entry;
  update public.versus_wallets
    set tokens = least(10, tokens + 1),
        entries = case when day = e.day then greatest(0, entries - 1) else entries end,
        updated_at = now()
    where player_id = p_id returning * into w;
  return public.versus_wallet_json(w) || jsonb_build_object('ok', true);
end;
$$;

create or replace function public.versus_queue_need_token()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.searching and not exists (select 1 from public.versus_wallets w where w.player_id = new.player_id and w.tokens > 0) then
    raise exception 'Nemáš VERSUS token.';
  end if;
  return new;
end;
$$;

drop trigger if exists versus_queue_need_token on public.versus_queue;
create trigger versus_queue_need_token before insert or update of searching on public.versus_queue
  for each row execute function public.versus_queue_need_token();

revoke all on function public.versus_wallet_lock(text) from public, anon, authenticated;
revoke all on function public.versus_wallet_json(public.versus_wallets) from public, anon, authenticated;
revoke all on function public.versus_queue_need_token() from public, anon, authenticated;
revoke all on function public.versus_token_state(text) from public;
revoke all on function public.versus_token_roll(text, text, int) from public;
revoke all on function public.versus_token_enter(text, text, int) from public;
revoke all on function public.versus_token_refund(text, text) from public;
grant execute on function public.versus_token_state(text) to anon, authenticated;
grant execute on function public.versus_token_roll(text, text, int) to anon, authenticated;
grant execute on function public.versus_token_enter(text, text, int) to anon, authenticated;
grant execute on function public.versus_token_refund(text, text) to anon, authenticated;
