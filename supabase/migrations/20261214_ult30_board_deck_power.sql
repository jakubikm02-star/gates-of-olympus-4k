-- ULT-30: Tier + sila Zostavy ostatných hráčov v rebríčku (Tabuľa).
-- ČAKÁ NA SCHVÁLENIE MARTINA. Nespúšťať automaticky, nie je v migrations/ ani supabase/migrations/.
-- Po schválení spustiť ručne v Supabase SQL editore projektu xgpnmxkquxzbhgktjipa (Parkizmus).
-- Klient (commit ULT-30) je pripravený: kým toto SQL nebeží, board_power_put vráti 404 a klient to už neskúša;
-- po spustení začne posielať silu a board_today / board_all ju vrátia ako deck_power.

begin;

-- 1) Sila Zostavy hráča. 0 = hráč ju ešte neposlal (klient ukáže „—“).
alter table public.board_player
  add column if not exists deck_power integer not null default 0;

alter table public.board_player
  drop constraint if exists board_player_deck_power_chk;
alter table public.board_player
  add constraint board_player_deck_power_chk check (deck_power >= 0 and deck_power <= 20000);

-- 2) Zápis vlastnej sily (volá klient s vlastným device id, rovnako ako board_put / board_nick).
create or replace function public.board_power_put(p_id text, p_power integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  pw integer := coalesce(p_power, 0);
begin
  if p_id is null or char_length(p_id) < 8 or char_length(p_id) > 64 or p_id !~ '^[A-Za-z0-9-]+$' then
    raise exception 'id';
  end if;
  if pw < 1 or pw > 20000 then
    raise exception 'power';
  end if;
  insert into public.board_player as p (id, nick, deck_power)
  values (p_id, 'Anonym', pw)
  on conflict (id) do update
    set deck_power = excluded.deck_power
    where p.deck_power is distinct from excluded.deck_power;
end;
$$;

revoke all on function public.board_power_put(text, integer) from public;
grant execute on function public.board_power_put(text, integer) to anon, authenticated, service_role;

-- 3) Tabuľa vracia aj deck_power. Mení sa návratový typ, preto DROP + CREATE (v jednej transakcii).
drop function if exists public.board_today();
create function public.board_today()
returns table(id text, nick text, wagered numeric, paid numeric, best numeric, best_how text, best_stake numeric, best_at timestamp with time zone, best_recipe jsonb, deck_power integer)
language sql
stable
security definer
set search_path = public
as $$
  select left(encode(sha256(convert_to(p.id, 'UTF8')), 'hex'), 16) as id,
    p.nick, d.wagered, d.paid, d.best, d.best_how, d.best_stake, d.best_at, d.best_recipe,
    p.deck_power
  from public.board_day d
  join public.board_player p on p.id = d.player_id
  where d.day = (timezone('Europe/Bratislava', now()))::date
  order by (d.best <= 0), d.best desc, d.best_at asc nulls last
  limit 40;
$$;

drop function if exists public.board_all();
create function public.board_all()
returns table(id text, nick text, wagered numeric, paid numeric, best numeric, best_how text, best_stake numeric, best_at timestamp with time zone, best_recipe jsonb, deck_power integer)
language sql
stable
security definer
set search_path = public
as $$
  with per as (
    select p.id,
      p.nick,
      p.deck_power,
      sum(d.wagered) as wagered,
      sum(d.paid) as paid,
      max(d.best) as best,
      (array_agg(d.best_how order by d.best desc, d.best_at asc nulls last))[1] as best_how,
      (array_agg(d.best_stake order by d.best desc, d.best_at asc nulls last))[1] as best_stake,
      (array_agg(d.best_at order by d.best desc, d.best_at asc nulls last))[1] as best_at,
      (array_agg(d.best_recipe order by d.best desc, d.best_at asc nulls last))[1] as best_recipe
    from public.board_day d
    join public.board_player p on p.id = d.player_id
    group by p.id, p.nick, p.deck_power
  )
  select left(encode(sha256(convert_to(id, 'UTF8')), 'hex'), 16) as id,
    nick, wagered, paid, best, best_how, best_stake, best_at, best_recipe,
    deck_power
  from per
  order by (best <= 0), best desc, best_at asc nulls last
  limit 40;
$$;

-- Rovnaké práva ako dnes (DROP ich zmaže).
revoke all on function public.board_today() from public;
revoke all on function public.board_all() from public;
grant execute on function public.board_today() to anon, authenticated, service_role;
grant execute on function public.board_all() to anon, authenticated, service_role;

commit;

notify pgrst, 'reload schema';

-- Kontrola po spustení (len čítanie):
-- select * from public.board_today() limit 5;
-- select * from public.board_all() limit 5;
